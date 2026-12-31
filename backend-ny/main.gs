/**
 * Headless JSON REST API router for New Year Party App (Stage 1).
 * Accepts POST with `Content-Type: text/plain;charset=utf-8` body `{ action, token, payload }`.
 */

var MAX_DEFAULT_BODY_BYTES = 65536;
var MAX_PHOTO_BODY_BYTES = 1600000; // ~1.6 MB JSON for resized JPEG + thumb
var ALLOWED_PHOTO_MIMES = { 'image/jpeg': true, 'image/jpg': true, 'image/webp': true, 'image/png': true };
var VALID_ACTS = [1, 2, 3];

function jsonResponse(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(
    ContentService.MimeType.JSON
  );
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'newyear-party-api',
    status: 'healthy',
    at: new Date().toISOString(),
  });
}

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
        : String(err && err.message ? err.message : 'Request failed.');

    if (code === 'INTERNAL_ERROR' || code === 'STORAGE_ERROR' || code === 'STORAGE_CORRUPT') {
      Db.logError('ny_api.error', { action: action, code: code, message: String(err) });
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

function parseRequestBody(e) {
  if (!e || !e.postData || typeof e.postData.contents !== 'string') {
    throw Auth.makeError('BAD_REQUEST', 'Empty request body.');
  }
  var raw = e.postData.contents;
  if (raw.length > MAX_PHOTO_BODY_BYTES) {
    throw Auth.makeError('PAYLOAD_TOO_LARGE', 'Request payload exceeds maximum allowed size.');
  }
  var parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (parseErr) {
    throw Auth.makeError('BAD_REQUEST', 'Malformed JSON body.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw Auth.makeError('BAD_REQUEST', 'Request body must be a JSON object.');
  }
  if (
    String(parsed.action || '') !== 'photo.upload' &&
    String(parsed.action || '') !== 'photo.uploadThumb' &&
    raw.length > MAX_DEFAULT_BODY_BYTES
  ) {
    throw Auth.makeError('PAYLOAD_TOO_LARGE', 'Request payload exceeds allowed size.');
  }
  return parsed;
}

function dispatchAction(action, token, payload) {
  switch (action) {
    // Public / Guest Auth
    case 'meta.time':
      return handleMetaTime();
    case 'auth.checkAvailability':
      return handleCheckAvailability(payload);
    case 'auth.registerStart':
      return handleRegisterStart(payload);
    case 'auth.login':
      return handleGuestLogin(payload);
    case 'auth.sendVerificationOtp':
      return handleSendVerificationOtp(token);
    case 'auth.verifyEmailOtp':
      return handleVerifyEmailOtp(token, payload);
    case 'auth.updatePendingEmail':
      return handleUpdatePendingEmail(token, payload);
    case 'auth.requestPinReset':
      return handleRequestPinReset(payload);
    case 'auth.confirmPinReset':
      return handleConfirmPinReset(payload);
    case 'auth.logout':
      return handleGuestLogout(token);

    // Guest (role: 'guest')
    case 'user.getState':
      return handleGetState(token);
    case 'photo.upload':
      return handlePhotoUpload(token, payload);
    case 'photo.uploadThumb':
      return handlePhotoUploadThumb(token, payload);
    case 'photo.get':
      return handleGetOwnPhoto(token, payload);
    case 'rsvp.startOrResume':
      return handleRsvpStartOrResume(token);
    case 'rsvp.answerYes':
      return handleRsvpAnswerYes(token, payload);
    case 'rsvp.answerNo':
      return handleRsvpAnswerNo(token, payload);
    case 'rsvp.retryAct':
      return handleRsvpRetryAct(token, payload);
    case 'rsvp.changeAnswer':
      return handleRsvpChangeAnswer(token);

    // Part 2: Road to the Party game (role: 'guest')
    case 'game.getState':
      return handleGameGetState(token);
    case 'game.savePreferences':
      return handleGameSavePreferences(token, payload);
    case 'game.startRun':
      return handleGameStartRun(token, payload);
    case 'game.finishRun':
      return handleGameFinishRun(token, payload);
    case 'game.abandonRun':
      return handleGameAbandonRun(token, payload);
    case 'game.getLeaderboard':
      return handleGameGetLeaderboard(token);
    case 'game.getLeaderboardPhotos':
      return handleGameGetLeaderboardPhotos(token, payload);
    case 'game.getAnnouncements':
      return handleGameGetAnnouncements(token);

    // Drinks Check (role: 'guest')
    case 'drinks.getState':
      return handleDrinksGetState(token);
    case 'drinks.save':
      return handleDrinksSave(token, payload);

    // Part 3: Guest Music Requests & Live Party Actions (role: 'guest')
    case 'music.getRequests':
      return handleMusicGetRequests(token);
    case 'music.submitRequest':
      return handleMusicSubmitRequest(token, payload);
    case 'party.verifyCode':
      return handlePartyVerifyCode(token, payload);
    case 'party.requestDrink':
      return handlePartyRequestDrink(token, payload);

    // Admin Auth
    case 'admin.login':
      return handleAdminLogin(payload);
    case 'admin.logout':
      return handleAdminLogout(token);

    // Admin (role: 'admin')
    case 'admin.getDashboard':
      return handleAdminGetDashboard(token);
    case 'admin.getGameOverview':
      return handleAdminGetGameOverview(token);
    case 'admin.updateGameConfig':
      return handleAdminUpdateGameConfig(token, payload);
    case 'admin.resetGuestTries':
      return handleAdminResetGuestTries(token, payload);
    case 'admin.exportAllergies':
      return handleAdminExportAllergies(token, payload);
    case 'admin.createAnnouncement':
      return handleAdminCreateAnnouncement(token, payload);
    case 'admin.updateAnnouncement':
      return handleAdminUpdateAnnouncement(token, payload);
    case 'admin.deleteAnnouncement':
      return handleAdminDeleteAnnouncement(token, payload);
    case 'admin.getProjectorLeaderboard':
      return handleAdminGetProjectorLeaderboard(token);
    case 'admin.getPartyState':
      return handleAdminGetPartyState(token);
    case 'admin.getProjectorSnapshot':
      return handleAdminGetProjectorSnapshot(token, payload);
    case 'admin.updatePartyGame':
      return handleAdminUpdatePartyGame(token, payload);
    case 'admin.loadPlannerLineup':
      return handleAdminLoadPlannerLineup(token);
    case 'admin.saveGameResult':
      return handleAdminSaveGameResult(token, payload);
    case 'admin.updateProjectorState':
      return handleAdminUpdateProjectorState(token, payload);
    case 'admin.updateMusicRequest':
      return handleAdminUpdateMusicRequest(token, payload);
    case 'admin.regeneratePartyCode':
      return handleAdminRegeneratePartyCode(token);
    case 'admin.updateDrinkRequest':
      return handleAdminUpdateDrinkRequest(token, payload);
    case 'admin.resetPartyNight':
      return handleAdminResetPartyNight(token, payload);
    case 'admin.exportPartyResults':
      return handleAdminExportPartyResults(token, payload);
    case 'admin.getDrinksOverview':
      return handleAdminGetDrinksOverview(token);
    case 'admin.updateDrinksConfig':
      return handleAdminUpdateDrinksConfig(token, payload);
    case 'admin.sendDrinksReminder':
      return handleAdminSendDrinksReminder(token, payload);
    case 'admin.exportDrinks':
      return handleAdminExportDrinks(token, payload);
    case 'admin.getGuests':
      return handleAdminGetGuests(token, payload);
    case 'admin.getGuestPhoto':
      return handleAdminGetGuestPhoto(token, payload);
    case 'admin.checkStorage':
      return handleAdminCheckStorage(token);
    case 'admin.getProjectorStats':
      return handleAdminGetProjectorStats(token);
    case 'admin.exportGuests':
      return handleAdminExportGuests(token, payload);
    case 'admin.previewEmail':
      return handleAdminPreviewEmail(token, payload);
    case 'admin.testSendEmail':
      return handleAdminTestSendEmail(token, payload);
    case 'admin.testNoEmail':
      return handleAdminTestNoEmail(token, payload);
    case 'admin.createCampaign':
      return handleAdminCreateCampaign(token, payload);
    case 'admin.getEmailLogs':
      return handleAdminGetEmailLogs(token, payload);
    case 'admin.retryEmail':
      return handleAdminRetryEmail(token, payload);
    case 'admin.processQueueNow':
      return handleAdminProcessQueueNow(token);
    case 'admin.updateConfig':
      return handleAdminUpdateConfig(token, payload);

    default:
      throw Auth.makeError('UNKNOWN_ACTION', 'Unsupported action: ' + action);
  }
}

/* ==================== Helpers ==================== */

function cleanText(value, maxLen) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function defaultRsvpState() {
  return {
    status: 'not_started',
    currentAct: 1,
    maxActReached: 1,
    declinedAtAct: null,
    confirmedAt: null,
    cycle: 1,
    updatedAt: new Date().toISOString(),
    acts: {
      1: { yesAt: null, noCount: 0, noEmailSentAt: null, apologyCount: 0 },
      2: { yesAt: null, noCount: 0, noEmailSentAt: null, apologyCount: 0 },
      3: { yesAt: null, noCount: 0, noEmailSentAt: null, apologyCount: 0 },
    },
    history: [],
  };
}

function ensureRsvpState(user) {
  if (!user.rsvp || typeof user.rsvp !== 'object') {
    user.rsvp = defaultRsvpState();
  }
  if (!user.rsvp.acts || typeof user.rsvp.acts !== 'object') {
    user.rsvp.acts = defaultRsvpState().acts;
  }
  for (var i = 0; i < VALID_ACTS.length; i++) {
    var k = String(VALID_ACTS[i]);
    if (!user.rsvp.acts[k]) {
      user.rsvp.acts[k] = { yesAt: null, noCount: 0, noEmailSentAt: null, apologyCount: 0 };
    }
  }
  if (!Array.isArray(user.rsvp.history)) {
    user.rsvp.history = [];
  }
  if (typeof user.rsvp.cycle !== 'number' || user.rsvp.cycle < 1) {
    user.rsvp.cycle = 1;
  }
  return user.rsvp;
}

function pushRsvpHistory(rsvp, act, action) {
  rsvp.history.push({ at: new Date().toISOString(), act: act, action: action });
  if (rsvp.history.length > 60) {
    rsvp.history = rsvp.history.slice(rsvp.history.length - 60);
  }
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

function findUserByUsername(db, username) {
  for (var i = 0; i < db.users.length; i++) {
    if (Auth.normalizeUsername(db.users[i].username) === username) {
      return db.users[i];
    }
  }
  return null;
}

function findUserByIdentifier(db, identifier) {
  var raw = String(identifier || '').trim();
  if (!raw) {
    return null;
  }
  if (raw.indexOf('@') >= 0) {
    return findUserByEmail(db, Auth.normalizeEmail(raw));
  }
  var phone = Auth.normalizePhone(raw);
  if (Auth.isValidPhone(phone)) {
    return findUserByPhone(db, phone);
  }
  return null;
}

function findUserById(db, id) {
  for (var i = 0; i < db.users.length; i++) {
    if (db.users[i].id === id) {
      return db.users[i];
    }
  }
  return null;
}

function generateNextUserId(db) {
  var maxId = 0;
  for (var i = 0; i < db.users.length; i++) {
    var m = /^ny_u_(\d+)$/.exec(String(db.users[i].id || ''));
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxId) {
        maxId = n;
      }
    }
  }
  var next = maxId + 1;
  var padded = next < 10 ? '00' + next : next < 100 ? '0' + next : String(next);
  return 'ny_u_' + padded;
}

function buildGuestState(db, user) {
  var appCfg = Db.getAppConfig(db);
  var rsvp = ensureRsvpState(user);
  return {
    config: {
      appName: appCfg.appName,
      eventDateIso: appCfg.eventDateIso,
      countdownTargetIso: appCfg.countdownTargetIso || '2027-01-01T00:00:00+05:30',
      timezone: appCfg.timezone,
      phase: appCfg.phase,
      features: appCfg.features,
      serverNowIso: new Date().toISOString(),
    },
    me: {
      id: user.id,
      role: 'guest',
      username: user.username,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      phone: user.phone,
      registrationStatus: user.registrationStatus || 'pending_photo',
      hasPhoto: Boolean(user.photo && user.photo.fileId),
      hasSeparateThumb: Boolean(
        user.photo && user.photo.thumbFileId && user.photo.thumbFileId !== user.photo.fileId
      ),
      photoSizeBytes: user.photo ? user.photo.sizeBytes || null : null,
      photoUpdatedAt: user.photo ? user.photo.updatedAt : null,
      createdAt: user.createdAt,
    },
    rsvp: {
      status: rsvp.status,
      currentAct: rsvp.currentAct,
      maxActReached: rsvp.maxActReached,
      declinedAtAct: rsvp.declinedAtAct,
      confirmedAt: rsvp.confirmedAt,
      updatedAt: rsvp.updatedAt,
      acts: rsvp.acts,
    },
    drinks: {
      enabled:
        typeof Drinks !== 'undefined' && db.drinksConfig
          ? db.drinksConfig.enabled !== false
          : true,
      hasResponse: Boolean(db.drinksResponses && db.drinksResponses[user.id]),
      updatedAt:
        db.drinksResponses && db.drinksResponses[user.id]
          ? db.drinksResponses[user.id].updatedAt
          : null,
    },
  };
}

function parseDataUrl(dataUrl) {
  var raw = String(dataUrl || '').trim();
  var match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(raw);
  if (!match) {
    throw Auth.makeError('INVALID_PHOTO', 'Photo must be a valid base64 image data URL.');
  }
  var mime = match[1].toLowerCase();
  if (!ALLOWED_PHOTO_MIMES[mime]) {
    throw Auth.makeError('INVALID_PHOTO', 'Unsupported image format. Use JPEG, PNG, or WebP.');
  }
  var bytes = Utilities.base64Decode(match[2]);
  if (!bytes || bytes.length < 100) {
    throw Auth.makeError('INVALID_PHOTO', 'Uploaded photo is empty or corrupted.');
  }
  if (bytes.length > 1024 * 1024) {
    throw Auth.makeError('PHOTO_TOO_LARGE', 'Compressed photo must be under 1 MB.');
  }
  return {
    mimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
    bytes: bytes,
  };
}

function safeBestEffortSendEmail(emailId) {
  if (!emailId) {
    return { status: 'skipped', error: null };
  }
  try {
    var result = Mailer.processQueue({ onlyEmailId: emailId, maxBatch: 1, force: true });
    var entryStatus = result && result.statuses && result.statuses[emailId];
    if (entryStatus) {
      return entryStatus;
    }
    return { status: result.sent > 0 ? 'sent' : result.failed > 0 ? 'failed' : 'pending', error: null };
  } catch (mailErr) {
    Db.logError('ny_api.immediate_email_failed', { emailId: emailId, message: String(mailErr) });
    return { status: 'failed', error: String(mailErr && mailErr.message ? mailErr.message : mailErr).slice(0, 180) };
  }
}

/* ==================== Time & Email OTP Helpers ==================== */

var VERIFY_OTP_TTL_MS = 10 * 60 * 1000;
var VERIFY_OTP_COOLDOWN_MS = 60 * 1000;
var VERIFY_OTP_MAX_ATTEMPTS = 5;

function handleMetaTime() {
  return Db.getCachedMetaTime();
}

function generateSixDigitOtp() {
  var entropy = Utilities.getUuid() + ':' + Date.now() + ':' + Utilities.getUuid();
  var num = parseInt(Auth.sha256Hex(entropy).slice(0, 8), 16) % 900000;
  return String(100000 + num);
}

function hashVerifyOtp(email, otp) {
  return Auth.sha256Hex('ny_verify_otp_v1:' + Auth.normalizeEmail(email) + ':' + String(otp).trim());
}

/**
 * Issues and stores a hashed 6-digit verification OTP on `user.emailOtp` (survives cache eviction)
 * and sends the `email_verify` template outside the DB lock.
 */
function issueAndSendVerificationOtp(userId, opts) {
  var ignoreCooldown = Boolean(opts && opts.ignoreCooldown);
  var prepared = Db.withLock(function (db) {
    var user = findUserById(db, userId);
    if (!user) {
      return { error: Auth.makeError('NOT_FOUND', 'Account not found.') };
    }
    if (user.emailVerified) {
      return { alreadyVerified: true };
    }
    var nowMs = Date.now();
    var existing = user.emailOtp || {};
    if (!ignoreCooldown && existing.lastSentAtMs && nowMs - existing.lastSentAtMs < VERIFY_OTP_COOLDOWN_MS) {
      var waitSec = Math.max(1, Math.ceil((VERIFY_OTP_COOLDOWN_MS - (nowMs - existing.lastSentAtMs)) / 1000));
      return {
        error: Auth.makeError('RATE_LIMITED', 'Please wait ' + waitSec + 's before requesting another code.', {
          retryAfterSeconds: waitSec,
        }),
      };
    }

    var otp = generateSixDigitOtp();
    user.emailOtp = {
      email: Auth.normalizeEmail(user.email),
      hash: hashVerifyOtp(user.email, otp),
      expiresAtMs: nowMs + VERIFY_OTP_TTL_MS,
      attempts: 0,
      lastSentAtMs: nowMs,
    };
    user.updatedAt = new Date(nowMs).toISOString();

    var queued = Mailer.enqueueEmail(db, {
      dedupeKey: 'email_verify:' + user.id + ':' + nowMs,
      userId: user.id,
      toEmail: user.email,
      template: 'email_verify',
      params: { username: user.username, otp: otp },
    });

    return {
      alreadyVerified: false,
      emailId: queued.email ? queued.email.id : null,
      email: user.email,
    };
  });

  if (prepared.error) {
    throw prepared.error;
  }
  if (prepared.alreadyVerified) {
    return { alreadyVerified: true, sent: false };
  }
  var sendResult = safeBestEffortSendEmail(prepared.emailId);
  return {
    sent: sendResult.status === 'sent',
    emailStatus: sendResult.status,
    emailError: sendResult.error || null,
    email: prepared.email,
    cooldownSeconds: 60,
    expiresInSeconds: 600,
  };
}

function handleSendVerificationOtp(token) {
  var db = Db.read();
  var user = Auth.requireGuestSession(db, token);
  return issueAndSendVerificationOtp(user.id, { ignoreCooldown: false });
}

function handleVerifyEmailOtp(token, payload) {
  var otp = String(payload.otp || '').trim();
  if (!/^\d{6}$/.test(otp)) {
    throw Auth.makeError('INVALID_OTP', 'Enter the 6-digit code from your email.');
  }

  var outcome = Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    if (user.emailVerified) {
      return { data: { verified: true, state: buildGuestState(db, user) } };
    }
    var rec = user.emailOtp;
    var nowMs = Date.now();
    if (!rec || !rec.hash || !rec.expiresAtMs || nowMs > rec.expiresAtMs) {
      return {
        error: Auth.makeError('OTP_EXPIRED', 'Code expired. Tap Resend to get a fresh code.'),
      };
    }
    if (rec.email && Auth.normalizeEmail(rec.email) !== Auth.normalizeEmail(user.email)) {
      return {
        error: Auth.makeError('OTP_EXPIRED', 'Your email changed. Tap Resend to get a fresh code.'),
      };
    }
    if ((rec.attempts || 0) >= VERIFY_OTP_MAX_ATTEMPTS) {
      return {
        error: Auth.makeError('OTP_LOCKED', 'Too many wrong tries. Tap Resend for a new code.'),
      };
    }

    var candidateHash = hashVerifyOtp(user.email, otp);
    if (!Auth.timingSafeEqual(rec.hash, candidateHash)) {
      rec.attempts = (rec.attempts || 0) + 1;
      var remaining = Math.max(0, VERIFY_OTP_MAX_ATTEMPTS - rec.attempts);
      if (remaining === 0) {
        user.emailOtp = null;
        return {
          error: Auth.makeError('OTP_LOCKED', 'Too many wrong tries. Tap Resend for a new code.'),
        };
      }
      return {
        error: Auth.makeError(
          'INVALID_OTP',
          'Wrong code. ' + remaining + (remaining === 1 ? ' try' : ' tries') + ' left.'
        ),
      };
    }

    user.emailVerified = true;
    user.emailOtp = null;
    if (user.registrationStatus === 'pending_email_otp') {
      user.registrationStatus = user.photo && user.photo.fileId ? 'complete' : 'pending_photo';
    }
    user.updatedAt = new Date(nowMs).toISOString();
    return {
      data: {
        verified: true,
        state: buildGuestState(db, user),
      },
    };
  });

  if (outcome.error) {
    throw outcome.error;
  }
  return outcome.data;
}

