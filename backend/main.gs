/**
 * Headless JSON REST API router for SANTA at ESHWARA Nilayam.
 *
 * Accepts POST requests with `Content-Type: text/plain;charset=utf-8` containing
 * JSON body `{ action, token, payload }` to bypass CORS OPTIONS preflight.
 */

var GIFT_STAGES = ['STALKING', 'SECURED', 'WRAPPED', 'DROPPED'];
var MAX_WISHLIST_ITEMS = 3;
var MAX_ELF_PINGS = 3;
var MAX_META_EVENTS = 100;

/**
 * Serializes JSON response via ContentService.
 *
 * @param {Object} body
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function jsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Health check endpoint for verifying deployment URL.
 *
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doGet() {
  return jsonResponse({
    ok: true,
    service: 'santa-eshwara-api',
    status: 'healthy',
    at: new Date().toISOString(),
  });
}

/**
 * Main POST router executing all API actions.
 *
 * @param {GoogleAppsScript.Events.DoPost} e
 * @return {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  var action = '';
  try {
    var body = parseRequestBody(e);
    action = String(body.action || '').trim();
    var token = body.token ? String(body.token) : '';
    var payload = body.payload && typeof body.payload === 'object' ? body.payload : {};

    if (!action) {
      throw Auth.makeError('BAD_REQUEST', 'Missing action field.');
    }

    var data = dispatchAction(action, token, payload);
    return jsonResponse({ ok: true, data: data });
  } catch (err) {
    var code = err && err.code ? String(err.code) : 'INTERNAL_ERROR';
    var retryable = Boolean(err && err.retryable);
    var message =
      code === 'INTERNAL_ERROR'
        ? 'Something went wrong on our side. Please retry.'
        : String(err.message || 'Request failed.');

    if (code === 'INTERNAL_ERROR' || code === 'STORAGE_ERROR' || code === 'STORAGE_CORRUPT') {
      Db.logError('api.unhandled_error', {
        action: action,
        code: code,
        message: String(err && err.message ? err.message : err),
      });
    }

    return jsonResponse({
      ok: false,
      error: {
        code: code,
        message: message,
        retryable: retryable,
        details: err && err.details ? err.details : undefined,
      },
    });
  }
}

/**
 * Parses stringified JSON body from Apps Script postData.
 *
 * @param {GoogleAppsScript.Events.DoPost} e
 * @return {Object}
 */
function parseRequestBody(e) {
  if (!e || !e.postData || typeof e.postData.contents !== 'string') {
    throw Auth.makeError('BAD_REQUEST', 'Empty request body.');
  }
  if (e.postData.contents.length > 65536) {
    throw Auth.makeError('PAYLOAD_TOO_LARGE', 'Request payload exceeds allowed size.');
  }
  try {
    var parsed = JSON.parse(e.postData.contents);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw Auth.makeError('BAD_REQUEST', 'Request body must be a JSON object.');
    }
    return parsed;
  } catch (parseErr) {
    if (parseErr && parseErr.code) {
      throw parseErr;
    }
    throw Auth.makeError('BAD_REQUEST', 'Malformed JSON body.');
  }
}

/**
 * Routes action string to its handler.
 *
 * @param {string} action
 * @param {string} token
 * @param {Object} payload
 * @return {Object}
 */
function dispatchAction(action, token, payload) {
  switch (action) {
    case 'auth.requestOtp':
      return handleRequestOtp(payload);
    case 'auth.verifyOtp':
      return handleVerifyOtp(payload);
    case 'auth.loginPin':
      return handleLoginPin(payload);
    case 'user.getState':
      return handleGetState(token);
    case 'user.saveProfile':
      return handleSaveProfile(token, payload);
    case 'wheel.spin':
      return handleWheelSpin(token);
    case 'gift.updateStatus':
      return handleGiftUpdateStatus(token, payload);
    case 'ping.send':
      return handlePingSend(token, payload);
    case 'ping.reply':
      return handlePingReply(token, payload);
    case 'meta.sync':
      return handleMetaSync(token, payload);
    case 'feedback.submit':
      return handleFeedbackSubmit(token, payload);
    case 'admin.getDashboard':
      return handleAdminGetDashboard(token);
    case 'admin.setExclusions':
      return handleAdminSetExclusions(token, payload);
    case 'admin.lockAndShuffle':
      return handleAdminLockAndShuffle(token);
    case 'admin.addPlaceholder':
      return handleAdminAddPlaceholder(token, payload);
    case 'admin.updateConfig':
      return handleAdminUpdateConfig(token, payload);
    case 'admin.closeEvent':
      return handleAdminCloseEvent(token);
    case 'admin.exportJson':
      return handleAdminExportJson(token);
    default:
      throw Auth.makeError('UNKNOWN_ACTION', 'Unsupported action: ' + action);
  }
}

