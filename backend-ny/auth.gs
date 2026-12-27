/**
 * Authentication, iterated salted PIN hashing, persistent lockout,
 * multi-device sessions, email PIN reset, and separate admin RBAC.
 */

var Auth = (function () {
  var PIN_HASH_ITERATIONS = 1000;
  var PIN_MIN_LEN = 4;
  var PIN_MAX_LEN = 6;
  var MAX_FAILED_LOGIN_ATTEMPTS = 5;
  var BASE_LOCKOUT_MS = 15 * 60 * 1000; // 15 min
  var MAX_LOCKOUT_MS = 60 * 60 * 1000; // 60 min
  var SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days (persistent)
  var MAX_SESSIONS_PER_USER = 5;
  var ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
  var MAX_ADMIN_SESSIONS = 10;

  var RESET_TTL_SECONDS = 600;
  var RESET_COOLDOWN_SECONDS = 60;
  var RESET_MAX_SENDS_WINDOW = 5;
  var RESET_MAX_VERIFY_ATTEMPTS = 5;
  var RATE_WINDOW_SECONDS = 600;

  function makeError(code, message, details) {
    var err = new Error(message);
    err.code = code;
    if (details !== undefined) {
      err.details = details;
    }
    return err;
  }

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

  function generateSalt() {
    return sha256Hex(Utilities.getUuid() + ':' + Date.now() + ':' + Utilities.getUuid()).slice(0, 32);
  }

  /**
   * Iterated salted SHA-256 key stretching suitable for Apps Script V8.
   */
  function hashPin(salt, pin, iterations) {
    var rounds = iterations || PIN_HASH_ITERATIONS;
    var acc = 'ny_pin_v1:' + salt + ':' + String(pin);
    for (var i = 0; i < rounds; i++) {
      acc = sha256Hex(acc + ':' + salt + ':' + i);
    }
    return acc;
  }

  function verifyPin(user, candidatePin) {
    if (!user || !user.pinSalt || !user.pinHash) {
      return false;
    }
    var computed = hashPin(user.pinSalt, candidatePin, user.pinIterations || PIN_HASH_ITERATIONS);
    return timingSafeEqual(user.pinHash, computed);
  }

  function generateSessionToken(prefix) {
    var p = prefix || 'nyg_';
    var e1 = Utilities.getUuid() + ':' + Utilities.getUuid() + ':' + Date.now();
    var e2 = Utilities.getUuid() + ':' + e1;
    return p + sha256Hex(e1) + sha256Hex(e2).slice(0, 24);
  }

  function hashSessionToken(token) {
    return sha256Hex('ny_session_v1:' + String(token));
  }

  function hashAdminSecret(secret) {
    return sha256Hex(String(secret));
  }

  function normalizeEmail(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
  }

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

  function isValidPhone(phone) {
    return /^\d{10,15}$/.test(phone);
  }

  function normalizeUsername(raw) {
    return String(raw || '').trim().toLowerCase();
  }

  function isValidUsername(username) {
    return /^[a-z0-9][a-z0-9._-]{2,23}$/.test(username);
  }

  function isValidPin(pin) {
    var s = String(pin || '').trim();
    return /^\d+$/.test(s) && s.length >= PIN_MIN_LEN && s.length <= PIN_MAX_LEN;
  }

  function ensureAuthState(user) {
    if (!user.auth || typeof user.auth !== 'object') {
      user.auth = {
        failedAttempts: 0,
        lockedUntilIso: null,
        lockoutCount: 0,
        sessions: [],
      };
    }
    if (!Array.isArray(user.auth.sessions)) {
      user.auth.sessions = [];
    }
    if (typeof user.auth.failedAttempts !== 'number') {
      user.auth.failedAttempts = 0;
    }
    if (typeof user.auth.lockoutCount !== 'number') {
      user.auth.lockoutCount = 0;
    }
    return user.auth;
  }

  function isUserLocked(user, nowMs) {
    var authState = ensureAuthState(user);
    if (!authState.lockedUntilIso) {
      return { locked: false, retryAfterSeconds: 0 };
    }
    var lockMs = Date.parse(authState.lockedUntilIso);
    if (isNaN(lockMs) || nowMs >= lockMs) {
      return { locked: false, retryAfterSeconds: 0 };
    }
    return {
      locked: true,
      retryAfterSeconds: Math.max(1, Math.ceil((lockMs - nowMs) / 1000)),
      lockedUntilIso: authState.lockedUntilIso,
    };
  }

  function recordFailedLogin(user, nowMs) {
    var authState = ensureAuthState(user);
    authState.failedAttempts = (authState.failedAttempts || 0) + 1;
    if (authState.failedAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
      authState.lockoutCount = (authState.lockoutCount || 0) + 1;
      var duration = Math.min(
        MAX_LOCKOUT_MS,
        BASE_LOCKOUT_MS * Math.pow(2, authState.lockoutCount - 1)
      );
      authState.lockedUntilIso = new Date(nowMs + duration).toISOString();
      authState.failedAttempts = 0;
      return {
        locked: true,
        retryAfterSeconds: Math.ceil(duration / 1000),
        lockedUntilIso: authState.lockedUntilIso,
      };
    }
    return {
      locked: false,
      attemptsRemaining: MAX_FAILED_LOGIN_ATTEMPTS - authState.failedAttempts,
    };
  }

  function clearFailedLogin(user) {
    var authState = ensureAuthState(user);
    authState.failedAttempts = 0;
    authState.lockedUntilIso = null;
    authState.lockoutCount = 0;
  }

  function pruneExpiredSessions(sessions, nowMs) {
    var active = [];
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (!s || !s.tokenHash) {
        continue;
      }
      var expMs = Date.parse(s.expiresAt || '');
      if (isNaN(expMs) || nowMs < expMs) {
        active.push(s);
      }
    }
    return active;
  }

  function issueUserSession(user, deviceHint) {
    var nowMs = Date.now();
    var authState = ensureAuthState(user);
    authState.sessions = pruneExpiredSessions(authState.sessions, nowMs);

    var token = generateSessionToken('nyg_');
    var sessionRecord = {
      id: 's_' + Utilities.getUuid().slice(0, 12),
      tokenHash: hashSessionToken(token),
      createdAt: new Date(nowMs).toISOString(),
      lastSeenAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + SESSION_TTL_MS).toISOString(),
      deviceHint: String(deviceHint || '').slice(0, 60),
    };
    authState.sessions.push(sessionRecord);
    if (authState.sessions.length > MAX_SESSIONS_PER_USER) {
      authState.sessions = authState.sessions.slice(authState.sessions.length - MAX_SESSIONS_PER_USER);
    }
    return token;
  }

  function revokeUserSession(user, token) {
    var authState = ensureAuthState(user);
    var hash = hashSessionToken(token);
    authState.sessions = authState.sessions.filter(function (s) {
      return !timingSafeEqual(s.tokenHash || '', hash);
    });
  }

  function revokeAllUserSessions(user) {
    var authState = ensureAuthState(user);
    authState.sessions = [];
  }

  /**
   * Resolves a guest user strictly from a valid, non-expired guest session token.
   * Admin tokens never satisfy this check.
   */
  function requireGuestSession(db, token) {
    var cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 32 || cleanToken.indexOf('nyg_') !== 0) {
      throw makeError('UNAUTHORIZED', 'Please sign in to continue.');
    }
    var tokenHash = hashSessionToken(cleanToken);
    var nowMs = Date.now();
    var matchedUser = null;
    var matchedSession = null;

    for (var i = 0; i < db.users.length; i++) {
      var u = db.users[i];
      if (u.role && u.role !== 'guest') {
        continue;
      }
      var sessions = (u.auth && Array.isArray(u.auth.sessions)) ? u.auth.sessions : [];
      for (var j = 0; j < sessions.length; j++) {
        var s = sessions[j];
        if (s && s.tokenHash && timingSafeEqual(s.tokenHash, tokenHash)) {
          var expMs = Date.parse(s.expiresAt || '');
          if (isNaN(expMs) || nowMs < expMs) {
            matchedUser = u;
            matchedSession = s;
          }
        }
      }
    }

    if (!matchedUser) {
      throw makeError('UNAUTHORIZED', 'Your session expired. Please sign in again.');
    }
    matchedSession.lastSeenAt = new Date(nowMs).toISOString();
    return matchedUser;
  }

  /* ==================== Identifier Cache Throttle ==================== */

  function throttleKey(prefix, id) {
    return prefix + '_' + sha256Hex(String(id || 'anon').toLowerCase()).slice(0, 24);
  }

  function checkIdentifierThrottle(identifier) {
    var cache = CacheService.getScriptCache();
    var raw = cache.get(throttleKey('lgn_lock', identifier));
    if (raw) {
      throw makeError(
        'ACCOUNT_LOCKED',
        'Too many wrong attempts. Please wait 15 minutes or reset your PIN by email.'
      );
    }
  }

  function recordIdentifierFailure(identifier) {
    var cache = CacheService.getScriptCache();
    var cntKey = throttleKey('lgn_cnt', identifier);
    var lockKey = throttleKey('lgn_lock', identifier);
    Db.withCacheLock(function () {
      var raw = cache.get(cntKey);
      var cnt = raw ? parseInt(raw, 10) : 0;
      if (isNaN(cnt)) {
        cnt = 0;
      }
      cnt += 1;
      if (cnt >= MAX_FAILED_LOGIN_ATTEMPTS) {
        cache.put(lockKey, '1', Math.ceil(BASE_LOCKOUT_MS / 1000));
        cache.remove(cntKey);
      } else {
        cache.put(cntKey, String(cnt), RATE_WINDOW_SECONDS);
      }
    });
  }

  function clearIdentifierThrottle(identifier) {
    var cache = CacheService.getScriptCache();
    try {
      cache.remove(throttleKey('lgn_cnt', identifier));
      cache.remove(throttleKey('lgn_lock', identifier));
    } catch (err) {
      Db.logError('auth.clear_throttle_failed', { message: String(err) });
    }
  }

  /* ==================== PIN Reset by Email ==================== */

  function generateOtp() {
    var entropy = Utilities.getUuid() + ':' + Date.now() + ':' + Utilities.getUuid();
    var num = parseInt(sha256Hex(entropy).slice(0, 8), 16) % 900000;
    return String(100000 + num);
  }

  function hashResetOtp(email, otp) {
    return sha256Hex('ny_reset_otp_v1:' + email + ':' + otp);
  }

  function createAndStoreResetOtp(email) {
    var cache = CacheService.getScriptCache();
    var cKey = throttleKey('rst_cd', email);
    var nKey = throttleKey('rst_cnt', email);
    var oKey = throttleKey('rst_rec', email);

    return Db.withCacheLock(function () {
      if (cache.get(cKey)) {
        throw makeError('RATE_LIMITED', 'Please wait a minute before requesting another reset code.');
      }
      var rawCount = cache.get(nKey);
      var count = rawCount ? parseInt(rawCount, 10) : 0;
      if (isNaN(count)) {
        count = 0;
      }
      if (count >= RESET_MAX_SENDS_WINDOW) {
        throw makeError('RATE_LIMITED', 'Too many reset requests. Please try again in 10 minutes.');
      }

      var otp = generateOtp();
      cache.put(
        oKey,
        JSON.stringify({
          hash: hashResetOtp(email, otp),
          attempts: 0,
          issuedAt: new Date().toISOString(),
        }),
        RESET_TTL_SECONDS
      );
      cache.put(cKey, '1', RESET_COOLDOWN_SECONDS);
      cache.put(nKey, String(count + 1), RATE_WINDOW_SECONDS);
      return { otp: otp, email: email };
    });
  }

  function rollbackResetOtp(email) {
    var cache = CacheService.getScriptCache();
    try {
      cache.remove(throttleKey('rst_cd', email));
      cache.remove(throttleKey('rst_rec', email));
    } catch (err) {
      Db.logError('auth.reset_rollback_failed', { message: String(err) });
    }
  }

  function verifyAndConsumeResetOtp(email, otp) {
    var cleanOtp = String(otp || '').trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      throw makeError('INVALID_OTP', 'Enter the 6-digit reset code from your email.');
    }
    var cache = CacheService.getScriptCache();
    var oKey = throttleKey('rst_rec', email);

    return Db.withCacheLock(function () {
      var raw = cache.get(oKey);
      if (!raw) {
        throw makeError('OTP_EXPIRED', 'Reset code expired or was not requested. Send a new code.');
      }
      var record;
      try {
        record = JSON.parse(raw);
      } catch (e) {
        cache.remove(oKey);
        throw makeError('OTP_EXPIRED', 'Please request a new reset code.');
      }
      if (timingSafeEqual(String(record.hash || ''), hashResetOtp(email, cleanOtp))) {
        cache.remove(oKey);
        return true;
      }
      var attempts = (record.attempts || 0) + 1;
      if (attempts >= RESET_MAX_VERIFY_ATTEMPTS) {
        cache.remove(oKey);
        throw makeError('OTP_LOCKED', 'Too many wrong reset attempts. Request a new code.');
      }
      record.attempts = attempts;
      cache.put(oKey, JSON.stringify(record), RESET_TTL_SECONDS);
      var remaining = RESET_MAX_VERIFY_ATTEMPTS - attempts;
      throw makeError('INVALID_OTP', 'Incorrect code. ' + remaining + (remaining === 1 ? ' try' : ' tries') + ' left.');
    });
  }

  /* ==================== Separate Admin Auth & RBAC ==================== */

  function verifyAdminCredentials(username, password) {
    var cleanUser = String(username || '').trim().toLowerCase();
    var cleanPass = String(password || '').trim();
    if (!cleanPass) {
      throw makeError('ADMIN_UNAUTHORIZED', 'Admin password is required.');
    }

    var lockKey = 'adm_lock';
    var cntKey = 'adm_cnt';
    var cache = CacheService.getScriptCache();
    if (cache.get(lockKey)) {
      throw makeError('ACCOUNT_LOCKED', 'Admin sign-in temporarily locked. Try again in 15 minutes.');
    }

    var expectedHash =
      Db.getOptionalProperty('ADMIN_PASSWORD_HASH', '') ||
      Db.getOptionalProperty('ADMIN_PIN_HASH', '');
    if (!expectedHash) {
      Db.logError('auth.admin_secret_missing', {});
      throw makeError('CONFIG_ERROR', 'ADMIN_PASSWORD_HASH is not configured in Script Properties.');
    }

    var expectedUser = Db.getOptionalProperty('ADMIN_USERNAME', '').toLowerCase();
    var expectedEmail = Db.getOptionalProperty('ADMIN_EMAIL', '').toLowerCase();
    var userOk = true;
    if (expectedUser || expectedEmail) {
      userOk =
        (expectedUser && timingSafeEqual(expectedUser, cleanUser)) ||
        (expectedEmail && timingSafeEqual(expectedEmail, cleanUser));
    }

    var passOk = timingSafeEqual(expectedHash.toLowerCase(), hashAdminSecret(cleanPass));

    if (!userOk || !passOk) {
      Db.withCacheLock(function () {
        var raw = cache.get(cntKey);
        var cnt = raw ? parseInt(raw, 10) : 0;
        if (isNaN(cnt)) {
          cnt = 0;
        }
        cnt += 1;
        if (cnt >= MAX_FAILED_LOGIN_ATTEMPTS) {
          cache.put(lockKey, '1', Math.ceil(BASE_LOCKOUT_MS / 1000));
          cache.remove(cntKey);
        } else {
          cache.put(cntKey, String(cnt), RATE_WINDOW_SECONDS);
        }
      });
      throw makeError('ADMIN_UNAUTHORIZED', 'Invalid admin credentials.');
    }

    cache.remove(cntKey);
    cache.remove(lockKey);
    return true;
  }

  function issueAdminSession(db, username) {
    var nowMs = Date.now();
    db.adminSessions = pruneExpiredSessions(db.adminSessions || [], nowMs);
    var token = generateSessionToken('nya_');
    db.adminSessions.push({
      id: 'as_' + Utilities.getUuid().slice(0, 12),
      role: 'admin',
      username: String(username || 'admin').slice(0, 60),
      tokenHash: hashSessionToken(token),
      createdAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + ADMIN_SESSION_TTL_MS).toISOString(),
    });
    if (db.adminSessions.length > MAX_ADMIN_SESSIONS) {
      db.adminSessions = db.adminSessions.slice(db.adminSessions.length - MAX_ADMIN_SESSIONS);
    }
    return {
      token: token,
      role: 'admin',
      expiresAt: new Date(nowMs + ADMIN_SESSION_TTL_MS).toISOString(),
    };
  }

  function revokeAdminSession(db, token) {
    var hash = hashSessionToken(token);
    db.adminSessions = (db.adminSessions || []).filter(function (s) {
      return !timingSafeEqual(s.tokenHash || '', hash);
    });
  }

  /**
   * Strictly enforces `role: 'admin'` on all admin endpoints.
   * Guest tokens (`nyg_*`) are always rejected.
   */
  function requireAdminSession(db, token) {
    var cleanToken = String(token || '').trim();
    if (!cleanToken || cleanToken.length < 32 || cleanToken.indexOf('nya_') !== 0) {
      throw makeError('ADMIN_UNAUTHORIZED', 'Admin sign-in required.');
    }
    var hash = hashSessionToken(cleanToken);
    var nowMs = Date.now();
    var sessions = Array.isArray(db.adminSessions) ? db.adminSessions : [];
    var matched = null;
    for (var i = 0; i < sessions.length; i++) {
      var s = sessions[i];
      if (s && s.role === 'admin' && s.tokenHash && timingSafeEqual(s.tokenHash, hash)) {
        var expMs = Date.parse(s.expiresAt || '');
        if (isNaN(expMs) || nowMs < expMs) {
          matched = s;
        }
      }
    }
    if (!matched) {
      throw makeError('ADMIN_UNAUTHORIZED', 'Admin session expired. Please sign in again.');
    }
    return matched;
  }

  return {
    PIN_HASH_ITERATIONS: PIN_HASH_ITERATIONS,
    MAX_FAILED_LOGIN_ATTEMPTS: MAX_FAILED_LOGIN_ATTEMPTS,
    makeError: makeError,
    sha256Hex: sha256Hex,
    timingSafeEqual: timingSafeEqual,
    generateSalt: generateSalt,
    hashPin: hashPin,
    verifyPin: verifyPin,
    normalizeEmail: normalizeEmail,
    isValidEmail: isValidEmail,
    normalizePhone: normalizePhone,
    isValidPhone: isValidPhone,
    normalizeUsername: normalizeUsername,
    isValidUsername: isValidUsername,
    isValidPin: isValidPin,
    ensureAuthState: ensureAuthState,
    isUserLocked: isUserLocked,
    recordFailedLogin: recordFailedLogin,
    clearFailedLogin: clearFailedLogin,
    issueUserSession: issueUserSession,
    revokeUserSession: revokeUserSession,
    revokeAllUserSessions: revokeAllUserSessions,
    requireGuestSession: requireGuestSession,
    checkIdentifierThrottle: checkIdentifierThrottle,
    recordIdentifierFailure: recordIdentifierFailure,
    clearIdentifierThrottle: clearIdentifierThrottle,
    createAndStoreResetOtp: createAndStoreResetOtp,
    rollbackResetOtp: rollbackResetOtp,
    verifyAndConsumeResetOtp: verifyAndConsumeResetOtp,
    verifyAdminCredentials: verifyAdminCredentials,
    issueAdminSession: issueAdminSession,
    revokeAdminSession: revokeAdminSession,
    requireAdminSession: requireAdminSession,
  };
})();