/**
 * Lets an unverified user correct a mistyped email address and sends a fresh OTP.
 */
function handleUpdatePendingEmail(token, payload) {
  var nextEmail = Auth.normalizeEmail(payload.email);
  if (!Auth.isValidEmail(nextEmail)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid email address.');
  }

  var updated = Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    if (user.emailVerified) {
      return { error: Auth.makeError('ALREADY_VERIFIED', 'Your email is already verified.') };
    }
    var existing = findUserByEmail(db, nextEmail);
    if (existing && existing.id !== user.id) {
      return { error: Auth.makeError('FIELD_TAKEN', 'That email is already used by another account.') };
    }
    user.email = nextEmail;
    user.emailOtp = null;
    user.updatedAt = new Date().toISOString();
    return { userId: user.id, state: buildGuestState(db, user) };
  });

  if (updated.error) {
    throw updated.error;
  }
  var otpRes = issueAndSendVerificationOtp(updated.userId, { ignoreCooldown: true });
  return {
    state: updated.state,
    otpSent: otpRes.sent,
    emailStatus: otpRes.emailStatus,
  };
}

/* ==================== Auth Handlers ==================== */

function handleCheckAvailability(payload) {
  var db = Db.read();
  var result = {};
  if (payload.email !== undefined) {
    var email = Auth.normalizeEmail(payload.email);
    result.email = {
      valid: Auth.isValidEmail(email),
      available: Auth.isValidEmail(email) ? !findUserByEmail(db, email) : false,
    };
  }
  if (payload.phone !== undefined) {
    var phone = Auth.normalizePhone(payload.phone);
    result.phone = {
      valid: Auth.isValidPhone(phone),
      available: Auth.isValidPhone(phone) ? !findUserByPhone(db, phone) : false,
    };
  }
  if (payload.username !== undefined) {
    var username = Auth.normalizeUsername(payload.username);
    result.username = {
      valid: Auth.isValidUsername(username),
      available: Auth.isValidUsername(username) ? !findUserByUsername(db, username) : false,
    };
  }
  return result;
}