/* =========================== Helpers =========================== */

function cleanText(value, maxLen) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeUrl(value) {
  var raw = String(value || '').trim();
  if (!raw) {
    return '';
  }
  if (/^https?:\/\//i.test(raw)) {
    return raw.slice(0, 500);
  }
  return '';
}

function formatElfNumber(index) {
  var num = index + 1;
  return num < 10 ? '0' + num : String(num);
}

function getUserIndex(db, userId) {
  for (var i = 0; i < db.users.length; i++) {
    if (db.users[i].id === userId) {
      return i;
    }
  }
  return -1;
}

function findUserById(db, userId) {
  var idx = getUserIndex(db, userId);
  return idx >= 0 ? db.users[idx] : null;
}

function findUserByEmail(db, email) {
  for (var i = 0; i < db.users.length; i++) {
    if (Auth.normalizeEmail(db.users[i].email) === email) {
      return db.users[i];
    }
  }
  return null;
}

function findUserByPhone(db, phone) {
  for (var i = 0; i < db.users.length; i++) {
    if (Auth.normalizePhone(db.users[i].phone) === phone) {
      return db.users[i];
    }
  }
  return null;
}

function generateNextUserId(db) {
  var maxId = 0;
  for (var i = 0; i < db.users.length; i++) {
    var match = /^u_(\d+)$/.exec(String(db.users[i].id || ''));
    if (match) {
      var n = parseInt(match[1], 10);
      if (n > maxId) {
        maxId = n;
      }
    }
  }
  var next = maxId + 1;
  return 'u_' + (next < 10 ? '0' + next : String(next));
}

function generateNextPingId(db) {
  var maxId = 0;
  for (var i = 0; i < db.elfPings.length; i++) {
    var match = /^p_(\d+)$/.exec(String(db.elfPings[i].id || ''));
    if (match) {
      var n = parseInt(match[1], 10);
      if (n > maxId) {
        maxId = n;
      }
    }
  }
  var next = maxId + 1;
  return 'p_' + (next < 10 ? '0' + next : String(next));
}

function isSpinTimeUnlocked(config) {
  if (config.enforceUnlockTime === false) {
    return true;
  }
  var unlockMs = Date.parse(config.spinUnlockIso);
  if (isNaN(unlockMs)) {
    return true;
  }
  return Date.now() >= unlockMs;
}

function buildPublicTargetProjection(db, me) {
  if (!me.hasSpun || !me.assignedToId) {
    return null;
  }
  var targetIdx = getUserIndex(db, me.assignedToId);
  if (targetIdx < 0) {
    return null;
  }
  var target = db.users[targetIdx];
  var outgoingPings = [];
  for (var i = 0; i < db.elfPings.length; i++) {
    var p = db.elfPings[i];
    if (p.fromId === me.id && p.toId === target.id) {
      outgoingPings.push({
        id: p.id,
        q: p.q,
        a: p.a || null,
        createdAt: p.createdAt,
        answeredAt: p.answeredAt || null,
      });
    }
  }
  return {
    id: target.id,
    name: target.name,
    vibeTag: target.vibeTag || '',
    elfNumber: formatElfNumber(targetIdx),
    wishlist: Array.isArray(target.wishlist) ? target.wishlist : [],
    ick: target.ick || '',
    giftStatus: me.giftStatus || 'STALKING',
    pings: outgoingPings,
    pingsRemaining: Math.max(0, MAX_ELF_PINGS - outgoingPings.length),
  };
}

function buildIncomingSantaProjection(db, me) {
  var santa = null;
  for (var i = 0; i < db.users.length; i++) {
    if (db.users[i].assignedToId === me.id) {
      santa = db.users[i];
      break;
    }
  }
  var incomingPings = [];
  var unansweredCount = 0;
  for (var j = 0; j < db.elfPings.length; j++) {
    var p = db.elfPings[j];
    if (p.toId === me.id) {
      incomingPings.push({
        id: p.id,
        q: p.q,
        a: p.a || null,
        createdAt: p.createdAt,
        answeredAt: p.answeredAt || null,
      });
      if (!p.a) {
        unansweredCount++;
      }
    }
  }
  return {
    assigned: Boolean(santa),
    giftStatus: santa ? santa.giftStatus || 'STALKING' : null,
    pings: incomingPings,
    unansweredCount: unansweredCount,
  };
}

