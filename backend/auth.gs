/**
 * Authentication, OTP, PIN, session token, and input normalization utilities.
 *
 * Security invariants:
 * - Raw OTPs, PINs, and session tokens are NEVER stored in the Drive JSON.
 * - OTPs live exclusively in CacheService with a 10-minute TTL and 5-attempt lockout.
 * - All secret/hash comparisons use constant-time equality.
 * - User PIN hashes are salted with the user's ID to defeat rainbow tables on 4-digit PINs.
 */

var Auth = (function () {
  var OTP_TTL_SECONDS = 600;
  var OTP_COOLDOWN_SECONDS = 60;
  var OTP_MAX_SENDS_PER_WINDOW = 5;
  var OTP_MAX_VERIFY_ATTEMPTS = 5;
  var RATE_WINDOW_SECONDS = 600;

  /**
   * Computes lowercase hex SHA-256 digest of a UTF-8 string.
   *
   * @param {string} input
   * @return {string}
   */
  function sha256Hex(input) {
    var bytes = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      String(input),
      Utilities.Charset.UTF_8
    );
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      if (b < 0) {
        b += 256;
      }
      var hex = b.toString(16);
      out += hex.length === 1 ? '0' + hex : hex;
    }
    return out;
  }

  /**
   * Constant-time string comparison to avoid timing side channels.
   *
   * @param {string} a
   * @param {string} b
   * @return {boolean}
   */
  function timingSafeEqual(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string') {
      return false;
    }
    if (a.length !== b.length || a.length === 0) {
      return false;
    }
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return diff === 0;
  }

  /**
   * Creates a typed application error for consistent API responses.
   *
   * @param {string} code
   * @param {string} message
   * @return {Error}
   */
  function makeError(code, message) {
    var err = new Error(message);
    err.code = code;
    return err;
  }

  /**
   * Normalizes an email address.
   *
   * @param {string} raw
   * @return {string}
   */
  function normalizeEmail(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  /**
   * Validates basic email format.
   *
   * @param {string} email
   * @return {boolean}
   */
  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
  }

  /**
   * Normalizes Indian / international phone numbers to digits-only format.
   * 10-digit numbers default to country code 91; leading 0 on 11-digit numbers becomes 91.
   *
   * @param {string} raw
   * @return {string}
   */
  function normalizePhone(raw) {
    var digits = String(raw || '').replace(/\D+/g, '');
    if (digits.length === 10) {
      return '91' + digits;
    }
    if (digits.length === 11 && digits.charAt(0) === '0') {
      return '91' + digits.slice(1);
    }
    return digits;
  }

  /**
   * Validates normalized phone length.
   *
   * @param {string} phone
   * @return {boolean}
   */
  function isValidPhone(phone) {
    return /^\d{10,15}$/.test(phone);
  }

  /**
   * Generates a 6-digit OTP derived from SecureRandom UUID entropy via SHA-256.
   *
   * @return {string}
   */
  function generateOtp() {
    var entropy = Utilities.getUuid() + ':' + Date.now() + ':' + Utilities.getUuid();
    var hex = sha256Hex(entropy);
    var num = parseInt(hex.slice(0, 8), 16) % 900000;
    return String(100000 + num);
  }

  /**
   * Generates a strong opaque session token.
   *
   * @return {string}
   */
  function generateSessionToken() {
    var entropy = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now();
    return sha256Hex(entropy) + sha256Hex(Utilities.getUuid() + ':' + entropy).slice(0, 16);
  }

  /**
   * Hashes an OTP salted with the normalized email.
   *
   * @param {string} email
   * @param {string} otp
   * @return {string}
   */
  function hashOtp(email, otp) {
    return sha256Hex('otp:' + email + ':' + otp);
  }

  /**
   * Hashes a 4-digit user PIN salted with the user ID.
   *
   * @param {string} userId
   * @param {string} pin
   * @return {string}
   */
  function hashUserPin(userId, pin) {
    return sha256Hex('pin:' + userId + ':' + pin);
  }

  /**
   * Hashes a session token before persisting or comparing.
   *
   * @param {string} token
   * @return {string}
   */
  function hashSessionToken(token) {
    return sha256Hex('session:' + token);
  }

  /**
   * Generates cache key prefix for an email.
   *
   * @param {string} email
   * @return {string}
   */
  function otpKey(email) {
    return 'otp_rec_' + sha256Hex(email).slice(0, 24);
  }

  function cooldownKey(email) {
    return 'otp_cd_' + sha256Hex(email).slice(0, 24);
  }

  function countKey(email) {
    return 'otp_cnt_' + sha256Hex(email).slice(0, 24);
  }

  /**
   * Issues and caches a hashed OTP while enforcing cooldown and rolling window rate limits.
   * Call Mailer.sendOtpEmail OUTSIDE the lock so slow mail delivery never stalls other users.
   *
   * @param {string} email
   * @return {{ otp: string, email: string }}
   */
  function createAndStoreOtp(email) {
    var cache = CacheService.getScriptCache();
    var cKey = cooldownKey(email);
    var nKey = countKey(email);
    var oKey = otpKey(email);

    return Db.withCacheLock(function () {
      if (cache.get(cKey)) {
        throw makeError(
          'RATE_LIMITED',
          'Please wait a minute before requesting another OTP.'
        );
      }

      var rawCount = cache.get(nKey);
      var count = rawCount ? parseInt(rawCount, 10) : 0;
      if (isNaN(count)) {
        count = 0;
      }
      if (count >= OTP_MAX_SENDS_PER_WINDOW) {
        throw makeError(
          'RATE_LIMITED',
          'Too many OTP requests. Please try again in 10 minutes.'
        );
      }

      var otp = generateOtp();
      var record = {
        hash: hashOtp(email, otp),
        attempts: 0,
        issuedAt: new Date().toISOString(),
      };

      cache.put(oKey, JSON.stringify(record), OTP_TTL_SECONDS);
      cache.put(cKey, '1', OTP_COOLDOWN_SECONDS);
      cache.put(nKey, String(count + 1), RATE_WINDOW_SECONDS);

      return { otp: otp, email: email };
    });
  }

  /**
   * Clears OTP cooldown and record if sending the email fails, allowing immediate retry.
   *
   * @param {string} email
   */
  function rollbackOtpOnSendFailure(email) {
    var cache = CacheService.getScriptCache();
    try {
      cache.remove(cooldownKey(email));
      cache.remove(otpKey(email));
    } catch (cacheErr) {
      Db.logError('auth.otp_rollback_failed', { message: String(cacheErr) });
    }
  }

  /**
   * Verifies a 6-digit OTP against the cached SHA-256 record with brute-force lockout.
   * Deletes the OTP immediately on success or once max attempts are exhausted.
   *
   * @param {string} email
   * @param {string} otp
   * @return {boolean}
   */
  function verifyAndConsumeOtp(email, otp) {
    if (!/^\d{6}$/.test(String(otp || '').trim())) {
      throw makeError('INVALID_OTP', 'Enter the 6-digit OTP from your email.');
    }
    var cleanOtp = String(otp).trim();
    var cache = CacheService.getScriptCache();
    var oKey = otpKey(email);

    return Db.withCacheLock(function () {
      var raw = cache.get(oKey);
      if (!raw) {
        throw makeError(
          'OTP_EXPIRED',
          'Your OTP has expired or was not requested. Send a fresh code.'
        );
      }

      var record;
      try {
        record = JSON.parse(raw);
      } catch (parseErr) {
        cache.remove(oKey);
        throw makeError('OTP_EXPIRED', 'Please request a new OTP.');
      }

      var expected = String(record.hash || '');
      var actual = hashOtp(email, cleanOtp);

      if (timingSafeEqual(expected, actual)) {
        cache.remove(oKey);
        return true;
      }

      var attempts = (record.attempts || 0) + 1;
      if (attempts >= OTP_MAX_VERIFY_ATTEMPTS) {
        cache.remove(oKey);
        throw makeError(
          'OTP_LOCKED',
          'Too many wrong attempts. Request a new OTP to continue.'
        );
      }

      record.attempts = attempts;
      cache.put(oKey, JSON.stringify(record), OTP_TTL_SECONDS);
      var remaining = OTP_MAX_VERIFY_ATTEMPTS - attempts;
      throw makeError(
        'INVALID_OTP',
        'Incorrect OTP. ' + remaining + (remaining === 1 ? ' try' : ' tries') + ' left.'
      );
    });
  }

  /**
   * Resolves the authenticated user object from a session token (constant-time scan).
   *
   * @param {Object} db
   * @param {string} token
   * @return {Object}
   */
  function requireSession(db, token) {
    var cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 32) {
      throw makeError('UNAUTHORIZED', 'Please sign in to continue.');
    }
    var tokenHash = hashSessionToken(cleanToken);
    var matched = null;
    for (var i = 0; i < db.users.length; i++) {
      var user = db.users[i];
      if (user.sessionTokenHash && timingSafeEqual(user.sessionTokenHash, tokenHash)) {
        matched = user;
      }
    }
    if (!matched) {
      throw makeError('UNAUTHORIZED', 'Session expired. Sign in with OTP or PIN.');
    }
    return matched;
  }

  /**
   * Optionally resolves a user from a token without throwing (used by meta.sync).
   *
   * @param {Object} db
   * @param {string} token
   * @return {Object|null}
   */
  function tryGetSessionUser(db, token) {
    var cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 32) {
      return null;
    }
    var tokenHash = hashSessionToken(cleanToken);
    var matched = null;
    for (var i = 0; i < db.users.length; i++) {
      var user = db.users[i];
      if (user.sessionTokenHash && timingSafeEqual(user.sessionTokenHash, tokenHash)) {
        matched = user;
      }
    }
    return matched;
  }

  /**
   * Verifies the Admin PIN against `ADMIN_PIN_HASH` script property.
   * Fails closed if `ADMIN_PIN_HASH` is missing or empty.
   *
   * @param {string} pin
   */
  function requireAdmin(pin) {
    var cleanPin = String(pin || '').trim();
    if (!cleanPin) {
      throw makeError('ADMIN_UNAUTHORIZED', 'Admin PIN is required.');
    }
    var expectedHash = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN_HASH');
    if (!expectedHash || !String(expectedHash).trim()) {
      Db.logError('auth.admin_pin_not_configured', {});
      throw makeError('CONFIG_ERROR', 'ADMIN_PIN_HASH is not configured in Script Properties.');
    }
    var normalizedExpected = String(expectedHash).trim().toLowerCase();
    var actualHash = sha256Hex(cleanPin);
    if (!timingSafeEqual(normalizedExpected, actualHash)) {
      throw makeError('ADMIN_UNAUTHORIZED', 'Invalid Admin PIN.');
    }
  }

  /**
   * Validates optional 4-digit PIN string.
   *
   * @param {string} pin
   * @return {boolean}
   */
  function isValidPin(pin) {
    return /^\d{4}$/.test(String(pin || '').trim());
  }

  return {
    sha256Hex: sha256Hex,
    timingSafeEqual: timingSafeEqual,
    makeError: makeError,
    normalizeEmail: normalizeEmail,
    isValidEmail: isValidEmail,
    normalizePhone: normalizePhone,
    isValidPhone: isValidPhone,
    generateSessionToken: generateSessionToken,
    hashUserPin: hashUserPin,
    hashSessionToken: hashSessionToken,
    createAndStoreOtp: createAndStoreOtp,
    rollbackOtpOnSendFailure: rollbackOtpOnSendFailure,
    verifyAndConsumeOtp: verifyAndConsumeOtp,
    requireSession: requireSession,
    tryGetSessionUser: tryGetSessionUser,
    requireAdmin: requireAdmin,
    isValidPin: isValidPin,
  };
})();