/**
 * Step 1 of resumable registration.
 * Never duplicates: if a `pending_photo` draft already matches email/phone/username AND PIN,
 * we seamlessly resume that draft and return a fresh session token.
 */
function handleRegisterStart(payload) {
  var username = Auth.normalizeUsername(payload.username);
  var email = Auth.normalizeEmail(payload.email);
  var phone = Auth.normalizePhone(payload.phone);
  var pin = String(payload.pin || '').trim();
  var deviceHint = cleanText(payload.deviceHint || '', 60);

  if (!Auth.isValidUsername(username)) {
    throw Auth.makeError(
      'INVALID_USERNAME',
      'Username must be 3–32 characters using lowercase letters, numbers, dots, underscores, or hyphens.'
    );
  }
  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Please enter a valid email address.');
  }
  if (!Auth.isValidPhone(phone)) {
    throw Auth.makeError('INVALID_PHONE', 'Please enter a valid mobile number (10+ digits).');
  }
  if (!Auth.isValidPin(pin)) {
    throw Auth.makeError('INVALID_PIN', 'PIN must be 4 to 6 digits.');
  }

  var regOutcome = Db.withLock(function (db) {
    var byEmail = findUserByEmail(db, email);
    var byPhone = findUserByPhone(db, phone);
    var byUsername = findUserByUsername(db, username);

    // Check if retrying exact same pending draft with correct PIN (resumable!)
    if (
      byEmail &&
      byPhone &&
      byUsername &&
      byEmail.id === byPhone.id &&
      byEmail.id === byUsername.id &&
      (byEmail.registrationStatus === 'pending_photo' ||
        byEmail.registrationStatus === 'pending_email_otp')
    ) {
      if (Auth.verifyPin(byEmail, pin)) {
        var resumedToken = Auth.issueUserSession(byEmail, deviceHint);
        byEmail.updatedAt = new Date().toISOString();
        return {
          userId: byEmail.id,
          needsOtp: !byEmail.emailVerified,
          token: resumedToken,
          resumed: true,
          state: buildGuestState(db, byEmail),
        };
      }
      throw Auth.makeError(
        'ACCOUNT_PENDING',
        'A signup with these details is already in progress. Sign in with your PIN or reset it.'
      );
    }

    var conflicts = {};
    if (byEmail) {
      conflicts.email = 'This email is already registered.';
    }
    if (byPhone) {
      conflicts.phone = 'This phone number is already registered.';
    }
    if (byUsername) {
      conflicts.username = 'This username is already taken.';
    }
    if (Object.keys(conflicts).length > 0) {
      throw Auth.makeError(
        'FIELD_TAKEN',
        conflicts.username || conflicts.email || conflicts.phone || 'Details already registered.',
        { fields: conflicts }
      );
    }

    var salt = Auth.generateSalt();
    var nowIso = new Date().toISOString();
    var user = {
      id: generateNextUserId(db),
      role: 'guest',
      username: username,
      email: email,
      emailVerified: false,
      emailOtp: null,
      phone: phone,
      pinSalt: salt,
      pinHash: Auth.hashPin(salt, pin, Auth.PIN_HASH_ITERATIONS),
      pinIterations: Auth.PIN_HASH_ITERATIONS,
      registrationStatus: 'pending_email_otp',
      photo: null,
      auth: {
        failedAttempts: 0,
        lockedUntilIso: null,
        lockoutCount: 0,
        sessions: [],
      },
      rsvp: defaultRsvpState(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    var token = Auth.issueUserSession(user, deviceHint);
    db.users.push(user);
    Db.logInfo('auth.register_started', { userId: user.id });

    return {
      userId: user.id,
      needsOtp: true,
      token: token,
      resumed: false,
      state: buildGuestState(db, user),
    };
  });

  var otpInfo = null;
  if (regOutcome.needsOtp) {
    try {
      otpInfo = issueAndSendVerificationOtp(regOutcome.userId, { ignoreCooldown: false });
    } catch (otpErr) {
      otpInfo = { sent: false, emailStatus: 'rate_limited', error: String(otpErr.message || otpErr) };
    }
  }

  return {
    token: regOutcome.token,
    resumed: regOutcome.resumed,
    requiresEmailVerification: regOutcome.needsOtp,
    otpInfo: otpInfo,
    state: regOutcome.state,
  };
}

function handleGuestLogin(payload) {
  var identifier = String(payload.identifier || payload.email || payload.phone || '').trim();
  var pin = String(payload.pin || '').trim();
  var deviceHint = cleanText(payload.deviceHint || '', 60);

  if (!identifier || !Auth.isValidPin(pin)) {
    throw Auth.makeError('INVALID_CREDENTIALS', 'Enter your phone or email and your 4–6 digit PIN.');
  }

  var normalizedKey = identifier.indexOf('@') >= 0
    ? Auth.normalizeEmail(identifier)
    : Auth.normalizePhone(identifier);

  Auth.checkIdentifierThrottle(normalizedKey);

  var outcome = Db.withLock(function (db) {
    var user = findUserByIdentifier(db, identifier);
    var nowMs = Date.now();

    if (!user) {
      Auth.recordIdentifierFailure(normalizedKey);
      return { error: Auth.makeError('INVALID_CREDENTIALS', 'Invalid phone/email or PIN.') };
    }

    var lockInfo = Auth.isUserLocked(user, nowMs);
    if (lockInfo.locked) {
      var mins = Math.ceil(lockInfo.retryAfterSeconds / 60);
      return {
        error: Auth.makeError(
          'ACCOUNT_LOCKED',
          'Account temporarily locked after repeated wrong attempts. Try again in ' +
            mins +
            (mins === 1 ? ' minute' : ' minutes') +
            ' or reset your PIN by email.',
          { retryAfterSeconds: lockInfo.retryAfterSeconds }
        ),
      };
    }

    if (!Auth.verifyPin(user, pin)) {
      var fail = Auth.recordFailedLogin(user, nowMs);
      Auth.recordIdentifierFailure(normalizedKey);
      if (fail.locked) {
        var lockMins = Math.ceil(fail.retryAfterSeconds / 60);
        return {
          error: Auth.makeError(
            'ACCOUNT_LOCKED',
            'Too many wrong PIN attempts. Account locked for ' + lockMins + ' minutes.',
            { retryAfterSeconds: fail.retryAfterSeconds }
          ),
        };
      }
      return {
        error: Auth.makeError(
          'INVALID_CREDENTIALS',
          'Invalid phone/email or PIN. ' +
            fail.attemptsRemaining +
            (fail.attemptsRemaining === 1 ? ' attempt' : ' attempts') +
            ' left.',
          { attemptsRemaining: fail.attemptsRemaining }
        ),
      };
    }

    Auth.clearFailedLogin(user);
    Auth.clearIdentifierThrottle(normalizedKey);
    var token = Auth.issueUserSession(user, deviceHint);
    user.updatedAt = new Date().toISOString();

    return {
      data: {
        userId: user.id,
        requiresEmailVerification: !user.emailVerified,
        token: token,
        state: buildGuestState(db, user),
      },
    };
  });

  if (outcome.error) {
    throw outcome.error;
  }
  var otpInfo = null;
  if (outcome.data.requiresEmailVerification) {
    try {
      otpInfo = issueAndSendVerificationOtp(outcome.data.userId, { ignoreCooldown: false });
    } catch (otpErr) {
      otpInfo = { sent: false, emailStatus: 'rate_limited', error: String(otpErr.message || otpErr) };
    }
  }
  return {
    token: outcome.data.token,
    requiresEmailVerification: outcome.data.requiresEmailVerification,
    otpInfo: otpInfo,
    state: outcome.data.state,
  };
}

function handleRequestPinReset(payload) {
  var email = Auth.normalizeEmail(payload.email);
  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid email address.');
  }

  var db = Db.read();
  var user = findUserByEmail(db, email);
  var appCfg = Db.getAppConfig(db);

  // Neutral response avoids leaking whether an email exists.
  if (!user) {
    return { sent: true, expiresInSeconds: 600 };
  }

  var issued = Auth.createAndStoreResetOtp(email);
  var rendered = Mailer.renderTemplate(appCfg, 'pin_reset', {
    username: user.username,
    otp: issued.otp,
  });

  try {
    Mailer.sendDirectEmail(appCfg, {
      toEmail: email,
      subject: rendered.subject,
      bodyText: rendered.bodyText,
      bodyHtml: rendered.bodyHtml,
    });
  } catch (mailErr) {
    Auth.rollbackResetOtp(email);
    Db.logError('auth.reset_email_failed', { message: String(mailErr) });
    throw Auth.makeError('MAIL_FAILED', 'Could not send reset email right now. Please try again shortly.');
  }

  return { sent: true, expiresInSeconds: 600 };
}

function handleConfirmPinReset(payload) {
  var email = Auth.normalizeEmail(payload.email);
  var otp = String(payload.otp || '').trim();
  var newPin = String(payload.newPin || '').trim();
  var deviceHint = cleanText(payload.deviceHint || '', 60);

  if (!Auth.isValidEmail(email)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid email address.');
  }
  if (!Auth.isValidPin(newPin)) {
    throw Auth.makeError('INVALID_PIN', 'New PIN must be 4 to 6 digits.');
  }

  Auth.verifyAndConsumeResetOtp(email, otp);

  return Db.withLock(function (db) {
    var user = findUserByEmail(db, email);
    if (!user) {
      throw Auth.makeError('NOT_FOUND', 'No account found for that email.');
    }
    var newSalt = Auth.generateSalt();
    user.pinSalt = newSalt;
    user.pinHash = Auth.hashPin(newSalt, newPin, Auth.PIN_HASH_ITERATIONS);
    user.pinIterations = Auth.PIN_HASH_ITERATIONS;
    Auth.clearFailedLogin(user);
    Auth.clearIdentifierThrottle(email);
    Auth.clearIdentifierThrottle(user.phone);
    Auth.revokeAllUserSessions(user);
    var token = Auth.issueUserSession(user, deviceHint);
    user.updatedAt = new Date().toISOString();

    return {
      token: token,
      state: buildGuestState(db, user),
    };
  });
}