function buildUserState(db, me) {
  var meIdx = getUserIndex(db, me.id);
  var lobby = [];
  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    lobby.push({
      id: u.id,
      name: u.name,
      vibeTag: u.vibeTag || '',
      elfNumber: formatElfNumber(i),
      hasSpun: Boolean(u.hasSpun),
    });
  }

  var existingFeedback = null;
  for (var f = 0; f < db.feedback.length; f++) {
    if (db.feedback[f].userId === me.id) {
      existingFeedback = db.feedback[f];
      break;
    }
  }

  return {
    config: {
      eventName: db.config.eventName,
      phase: db.config.phase,
      spinUnlockIso: db.config.spinUnlockIso,
      maxBudget: db.config.maxBudget,
      spinTimeUnlocked: isSpinTimeUnlocked(db.config),
      serverNowIso: new Date().toISOString(),
    },
    me: {
      id: me.id,
      name: me.name,
      elfNumber: formatElfNumber(meIdx),
      vibeTag: me.vibeTag || '',
      wishlist: Array.isArray(me.wishlist) ? me.wishlist : [],
      ick: me.ick || '',
      hasPin: Boolean(me.pinHash),
      hasSpun: Boolean(me.hasSpun),
      giftStatus: me.giftStatus || 'STALKING',
      registeredAt: me.registeredAt,
    },
    lobby: lobby,
    target: buildPublicTargetProjection(db, me),
    incomingSanta: buildIncomingSantaProjection(db, me),
    feedback: existingFeedback,
  };
}

/* =========================== Auth Handlers =========================== */

function handleRequestOtp(payload) {
  var name = cleanText(payload.name, 60);
  var phone = Auth.normalizePhone(payload.phone);
  var email = Auth.normalizeEmail(payload.email);
  var mode = payload.mode === 'login' ? 'login' : 'signup';

  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Please enter a valid email address.');
  }
  if (!Auth.isValidPhone(phone) && mode !== 'login') {
    throw Auth.makeError('INVALID_PHONE', 'Please enter a valid 10-digit mobile number.');
  }
  if (!name && mode !== 'login') {
    throw Auth.makeError('INVALID_NAME', 'Please enter your name so your Santa knows you.');
  }

  var db = Db.read();
  var byEmail = findUserByEmail(db, email);
  var byPhone = phone ? findUserByPhone(db, phone) : null;

  if (byEmail && byPhone && byEmail.id !== byPhone.id) {
    throw Auth.makeError(
      'ACCOUNT_CONFLICT',
      'This email and phone belong to different registered Elves.'
    );
  }
  if (!byEmail && byPhone && byPhone.verified) {
    throw Auth.makeError(
      'ACCOUNT_CONFLICT',
      'That phone number is already linked to another Elf. Use your original email or PIN.'
    );
  }
  if (db.config.phase !== 'REGISTRATION' && !byEmail && !(byPhone && !byPhone.verified)) {
    throw Auth.makeError(
      'REGISTRATION_CLOSED',
      'Registration is closed for this year. Ask the host if you were added as a placeholder.'
    );
  }

  var recipientName = name || (byEmail ? byEmail.name : byPhone ? byPhone.name : 'Elf');
  var issued = Auth.createAndStoreOtp(email);

  try {
    Mailer.sendOtpEmail(email, recipientName, issued.otp);
  } catch (mailErr) {
    Auth.rollbackOtpOnSendFailure(email);
    Db.logError('auth.otp_email_failed', { message: String(mailErr) });
    if (mailErr && mailErr.code) {
      throw mailErr;
    }
    throw Auth.makeError('MAIL_FAILED', 'Could not send OTP email. Double-check your email and retry.');
  }

  return { sent: true, email: email, expiresInSeconds: 600 };
}