function handleGuestLogout(token) {
  if (!token) {
    return { loggedOut: true };
  }
  return Db.withLock(function (db) {
    for (var i = 0; i < db.users.length; i++) {
      if (db.users[i].auth && Array.isArray(db.users[i].auth.sessions)) {
        Auth.revokeUserSession(db.users[i], token);
      }
    }
    return { loggedOut: true };
  });
}

/* ==================== Guest & Photo Handlers ==================== */

function handleGetState(token) {
  var db = Db.readCached();
  var user = Auth.requireGuestSession(db, token);
  return buildGuestState(db, user);
}

/**
 * Uploads compressed EXIF-stripped photo (+ optional thumb) to Drive folder.
 * Transitions `pending_photo` -> `complete` and queues deduped Welcome email.
 */
function handlePhotoUpload(token, payload) {
  var mainPhoto = parseDataUrl(payload.dataUrl);
  var thumbPhoto = payload.thumbDataUrl ? parseDataUrl(payload.thumbDataUrl) : null;

  // Validate session before touching Drive storage.
  var preDb = Db.read();
  var preUser = Auth.requireGuestSession(preDb, token);
  var userId = preUser.id;
  var timestamp = Date.now();
  var mainExt = mainPhoto.mimeType === 'image/png' ? 'png' : mainPhoto.mimeType === 'image/webp' ? 'webp' : 'jpg';
  var savedMain = Db.savePhotoFile(userId + '_avatar_' + timestamp + '.' + mainExt, mainPhoto.bytes, mainPhoto.mimeType);
  var savedThumb = thumbPhoto
    ? Db.savePhotoFile(userId + '_thumb_' + timestamp + '.jpg', thumbPhoto.bytes, thumbPhoto.mimeType)
    : null;

  var outcome = Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    var oldPhoto = user.photo;
    var wasPending = user.registrationStatus !== 'complete';

    user.photo = {
      fileId: savedMain.fileId,
      thumbFileId: savedThumb ? savedThumb.fileId : savedMain.fileId,
      mimeType: mainPhoto.mimeType,
      sizeBytes: savedMain.sizeBytes,
      updatedAt: new Date().toISOString(),
    };
    user.registrationStatus = 'complete';
    user.updatedAt = new Date().toISOString();

    var welcomeEmailId = null;
    if (wasPending) {
      var queued = Mailer.enqueueEmail(db, {
        dedupeKey: 'welcome:' + user.id,
        userId: user.id,
        toEmail: user.email,
        template: 'welcome',
        params: { username: user.username },
      });
      if (queued.queued && queued.email) {
        welcomeEmailId = queued.email.id;
      }
    }

    return {
      state: buildGuestState(db, user),
      oldPhoto: oldPhoto,
      welcomeEmailId: welcomeEmailId,
      justCompleted: wasPending,
    };
  });

  // Clean up previous Drive photo files after DB commit succeeds.
  if (outcome.oldPhoto) {
    if (outcome.oldPhoto.fileId && outcome.oldPhoto.fileId !== savedMain.fileId) {
      Db.trashPhotoFile(outcome.oldPhoto.fileId);
    }
    if (
      outcome.oldPhoto.thumbFileId &&
      outcome.oldPhoto.thumbFileId !== outcome.oldPhoto.fileId &&
      (!savedThumb || outcome.oldPhoto.thumbFileId !== savedThumb.fileId)
    ) {
      Db.trashPhotoFile(outcome.oldPhoto.thumbFileId);
    }
  }

  // Send Welcome email best-effort outside lock (remains queued for trigger retry if needed).
  if (outcome.welcomeEmailId) {
    safeBestEffortSendEmail(outcome.welcomeEmailId);
  }

  return {
    completedRegistration: outcome.justCompleted,
    savedPhoto: {
      fileId: savedMain.fileId,
      thumbFileId: savedThumb ? savedThumb.fileId : null,
      folderName: savedMain.folderName || null,
      sizeBytes: savedMain.sizeBytes,
    },
    state: outcome.state,
  };
}

/**
 * Attaches a compressed thumbnail to an existing photo without deleting or replacing the full photo.
 */
function handlePhotoUploadThumb(token, payload) {
  var thumbPhoto = parseDataUrl(payload.thumbDataUrl);
  var preDb = Db.read();
  var preUser = Auth.requireGuestSession(preDb, token);
  if (!preUser.photo || !preUser.photo.fileId) {
    throw Auth.makeError('NO_PHOTO', 'No base photo exists yet.');
  }
  var savedThumb = Db.savePhotoFile(
    preUser.id + '_thumb_' + Date.now() + '.jpg',
    thumbPhoto.bytes,
    thumbPhoto.mimeType
  );
  return Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    if (user.photo) {
      user.photo.thumbFileId = savedThumb.fileId;
      user.photo.updatedAt = new Date().toISOString();
    }
    return { saved: true, state: buildGuestState(db, user) };
  });
}

function handleGetOwnPhoto(token, payload) {
  var db = Db.readCached();
  var user = Auth.requireGuestSession(db, token);
  if (!user.photo || !user.photo.fileId) {
    return { dataUrl: null, isThumb: false };
  }
  var wantThumb = !payload || payload.thumb !== false;
  var hasSeparateThumb = Boolean(user.photo.thumbFileId && user.photo.thumbFileId !== user.photo.fileId);
  var targetId = wantThumb && user.photo.thumbFileId ? user.photo.thumbFileId : user.photo.fileId;
  return {
    dataUrl: Db.readPhotoDataUrl(targetId, user.photo.mimeType),
    isThumb: wantThumb && hasSeparateThumb,
    hasSeparateThumb: hasSeparateThumb,
    updatedAt: user.photo.updatedAt,
  };
}

/* ==================== RSVP 3-Act State Machine ==================== */

function requireCompleteRegistration(user) {
  if (!user.emailVerified) {
    throw Auth.makeError('EMAIL_NOT_VERIFIED', 'Please verify your email first.');
  }
  if (user.registrationStatus !== 'complete') {
    throw Auth.makeError('REGISTRATION_INCOMPLETE', 'Please finish uploading your photo first.');
  }
}

function handleRsvpStartOrResume(token) {
  return Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var rsvp = ensureRsvpState(user);
    if (rsvp.status === 'not_started') {
      rsvp.status = 'in_progress';
      rsvp.currentAct = 1;
      rsvp.maxActReached = Math.max(rsvp.maxActReached || 1, 1);
      rsvp.updatedAt = new Date().toISOString();
      user.updatedAt = rsvp.updatedAt;
      pushRsvpHistory(rsvp, 1, 'start');
    }
    return buildGuestState(db, user);
  });
}

function handleRsvpAnswerYes(token, payload) {
  var act = Number(payload.act);
  if (VALID_ACTS.indexOf(act) < 0) {
    throw Auth.makeError('INVALID_ACT', 'Act must be 1, 2, or 3.');
  }

  var outcome = Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var rsvp = ensureRsvpState(user);
    var nowIso = new Date().toISOString();

    // Idempotent retry if user already passed this act or is confirmed.
    if (rsvp.status === 'confirmed') {
      return { state: buildGuestState(db, user), confirmEmailId: null };
    }
    if (typeof rsvp.currentAct === 'number' && rsvp.currentAct > act && rsvp.status === 'in_progress') {
      return { state: buildGuestState(db, user), confirmEmailId: null };
    }

    if (rsvp.currentAct !== act) {
      throw Auth.makeError(
        'INVALID_TRANSITION',
        'Please complete Act ' + String(rsvp.currentAct) + ' first.'
      );
    }

    var actKey = String(act);
    rsvp.acts[actKey].yesAt = nowIso;
    rsvp.declinedAtAct = null;
    pushRsvpHistory(rsvp, act, 'yes');

    var confirmEmailId = null;
    if (act === 1) {
      rsvp.status = 'in_progress';
      rsvp.currentAct = 2;
      rsvp.maxActReached = Math.max(rsvp.maxActReached || 1, 2);
    } else if (act === 2) {
      rsvp.status = 'in_progress';
      rsvp.currentAct = 3;
      rsvp.maxActReached = Math.max(rsvp.maxActReached || 1, 3);
    } else if (act === 3) {
      rsvp.status = 'confirmed';
      rsvp.currentAct = 'finale';
      rsvp.maxActReached = 4; // 4 = Finale reached
      rsvp.confirmedAt = nowIso;

      var queued = Mailer.enqueueEmail(db, {
        dedupeKey: 'rsvp_confirmed:' + user.id + ':c' + rsvp.cycle,
        userId: user.id,
        toEmail: user.email,
        template: 'rsvp_confirmed',
        params: { username: user.username },
      });
      if (queued.queued && queued.email) {
        confirmEmailId = queued.email.id;
      }
    }

    rsvp.updatedAt = nowIso;
    user.updatedAt = nowIso;

    return { state: buildGuestState(db, user), confirmEmailId: confirmEmailId };
  });

  if (outcome.confirmEmailId) {
    safeBestEffortSendEmail(outcome.confirmEmailId);
  }
  return outcome.state;
}

function handleRsvpAnswerNo(token, payload) {
  var act = Number(payload.act);
  if (VALID_ACTS.indexOf(act) < 0) {
    throw Auth.makeError('INVALID_ACT', 'Act must be 1, 2, or 3.');
  }

  var outcome = Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var rsvp = ensureRsvpState(user);
    var nowIso = new Date().toISOString();

    if (rsvp.currentAct !== act && rsvp.declinedAtAct !== act) {
      throw Auth.makeError(
        'INVALID_TRANSITION',
        'Cannot decline Act ' + act + ' from Act ' + String(rsvp.currentAct) + '.'
      );
    }

    var actKey = String(act);
    var actRecord = rsvp.acts[actKey];
    actRecord.noCount = (actRecord.noCount || 0) + 1;
    rsvp.status = 'declined';
    rsvp.declinedAtAct = act;
    rsvp.currentAct = act;
    rsvp.maxActReached = Math.max(rsvp.maxActReached || 1, act);
    rsvp.updatedAt = nowIso;
    user.updatedAt = nowIso;
    pushRsvpHistory(rsvp, act, 'no');

    // Strictly at most ONE *SENT* `no_response` email per act per user.
    // If a prior attempt failed or is stuck pending/sending, retry it instead of permanently skipping!
    var emailQueued = false;
    var emailId = null;
    var emailAlreadySent = false;
    var dedupeKey = 'no_response:' + user.id + ':act' + act;
    var existingEmail = Mailer.findByDedupeKey(db, dedupeKey);

    if (existingEmail && existingEmail.status === 'sent') {
      emailAlreadySent = true;
      if (!actRecord.noEmailSentAt) {
        actRecord.noEmailSentAt = existingEmail.sentAt || nowIso;
      }
    } else if (existingEmail) {
      // Retry existing unsent/failed row
      existingEmail.status = 'pending';
      existingEmail.maxAttempts = Math.max(existingEmail.maxAttempts || 3, (existingEmail.attempts || 0) + 1);
      existingEmail.nextRetryAtIso = null;
      emailQueued = true;
      emailId = existingEmail.id;
    } else {
      var queued = Mailer.enqueueEmail(db, {
        dedupeKey: dedupeKey,
        userId: user.id,
        toEmail: user.email,
        template: 'no_response',
        params: { username: user.username, act: act },
      });
      if (queued.queued && queued.email) {
        emailQueued = true;
        emailId = queued.email.id;
      }
    }

    return {
      emailQueued: emailQueued,
      emailId: emailId,
      emailAlreadySentForAct: emailAlreadySent,
      popup: {
        act: act,
        message: Mailer.NO_EXACT_MESSAGE,
        translations: {
          en: Mailer.NO_TRANSLATION_EN,
          hi: Mailer.NO_TRANSLATION_HI,
        },
      },
      state: buildGuestState(db, user),
    };
  });

  var emailStatus = outcome.emailAlreadySentForAct ? 'already_sent' : 'pending';
  var emailError = null;
  if (outcome.emailId) {
    var sendRes = safeBestEffortSendEmail(outcome.emailId);
    emailStatus = sendRes.status;
    emailError = sendRes.error || null;
  }
  outcome.emailStatus = emailStatus;
  outcome.emailError = emailError;
  delete outcome.emailId;
  return outcome;
}

/**
 * Restarts THE SAME ACT after Sarath's blessing (never resets the whole journey).
 */
function handleRsvpRetryAct(token, payload) {
  var act = Number(payload.act);
  if (VALID_ACTS.indexOf(act) < 0) {
    throw Auth.makeError('INVALID_ACT', 'Act must be 1, 2, or 3.');
  }

  return Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var rsvp = ensureRsvpState(user);
    var nowIso = new Date().toISOString();

    if (rsvp.declinedAtAct !== act && rsvp.currentAct !== act) {
      throw Auth.makeError('INVALID_TRANSITION', 'You can only restart the act you are currently on.');
    }

    rsvp.acts[String(act)].apologyCount = (rsvp.acts[String(act)].apologyCount || 0) + 1;
    rsvp.status = 'in_progress';
    rsvp.declinedAtAct = null;
    rsvp.currentAct = act;
    rsvp.updatedAt = nowIso;
    user.updatedAt = nowIso;
    pushRsvpHistory(rsvp, act, 'apology_retry');

    return buildGuestState(db, user);
  });
}

function handleRsvpChangeAnswer(token) {
  return Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var rsvp = ensureRsvpState(user);
    var nowIso = new Date().toISOString();

    rsvp.status = 'in_progress';
    rsvp.currentAct = 1;
    rsvp.declinedAtAct = null;
    rsvp.confirmedAt = null;
    rsvp.cycle = (rsvp.cycle || 1) + 1;
    rsvp.updatedAt = nowIso;
    user.updatedAt = nowIso;
    // Preserve `noEmailSentAt` per act so 1-email-per-act-per-user invariant always holds!
    pushRsvpHistory(rsvp, 1, 'change_rsvp');

    return buildGuestState(db, user);
  });
}

/* ==================== Admin Auth ==================== */

function handleAdminLogin(payload) {
  var username = String(payload.username || payload.email || 'admin').trim();
  var password = String(payload.password || payload.pin || '').trim();
  Auth.verifyAdminCredentials(username, password);

  return Db.withLock(function (db) {
    var session = Auth.issueAdminSession(db, username);
    return session;
  });
}

function handleAdminLogout(token) {
  if (!token) {
    return { loggedOut: true };
  }
  return Db.withLock(function (db) {
    Auth.revokeAdminSession(db, token);
    return { loggedOut: true };
  });
}

/* ==================== Admin Handlers (Strict RBAC) ==================== */

function computeStats(db) {
  var registeredComplete = 0;
  var pendingPhoto = 0;
  var confirmed = 0;
  var declined = 0;
  var inProgress = 0;
  var notStarted = 0;
  var actCounts = { 1: 0, 2: 0, 3: 0, finale: 0 };

  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    if (u.registrationStatus === 'complete') {
      registeredComplete++;
    } else {
      pendingPhoto++;
    }
    var rsvp = ensureRsvpState(u);
    if (rsvp.status === 'confirmed') {
      confirmed++;
    } else if (rsvp.status === 'declined') {
      declined++;
    } else if (rsvp.status === 'in_progress') {
      inProgress++;
    } else {
      notStarted++;
    }

    var maxAct = rsvp.maxActReached || 1;
    if (maxAct >= 1) actCounts[1]++;
    if (maxAct >= 2) actCounts[2]++;
    if (maxAct >= 3) actCounts[3]++;
    if (maxAct >= 4 || rsvp.status === 'confirmed') actCounts.finale++;
  }

  var mailCounts = { total: db.emailOutbox.length, sent: 0, pending: 0, scheduled: 0, failed: 0 };
  for (var j = 0; j < db.emailOutbox.length; j++) {
    var st = db.emailOutbox[j].status;
    if (mailCounts[st] !== undefined) {
      mailCounts[st]++;
    }
  }

  return {
    totalAccounts: db.users.length,
    registeredComplete: registeredComplete,
    pendingPhoto: pendingPhoto,
    confirmed: confirmed,
    declined: declined,
    inProgress: inProgress,
    notStarted: notStarted,
    unanswered: inProgress + notStarted,
    actFunnel: actCounts,
    emails: mailCounts,
    emailProvider: Mailer.getProvider(),
    dailyEmailQuotaLeft: Mailer.getRemainingQuota(),
  };
}

function handleAdminGetDashboard(token) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var appCfg = Db.getAppConfig(db);
  return {
    config: appCfg,
    stats: computeStats(db),
    campaigns: db.campaigns.slice().reverse().slice(0, 30),
    serverNowIso: new Date().toISOString(),
  };
}

/**
 * STRICTLY NO PHONE NUMBERS OR EMAILS in this endpoint for projector safety!
 */
function handleAdminGetProjectorStats(token) {
  var db = Db.readCached();
  Auth.requireAdminSession(db, token);
  var appCfg = Db.getAppConfig(db);
  var stats = computeStats(db);
  var recentConfirmed = [];

  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    var rsvp = ensureRsvpState(u);
    if (rsvp.status === 'confirmed') {
      recentConfirmed.push({
        id: u.id,
        username: u.username,
        confirmedAt: rsvp.confirmedAt,
        hasPhoto: Boolean(u.photo && u.photo.thumbFileId),
      });
    }
  }
  recentConfirmed.sort(function (a, b) {
    return (Date.parse(b.confirmedAt || 0) || 0) - (Date.parse(a.confirmedAt || 0) || 0);
  });

  return {
    appName: appCfg.appName,
    eventDateIso: appCfg.eventDateIso,
    countdownTargetIso: appCfg.countdownTargetIso || '2027-01-01T00:00:00+05:30',
    serverNowIso: new Date().toISOString(),
    totalAccounts: stats.totalAccounts,
    registeredComplete: stats.registeredComplete,
    confirmed: stats.confirmed,
    declined: stats.declined,
    unanswered: stats.unanswered,
    inProgress: stats.inProgress,
    notStarted: stats.notStarted,
    actFunnel: stats.actFunnel,
    recentConfirmed: recentConfirmed.slice(0, 24),
    updatedAt: new Date().toISOString(),
  };
}

function handleAdminGetGuests(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var query = String(payload.query || '').trim().toLowerCase();
  var statusFilter = String(payload.status || 'all').trim().toLowerCase();

  var guests = [];
  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    var rsvp = ensureRsvpState(u);

    if (statusFilter === 'confirmed' && rsvp.status !== 'confirmed') continue;
    if (statusFilter === 'declined' && rsvp.status !== 'declined') continue;
    if (statusFilter === 'unanswered' && (rsvp.status === 'confirmed' || rsvp.status === 'declined')) continue;
    if (statusFilter === 'pending_photo' && u.registrationStatus === 'complete') continue;

    if (query) {
      var hay = (u.username + ' ' + u.email + ' ' + u.phone).toLowerCase();
      if (hay.indexOf(query) < 0) continue;
    }

    guests.push({
      id: u.id,
      username: u.username,
      email: u.email,
      emailVerified: Boolean(u.emailVerified),
      phone: u.phone,
      registrationStatus: u.registrationStatus || 'pending_photo',
      hasPhoto: Boolean(u.photo && u.photo.fileId),
      hasSeparateThumb: Boolean(
        u.photo && u.photo.thumbFileId && u.photo.thumbFileId !== u.photo.fileId
      ),
      rsvpStatus: rsvp.status,
      currentAct: rsvp.currentAct,
      maxActReached: rsvp.maxActReached || 1,
      declinedAtAct: rsvp.declinedAtAct,
      confirmedAt: rsvp.confirmedAt,
      noCounts: {
        1: rsvp.acts['1'].noCount || 0,
        2: rsvp.acts['2'].noCount || 0,
        3: rsvp.acts['3'].noCount || 0,
      },
      lockedUntilIso: u.auth ? u.auth.lockedUntilIso : null,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    });
  }

  return { guests: guests, total: guests.length };
}

function handleAdminGetGuestPhoto(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var userId = String(payload.userId || '').trim();
  var thumb = payload.thumb !== false;
  var user = findUserById(db, userId);
  if (!user || !user.photo) {
    return { dataUrl: null };
  }
  var fileId = thumb && user.photo.thumbFileId ? user.photo.thumbFileId : user.photo.fileId;
  return {
    userId: user.id,
    dataUrl: Db.readPhotoDataUrl(fileId, user.photo.mimeType),
  };
}

/**
 * Read-only storage diagnostic: confirms PHOTOS_FOLDER_ID contents vs user photo fileIds.
 */
function handleAdminCheckStorage(token) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var folderInfo = Db.inspectPhotosFolder(100);
  var userPhotos = [];
  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    if (!u.photo || !u.photo.fileId) {
      userPhotos.push({ userId: u.id, username: u.username, hasPhoto: false });
      continue;
    }
    userPhotos.push({
      userId: u.id,
      username: u.username,
      hasPhoto: true,
      main: Db.inspectFileById(u.photo.fileId),
      thumb:
        u.photo.thumbFileId && u.photo.thumbFileId !== u.photo.fileId
          ? Db.inspectFileById(u.photo.thumbFileId)
          : null,
      updatedAt: u.photo.updatedAt,
    });
  }
  return {
    folder: folderInfo,
    users: userPhotos,
  };
}