function handleVerifyOtp(payload) {
  var name = cleanText(payload.name, 60);
  var phone = Auth.normalizePhone(payload.phone);
  var email = Auth.normalizeEmail(payload.email);
  var otp = String(payload.otp || '').trim();

  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Please enter a valid email address.');
  }

  Auth.verifyAndConsumeOtp(email, otp);

  return Db.withLock(function (db) {
    var byEmail = findUserByEmail(db, email);
    var byPhone = Auth.isValidPhone(phone) ? findUserByPhone(db, phone) : null;

    if (byEmail && byPhone && byEmail.id !== byPhone.id) {
      throw Auth.makeError(
        'ACCOUNT_CONFLICT',
        'This email and phone belong to different registered Elves.'
      );
    }
    if (!byEmail && byPhone && byPhone.verified) {
      throw Auth.makeError(
        'ACCOUNT_CONFLICT',
        'That phone number is already linked to another Elf.'
      );
    }

    var sessionToken = Auth.generateSessionToken();
    var tokenHash = Auth.hashSessionToken(sessionToken);
    var user = byEmail || byPhone;
    var isNewUser = false;

    if (user) {
      // Claim placeholder or refresh session for returning Elf.
      user.email = email;
      if (Auth.isValidPhone(phone) && !user.verified) {
        user.phone = phone;
      } else if (!user.phone && Auth.isValidPhone(phone)) {
        user.phone = phone;
      }
      if (name && !user.verified) {
        user.name = name;
      }
      user.verified = true;
      user.sessionTokenHash = tokenHash;
    } else {
      if (db.config.phase !== 'REGISTRATION') {
        throw Auth.makeError('REGISTRATION_CLOSED', 'Registration is already closed.');
      }
      if (!name) {
        throw Auth.makeError('INVALID_NAME', 'Please enter your name.');
      }
      if (!Auth.isValidPhone(phone)) {
        throw Auth.makeError('INVALID_PHONE', 'Please enter a valid mobile number.');
      }
      isNewUser = true;
      user = {
        id: generateNextUserId(db),
        name: name,
        phone: phone,
        email: email,
        verified: true,
        pinHash: null,
        sessionTokenHash: tokenHash,
        vibeTag: '',
        wishlist: [],
        ick: '',
        assignedToId: null,
        hasSpun: false,
        giftStatus: 'STALKING',
        registeredAt: new Date().toISOString(),
      };
      db.users.push(user);
    }

    Db.logInfo('auth.otp_verified', { userId: user.id, isNewUser: isNewUser });
    return {
      token: sessionToken,
      isNewUser: isNewUser,
      state: buildUserState(db, user),
    };
  });
}

function handleLoginPin(payload) {
  var phone = Auth.normalizePhone(payload.phone);
  var pin = String(payload.pin || '').trim();

  if (!Auth.isValidPhone(phone) || !Auth.isValidPin(pin)) {
    throw Auth.makeError('INVALID_CREDENTIALS', 'Enter your phone number and 4-digit PIN.');
  }

  return Db.withLock(function (db) {
    var user = findUserByPhone(db, phone);
    if (!user || !user.verified || !user.pinHash) {
      throw Auth.makeError('INVALID_CREDENTIALS', 'Invalid phone number or PIN. Try Email OTP instead.');
    }
    var candidateHash = Auth.hashUserPin(user.id, pin);
    if (!Auth.timingSafeEqual(user.pinHash, candidateHash)) {
      throw Auth.makeError('INVALID_CREDENTIALS', 'Invalid phone number or PIN. Try Email OTP instead.');
    }

    var sessionToken = Auth.generateSessionToken();
    user.sessionTokenHash = Auth.hashSessionToken(sessionToken);

    return {
      token: sessionToken,
      state: buildUserState(db, user),
    };
  });
}

/* =========================== User Handlers =========================== */

function handleGetState(token) {
  var db = Db.read();
  var me = Auth.requireSession(db, token);
  return buildUserState(db, me);
}

function handleSaveProfile(token, payload) {
  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);
    if (db.config.phase !== 'REGISTRATION') {
      throw Auth.makeError(
        'PROFILE_LOCKED',
        'Wishlists are locked now that the Secret Santa draw is live!'
      );
    }

    var vibeTag = cleanText(payload.vibeTag, 48);
    var ick = cleanText(payload.ick, 160);
    var rawWishlist = Array.isArray(payload.wishlist) ? payload.wishlist : [];
    var wishlist = [];

    for (var i = 0; i < Math.min(rawWishlist.length, MAX_WISHLIST_ITEMS); i++) {
      var entry = rawWishlist[i];
      if (!entry || typeof entry !== 'object') {
        continue;
      }
      var itemText = cleanText(entry.item, 120);
      var linkUrl = sanitizeUrl(entry.link);
      if (itemText) {
        wishlist.push({ item: itemText, link: linkUrl });
      }
    }

    me.vibeTag = vibeTag;
    me.wishlist = wishlist;
    me.ick = ick;

    if (payload.pin !== undefined && payload.pin !== null && String(payload.pin).trim() !== '') {
      var pin = String(payload.pin).trim();
      if (!Auth.isValidPin(pin)) {
        throw Auth.makeError('INVALID_PIN', 'Backup PIN must be exactly 4 digits.');
      }
      me.pinHash = Auth.hashUserPin(me.id, pin);
    }

    return buildUserState(db, me);
  });
}