function csvCell(value) {
  var s = String(value === null || value === undefined ? '' : value);
  if (/[",\n\r]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function handleAdminExportGuests(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var format = String(payload.format || 'json').toLowerCase();

  var rows = db.users.map(function (u) {
    var rsvp = ensureRsvpState(u);
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      phone: u.phone,
      registrationStatus: u.registrationStatus,
      rsvpStatus: rsvp.status,
      currentAct: rsvp.currentAct,
      maxActReached: rsvp.maxActReached,
      declinedAtAct: rsvp.declinedAtAct,
      confirmedAt: rsvp.confirmedAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  });

  if (format === 'csv') {
    var headers = [
      'id',
      'username',
      'email',
      'phone',
      'registrationStatus',
      'rsvpStatus',
      'currentAct',
      'maxActReached',
      'declinedAtAct',
      'confirmedAt',
      'createdAt',
      'updatedAt',
    ];
    var lines = [headers.join(',')];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      lines.push(headers.map(function (h) { return csvCell(r[h]); }).join(','));
    }
    return { format: 'csv', filename: 'newyear-guests.csv', content: lines.join('\n') };
  }

  return {
    format: 'json',
    filename: 'newyear-guests.json',
    exportedAt: new Date().toISOString(),
    rows: rows,
  };
}

function selectAudienceUsers(db, audience) {
  var out = [];
  for (var i = 0; i < db.users.length; i++) {
    var u = db.users[i];
    if (!u.email || !Auth.isValidEmail(u.email)) {
      continue;
    }
    var rsvp = ensureRsvpState(u);
    if (audience === 'all') {
      out.push(u);
    } else if (audience === 'confirmed' && rsvp.status === 'confirmed') {
      out.push(u);
    } else if (audience === 'declined' && rsvp.status === 'declined') {
      out.push(u);
    } else if (audience === 'unanswered' && (rsvp.status === 'not_started' || rsvp.status === 'in_progress')) {
      out.push(u);
    }
  }
  return out;
}

function handleAdminPreviewEmail(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var template = String(payload.template || 'custom');
  var audience = String(payload.audience || 'all');
  var appCfg = Db.getAppConfig(db);
  var rendered = Mailer.renderTemplate(appCfg, template, {
    username: payload.sampleUsername || 'Guest',
    subject: payload.subject,
    bodyText: payload.bodyText,
    act: payload.act || 1,
    otp: '123456',
  });
  var recipients = selectAudienceUsers(db, audience);
  return {
    subject: rendered.subject,
    bodyText: rendered.bodyText,
    bodyHtml: rendered.bodyHtml,
    recipientCount: recipients.length,
    sampleRecipients: recipients.slice(0, 5).map(function (u) { return u.email; }),
  };
}

function handleAdminTestSendEmail(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var toEmail = Auth.normalizeEmail(payload.toEmail);
  if (!Auth.isValidEmail(toEmail)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid test recipient email.');
  }
  var appCfg = Db.getAppConfig(db);
  var template = String(payload.template || 'custom');
  var rendered = Mailer.renderTemplate(appCfg, template, {
    username: 'Admin Preview',
    subject: '[TEST] ' + String(payload.subject || ''),
    bodyText: payload.bodyText,
    act: payload.act || 1,
    otp: '123456',
  });

  Mailer.sendDirectEmail(appCfg, {
    toEmail: toEmail,
    subject: rendered.subject,
    bodyText: rendered.bodyText,
    bodyHtml: rendered.bodyHtml,
  });

  return { sent: true, toEmail: toEmail };
}

/**
 * Diagnostic endpoint to send real logged "No" emails for Act 1, 2, or 3 to a given address.
 */
function handleAdminTestNoEmail(token, payload) {
  var toEmail = Auth.normalizeEmail(payload.toEmail);
  var act = Number(payload.act || 1);
  if (!Auth.isValidEmail(toEmail)) {
    throw Auth.makeError('INVALID_EMAIL', 'Enter a valid test recipient email.');
  }
  if (VALID_ACTS.indexOf(act) < 0) {
    throw Auth.makeError('INVALID_ACT', 'Act must be 1, 2, or 3.');
  }

  var queued = Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    var res = Mailer.enqueueEmail(db, {
      dedupeKey: 'test_no:' + Date.now() + ':' + act + ':' + toEmail,
      userId: null,
      toEmail: toEmail,
      template: 'no_response',
      params: { username: 'Test Guest', act: act },
    });
    return { emailId: res.email ? res.email.id : null };
  });

  var sendRes = safeBestEffortSendEmail(queued.emailId);
  return {
    act: act,
    toEmail: toEmail,
    status: sendRes.status,
    error: sendRes.error || null,
    provider: Mailer.getProvider(),
    remainingQuota: Mailer.getRemainingQuota(),
  };
}

function handleAdminCreateCampaign(token, payload) {
  var template = payload.template === 'reminder' ? 'reminder' : 'custom';
  var audience = String(payload.audience || '').trim().toLowerCase();
  if (['all', 'confirmed', 'declined', 'unanswered'].indexOf(audience) < 0) {
    throw Auth.makeError('INVALID_AUDIENCE', 'Audience must be all, confirmed, declined, or unanswered.');
  }
  var subject = cleanText(payload.subject, 140);
  var bodyText = String(payload.bodyText || '').trim().slice(0, 4000);
  if (!subject || !bodyText) {
    throw Auth.makeError('EMPTY_CAMPAIGN', 'Subject and message body are required.');
  }

  var sendNow = payload.sendNow !== false;
  var scheduledForIso = new Date().toISOString();
  var scheduledForIst = String(payload.scheduledForIst || '').trim();
  if (!sendNow && scheduledForIst) {
    var parsed = Date.parse(scheduledForIst);
    if (isNaN(parsed)) {
      throw Auth.makeError('INVALID_SCHEDULE', 'Scheduled time must be a valid ISO timestamp with +05:30 IST offset.');
    }
    scheduledForIso = new Date(parsed).toISOString();
  }

  var result = Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    var recipients = selectAudienceUsers(db, audience);
    if (!recipients.length) {
      throw Auth.makeError('EMPTY_AUDIENCE', 'No recipients match the selected audience.');
    }

    var campaignId = 'cmp_' + Utilities.getUuid().slice(0, 10);
    var nowIso = new Date().toISOString();
    var campaign = {
      id: campaignId,
      template: template,
      audience: audience,
      subject: subject,
      bodyText: bodyText,
      scheduledForIst: sendNow ? nowIso : scheduledForIst,
      scheduledForIso: scheduledForIso,
      status: sendNow ? 'sending' : 'scheduled',
      createdAt: nowIso,
      counts: { total: recipients.length, sent: 0, failed: 0, pending: 0, scheduled: 0, skipped: 0 },
    };
    db.campaigns.push(campaign);

    var queuedCount = 0;
    for (var i = 0; i < recipients.length; i++) {
      var u = recipients[i];
      var q = Mailer.enqueueEmail(db, {
        dedupeKey: 'campaign:' + campaignId + ':' + u.id,
        campaignId: campaignId,
        userId: u.id,
        toEmail: u.email,
        template: template,
        scheduledForIso: scheduledForIso,
        params: {
          username: u.username,
          subject: subject,
          bodyText: bodyText,
        },
      });
      if (q.queued) {
        queuedCount++;
      }
    }
    Mailer.refreshCampaignCounts(db);
    return { campaign: campaign, queuedCount: queuedCount, sendNow: sendNow };
  });

  if (result.sendNow) {
    var dispatch = Mailer.processQueue({ maxBatch: 30 });
    result.dispatched = dispatch;
  }
  return result;
}

function handleAdminGetEmailLogs(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var statusFilter = String(payload.status || 'all').toLowerCase();
  var campaignId = payload.campaignId ? String(payload.campaignId) : '';
  var limit = Math.min(200, Math.max(10, Number(payload.limit) || 100));

  var items = [];
  for (var i = db.emailOutbox.length - 1; i >= 0; i--) {
    var item = db.emailOutbox[i];
    if (statusFilter !== 'all' && item.status !== statusFilter) continue;
    if (campaignId && item.campaignId !== campaignId) continue;
    items.push({
      id: item.id,
      campaignId: item.campaignId,
      userId: item.userId,
      toEmail: item.toEmail,
      template: item.template,
      subject: item.subject,
      status: item.status,
      attempts: item.attempts,
      maxAttempts: item.maxAttempts,
      scheduledForIso: item.scheduledForIso,
      nextRetryAtIso: item.nextRetryAtIso,
      sentAt: item.sentAt,
      lastError: item.lastError,
      attemptsLog: Array.isArray(item.attemptsLog) ? item.attemptsLog : [],
      createdAt: item.createdAt,
    });
    if (items.length >= limit) break;
  }

  return { logs: items, remainingQuota: Mailer.getRemainingQuota(), provider: Mailer.getProvider() };
}

function handleAdminRetryEmail(token, payload) {
  var emailId = String(payload.emailId || '').trim();
  if (!emailId) {
    throw Auth.makeError('BAD_REQUEST', 'emailId is required.');
  }

  Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    var found = null;
    for (var i = 0; i < db.emailOutbox.length; i++) {
      if (db.emailOutbox[i].id === emailId) {
        found = db.emailOutbox[i];
        break;
      }
    }
    if (!found) {
      throw Auth.makeError('NOT_FOUND', 'Email log entry not found.');
    }
    if (found.status === 'sent') {
      return;
    }
    found.status = 'pending';
    found.maxAttempts = Math.max(found.maxAttempts || 3, (found.attempts || 0) + 1);
    found.nextRetryAtIso = null;
    Mailer.refreshCampaignCounts(db);
  });

  var res = Mailer.processQueue({ onlyEmailId: emailId, force: true, maxBatch: 1 });
  return { retried: true, result: res };
}

function handleAdminProcessQueueNow(token) {
  var preDb = Db.read();
  Auth.requireAdminSession(preDb, token);
  return Mailer.processQueue({ maxBatch: 30 });
}

function handleAdminUpdateConfig(token, payload) {
  return Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    if (typeof payload.appName === 'string' && payload.appName.trim()) {
      db.config.appName = cleanText(payload.appName, 80);
    }
    if (typeof payload.eventDateIso === 'string' && !isNaN(Date.parse(payload.eventDateIso))) {
      db.config.eventDateIso = payload.eventDateIso.trim();
    }
    if (typeof payload.neutralNoEmailSubject === 'string' && payload.neutralNoEmailSubject.trim()) {
      db.config.neutralNoEmailSubject = cleanText(payload.neutralNoEmailSubject, 120);
    }
    if (payload.features && typeof payload.features === 'object') {
      if (typeof payload.features.countdown === 'boolean') {
        db.config.features.countdown = payload.features.countdown;
      }
      if (typeof payload.features.games === 'boolean') {
        db.config.features.games = payload.features.games;
      }
    }
    Db.invalidateConfigCache();
    return Db.getAppConfig(db);
  });
}