function handleWheelSpin(token) {
  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);

    // Idempotent retry: returning already-spun target safely.
    if (me.hasSpun && me.assignedToId) {
      return {
        alreadySpun: true,
        target: buildPublicTargetProjection(db, me),
        state: buildUserState(db, me),
      };
    }

    if (db.config.phase !== 'SPIN_LIVE') {
      throw Auth.makeError('WHEEL_LOCKED', 'The Secret Santa wheel is not unlocked yet!');
    }
    if (!isSpinTimeUnlocked(db.config)) {
      throw Auth.makeError('WHEEL_LOCKED', 'Hang tight! The wheel unlocks on Dec 22 at 00:00 IST.');
    }
    if (!me.assignedToId) {
      throw Auth.makeError(
        'NOT_ASSIGNED',
        'No match is assigned to you yet. Ask the host to check the shuffle.'
      );
    }

    me.hasSpun = true;
    Db.logInfo('wheel.spun', { userId: me.id });

    return {
      alreadySpun: false,
      target: buildPublicTargetProjection(db, me),
      state: buildUserState(db, me),
    };
  });
}

function handleGiftUpdateStatus(token, payload) {
  var requestedStatus = String(payload.status || '').trim().toUpperCase();
  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);
    if (db.config.phase !== 'SPIN_LIVE') {
      throw Auth.makeError('EVENT_NOT_LIVE', 'Gift tracker is active only while the event is live.');
    }
    if (!me.hasSpun || !me.assignedToId) {
      throw Auth.makeError('SPIN_REQUIRED', 'Spin the wheel first to reveal your recipient.');
    }

    var nextStatus = requestedStatus;
    if (!nextStatus) {
      var curIdx = GIFT_STAGES.indexOf(me.giftStatus || 'STALKING');
      nextStatus = GIFT_STAGES[Math.min(curIdx + 1, GIFT_STAGES.length - 1)];
    }
    if (GIFT_STAGES.indexOf(nextStatus) < 0) {
      throw Auth.makeError('INVALID_STATUS', 'Unknown gift status.');
    }

    me.giftStatus = nextStatus;
    return buildUserState(db, me);
  });
}

function handlePingSend(token, payload) {
  var question = cleanText(payload.q, 280);
  if (!question) {
    throw Auth.makeError('EMPTY_PING', 'Write a question before sending your Elf Ping.');
  }

  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);
    if (db.config.phase !== 'SPIN_LIVE') {
      throw Auth.makeError('EVENT_NOT_LIVE', 'Elf Pings are only active while the event is live.');
    }
    if (!me.hasSpun || !me.assignedToId) {
      throw Auth.makeError('SPIN_REQUIRED', 'Spin the wheel first to ping your target.');
    }

    var sentCount = 0;
    for (var i = 0; i < db.elfPings.length; i++) {
      if (db.elfPings[i].fromId === me.id && db.elfPings[i].toId === me.assignedToId) {
        sentCount++;
      }
    }
    if (sentCount >= MAX_ELF_PINGS) {
      throw Auth.makeError('PING_LIMIT', 'You have already used all 3 anonymous Elf Pings.');
    }

    db.elfPings.push({
      id: generateNextPingId(db),
      fromId: me.id,
      toId: me.assignedToId,
      q: question,
      a: null,
      createdAt: new Date().toISOString(),
      answeredAt: null,
    });

    return buildUserState(db, me);
  });
}

function handlePingReply(token, payload) {
  var pingId = cleanText(payload.pingId, 32);
  var answer = cleanText(payload.a, 280);
  if (!pingId || !answer) {
    throw Auth.makeError('EMPTY_REPLY', 'Please write a reply before sending.');
  }

  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);
    if (db.config.phase !== 'SPIN_LIVE') {
      throw Auth.makeError('EVENT_NOT_LIVE', 'Elf Pings are only active while the event is live.');
    }

    var ping = null;
    for (var i = 0; i < db.elfPings.length; i++) {
      if (db.elfPings[i].id === pingId) {
        ping = db.elfPings[i];
        break;
      }
    }
    if (!ping || ping.toId !== me.id) {
      throw Auth.makeError('PING_NOT_FOUND', 'That Elf Ping was not found.');
    }
    if (ping.a) {
      throw Auth.makeError('ALREADY_REPLIED', 'You have already replied to this Elf Ping.');
    }

    ping.a = answer;
    ping.answeredAt = new Date().toISOString();
    return buildUserState(db, me);
  });
}

/* =========================== Metadata & Feedback =========================== */

function handleMetaSync(token, payload) {
  var visitorUuid = cleanText(payload.visitorUuid, 64);
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(visitorUuid)) {
    throw Auth.makeError('INVALID_VISITOR_ID', 'Invalid visitor identifier.');
  }

  var consent = payload.consent && typeof payload.consent === 'object' ? payload.consent : {};
  var accepted = consent.accepted === true;
  if (!accepted) {
    return { synced: false, reason: 'consent_not_accepted' };
  }

  return Db.withLock(function (db) {
    var authUser = Auth.tryGetSessionUser(db, token);
    var nowIso = new Date().toISOString();
    var rec = null;
    for (var i = 0; i < db.metadata.length; i++) {
      if (db.metadata[i].visitorUuid === visitorUuid) {
        rec = db.metadata[i];
        break;
      }
    }

    var rawDevice = payload.device && typeof payload.device === 'object' ? payload.device : {};
    var rawContext = payload.context && typeof payload.context === 'object' ? payload.context : {};
    var rawEvents = Array.isArray(payload.events) ? payload.events : [];

    var safeDevice = {
      userAgent: cleanText(rawDevice.userAgent, 300),
      platform: cleanText(rawDevice.platform, 40),
      screen: cleanText(rawDevice.screen, 24),
      dpr: typeof rawDevice.dpr === 'number' ? rawDevice.dpr : null,
      colorScheme: cleanText(rawDevice.colorScheme, 16),
      reducedMotion: Boolean(rawDevice.reducedMotion),
      touchPoints: typeof rawDevice.touchPoints === 'number' ? rawDevice.touchPoints : 0,
    };

    var safeContext = {
      browserType: cleanText(rawContext.browserType, 32),
      pwaStandalone: Boolean(rawContext.pwaStandalone),
      language: cleanText(rawContext.language, 24),
      timezone: cleanText(rawContext.timezone, 64),
      referrer: cleanText(rawContext.referrer, 120),
      utmSource: cleanText(rawContext.utmSource, 64),
    };

    if (!rec) {
      rec = {
        visitorUuid: visitorUuid,
        userId: authUser ? authUser.id : null,
        consent: {
          accepted: true,
          version: cleanText(consent.version || 'v1', 16),
          timestamp: nowIso,
        },
        device: safeDevice,
        context: safeContext,
        engagement: {
          firstSeen: nowIso,
          lastSeen: nowIso,
          visitCount: 1,
          events: [],
        },
      };
      db.metadata.push(rec);
    } else {
      if (authUser) {
        rec.userId = authUser.id;
      }
      rec.device = safeDevice;
      rec.context = safeContext;
      rec.engagement.lastSeen = nowIso;
      if (payload.incrementVisit) {
        rec.engagement.visitCount = (rec.engagement.visitCount || 0) + 1;
      }
    }

    for (var j = 0; j < Math.min(rawEvents.length, 20); j++) {
      var ev = rawEvents[j];
      if (!ev || typeof ev !== 'object') {
        continue;
      }
      var type = cleanText(ev.type, 48);
      if (type) {
        rec.engagement.events.push({
          type: type,
          at: cleanText(ev.at || nowIso, 40),
        });
      }
    }
    if (rec.engagement.events.length > MAX_META_EVENTS) {
      rec.engagement.events = rec.engagement.events.slice(
        rec.engagement.events.length - MAX_META_EVENTS
      );
    }

    return { synced: true, visitorUuid: visitorUuid };
  });
}

function handleFeedbackSubmit(token, payload) {
  var rating = Number(payload.rating);
  if (!isFinite(rating) || rating < 1 || rating > 5 || Math.floor(rating) !== rating) {
    throw Auth.makeError('INVALID_RATING', 'Please choose a rating between 1 and 5.');
  }

  var bestFeature = cleanText(payload.bestFeature, 80);
  var roast = cleanText(payload.roast, 400);
  var nextAppIdea = cleanText(payload.nextAppIdea, 240);

  return Db.withLock(function (db) {
    var me = Auth.requireSession(db, token);
    var entry = {
      userId: me.id,
      rating: rating,
      bestFeature: bestFeature,
      roast: roast,
      nextAppIdea: nextAppIdea,
      submittedAt: new Date().toISOString(),
    };

    var updated = false;
    for (var i = 0; i < db.feedback.length; i++) {
      if (db.feedback[i].userId === me.id) {
        db.feedback[i] = entry;
        updated = true;
        break;
      }
    }
    if (!updated) {
      db.feedback.push(entry);
    }

    return { saved: true, feedback: entry, state: buildUserState(db, me) };
  });
}

/* =========================== Admin Handlers =========================== */