/* ==================== Part 2: Road to the Party Game ==================== */

function requireConfirmedGuest(db, token) {
  var user = Auth.requireGuestSession(db, token);
  var rsvp = ensureRsvpState(user);
  if (rsvp.status !== 'confirmed') {
    throw Auth.makeError('GAME_LOCKED', 'Say Yes to the party first to unlock the game!');
  }
  return user;
}

function sortedAnnouncements(gdb) {
  return (gdb.announcements || []).slice().sort(function (a, b) {
    return (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0);
  });
}

function handleGameGetState(token) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  var rsvp = ensureRsvpState(user);
  var gdb = GamesDb.readCached();
  var leaderboard = GamesDb.getCachedLeaderboard(mainDb, gdb);
  var player = GamesDb.ensurePlayer(gdb, user.id);
  return {
    allowed: rsvp.status === 'confirmed',
    gameConfig: {
      isOpen: gdb.gameConfig.isOpen,
      leaderboardFrozen: gdb.gameConfig.leaderboardFrozen,
      maxTries: gdb.gameConfig.maxTries || GamesDb.MAX_TRIES,
    },
    player: GamesDb.sanitizePlayerState(player, gdb.gameConfig.maxTries || GamesDb.MAX_TRIES, leaderboard),
    leaderboard: leaderboard,
    announcements: GamesDb.getCachedAnnouncements(gdb),
    serverNowIso: new Date().toISOString(),
  };
}

function handleGameSavePreferences(token, payload) {
  var mainDb = Db.readCached();
  var user = requireConfirmedGuest(mainDb, token);

  var food = String(payload.food || '').trim().toLowerCase();
  if (!GamesDb.VALID_FOODS[food]) {
    throw Auth.makeError('INVALID_FOOD', 'Pick veg or non-veg.');
  }

  var rawAllergies = payload.allergies && typeof payload.allergies === 'object' ? payload.allergies : {};
  var none = Boolean(rawAllergies.none);
  var presets = [];
  if (!none && Array.isArray(rawAllergies.presets)) {
    for (var i = 0; i < Math.min(12, rawAllergies.presets.length); i++) {
      var item = cleanText(rawAllergies.presets[i], 40);
      if (item && presets.indexOf(item) < 0) presets.push(item);
    }
  }
  var otherText = none ? '' : cleanText(rawAllergies.otherText || '', 240);

  return GamesDb.withLock(function (gdb) {
    var p = GamesDb.ensurePlayer(gdb, user.id);
    p.food = food;
    p.allergies = {
      none: none || (presets.length === 0 && !otherText),
      presets: presets,
      otherText: otherText,
    };
    p.preferencesSavedAt = new Date().toISOString();
    p.updatedAt = p.preferencesSavedAt;
    var lb = GamesDb.buildLeaderboard(mainDb, gdb);
    return {
      player: GamesDb.sanitizePlayerState(p, gdb.gameConfig.maxTries || GamesDb.MAX_TRIES, lb),
    };
  });
}

function handleGameStartRun(token, payload) {
  var mainDb = Db.readCached();
  var user = requireConfirmedGuest(mainDb, token);
  var ride = String(payload.ride || '').trim().toLowerCase();
  var bottle = String(payload.bottle || '').trim().toLowerCase();
  var isPractice = Boolean(payload.isPractice);

  if (!GamesDb.VALID_RIDES[ride]) {
    throw Auth.makeError('INVALID_RIDE', 'Pick Cab, Bike, or Autorickshaw.');
  }
  if (!GamesDb.VALID_BOTTLES[bottle]) {
    throw Auth.makeError('INVALID_BOTTLE', 'Pick Alcohol or Water bottles.');
  }

  return GamesDb.withLock(function (gdb) {
    var maxTries = gdb.gameConfig.maxTries || GamesDb.MAX_TRIES;
    if (!isPractice && !gdb.gameConfig.isOpen) {
      throw Auth.makeError('GAME_CLOSED', 'The game is currently closed.');
    }
    var p = GamesDb.ensurePlayer(gdb, user.id);
    if (!isPractice && !p.preferencesSavedAt) {
      throw Auth.makeError('PREFERENCES_REQUIRED', 'Save your food & allergy choices first.');
    }
    if (!isPractice && (p.triesUsed || 0) >= maxTries) {
      throw Auth.makeError('NO_TRIES_LEFT', 'You have already used all 3 tries.');
    }

    var nowMs = Date.now();
    var runId = 'run_' + Utilities.getUuid().slice(0, 12);
    var runMeta = {
      runId: runId,
      ride: ride,
      bottle: bottle,
      isPractice: isPractice,
      startedAtMs: nowMs,
      startedAtIso: new Date(nowMs).toISOString(),
    };
    // Preserve recent uncompleted runIds so a slow/retried finishRun is never lost if a new run starts
    if (p.activeRun && p.activeRun.runId) {
      p.pendingRuns.push(p.activeRun);
      var maxPending = GamesDb.MAX_PENDING_RUNS || 5;
      if (p.pendingRuns.length > maxPending) {
        p.pendingRuns = p.pendingRuns.slice(p.pendingRuns.length - maxPending);
      }
    }
    // Do NOT increment triesUsed yet so a crash/network drop never wrongly consumes a try!
    p.activeRun = runMeta;
    p.updatedAt = new Date(nowMs).toISOString();

    return {
      run: p.activeRun,
      triesUsed: p.triesUsed || 0,
      triesRemaining: Math.max(0, maxTries - (p.triesUsed || 0)),
    };
  });
}

function handleGameFinishRun(token, payload) {
  var mainDb = Db.readCached();
  var user = requireConfirmedGuest(mainDb, token);
  var runId = cleanText(payload.runId || '', 40);
  if (!runId) {
    throw Auth.makeError('INVALID_RUN', 'Missing runId.');
  }

  var outcome = GamesDb.withLock(function (gdb) {
    var maxTries = gdb.gameConfig.maxTries || GamesDb.MAX_TRIES;
    var p = GamesDb.ensurePlayer(gdb, user.id);

    // Idempotent retry: if this runId was already recorded, return existing result safely!
    for (var i = 0; i < p.runs.length; i++) {
      if (p.runs[i].runId === runId) {
        var lbExisting = GamesDb.buildLeaderboard(mainDb, gdb);
        return {
          duplicate: true,
          run: p.runs[i],
          player: GamesDb.sanitizePlayerState(p, maxTries, lbExisting),
          leaderboard: lbExisting,
          sendInviteEmail: false,
        };
      }
    }

    var active = p.activeRun && p.activeRun.runId === runId ? p.activeRun : null;
    var pendingIdx = -1;
    if (!active && Array.isArray(p.pendingRuns)) {
      for (var pr = 0; pr < p.pendingRuns.length; pr++) {
        if (p.pendingRuns[pr] && p.pendingRuns[pr].runId === runId) {
          active = p.pendingRuns[pr];
          pendingIdx = pr;
          break;
        }
      }
    }
    if (!active) {
      throw Auth.makeError('RUN_NOT_FOUND', 'This run session is invalid or already completed.');
    }

    var nowMs = Date.now();
    var nowIso = new Date(nowMs).toISOString();
    var elapsedMs = Math.max(1000, nowMs - (active.startedAtMs || nowMs));

    if (active.isPractice) {
      p.practiceCompleted = true;
      if (p.activeRun && p.activeRun.runId === runId) p.activeRun = null;
      if (pendingIdx >= 0) p.pendingRuns.splice(pendingIdx, 1);
      p.updatedAt = nowIso;
      var lbPrac = GamesDb.buildLeaderboard(mainDb, gdb);
      return {
        duplicate: false,
        practice: true,
        run: {
          runId: runId,
          isPractice: true,
          ride: active.ride,
          bottle: active.bottle,
          endedAtIso: nowIso,
        },
        player: GamesDb.sanitizePlayerState(p, maxTries, lbPrac),
        leaderboard: lbPrac,
        sendInviteEmail: false,
      };
    }

    if ((p.triesUsed || 0) >= maxTries) {
      p.activeRun = null;
      p.pendingRuns = [];
      throw Auth.makeError('NO_TRIES_LEFT', 'All 3 tries are already recorded.');
    }

    var validated = GamesDb.validateRunStats(payload.distance, payload.bottles, elapsedMs);
    var runRecord = {
      runId: runId,
      tryNumber: (p.triesUsed || 0) + 1,
      ride: active.ride,
      bottle: active.bottle,
      distance: validated.distance,
      bottles: validated.bottles,
      score: validated.score,
      durationMs: elapsedMs,
      startedAtIso: active.startedAtIso,
      endedAtIso: nowIso,
      hitObstacle: cleanText(payload.hitObstacle || '', 24),
    };

    p.runs.push(runRecord);
    p.triesUsed = (p.triesUsed || 0) + 1;
    if (p.activeRun && p.activeRun.runId === runId) p.activeRun = null;
    if (pendingIdx >= 0) p.pendingRuns.splice(pendingIdx, 1);
    if (p.triesUsed >= maxTries) p.pendingRuns = [];

    var scoreRec = p.scoresByGame[GamesDb.GAME_ID];
    scoreRec.lastRunAtIso = nowIso;
    // Strictly update only if higher (preserving earliest achieved timestamp on ties!)
    if (!scoreRec.bestAchievedAtIso || validated.score > scoreRec.bestScore) {
      scoreRec.bestScore = validated.score;
      scoreRec.bestDistance = validated.distance;
      scoreRec.bestBottles = validated.bottles;
      scoreRec.bestRide = active.ride;
      scoreRec.bestBottle = active.bottle;
      scoreRec.bestAchievedAtIso = nowIso;
    }

    var sendInviteEmail = false;
    if (p.triesUsed >= maxTries) {
      p.playerType = GamesDb.computePlayerType(scoreRec.bestRide, scoreRec.bestBottle, p.food);
      if (!p.finalInviteEmailSentAt) {
        sendInviteEmail = true;
      }
    }

    p.updatedAt = nowIso;
    var lb = GamesDb.buildLeaderboard(mainDb, gdb);
    return {
      duplicate: false,
      practice: false,
      run: runRecord,
      player: GamesDb.sanitizePlayerState(p, maxTries, lb),
      leaderboard: lb,
      sendInviteEmail: sendInviteEmail,
      bestScore: scoreRec.bestScore,
      playerType: p.playerType,
    };
  });

  // Queue & send final official invite email ONCE after all 3 tries (never inside games lock).
  if (outcome.sendInviteEmail) {
    var queuedEmailId = null;
    Db.withLock(function (db) {
      var u = findUserById(db, user.id);
      if (!u) return;
      var q = Mailer.enqueueEmail(db, {
        dedupeKey: 'game_invite:' + u.id,
        userId: u.id,
        toEmail: u.email,
        template: 'game_invite',
        params: {
          username: u.username,
          playerType: outcome.playerType,
          bestScore: outcome.bestScore,
        },
      });
      if (q.queued && q.email) queuedEmailId = q.email.id;
    });
    if (queuedEmailId) {
      var mailRes = safeBestEffortSendEmail(queuedEmailId);
      if (mailRes.status === 'sent') {
        GamesDb.withLock(function (gdb) {
          var p = GamesDb.ensurePlayer(gdb, user.id);
          p.finalInviteEmailSentAt = new Date().toISOString();
        });
        outcome.player.finalInviteEmailSentAt = new Date().toISOString();
      }
    }
  }

  delete outcome.sendInviteEmail;
  delete outcome.bestScore;
  delete outcome.playerType;
  return outcome;
}