function buildAdminDashboard(db) {
  var appUrl = PropertiesService.getScriptProperties().getProperty('APP_URL') || '';
  var roster = [];
  var verifiedCount = 0;
  var spunCount = 0;
  var wishlistReadyCount = 0;

  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    var wishCount = Array.isArray(u.wishlist) ? u.wishlist.length : 0;
    if (u.verified) {
      verifiedCount++;
    }
    if (u.hasSpun) {
      spunCount++;
    }
    if (wishCount > 0) {
      wishlistReadyCount++;
    }

    var nudgeMsg =
      db.config.phase === 'SPIN_LIVE' && !u.hasSpun
        ? 'Hey ' +
          u.name +
          '! The Secret Santa wheel at Eshwara Nilayam is LIVE. Spin yours now' +
          (appUrl ? ': ' + appUrl : '!')
        : 'Hey ' +
          u.name +
          '! Quick nudge for SANTA at ESHWARA Nilayam — finish your signup & wishlist' +
          (appUrl ? ': ' + appUrl : '!');

    roster.push({
      id: u.id,
      elfNumber: formatElfNumber(i),
      name: u.name,
      phone: u.phone,
      email: u.email,
      verified: Boolean(u.verified),
      hasPin: Boolean(u.pinHash),
      hasSpun: Boolean(u.hasSpun),
      wishlistCount: wishCount,
      vibeTag: u.vibeTag || '',
      giftStatus: u.giftStatus || 'STALKING',
      registeredAt: u.registeredAt,
      waNudgeUrl: u.phone
        ? 'https://wa.me/' + encodeURIComponent(u.phone) + '?text=' + encodeURIComponent(nudgeMsg)
        : '',
    });
  }

  var blastMessage =
    db.config.phase === 'SPIN_LIVE'
      ? 'HO HO HO! The SANTA at ESHWARA Nilayam wheel is LIVE! Open in Safari & spin to meet your target (budget Rs. ' +
        db.config.maxBudget +
        ')' +
        (appUrl ? ' -> ' + appUrl : '')
      : 'SANTA at ESHWARA Nilayam registrations are open! Lock in your wishlist (budget Rs. ' +
        db.config.maxBudget +
        ') before the Dec 22 wheel drop' +
        (appUrl ? ' -> ' + appUrl : '');

  return {
    config: {
      eventName: db.config.eventName,
      phase: db.config.phase,
      spinUnlockIso: db.config.spinUnlockIso,
      enforceUnlockTime: db.config.enforceUnlockTime !== false,
      maxBudget: db.config.maxBudget,
      exclusions: db.config.exclusions,
      shuffledAt: db.config.shuffledAt,
      closedAt: db.config.closedAt,
      launchEmailsSentCount: db.config.launchEmailsSentTo.length,
    },
    stats: {
      totalUsers: db.users.length,
      verifiedCount: verifiedCount,
      wishlistReadyCount: wishlistReadyCount,
      spunCount: spunCount,
      pingCount: db.elfPings.length,
      feedbackCount: db.feedback.length,
      dailyEmailQuotaLeft: MailApp.getRemainingDailyQuota(),
    },
    roster: roster,
    feedback: db.feedback,
    waGroupBlastText: blastMessage,
  };
}

function handleAdminGetDashboard(token) {
  Auth.requireAdmin(token);
  var db = Db.read();
  return buildAdminDashboard(db);
}

function handleAdminSetExclusions(token, payload) {
  Auth.requireAdmin(token);
  var mode = String(payload.mode || 'add').trim().toLowerCase();

  return Db.withLock(function (db) {
    if (db.config.phase === 'ENDED') {
      throw Auth.makeError('EVENT_ENDED', 'Event is already archived.');
    }
    var anySpun = db.users.some(function (u) {
      return Boolean(u.hasSpun);
    });
    if (anySpun) {
      throw Auth.makeError('ALREADY_SPUN', 'Cannot edit exclusions after someone has already spun.');
    }

    if (mode === 'add') {
      var a = cleanText(payload.a, 32);
      var b = cleanText(payload.b, 32);
      var bidirectional = payload.bidirectional !== false;
      if (!a || !b || a === b) {
        throw Auth.makeError('INVALID_EXCLUSION', 'Select two distinct participants.');
      }
      if (!findUserById(db, a) || !findUserById(db, b)) {
        throw Auth.makeError('USER_NOT_FOUND', 'One or both participants do not exist.');
      }
      var exists = db.config.exclusions.some(function (ex) {
        var existingBi = ex.bidirectional !== false;
        if (ex.a === a && ex.b === b && existingBi === bidirectional) {
          return true;
        }
        if (bidirectional && existingBi && ex.a === b && ex.b === a) {
          return true;
        }
        return false;
      });
      if (!exists) {
        db.config.exclusions.push({ a: a, b: b, bidirectional: bidirectional });
      }
    } else if (mode === 'remove') {
      var ra = cleanText(payload.a, 32);
      var rb = cleanText(payload.b, 32);
      db.config.exclusions = db.config.exclusions.filter(function (ex) {
        var exact = ex.a === ra && ex.b === rb;
        var reverseBi = ex.bidirectional !== false && ex.a === rb && ex.b === ra;
        return !exact && !reverseBi;
      });
    } else {
      throw Auth.makeError('INVALID_MODE', 'Exclusion mode must be add or remove.');
    }

    return buildAdminDashboard(db);
  });
}

function handleAdminAddPlaceholder(token, payload) {
  Auth.requireAdmin(token);
  var name = cleanText(payload.name, 60);
  var phone = Auth.normalizePhone(payload.phone);
  var email = Auth.normalizeEmail(payload.email);

  if (!name) {
    throw Auth.makeError('INVALID_NAME', 'Enter the placeholder Elf name.');
  }
  if (!Auth.isValidPhone(phone)) {
    throw Auth.makeError('INVALID_PHONE', 'Enter a valid 10-digit mobile number.');
  }
  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid email address.');
  }

  return Db.withLock(function (db) {
    if (db.config.phase !== 'REGISTRATION') {
      throw Auth.makeError(
        'REGISTRATION_CLOSED',
        'Add placeholders before running Lock & Shuffle.'
      );
    }
    if (findUserByEmail(db, email) || findUserByPhone(db, phone)) {
      throw Auth.makeError('ACCOUNT_CONFLICT', 'A participant with that email or phone already exists.');
    }

    db.users.push({
      id: generateNextUserId(db),
      name: name,
      phone: phone,
      email: email,
      verified: false,
      pinHash: null,
      sessionTokenHash: null,
      vibeTag: 'Fashionably Late Elf',
      wishlist: [],
      ick: '',
      assignedToId: null,
      hasSpun: false,
      giftStatus: 'STALKING',
      registeredAt: new Date().toISOString(),
    });

    return buildAdminDashboard(db);
  });
}

function handleAdminLockAndShuffle(token) {
  Auth.requireAdmin(token);
  return Db.withLock(function (db) {
    if (db.config.phase === 'ENDED') {
      throw Auth.makeError('EVENT_ENDED', 'Event is already closed and archived.');
    }
    var anySpun = db.users.some(function (u) {
      return Boolean(u.hasSpun);
    });
    if (anySpun) {
      throw Auth.makeError(
        'ALREADY_SPUN',
        'Cannot reshuffle — at least one Elf has already spun the wheel!'
      );
    }

    var solved = Derangement.solve(db.users, db.config.exclusions);
    if (!solved.ok) {
      var err = Auth.makeError(solved.code || 'UNSOLVABLE_CONSTRAINTS', solved.error);
      err.details = { constrainedUsers: solved.constrainedUsers || [] };
      throw err;
    }

    for (var i = 0; i < db.users.length; i++) {
      var user = db.users[i];
      user.assignedToId = solved.assignment[user.id];
      user.hasSpun = false;
      user.giftStatus = 'STALKING';
    }

    db.config.phase = 'SPIN_LIVE';
    db.config.shuffledAt = new Date().toISOString();

    Db.logInfo('admin.lock_and_shuffle', {
      participants: db.users.length,
      strategy: solved.strategy,
    });

    var dashboard = buildAdminDashboard(db);
    dashboard.shuffleStrategy = solved.strategy;
    return dashboard;
  });
}

function handleAdminUpdateConfig(token, payload) {
  Auth.requireAdmin(token);
  return Db.withLock(function (db) {
    if (typeof payload.enforceUnlockTime === 'boolean') {
      db.config.enforceUnlockTime = payload.enforceUnlockTime;
    }
    if (typeof payload.spinUnlockIso === 'string' && !isNaN(Date.parse(payload.spinUnlockIso))) {
      db.config.spinUnlockIso = payload.spinUnlockIso.trim();
    }
    if (typeof payload.maxBudget === 'number' && payload.maxBudget >= 100 && payload.maxBudget <= 50000) {
      db.config.maxBudget = Math.round(payload.maxBudget);
    }
    return buildAdminDashboard(db);
  });
}

function handleAdminCloseEvent(token) {
  Auth.requireAdmin(token);
  return Db.withLock(function (db) {
    if (db.config.phase === 'REGISTRATION') {
      throw Auth.makeError('INVALID_TRANSITION', 'Run Lock & Shuffle before closing the event.');
    }
    db.config.phase = 'ENDED';
    db.config.closedAt = new Date().toISOString();
    Db.logInfo('admin.event_closed', { totalUsers: db.users.length });
    return buildAdminDashboard(db);
  });
}

function handleAdminExportJson(token) {
  Auth.requireAdmin(token);
  var db = Db.read();
  return {
    exportedAt: new Date().toISOString(),
    database: db,
  };
}