function handleGameAbandonRun(token, payload) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  var runId = cleanText(payload.runId || '', 40);
  return GamesDb.withLock(function (gdb) {
    var p = GamesDb.ensurePlayer(gdb, user.id);
    if (p.activeRun && (!runId || p.activeRun.runId === runId)) {
      p.activeRun = null;
      p.updatedAt = new Date().toISOString();
    }
    return { cleared: true };
  });
}

function handleGameGetLeaderboard(token) {
  var mainDb = Db.readCached();
  Auth.requireGuestSession(mainDb, token);
  var gdb = GamesDb.readCached();
  return {
    leaderboardFrozen: Boolean(gdb.gameConfig.leaderboardFrozen),
    isOpen: gdb.gameConfig.isOpen,
    leaderboard: GamesDb.getCachedLeaderboard(mainDb, gdb),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Batch-fetches cached small thumbnails for public leaderboard usernames (zero PII!).
 */
function handleGameGetLeaderboardPhotos(token, payload) {
  var mainDb = Db.readCached();
  // Allow either valid guest OR admin token
  var isAdmin = String(token || '').indexOf('nya_') === 0;
  if (isAdmin) {
    Auth.requireAdminSession(mainDb, token);
  } else {
    Auth.requireGuestSession(mainDb, token);
  }
  var userIds = Array.isArray(payload.userIds) ? payload.userIds.slice(0, 30) : [];
  var byId = {};
  for (var i = 0; i < mainDb.users.length; i++) {
    byId[mainDb.users[i].id] = mainDb.users[i];
  }
  var entries = [];
  for (var j = 0; j < userIds.length; j++) {
    var uid = String(userIds[j] || '');
    var u = byId[uid];
    if (u && u.photo) {
      var targetId = u.photo.thumbFileId || u.photo.fileId;
      if (targetId) {
        entries.push({ userId: uid, fileId: targetId, mimeType: u.photo.mimeType });
      }
    }
  }
  return { photos: Db.readPhotoDataUrlsBatch(entries) };
}

function handleGameGetAnnouncements(token) {
  var mainDb = Db.readCached();
  Auth.requireGuestSession(mainDb, token);
  var gdb = GamesDb.readCached();
  return { announcements: GamesDb.getCachedAnnouncements(gdb) };
}

/* ==================== Part 2: Admin Game & Announcements ==================== */

function handleAdminGetGameOverview(token) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.read();
  return {
    gameConfig: {
      isOpen: gdb.gameConfig.isOpen,
      leaderboardFrozen: Boolean(gdb.gameConfig.leaderboardFrozen),
      frozenAtIso: gdb.gameConfig.frozenAtIso || null,
      maxTries: gdb.gameConfig.maxTries || GamesDb.MAX_TRIES,
    },
    analytics: GamesDb.computeAdminAnalytics(mainDb, gdb),
    leaderboard: GamesDb.buildLeaderboard(mainDb, gdb),
    announcements: sortedAnnouncements(gdb),
    resetHistory: (gdb.resetHistory || []).slice(-20).reverse(),
  };
}

function handleAdminUpdateGameConfig(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  return GamesDb.withLock(function (gdb) {
    if (typeof payload.isOpen === 'boolean') {
      gdb.gameConfig.isOpen = payload.isOpen;
    }
    if (typeof payload.leaderboardFrozen === 'boolean') {
      if (payload.leaderboardFrozen && !gdb.gameConfig.leaderboardFrozen) {
        gdb.gameConfig.frozenSnapshot = GamesDb.buildLeaderboard(mainDb, gdb);
        gdb.gameConfig.frozenAtIso = new Date().toISOString();
      } else if (!payload.leaderboardFrozen) {
        gdb.gameConfig.frozenSnapshot = null;
        gdb.gameConfig.frozenAtIso = null;
      }
      gdb.gameConfig.leaderboardFrozen = payload.leaderboardFrozen;
    }
    return {
      isOpen: gdb.gameConfig.isOpen,
      leaderboardFrozen: gdb.gameConfig.leaderboardFrozen,
      frozenAtIso: gdb.gameConfig.frozenAtIso,
      maxTries: gdb.gameConfig.maxTries || GamesDb.MAX_TRIES,
    };
  });
}

function handleAdminResetGuestTries(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var userId = cleanText(payload.userId || '', 40);
  if (!userId) throw Auth.makeError('BAD_REQUEST', 'userId is required.');

  return GamesDb.withLock(function (gdb) {
    var p = GamesDb.ensurePlayer(gdb, userId);
    var prevTries = p.triesUsed || 0;
    var prevBest = p.scoresByGame[GamesDb.GAME_ID].bestScore || 0;
    p.triesUsed = 0;
    p.activeRun = null;
    p.pendingRuns = [];
    p.runs = [];
    p.playerType = null;
    p.scoresByGame[GamesDb.GAME_ID] = {
      bestScore: 0,
      bestDistance: 0,
      bestBottles: 0,
      bestRide: null,
      bestBottle: null,
      bestAchievedAtIso: null,
      lastRunAtIso: null,
    };
    p.updatedAt = new Date().toISOString();
    gdb.resetHistory.push({
      userId: userId,
      prevTries: prevTries,
      prevBest: prevBest,
      reason: cleanText(payload.reason || 'Admin reset', 120),
      at: p.updatedAt,
    });
    return { reset: true, userId: userId };
  });
}

function handleAdminExportAllergies(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.read();
  var analytics = GamesDb.computeAdminAnalytics(mainDb, gdb);
  var format = String(payload.format || 'csv').toLowerCase();

  if (format === 'json') {
    return {
      format: 'json',
      filename: 'newyear-food-allergies.json',
      rows: analytics.allergyList,
      totals: { foods: analytics.foods, rides: analytics.rides, bottles: analytics.bottles },
    };
  }

  var headers = ['username', 'food', 'none', 'presets', 'otherText', 'triesUsed', 'bestScore', 'playerType'];
  var lines = [headers.join(',')];
  for (var i = 0; i < analytics.allergyList.length; i++) {
    var r = analytics.allergyList[i];
    lines.push([
      csvCell(r.username),
      csvCell(r.food),
      csvCell(r.none ? 'Yes' : 'No'),
      csvCell((r.presets || []).join('; ')),
      csvCell(r.otherText || ''),
      csvCell(r.triesUsed),
      csvCell(r.bestScore),
      csvCell(r.playerType || ''),
    ].join(','));
  }
  return { format: 'csv', filename: 'newyear-food-allergies.csv', content: lines.join('\n') };
}

function handleAdminCreateAnnouncement(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var title = cleanText(payload.title || '', 120);
  var body = String(payload.body || '').trim().slice(0, 2000);
  var sendEmail = Boolean(payload.sendEmail);
  var audience = ['all', 'confirmed'].indexOf(payload.audience) >= 0 ? payload.audience : 'confirmed';

  if (!title || !body) {
    throw Auth.makeError('EMPTY_ANNOUNCEMENT', 'Title and message are required.');
  }

  var nowIso = new Date().toISOString();
  var created = GamesDb.withLock(function (gdb) {
    var item = {
      id: 'ann_' + Utilities.getUuid().slice(0, 10),
      title: title,
      body: body,
      createdAt: nowIso,
      updatedAt: nowIso,
      emailedAt: null,
    };
    gdb.announcements.push(item);
    return item;
  });

  var emailedCount = 0;
  if (sendEmail) {
    Db.withLock(function (db) {
      var recipients = selectAudienceUsers(db, audience);
      for (var i = 0; i < recipients.length; i++) {
        var u = recipients[i];
        var q = Mailer.enqueueEmail(db, {
          dedupeKey: 'announcement:' + created.id + ':' + u.id,
          userId: u.id,
          toEmail: u.email,
          template: 'announcement',
          params: { username: u.username, subject: title, bodyText: body },
        });
        if (q.queued) emailedCount++;
      }
    });
    if (emailedCount > 0) {
      Mailer.processQueue({ maxBatch: 30 });
      GamesDb.withLock(function (gdb) {
        for (var j = 0; j < gdb.announcements.length; j++) {
          if (gdb.announcements[j].id === created.id) {
            gdb.announcements[j].emailedAt = new Date().toISOString();
            break;
          }
        }
      });
    }
  }

  return { announcement: created, emailedCount: emailedCount };
}

function handleAdminUpdateAnnouncement(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var id = cleanText(payload.id || '', 40);
  var title = cleanText(payload.title || '', 120);
  var body = String(payload.body || '').trim().slice(0, 2000);
  if (!id || !title || !body) {
    throw Auth.makeError('BAD_REQUEST', 'id, title, and body are required.');
  }
  return GamesDb.withLock(function (gdb) {
    for (var i = 0; i < gdb.announcements.length; i++) {
      if (gdb.announcements[i].id === id) {
        gdb.announcements[i].title = title;
        gdb.announcements[i].body = body;
        gdb.announcements[i].updatedAt = new Date().toISOString();
        return { announcement: gdb.announcements[i] };
      }
    }
    throw Auth.makeError('NOT_FOUND', 'Announcement not found.');
  });
}

function handleAdminDeleteAnnouncement(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var id = cleanText(payload.id || '', 40);
  return GamesDb.withLock(function (gdb) {
    gdb.announcements = gdb.announcements.filter(function (a) {
      return a.id !== id;
    });
    return { deleted: true };
  });
}

/**
 * STRICTLY NO phones, emails, OR allergies!
 */
function handleAdminGetProjectorLeaderboard(token) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.readCached();
  return {
    leaderboardFrozen: Boolean(gdb.gameConfig.leaderboardFrozen),
    isOpen: gdb.gameConfig.isOpen,
    leaderboard: GamesDb.getCachedLeaderboard(mainDb, gdb),
    updatedAt: new Date().toISOString(),
  };
}
