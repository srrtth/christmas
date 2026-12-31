'use strict';

/**
 * Adversarial Test Suite for New Year Party App (`backend-ny/*.gs`).
 * Derived directly from Stage 1 requirements — covers:
 *  - Uniqueness & validation (phone, email, username, PIN)
 *  - Resumable registration (no duplicates, no lost progress, welcome email on completion)
 *  - Phone/Email + PIN login, persistent multi-device sessions, hashed PINs
 *  - Rate limiting & persistent lockout across cache eviction
 *  - PIN reset by email (neutral response, wrong OTP lockout, session revocation, unlock)
 *  - Full 3-act RSVP state machine (Yes/No/Apology same-act restart/Change RSVP)
 *  - Exact No popup message, neutral email subject, max 1 No email per act per user
 *  - Email outbox dedupe, IST scheduling, transient failure retry, quota deferral
 *  - Admin RBAC isolation (guest token rejected) & Projector PII stripping
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND_DIR = path.join(__dirname, '..', 'backend-ny');
const ADMIN_USER = 'sarath_admin';
const ADMIN_PASS = 'NyeAdmin#2027';
const ADMIN_PASS_HASH = crypto.createHash('sha256').update(ADMIN_PASS).digest('hex');

// Valid tiny base64 JPEG-like payload (>100 bytes so size check passes)
const FAKE_JPEG_B64 = Buffer.alloc(180, 0xaa).toString('base64');
const FAKE_PHOTO_URL = `data:image/jpeg;base64,${FAKE_JPEG_B64}`;

function createNyHarness(options = {}) {
  const seedPath = ['newyear_db.seed.json', 'newyear_db.json.json']
    .map((f) => path.join(BACKEND_DIR, f))
    .find((p) => fs.existsSync(p));
  const seed = seedPath
    ? JSON.parse(fs.readFileSync(seedPath, 'utf8'))
    : { schemaVersion: 1, config: {}, users: [], adminSessions: [], campaigns: [], emailOutbox: [], stage2Slots: {} };
  let fileContent = JSON.stringify(options.initialDb || seed);
  const driveFiles = new Map();
  let nextFileNum = 1;
  const cacheStore = new Map();
  const propStore = new Map(
    Object.entries({
      DRIVE_FILE_ID: 'ny_db_file_1',
      GAMES_DRIVE_FILE_ID: 'ny_games_db_file_1',
      PHOTOS_FOLDER_ID: 'ny_photos_folder_1',
      APP_NAME: 'New Year Test Party',
      APP_URL: 'https://example.test/ny',
      SENDER_NAME: 'NYE Host',
      ADMIN_USERNAME: ADMIN_USER,
      ADMIN_PASSWORD_HASH: ADMIN_PASS_HASH,
      ...(options.properties || {}),
    })
  );
  let gamesFileContent = JSON.stringify({
    schemaVersion: 1,
    gameConfig: { isOpen: true, leaderboardFrozen: false, frozenAtIso: null, frozenSnapshot: null, maxTries: 3 },
    players: {},
    announcements: [],
    resetHistory: [],
  });
  const mockGamesDbFile = {
    getBlob: () => ({ getDataAsString: () => gamesFileContent }),
    setContent: (next) => {
      gamesFileContent = next;
    },
    getId: () => 'ny_games_db_file_1',
  };
  const sentEmails = [];
  const trashedFiles = [];
  let lockHeld = false;
  let remainingQuota = options.emailQuota !== undefined ? options.emailQuota : 100;
  let mailSendHook = options.mailSendHook || null;
  const fetchHook = options.fetchHook || null;

  const mockDbFile = {
    getBlob: () => ({ getDataAsString: () => fileContent }),
    setContent: (next) => {
      fileContent = next;
    },
  };

  const mockFolder = {
    getId: () => 'ny_photos_folder_1',
    getName: () => 'newyear_photos',
    getFiles: () => {
      const entries = Array.from(driveFiles.entries());
      let idx = 0;
      return {
        hasNext: () => idx < entries.length,
        next: () => {
          const [id, st] = entries[idx++];
          return {
            getId: () => id,
            getName: () => st.name,
            getSize: () => st.bytes.length,
            getMimeType: () => st.mimeType,
            isTrashed: () => trashedFiles.includes(id),
            getDateCreated: () => new Date(),
          };
        },
      };
    },
    createFile: (blob) => {
      const id = `drive_photo_${nextFileNum++}`;
      driveFiles.set(id, { bytes: blob._bytes, mimeType: blob._mime, name: blob._name });
      return { getId: () => id };
    },
  };

  const mockLock = {
    waitLock: () => {
      lockHeld = true;
    },
    hasLock: () => lockHeld,
    releaseLock: () => {
      lockHeld = false;
    },
  };

  const sandbox = {
    console: { log: () => {}, error: () => {} },
    Date,
    Math,
    JSON,
    Object,
    Array,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    parseInt,
    isNaN,
    isFinite,
    DriveApp: {
      getFileById: (id) => {
        if (id === 'ny_db_file_1') return mockDbFile;
        if (id === 'ny_games_db_file_1') return mockGamesDbFile;
        const stored = driveFiles.get(id);
        if (!stored) throw new Error('File not found: ' + id);
        return {
          getBlob: () => ({
            getBytes: () => stored.bytes,
            getContentType: () => stored.mimeType,
          }),
          getId: () => id,
          getName: () => stored.name,
          getSize: () => stored.bytes.length,
          isTrashed: () => trashedFiles.includes(id),
          getParents: () => {
            let sent = false;
            return {
              hasNext: () => !sent,
              next: () => {
                sent = true;
                return { getId: () => 'ny_photos_folder_1', getName: () => 'newyear_photos' };
              },
            };
          },
          setTrashed: (flag) => {
            if (flag) trashedFiles.push(id);
          },
        };
      },
      getFolderById: () => mockFolder,
    },
    LockService: { getScriptLock: () => mockLock },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => cacheStore.set(k, String(v)),
        remove: (k) => cacheStore.delete(k),
        getAll: (keys) => {
          const out = {};
          for (const k of keys) {
            if (cacheStore.has(k)) out[k] = cacheStore.get(k);
          }
          return out;
        },
        putAll: (map) => {
          for (const [k, v] of Object.entries(map)) {
            cacheStore.set(k, String(v));
          }
        },
        removeAll: (keys) => {
          for (const k of keys) cacheStore.delete(k);
        },
      }),
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propStore.has(k) ? propStore.get(k) : null),
      }),
    },
    MailApp: {
      getRemainingDailyQuota: () => remainingQuota,
      sendEmail: (payload) => {
        if (mailSendHook) mailSendHook(payload, sentEmails.length);
        remainingQuota -= 1;
        sentEmails.push(payload);
      },
    },
    UrlFetchApp: {
      fetch: (url, params) => {
        if (fetchHook) return fetchHook(url, params);
        throw new Error('Unexpected UrlFetchApp call in MailApp mode');
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
      getUuid: () => crypto.randomUUID(),
      computeDigest: (_alg, input) => {
        const buf = crypto.createHash('sha256').update(String(input), 'utf8').digest();
        return Array.from(buf, (b) => (b > 127 ? b - 256 : b));
      },
      base64Decode: (b64) => Array.from(Buffer.from(b64, 'base64')),
      base64Encode: (bytes) => Buffer.from(bytes.map((b) => (b < 0 ? b + 256 : b))).toString('base64'),
      newBlob: (bytes, mime, name) => ({ _bytes: bytes, _mime: mime, _name: name }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _text: txt,
        setMimeType() {
          return this;
        },
        getContent() {
          return txt;
        },
      }),
    },
  };

  vm.createContext(sandbox);
  for (const file of ['db.gs', 'auth.gs', 'mailer.gs', 'games.gs', 'drinks.gs', 'party.gs', 'main.gs']) {
    const code = fs.readFileSync(path.join(BACKEND_DIR, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }

  function call(action, payload = {}, token = '') {
    const raw = JSON.stringify({ action, token, payload });
    const res = sandbox.doPost({ postData: { contents: raw } });
    return JSON.parse(res.getContent());
  }

  return {
    call,
    sandbox,
    sentEmails,
    trashedFiles,
    cacheStore,
    getDb: () => JSON.parse(fileContent),
    setDb: (next) => {
      fileContent = JSON.stringify(next);
    },
    getGamesDb: () => JSON.parse(gamesFileContent),
    setGamesDb: (next) => {
      gamesFileContent = JSON.stringify(next);
      cacheStore.clear();
    },
    setMailHook: (fn) => {
      mailSendHook = fn;
    },
    setQuota: (q) => {
      remainingQuota = q;
    },
  };
}

function registerCompleteGuest(h, { username, phone, email, pin }) {
  const step1 = h.call('auth.registerStart', { username, phone, email, pin });
  assert.equal(step1.ok, true, JSON.stringify(step1));
  const token = step1.data.token;

  // Extract 6-digit verification OTP sent on signup
  const verifyEmail = h.sentEmails.find((e) => e.to === email.toLowerCase() && e.subject === 'Your party entry code');
  assert.ok(verifyEmail, 'Expected verification OTP email on signup');
  assert.ok(verifyEmail.htmlBody && verifyEmail.htmlBody.includes('Sree Eshwara Nilayam'), 'Expected branded HTML body');
  const otpMatch = /\b(\d{6})\b/.exec(verifyEmail.body);
  assert.ok(otpMatch, 'Expected 6-digit OTP in verification email');

  const verified = h.call('auth.verifyEmailOtp', { otp: otpMatch[1] }, token);
  assert.equal(verified.ok, true, JSON.stringify(verified));
  assert.equal(verified.data.state.me.emailVerified, true);

  const step2 = h.call(
    'photo.upload',
    { dataUrl: FAKE_PHOTO_URL, thumbDataUrl: FAKE_PHOTO_URL },
    token
  );
  assert.equal(step2.ok, true, JSON.stringify(step2));
  return { token, state: step2.data.state };
}

/* ==================== Registration & Uniqueness ==================== */

test('rejects duplicate phone/email/username and invalid inputs on server', () => {
  const h = createNyHarness();
  const r1 = h.call('auth.registerStart', {
    username: 'Alice_01',
    phone: '9876543210',
    email: 'ALICE@example.com',
    pin: '1234',
  });
  assert.equal(r1.ok, true);

  // Case-insensitive email & username + normalized phone (+91) must conflict
  const dup = h.call('auth.registerStart', {
    username: 'alice_01',
    phone: '+91 98765-43210',
    email: 'alice@example.com',
    pin: '9999', // different PIN must NOT leak or overwrite draft
  });
  assert.equal(dup.ok, false);

  // Separate user reusing just phone
  const dupPhone = h.call('auth.registerStart', {
    username: 'bob_01',
    phone: '09876543210',
    email: 'bob@example.com',
    pin: '4321',
  });
  assert.equal(dupPhone.ok, false);
  assert.equal(dupPhone.error.code, 'FIELD_TAKEN');
  assert.ok(dupPhone.error.details.fields.phone);

  // Invalid PIN lengths
  const badPin = h.call('auth.registerStart', {
    username: 'carol_01',
    phone: '9123456789',
    email: 'carol@example.com',
    pin: '12',
  });
  assert.equal(badPin.ok, false);
  assert.equal(badPin.error.code, 'INVALID_PIN');
});

test('resumable registration sends OTP first, allows fixing mistyped email, and sends Welcome once on completion', () => {
  const h = createNyHarness();
  const s1 = h.call('auth.registerStart', {
    username: 'sarath',
    phone: '9876543210',
    email: 'tyop@example.com',
    pin: '2027',
  });
  assert.equal(s1.ok, true);
  assert.equal(s1.data.state.me.emailVerified, false);
  assert.equal(s1.data.state.me.registrationStatus, 'pending_email_otp');
  assert.equal(h.sentEmails.length, 1); // OTP only, no welcome yet

  // Fix mistyped email before verifying -> sends fresh OTP to corrected address
  const fixed = h.call('auth.updatePendingEmail', { email: 'sarath@example.com' }, s1.data.token);
  assert.equal(fixed.ok, true);
  assert.equal(fixed.data.state.me.email, 'sarath@example.com');
  const otpMatch = /\b(\d{6})\b/.exec(h.sentEmails[h.sentEmails.length - 1].body);
  assert.ok(otpMatch);

  // Wrong OTP burns attempt
  const wrong = h.call('auth.verifyEmailOtp', { otp: '000000' === otpMatch[1] ? '111111' : '000000' }, s1.data.token);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.error.code, 'INVALID_OTP');

  // Correct OTP activates pending_photo
  const verified = h.call('auth.verifyEmailOtp', { otp: otpMatch[1] }, s1.data.token);
  assert.equal(verified.ok, true);
  assert.equal(verified.data.state.me.emailVerified, true);
  assert.equal(verified.data.state.me.registrationStatus, 'pending_photo');

  // Retry step 1 with same credentials -> resumes without duplicating
  const resumed = h.call('auth.registerStart', {
    username: 'sarath',
    phone: '9876543210',
    email: 'sarath@example.com',
    pin: '2027',
  });
  assert.equal(resumed.ok, true);
  assert.equal(resumed.data.resumed, true);
  assert.equal(h.getDb().users.length, 1);

  // Cannot enter RSVP before photo upload
  const blocked = h.call('rsvp.startOrResume', {}, resumed.data.token);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'REGISTRATION_INCOMPLETE');

  // Complete with photo upload -> Welcome email sent
  const up1 = h.call('photo.upload', { dataUrl: FAKE_PHOTO_URL, thumbDataUrl: FAKE_PHOTO_URL }, resumed.data.token);
  assert.equal(up1.ok, true);
  assert.equal(up1.data.state.me.registrationStatus, 'complete');
  const welcomes = h.sentEmails.filter((e) => /Welcome/i.test(e.subject));
  assert.equal(welcomes.length, 1);

  // Replacing photo trashes old files and does NOT re-send Welcome email
  const up2 = h.call('photo.upload', { dataUrl: FAKE_PHOTO_URL, thumbDataUrl: FAKE_PHOTO_URL }, resumed.data.token);
  assert.equal(up2.ok, true);
  assert.equal(h.sentEmails.filter((e) => /Welcome/i.test(e.subject)).length, 1);
  assert.equal(h.trashedFiles.length, 2);
});

/* ==================== Security: Hashed PINs, Lockout, Reset ==================== */

test('PIN is hashed with random salt and never stored raw; login works via phone or email', () => {
  const h = createNyHarness();
  registerCompleteGuest(h, {
    username: 'guest1',
    phone: '9876543211',
    email: 'guest1@example.com',
    pin: '482915',
  });
  const stored = h.getDb().users[0];
  assert.ok(stored.pinHash && stored.pinSalt);
  assert.notEqual(stored.pinHash, '482915');
  assert.equal(JSON.stringify(stored).includes('482915'), false);

  const byPhone = h.call('auth.login', { identifier: '9876543211', pin: '482915' });
  assert.equal(byPhone.ok, true);

  const byEmail = h.call('auth.login', { identifier: 'GUEST1@EXAMPLE.COM', pin: '482915' });
  assert.equal(byEmail.ok, true);
});

test('persistent lockout survives cache eviction after 5 wrong PIN attempts', () => {
  const h = createNyHarness();
  registerCompleteGuest(h, {
    username: 'lockeduser',
    phone: '9000000001',
    email: 'locked@example.com',
    pin: '1357',
  });

  for (let i = 0; i < 4; i++) {
    const fail = h.call('auth.login', { identifier: 'locked@example.com', pin: '0000' });
    assert.equal(fail.ok, false);
    assert.equal(fail.error.code, 'INVALID_CREDENTIALS');
  }

  const fifth = h.call('auth.login', { identifier: 'locked@example.com', pin: '0000' });
  assert.equal(fifth.ok, false);
  assert.equal(fifth.error.code, 'ACCOUNT_LOCKED');

  // Even after clearing CacheService completely, persisted user.auth lockout holds!
  h.cacheStore.clear();
  const stillLocked = h.call('auth.login', { identifier: 'locked@example.com', pin: '1357' });
  assert.equal(stillLocked.ok, false);
  assert.equal(stillLocked.error.code, 'ACCOUNT_LOCKED');
});

test('PIN reset by email unlocks account, revokes old sessions, and issues new session', () => {
  const h = createNyHarness();
  const guest = registerCompleteGuest(h, {
    username: 'resetme',
    phone: '9000000002',
    email: 'resetme@example.com',
    pin: '1111',
  });

  // Neutral response for unknown email
  const ghost = h.call('auth.requestPinReset', { email: 'nobody@example.com' });
  assert.equal(ghost.ok, true);

  // Lock the user first
  for (let i = 0; i < 5; i++) {
    h.call('auth.login', { identifier: 'resetme@example.com', pin: '9999' });
  }

  const req = h.call('auth.requestPinReset', { email: 'resetme@example.com' });
  assert.equal(req.ok, true);
  const resetEmail = h.sentEmails[h.sentEmails.length - 1];
  const otpMatch = /\b(\d{6})\b/.exec(resetEmail.body);
  assert.ok(otpMatch, 'Reset email should contain 6-digit OTP');

  const confirm = h.call('auth.confirmPinReset', {
    email: 'resetme@example.com',
    otp: otpMatch[1],
    newPin: '567890',
  });
  assert.equal(confirm.ok, true);

  // Old session must be revoked
  const oldState = h.call('user.getState', {}, guest.token);
  assert.equal(oldState.ok, false);
  assert.equal(oldState.error.code, 'UNAUTHORIZED');

  // New PIN logs in cleanly
  const relogin = h.call('auth.login', { identifier: '9000000002', pin: '567890' });
  assert.equal(relogin.ok, true);
});

/* ==================== RSVP 3-Act State Machine & No Emails ==================== */

test('RSVP enforces act order, same-act retry after No, max 1 neutral email per act per user, and change RSVP', () => {
  const h = createNyHarness();
  const g = registerCompleteGuest(h, {
    username: 'arjuna',
    phone: '9888888888',
    email: 'arjuna@example.com',
    pin: '2027',
  });
  h.sentEmails.length = 0; // ignore welcome email for count assertions

  // Illegal skip straight to Act 3
  const skip = h.call('rsvp.answerYes', { act: 3 }, g.token);
  assert.equal(skip.ok, false);
  assert.equal(skip.error.code, 'INVALID_TRANSITION');

  // Start -> Act 1 No -> exact popup + neutral subject email
  h.call('rsvp.startOrResume', {}, g.token);
  const no1a = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(no1a.ok, true);
  assert.equal(no1a.data.popup.message, 'Ano? Enna poyi OOmbikko!!');
  assert.equal(
    no1a.data.popup.translations.en,
    'In an authentic English: Oh, is it? Then go suck it!'
  );
  assert.equal(
    no1a.data.popup.translations.hi,
    'In an authentic Hindi: अच्छा? तो जा के चूस!'
  );
  assert.equal(no1a.data.state.rsvp.status, 'declined');
  assert.equal(no1a.data.emailStatus, 'sent');
  assert.equal(h.sentEmails.length, 1);
  assert.equal(h.sentEmails[0].subject, 'You said no?!');
  assert.match(h.sentEmails[0].body, /Da enna poyi oomb partykk varatha ninne urumb kadikatt/);
  assert.ok(h.sentEmails[0].htmlBody && h.sentEmails[0].htmlBody.includes('Da enna poyi oomb partykk varatha ninne urumb kadikatt'));

  // Retry Act 1 -> stays at Act 1, then hit No again -> NO duplicate email!
  const retry1 = h.call('rsvp.retryAct', { act: 1 }, g.token);
  assert.equal(retry1.ok, true);
  assert.equal(retry1.data.rsvp.currentAct, 1);
  const no1b = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(no1b.ok, true);
  assert.equal(no1b.data.emailAlreadySentForAct, true);
  assert.equal(h.sentEmails.length, 1);

  // Apologize & advance Act 1 -> Act 2 -> hit No -> apology keeps guest on Act 2 (NOT Act 1!)
  h.call('rsvp.retryAct', { act: 1 }, g.token);
  const yes1 = h.call('rsvp.answerYes', { act: 1 }, g.token);
  assert.equal(yes1.data.rsvp.currentAct, 2);

  const no2 = h.call('rsvp.answerNo', { act: 2 }, g.token);
  assert.equal(no2.ok, true);
  assert.equal(h.sentEmails.length, 2); // Act 2 gets its own single email
  const retry2 = h.call('rsvp.retryAct', { act: 2 }, g.token);
  assert.equal(retry2.data.rsvp.currentAct, 2); // must stay on Act 2!

  // Advance Act 2 -> Act 3 -> Finale invite email
  h.call('rsvp.answerYes', { act: 2 }, g.token);
  const yes3 = h.call('rsvp.answerYes', { act: 3 }, g.token);
  assert.equal(yes3.data.rsvp.status, 'confirmed');
  assert.equal(yes3.data.rsvp.currentAct, 'finale');
  assert.equal(h.sentEmails.length, 3); // invite email
  assert.equal(h.sentEmails[2].subject, 'You’re invited, arjuna! 🎉');
  assert.match(h.sentEmails[2].body, /31 December, Sree Eshwara Nilayam/);
  assert.equal(/6:00 PM/i.test(h.sentEmails[2].body), false);
  assert.equal(/6:00 PM/i.test(h.sentEmails[2].htmlBody), false);
  assert.ok(h.sentEmails[2].htmlBody && h.sentEmails[2].htmlBody.includes('Play the game'));

  // Idempotent double-tap on Act 3 Yes does NOT duplicate confirmed email
  const yes3dup = h.call('rsvp.answerYes', { act: 3 }, g.token);
  assert.equal(yes3dup.ok, true);
  assert.equal(h.sentEmails.length, 3);

  // Change RSVP -> restarts cycle while STILL preventing duplicate No email for Act 1!
  const changed = h.call('rsvp.changeAnswer', {}, g.token);
  assert.equal(changed.data.rsvp.status, 'in_progress');
  assert.equal(changed.data.rsvp.currentAct, 1);
  const no1AfterChange = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(no1AfterChange.data.emailAlreadySentForAct, true);
  assert.equal(h.sentEmails.length, 3);
});

/* ==================== Admin RBAC, Projector Safety & Email Queue ==================== */

test('admin RBAC blocks guest tokens and projector endpoint leaks zero emails or phones', () => {
  const h = createNyHarness();
  const g = registerCompleteGuest(h, {
    username: 'guest_secret',
    phone: '9777777777',
    email: 'secret.contact@example.com',
    pin: '2468',
  });
  h.call('rsvp.startOrResume', {}, g.token);
  h.call('rsvp.answerYes', { act: 1 }, g.token);
  h.call('rsvp.answerYes', { act: 2 }, g.token);
  h.call('rsvp.answerYes', { act: 3 }, g.token);

  // Guest token MUST fail on every admin endpoint
  assert.equal(h.call('admin.getGuests', {}, g.token).ok, false);
  assert.equal(h.call('admin.getProjectorStats', {}, g.token).ok, false);
  assert.equal(h.call('admin.createCampaign', { template: 'reminder', audience: 'all', subject: 'hi', bodyText: 'yo' }, g.token).ok, false);

  // Wrong admin password fails
  assert.equal(h.call('admin.login', { username: ADMIN_USER, password: 'wrong' }).ok, false);

  // Proper admin login works
  const adminLogin = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS });
  assert.equal(adminLogin.ok, true);
  const adminToken = adminLogin.data.token;

  // Admin token cannot be abused as guest token
  assert.equal(h.call('user.getState', {}, adminToken).ok, false);

  // Projector stats MUST NOT contain phone or email anywhere in JSON!
  const proj = h.call('admin.getProjectorStats', {}, adminToken);
  assert.equal(proj.ok, true);
  assert.equal(proj.data.confirmed, 1);
  const serialized = JSON.stringify(proj.data);
  assert.equal(serialized.includes('secret.contact@example.com'), false);
  assert.equal(serialized.includes('9777777777'), false);
  assert.equal(serialized.includes('guest_secret'), true);

  // Guest list DOES include contact details for admin
  const list = h.call('admin.getGuests', { query: 'guest_secret' }, adminToken);
  assert.equal(list.data.guests.length, 1);
  assert.equal(list.data.guests[0].email, 'secret.contact@example.com');
});

test('email scheduler respects IST timestamps, retries failures, and prevents duplicates', () => {
  const h = createNyHarness();
  registerCompleteGuest(h, { username: 'u_a', phone: '9111111111', email: 'a@example.com', pin: '1234' });
  registerCompleteGuest(h, { username: 'u_b', phone: '9222222222', email: 'b@example.com', pin: '1234' });
  h.sentEmails.length = 0;

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;

  // Schedule far in the future (IST) -> must NOT send yet
  const future = h.call(
    'admin.createCampaign',
    {
      template: 'reminder',
      audience: 'all',
      subject: 'NYE Reminder',
      bodyText: 'Hey {{username}}!',
      sendNow: false,
      scheduledForIst: '2099-12-31T18:00:00+05:30',
    },
    adminToken
  );
  assert.equal(future.ok, true);
  assert.equal(future.data.queuedCount, 2);
  h.sandbox.processEmailQueue();
  assert.equal(h.sentEmails.length, 0);

  // Simulate transient mail failure on first immediate campaign send
  let failOnce = true;
  h.setMailHook((payload) => {
    if (payload.to === 'a@example.com' && failOnce) {
      failOnce = false;
      throw new Error('Temporary SMTP failure');
    }
  });

  const nowCmp = h.call(
    'admin.createCampaign',
    {
      template: 'custom',
      audience: 'all',
      subject: 'Party Update',
      bodyText: 'Doors open at 8 PM IST',
      sendNow: true,
    },
    adminToken
  );
  assert.equal(nowCmp.ok, true);
  assert.equal(nowCmp.data.dispatched.sent, 1);
  assert.equal(nowCmp.data.dispatched.failed, 1);

  const logs = h.call('admin.getEmailLogs', {}, adminToken).data.logs;
  const failedRow = logs.find((l) => l.status === 'failed');
  assert.ok(failedRow);

  // Retry failed entry -> succeeds without re-sending already-sent recipient!
  const retryRes = h.call('admin.retryEmail', { emailId: failedRow.id }, adminToken);
  assert.equal(retryRes.ok, true);
  assert.equal(retryRes.data.result.sent, 1);
  assert.equal(h.sentEmails.filter((e) => e.subject === 'Party Update').length, 2);
});

/* ==================== New Regression Tests (Bugs 1, 2, 3, 6) ==================== */

test('failed "No" email is NOT permanently locked out and retries cleanly on next "No"', () => {
  const h = createNyHarness();
  const g = registerCompleteGuest(h, {
    username: 'retry_no_user',
    phone: '9666666666',
    email: 'retryno@example.com',
    pin: '2027',
  });
  h.sentEmails.length = 0;

  h.call('rsvp.startOrResume', {}, g.token);

  // First No email fails transiently
  let shouldFail = true;
  h.setMailHook(() => {
    if (shouldFail) {
      shouldFail = false;
      throw new Error('MailApp transient outage');
    }
  });
  const firstNo = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(firstNo.ok, true);
  assert.equal(firstNo.data.emailStatus, 'failed');
  assert.equal(h.sentEmails.length, 0);

  // User retries Step 1 and hits No again -> MUST retry & deliver!
  h.call('rsvp.retryAct', { act: 1 }, g.token);
  const secondNo = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(secondNo.ok, true);
  assert.equal(secondNo.data.emailStatus, 'sent');
  assert.equal(h.sentEmails.length, 1);
  assert.equal(h.sentEmails[0].subject, 'You said no?!');
  assert.match(h.sentEmails[0].body, /Da enna poyi oomb partykk varatha ninne urumb kadikatt/);

  // Third No on same step -> NOW deduped properly!
  h.call('rsvp.retryAct', { act: 1 }, g.token);
  const thirdNo = h.call('rsvp.answerNo', { act: 1 }, g.token);
  assert.equal(thirdNo.data.emailStatus, 'already_sent');
  assert.equal(h.sentEmails.length, 1);
});

test('existing user without emailVerified keeps data and verifies once at next PIN login', () => {
  const h = createNyHarness();
  const g = registerCompleteGuest(h, {
    username: 'legacy_guest',
    phone: '9555555555',
    email: 'legacy@example.com',
    pin: '4321',
  });
  h.call('rsvp.startOrResume', {}, g.token);
  h.call('rsvp.answerYes', { act: 1 }, g.token);

  // Simulate pre-OTP existing user record (emailVerified missing)
  const db = h.getDb();
  delete db.users[0].emailVerified;
  h.setDb(db);
  h.sentEmails.length = 0;

  const login1 = h.call('auth.login', { identifier: 'legacy@example.com', pin: '4321' });
  assert.equal(login1.ok, true);
  assert.equal(login1.data.requiresEmailVerification, true);
  assert.equal(login1.data.state.rsvp.currentAct, 2); // progress preserved!
  const otpMatch = /\b(\d{6})\b/.exec(h.sentEmails[0].body);
  assert.ok(otpMatch);

  const verified = h.call('auth.verifyEmailOtp', { otp: otpMatch[1] }, login1.data.token);
  assert.equal(verified.ok, true);
  assert.equal(verified.data.state.me.emailVerified, true);
  assert.equal(verified.data.state.me.registrationStatus, 'complete'); // photo preserved!
  assert.equal(verified.data.state.rsvp.currentAct, 2);

  // Subsequent login stays purely PIN-based!
  const login2 = h.call('auth.login', { identifier: '9555555555', pin: '4321' });
  assert.equal(login2.ok, true);
  assert.equal(login2.data.requiresEmailVerification, false);
});

test('meta.time returns server clock and Jan 1 2027 00:00 IST target; admin.testNoEmail works', () => {
  const h = createNyHarness();
  const timeRes = h.call('meta.time');
  assert.equal(timeRes.ok, true);
  assert.equal(timeRes.data.countdownTargetIso, '2027-01-01T00:00:00+05:30');
  assert.ok(!isNaN(Date.parse(timeRes.data.serverNowIso)));

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  for (const act of [1, 2, 3]) {
    const t = h.call('admin.testNoEmail', { toEmail: 'qa@example.com', act }, adminToken);
    assert.equal(t.ok, true);
    assert.equal(t.data.status, 'sent');
  }
  assert.equal(h.sentEmails.length, 3);
});

test('admin.checkStorage reports Drive folder contents and matches user photo fileIds', () => {
  const h = createNyHarness();
  registerCompleteGuest(h, {
    username: 'pic_user',
    phone: '9444444444',
    email: 'pic@example.com',
    pin: '2027',
  });
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const diag = h.call('admin.checkStorage', {}, adminToken);
  assert.equal(diag.ok, true);
  assert.equal(diag.data.folder.folderName, 'newyear_photos');
  assert.equal(diag.data.folder.fileCount, 2); // main + thumb
  assert.equal(diag.data.users[0].main.exists, true);
  assert.equal(diag.data.users[0].main.trashed, false);
});

/* ==================== Part 2: Road to the Party Game Tests ==================== */

test('game enforces confirmed-only access, practice run, 3-try limit, idempotent retry, anti-cheat, tie-break & allergy privacy', () => {
  const h = createNyHarness();
  const p1 = registerCompleteGuest(h, {
    username: 'racer_one',
    phone: '9333333331',
    email: 'r1@example.com',
    pin: '2027',
  });
  const p2 = registerCompleteGuest(h, {
    username: 'racer_two',
    phone: '9333333332',
    email: 'r2@example.com',
    pin: '2027',
  });

  // Unconfirmed guest CANNOT start a run
  const locked = h.call('game.startRun', { ride: 'cab', bottle: 'water', isPractice: false }, p1.token);
  assert.equal(locked.ok, false);
  assert.equal(locked.error.code, 'GAME_LOCKED');

  // Confirm both guests
  for (const g of [p1, p2]) {
    h.call('rsvp.startOrResume', {}, g.token);
    h.call('rsvp.answerYes', { act: 1 }, g.token);
    h.call('rsvp.answerYes', { act: 2 }, g.token);
    h.call('rsvp.answerYes', { act: 3 }, g.token);
  }
  h.sentEmails.length = 0;

  // Save food + private allergy (never leaked publicly!)
  const pref1 = h.call(
    'game.savePreferences',
    { food: 'veg', allergies: { none: false, presets: ['Peanuts'], otherText: 'Severe shellfish allergy' } },
    p1.token
  );
  assert.equal(pref1.ok, true);
  h.call('game.savePreferences', { food: 'non_veg', allergies: { none: true } }, p2.token);

  // Practice run does NOT burn a try
  const pracStart = h.call('game.startRun', { ride: 'bike', bottle: 'water', isPractice: true }, p1.token);
  assert.equal(pracStart.ok, true);
  const pracFin = h.call('game.finishRun', { runId: pracStart.data.run.runId, distance: 120, bottles: 5 }, p1.token);
  assert.equal(pracFin.ok, true);
  assert.equal(pracFin.data.player.triesUsed, 0);
  assert.equal(pracFin.data.player.practiceCompleted, true);

  // Crash/abandon before finish does NOT burn a try!
  const crashStart = h.call('game.startRun', { ride: 'auto', bottle: 'alcohol', isPractice: false }, p1.token);
  assert.equal(crashStart.ok, true);
  assert.equal(crashStart.data.triesUsed, 0);

  // Fabricated impossible score is REJECTED
  const cheat = h.call('game.finishRun', { runId: crashStart.data.run.runId, distance: 99999, bottles: 10 }, p1.token);
  assert.equal(cheat.ok, false);
  assert.equal(cheat.error.code, 'SCORE_REJECTED');

  // 3 legitimate tries for racer_one (best = 100 + 5 = 105)
  const scores1 = [
    { d: 80, b: 2 },
    { d: 100, b: 5 }, // best = 105
    { d: 50, b: 1 },
  ];
  let lastRunId = '';
  for (const s of scores1) {
    const st = h.call('game.startRun', { ride: 'bike', bottle: 'water', isPractice: false }, p1.token);
    assert.equal(st.ok, true);
    const fin = h.call('game.finishRun', { runId: st.data.run.runId, distance: s.d, bottles: s.b }, p1.token);
    assert.equal(fin.ok, true);
    lastRunId = st.data.run.runId;
  }

  // Idempotent duplicate finish on run #3 does NOT burn extra try or double-email!
  const dupFin = h.call('game.finishRun', { runId: lastRunId, distance: 50, bottles: 1 }, p1.token);
  assert.equal(dupFin.ok, true);
  assert.equal(dupFin.data.duplicate, true);
  assert.equal(dupFin.data.player.triesUsed, 3);
  assert.equal(dupFin.data.player.playerType, 'Hydration Hero'); // bike:water:veg

  // Final invite email sent ONCE with 31 Dec, 6:00 PM onwards, Sree Eshwara Nilayam & Maps link
  const invites = h.sentEmails.filter((e) => e.to === 'r1@example.com' && /officially invited/i.test(e.subject));
  assert.equal(invites.length, 1);
  assert.match(invites[0].body, /6:00 PM onwards/);
  assert.match(invites[0].body, /https:\/\/maps\.app\.goo\.gl\/5Vk1uhMbb3ji4iBC8/);

  // 4th try blocked strictly!
  const fourth = h.call('game.startRun', { ride: 'cab', bottle: 'alcohol', isPractice: false }, p1.token);
  assert.equal(fourth.ok, false);
  assert.equal(fourth.error.code, 'NO_TRIES_LEFT');

  // racer_two ties at 105 LATER -> racer_one MUST rank #1!
  const st2 = h.call('game.startRun', { ride: 'cab', bottle: 'alcohol', isPractice: false }, p2.token);
  h.call('game.finishRun', { runId: st2.data.run.runId, distance: 100, bottles: 5 }, p2.token);

  const pubLb = h.call('game.getLeaderboard', {}, p1.token);
  assert.equal(pubLb.ok, true);
  assert.equal(pubLb.data.leaderboard[0].username, 'racer_one');
  assert.equal(pubLb.data.leaderboard[0].rank, 1);
  assert.equal(pubLb.data.leaderboard[1].username, 'racer_two');
  assert.equal(pubLb.data.leaderboard[1].rank, 2);

  // Public leaderboard & Projector leak ZERO emails, phones, OR allergies!
  const pubJson = JSON.stringify(pubLb.data);
  assert.equal(pubJson.includes('Peanuts'), false);
  assert.equal(pubJson.includes('shellfish'), false);
  assert.equal(pubJson.includes('r1@example.com'), false);
  assert.equal(pubJson.includes('9333333331'), false);

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const projLb = h.call('admin.getProjectorLeaderboard', {}, adminToken);
  const projJson = JSON.stringify(projLb.data);
  assert.equal(projJson.includes('Peanuts'), false);
  assert.equal(projJson.includes('shellfish'), false);
  assert.equal(projJson.includes('r1@example.com'), false);

  // Admin overview DOES see private allergy list + export works
  const overview = h.call('admin.getGameOverview', {}, adminToken);
  assert.equal(overview.data.analytics.foods.veg, 1);
  assert.equal(overview.data.analytics.foods.non_veg, 1);
  assert.ok(JSON.stringify(overview.data.analytics.allergyList).includes('Severe shellfish allergy'));

  const csv = h.call('admin.exportAllergies', { format: 'csv' }, adminToken);
  assert.equal(csv.ok, true);
  assert.match(csv.data.content, /Peanuts/);

  // Freeze leaderboard, create announcement with email, and reset guest tries
  const freeze = h.call('admin.updateGameConfig', { leaderboardFrozen: true, isOpen: false }, adminToken);
  assert.equal(freeze.data.leaderboardFrozen, true);

  const ann = h.call(
    'admin.createAnnouncement',
    { title: 'Parking Note', body: 'Park near the main gate!', sendEmail: true, audience: 'confirmed' },
    adminToken
  );
  assert.equal(ann.ok, true);
  assert.equal(ann.data.emailedCount, 2);

  const reset = h.call('admin.resetGuestTries', { userId: p1.state.me.id, reason: 'Glitch' }, adminToken);
  assert.equal(reset.ok, true);
});

test('20 parallel users: zero lost updates, accurate leaderboard & cache invalidation', () => {
  const h = createNyHarness({ emailQuota: 500 });
  const users = [];

  for (let i = 1; i <= 20; i++) {
    const padded = String(i).padStart(2, '0');
    const u = registerCompleteGuest(h, {
      username: `guest_${padded}`,
      phone: `98000000${padded}`,
      email: `guest${padded}@example.com`,
      pin: '2027',
    });
    h.call('rsvp.startOrResume', {}, u.token);
    h.call('rsvp.answerYes', { act: 1 }, u.token);
    h.call('rsvp.answerYes', { act: 2 }, u.token);
    h.call('rsvp.answerYes', { act: 3 }, u.token);
    h.call('game.savePreferences', { food: i % 2 === 0 ? 'veg' : 'non_veg', allergies: { none: true } }, u.token);
    const st = h.call('game.startRun', { ride: i % 3 === 0 ? 'auto' : i % 2 === 0 ? 'bike' : 'cab', bottle: i % 2 === 0 ? 'water' : 'alcohol', isPractice: false }, u.token);
    const fin = h.call('game.finishRun', { runId: st.data.run.runId, distance: i * 10, bottles: i % 5 }, u.token);
    assert.equal(fin.ok, true);
    users.push({ ...u, expectedScore: i * 10 + (i % 5) });
  }

  assert.equal(h.getDb().users.length, 20);
  const lb = h.call('game.getLeaderboard', {}, users[0].token);
  assert.equal(lb.ok, true);
  assert.equal(lb.data.leaderboard.length, 20);
  assert.equal(lb.data.leaderboard[0].username, 'guest_20');
  assert.equal(lb.data.leaderboard[0].score, 200);
  assert.equal(lb.data.leaderboard[19].username, 'guest_01');

  // Calling meta.time repeatedly serves cached config cleanly
  const t1 = h.call('meta.time');
  const t2 = h.call('meta.time');
  assert.equal(t1.data.countdownTargetIso, t2.data.countdownTargetIso);
  assert.ok(h.cacheStore.has('ny_meta_cfg_v1'));
  assert.ok(h.cacheStore.has('ny_lb_cache_v1'));
});

test('rsvp.answerYes is idempotent for acts 1, 2, 3 after confirmation and No->retry->Yes sequence succeeds', () => {
  const h = createNyHarness();
  const g = registerCompleteGuest(h, {
    username: 'rapid_tap_user',
    phone: '9700000001',
    email: 'rapid@example.com',
    pin: '2027',
  });
  h.call('rsvp.startOrResume', {}, g.token);
  assert.equal(h.call('rsvp.answerNo', { act: 1 }, g.token).ok, true);
  assert.equal(h.call('rsvp.retryAct', { act: 1 }, g.token).ok, true);
  assert.equal(h.call('rsvp.answerYes', { act: 1 }, g.token).ok, true);
  assert.equal(h.call('rsvp.answerYes', { act: 2 }, g.token).ok, true);
  assert.equal(h.call('rsvp.answerYes', { act: 3 }, g.token).ok, true);

  // Delayed/retried earlier act requests after confirmation must NOT throw INVALID_TRANSITION
  assert.equal(h.call('rsvp.answerYes', { act: 1 }, g.token).ok, true);
  assert.equal(h.call('rsvp.answerYes', { act: 2 }, g.token).ok, true);
  assert.equal(h.call('rsvp.answerYes', { act: 3 }, g.token).ok, true);
});

test('drinks check: underage fallback, 1-record upsert, validation, cutoff lock, admin totals, zero leaks & email dedupe', () => {
  const h = createNyHarness();
  const u1 = registerCompleteGuest(h, {
    username: 'byob_guest',
    phone: '9711111111',
    email: 'byob@example.com',
    pin: '2027',
  });
  const u2 = registerCompleteGuest(h, {
    username: 'host_guest',
    phone: '9722222222',
    email: 'host@example.com',
    pin: '2027',
  });
  const u3 = registerCompleteGuest(h, {
    username: 'chill_guest',
    phone: '9733333333',
    email: 'chill@example.com',
    pin: '2027',
  });

  // Confirm u1 & u2 so invite blast targets them
  for (const g of [u1, u2]) {
    h.call('rsvp.startOrResume', {}, g.token);
    h.call('rsvp.answerYes', { act: 1 }, g.token);
    h.call('rsvp.answerYes', { act: 2 }, g.token);
    h.call('rsvp.answerYes', { act: 3 }, g.token);
  }
  h.sentEmails.length = 0;

  // Enable optional ageCheck toggle for underage redirect test
  const adminTokenPre = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const initCfg = h.call('admin.getDrinksOverview', {}, adminTokenPre).data.config;
  h.call('admin.updateDrinksConfig', { ...initCfg, toggles: { ...initCfg.toggles, ageCheck: true } }, adminTokenPre);

  // Underage "drinker" gets safely redirected to non-alcoholic (no alcohol fields stored!)
  const under = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: false,
      byob: false,
      drinks: [{ type: 'beer', brand: 'Kingfisher', quantity: 2 }],
      nonAlcoholicChoice: 'Fresh lime soda',
      plannedDrinks: 5,
    },
    u3.token
  );
  assert.equal(under.ok, true);
  assert.equal(under.data.response.isDrinker, false);
  assert.equal(under.data.response.drinks.length, 0);
  assert.equal(under.data.response.nonAlcoholicChoice, 'Fresh lime soda');

  // Validation rejects out-of-range plannedDrinks & invalid drink type
  const badSlider = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: true,
      byob: true,
      drinks: [{ type: 'beer', brand: 'Corona', quantity: 2 }],
      plannedDrinks: 99,
    },
    u1.token
  );
  assert.equal(badSlider.ok, false);
  assert.equal(badSlider.error.code, 'INVALID_PLANNED_DRINKS');

  const badType = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: true,
      byob: true,
      drinks: [{ type: 'absinthe_fake', brand: 'X', quantity: 1 }],
      plannedDrinks: 2,
    },
    u1.token
  );
  assert.equal(badType.ok, false);
  assert.equal(badType.error.code, 'INVALID_DRINK_TYPE');

  // Save BYOB record, then EDIT -> strictly 1 record per user (createdAt preserved, no duplicate!)
  const firstByob = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: true,
      byob: true,
      drinks: [{ type: 'beer', brand: 'Kingfisher', quantity: 3 }],
      plannedDrinks: 4,
    },
    u1.token
  );
  assert.equal(firstByob.ok, true);
  const createdAt1 = firstByob.data.response.createdAt;

  const editedByob = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: true,
      byob: true,
      drinks: [
        { type: 'beer', brand: 'Heineken', quantity: 4 },
        { type: 'liquor', brand: 'Whisky', quantity: 1 },
      ],
      plannedDrinks: 9,
    },
    u1.token
  );
  assert.equal(editedByob.ok, true);
  assert.equal(editedByob.data.response.createdAt, createdAt1);
  assert.equal(Object.keys(h.getDb().drinksResponses).length, 2);

  // Host-supplied guest
  const hostSave = h.call(
    'drinks.save',
    {
      isDrinker: true,
      ageConfirmed: true,
      byob: false,
      drinks: [{ type: 'liquor', brand: 'Gin', quantity: 1 }],
      mixer: 'Tonic',
      plannedDrinks: 6,
    },
    u2.token
  );
  assert.equal(hostSave.ok, true);

  // Guest token CANNOT hit admin drinks overview
  assert.equal(h.call('admin.getDrinksOverview', {}, u1.token).ok, false);

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const overview = h.call('admin.getDrinksOverview', {}, adminToken);
  assert.equal(overview.ok, true);
  assert.equal(overview.data.stats.responded, 3);
  assert.equal(overview.data.stats.pending, 0);
  assert.equal(overview.data.stats.drinkers, 2);
  assert.equal(overview.data.stats.nonDrinkers, 1);
  assert.equal(overview.data.stats.byob, 1);
  assert.equal(overview.data.stats.hostSupplied, 1);
  assert.equal(overview.data.stats.totalPlannedDrinks, 15);
  assert.equal(overview.data.byobSummary.totalsByType.beer.bottles, 4);
  assert.equal(overview.data.byobSummary.totalsByType.beer.brands.Heineken, 4);
  assert.equal(overview.data.byobSummary.totalsByType.liquor.bottles, 1);
  assert.equal(overview.data.shoppingList.byType.liquor.brands.Gin, 1);
  assert.equal(overview.data.shoppingList.mixers.Tonic, 1);
  assert.equal(overview.data.shoppingList.nonAlcoholic['Fresh lime soda'], 1);

  // Export CSV works
  const csv = h.call('admin.exportDrinks', { format: 'csv' }, adminToken);
  assert.equal(csv.ok, true);
  assert.match(csv.data.content, /Heinekenx4/);
  assert.match(csv.data.content, /Fresh lime soda/);

  // Projector leaks ZERO drink answers!
  const proj = JSON.stringify(h.call('admin.getProjectorStats', {}, adminToken).data);
  assert.equal(proj.includes('Heineken'), false);
  assert.equal(proj.includes('Gin'), false);
  assert.equal(proj.includes('Fresh lime soda'), false);

  // Past cutoff blocks edits strictly on server
  const pastCfg = { ...overview.data.config, editCutoffIst: '2020-01-01T00:00:00+05:30' };
  const updCfg = h.call('admin.updateDrinksConfig', pastCfg, adminToken);
  assert.equal(updCfg.ok, true);
  const blocked = h.call(
    'drinks.save',
    { isDrinker: false, nonAlcoholicChoice: 'Juice' },
    u3.token
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'DRINKS_CUTOFF');

  // One-time invite blast targets only confirmed guests who have NOT responded yet & dedupes
  const u4 = registerCompleteGuest(h, {
    username: 'pending_drink',
    phone: '9744444444',
    email: 'pending@example.com',
    pin: '2027',
  });
  h.call('rsvp.startOrResume', {}, u4.token);
  h.call('rsvp.answerYes', { act: 1 }, u4.token);
  h.call('rsvp.answerYes', { act: 2 }, u4.token);
  h.call('rsvp.answerYes', { act: 3 }, u4.token);
  h.sentEmails.length = 0;

  const blast1 = h.call('admin.sendDrinksReminder', { mode: 'invite' }, adminToken);
  assert.equal(blast1.data.queuedCount, 1);
  assert.equal(h.sentEmails.length, 1);
  assert.match(h.sentEmails[0].htmlBody, /#\/drinks/);

  const blast2 = h.call('admin.sendDrinksReminder', { mode: 'invite' }, adminToken);
  assert.equal(blast2.data.queuedCount, 0);
  assert.equal(h.sentEmails.length, 1);
});

test('17. Game pendingRuns recovers delayed finishRun even after a newer startRun, rejects forged IDs', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, {
    username: 'retry_runner',
    phone: '9755555551',
    email: 'retryrunner@example.com',
    pin: '2027',
  });
  h.call('rsvp.startOrResume', {}, u.token);
  h.call('rsvp.answerYes', { act: 1 }, u.token);
  h.call('rsvp.answerYes', { act: 2 }, u.token);
  h.call('rsvp.answerYes', { act: 3 }, u.token);

  assert.equal(
    h.call('game.savePreferences', { food: 'veg', allergies: { none: true } }, u.token).ok,
    true
  );

  // Start run 1 (dropped response simulation), then start run 2 before run 1 finishes
  const r1 = h.call('game.startRun', { ride: 'cab', bottle: 'water', isPractice: false }, u.token);
  assert.equal(r1.ok, true);
  const run1Id = r1.data.run.runId;

  const r2 = h.call('game.startRun', { ride: 'bike', bottle: 'alcohol', isPractice: false }, u.token);
  assert.equal(r2.ok, true);
  const run2Id = r2.data.run.runId;
  assert.notEqual(run1Id, run2Id);

  // Delayed finish for run 1 MUST STILL SUCCEED via pendingRuns!
  const f1 = h.call(
    'game.finishRun',
    { runId: run1Id, distance: 42, bottles: 4, hitObstacle: 'pothole' },
    u.token
  );
  assert.equal(f1.ok, true);
  assert.equal(f1.data.run.score, 46);
  assert.equal(f1.data.player.triesUsed, 1);

  // Forged runId MUST still be rejected
  const forged = h.call(
    'game.finishRun',
    { runId: 'run_forged_999', distance: 10, bottles: 1, hitObstacle: 'police' },
    u.token
  );
  assert.equal(forged.ok, false);
  assert.equal(forged.error.code, 'RUN_NOT_FOUND');

  // Finishing run 2 works normally and increments triesUsed to 2
  const f2 = h.call(
    'game.finishRun',
    { runId: run2Id, distance: 55, bottles: 5, hitObstacle: 'police' },
    u.token
  );
  assert.equal(f2.ok, true);
  assert.equal(f2.data.player.triesUsed, 2);
  assert.equal(f2.data.player.bestScore, 60);

  // Re-sending run 1 is idempotent and does NOT double-count tries
  const dup = h.call(
    'game.finishRun',
    { runId: run1Id, distance: 42, bottles: 4, hitObstacle: 'pothole' },
    u.token
  );
  assert.equal(dup.ok, true);
  assert.equal(dup.data.duplicate, true);
  assert.equal(dup.data.player.triesUsed, 2);
});

test('18. Snapshot cache invalidates immediately on logout and mutating RSVP/drinks writes', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, {
    username: 'cache_user',
    phone: '9755555552',
    email: 'cacheuser@example.com',
    pin: '2027',
  });

  // Prime snapshot cache
  const s1 = h.call('user.getState', {}, u.token);
  assert.equal(s1.ok, true);
  assert.equal(s1.data.rsvp.status, 'not_started');

  // Mutate RSVP -> cache must invalidate immediately
  assert.equal(h.call('rsvp.startOrResume', {}, u.token).ok, true);
  const s2 = h.call('user.getState', {}, u.token);
  assert.equal(s2.ok, true);
  assert.equal(s2.data.rsvp.status, 'in_progress');

  // Logout -> revoked token must immediately fail on cached read
  assert.equal(h.call('auth.logout', {}, u.token).ok, true);
  const s3 = h.call('user.getState', {}, u.token);
  assert.equal(s3.ok, false);
  assert.equal(s3.error.code, 'UNAUTHORIZED');
});

test('19. Batch leaderboard photos returns cached thumbnails for multiple users in one call', () => {
  const h = createNyHarness();
  const u1 = registerCompleteGuest(h, {
    username: 'batch_one',
    phone: '9755555553',
    email: 'batch1@example.com',
    pin: '2027',
  });
  const u2 = registerCompleteGuest(h, {
    username: 'batch_two',
    phone: '9755555554',
    email: 'batch2@example.com',
    pin: '2027',
  });

  const resp1 = h.call(
    'game.getLeaderboardPhotos',
    { userIds: [u1.state.me.id, u2.state.me.id] },
    u1.token
  );
  assert.equal(resp1.ok, true);
  assert.ok(resp1.data.photos[u1.state.me.id].startsWith('data:image/'));
  assert.ok(resp1.data.photos[u2.state.me.id].startsWith('data:image/'));

  // Repeat hits cache cleanly
  const resp2 = h.call(
    'game.getLeaderboardPhotos',
    { userIds: [u1.state.me.id, u2.state.me.id] },
    u2.token
  );
  assert.equal(resp2.ok, true);
  assert.equal(resp2.data.photos[u1.state.me.id], resp1.data.photos[u1.state.me.id]);
});

test('20. Brevo provider adapter sends v3 SMTP API payload and handles HTTP 429 quota deferral', () => {
  const calls = [];
  let force429 = false;
  const h = createNyHarness({
    properties: {
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'xkeysib-test-key',
      SENDER_EMAIL: 'host@gmail.com',
      REPLY_TO_EMAIL: 'reply@gmail.com',
    },
    fetchHook: (url, params) => {
      calls.push({ url, params });
      return {
        getResponseCode: () => (force429 ? 429 : 201),
        getContentText: () => (force429 ? '{"message":"too many requests"}' : '{"messageId":"m1"}'),
      };
    },
  });

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const testRes = h.call('admin.testNoEmail', { toEmail: 'guest@example.com', act: 1 }, adminToken);
  assert.equal(testRes.ok, true);
  assert.equal(testRes.data.provider, 'brevo');
  assert.equal(testRes.data.remainingQuota, 300);
  assert.equal(testRes.data.status, 'sent');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0].params.headers['api-key'], 'xkeysib-test-key');
  const body = JSON.parse(calls[0].params.payload);
  assert.equal(body.sender.email, 'host@gmail.com');
  assert.equal(body.replyTo.email, 'reply@gmail.com');
  assert.equal(body.to[0].email, 'guest@example.com');
  assert.ok(body.htmlContent && body.textContent);

  // HTTP 429 defers cleanly as pending/quotaExceeded rather than losing email
  force429 = true;
  const throttled = h.call('admin.testNoEmail', { toEmail: 'guest2@example.com', act: 2 }, adminToken);
  assert.equal(throttled.ok, true);
  assert.equal(throttled.data.status, 'pending');
});

test('21. Part 3: 10-game rehearsal, Game 1 suggestion, 5/3/1 sum, and standard tie ranking (1,1,3)', () => {
  const h = createNyHarness();
  const a = registerCompleteGuest(h, { username: 'alpha', phone: '9800000001', email: 'alpha@example.com', pin: '2027' });
  const b = registerCompleteGuest(h, { username: 'bravo', phone: '9800000002', email: 'bravo@example.com', pin: '2027' });
  const c = registerCompleteGuest(h, { username: 'charlie', phone: '9800000003', email: 'charlie@example.com', pin: '2027' });
  const d = registerCompleteGuest(h, { username: 'delta', phone: '9800000004', email: 'delta@example.com', pin: '2027' });

  // Confirm all & score Game 1 online
  for (const [u, dist] of [[a, 80], [b, 60], [c, 40]]) {
    h.call('rsvp.startOrResume', {}, u.token);
    h.call('rsvp.answerYes', { act: 1 }, u.token);
    h.call('rsvp.answerYes', { act: 2 }, u.token);
    h.call('rsvp.answerYes', { act: 3 }, u.token);
    h.call('game.savePreferences', { food: 'veg', allergies: { none: true } }, u.token);
    const sr = h.call('game.startRun', { ride: 'cab', bottle: 'water', isPractice: false }, u.token);
    h.call('game.finishRun', { runId: sr.data.run.runId, distance: dist, bottles: 5, hitObstacle: 'pothole' }, u.token);
  }

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const party = h.call('admin.getPartyState', {}, adminToken);
  assert.equal(party.ok, true);
  assert.equal(party.data.partyNight.games.length, 10);
  assert.equal(party.data.partyNight.games[0].name, 'Road to the Party');
  assert.equal(party.data.game1Suggestion.first.username, 'alpha');
  assert.equal(party.data.game1Suggestion.second.username, 'bravo');
  assert.equal(party.data.game1Suggestion.third.username, 'charlie');

  // Rehearse all 10 games (G1: alpha=5, bravo=3, charlie=1; G2: bravo=5, alpha=3, delta=1 -> alpha & bravo tied at 8 -> rank 1, 1, 3, 3!)
  assert.equal(
    h.call('admin.saveGameResult', { gameId: 'g1', first: a.state.me.id, second: b.state.me.id, third: c.state.me.id }, adminToken).ok,
    true
  );
  const res2 = h.call(
    'admin.saveGameResult',
    { gameId: 'g2', first: b.state.me.id, second: a.state.me.id, third: d.state.me.id },
    adminToken
  );
  assert.equal(res2.ok, true);

  const lb = res2.data.overallLeaderboard;
  assert.equal(lb[0].points, 8);
  assert.equal(lb[1].points, 8);
  assert.equal(lb[0].rank, 1);
  assert.equal(lb[1].rank, 1);
  assert.equal(lb[2].points, 1);
  assert.equal(lb[2].rank, 3);
  assert.equal(lb[3].rank, 3);

  // Save G3..G10 cleanly to verify full 10-game rehearsal
  for (let i = 3; i <= 10; i++) {
    const r = h.call(
      'admin.saveGameResult',
      { gameId: 'g' + i, first: c.state.me.id, second: d.state.me.id, third: a.state.me.id },
      adminToken
    );
    assert.equal(r.ok, true);
  }
  const finalParty = h.call('admin.getPartyState', {}, adminToken).data.overallLeaderboard;
  // c: 1 + 8*5 = 41, d: 1 + 8*3 = 25, a: 5 + 3 + 8*1 = 16, b: 3 + 5 = 8
  const byName = Object.fromEntries(finalParty.map((r) => [r.username, r.points]));
  assert.deepEqual(byName, { charlie: 41, delta: 25, alpha: 16, bravo: 8 });

  // Export CSV works
  const exp = h.call('admin.exportPartyResults', { format: 'csv' }, adminToken);
  assert.equal(exp.ok, true);
  assert.match(exp.data.content, /OVERALL,1,charlie,41/);
  assert.match(exp.data.content, /GAME,1,Road to the Party/);
});

test('22. Part 3: edit and undo game result never double-counts points', () => {
  const h = createNyHarness();
  const a = registerCompleteGuest(h, { username: 'edita', phone: '9800000011', email: 'edita@example.com', pin: '2027' });
  const b = registerCompleteGuest(h, { username: 'editb', phone: '9800000012', email: 'editb@example.com', pin: '2027' });
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;

  h.call('admin.saveGameResult', { gameId: 'g2', first: a.state.me.id, second: b.state.me.id }, adminToken);
  // Edit same game multiple times (swap 1st/2nd)
  h.call('admin.saveGameResult', { gameId: 'g2', first: b.state.me.id, second: a.state.me.id }, adminToken);
  const afterEdit = h.call('admin.saveGameResult', { gameId: 'g2', first: b.state.me.id, second: a.state.me.id }, adminToken).data.overallLeaderboard;
  assert.equal(afterEdit[0].username, 'editb');
  assert.equal(afterEdit[0].points, 5);
  assert.equal(afterEdit[1].username, 'edita');
  assert.equal(afterEdit[1].points, 3);

  // Duplicate winner in same game rejected
  const dup = h.call('admin.saveGameResult', { gameId: 'g2', first: a.state.me.id, second: a.state.me.id }, adminToken);
  assert.equal(dup.ok, false);
  assert.equal(dup.error.code, 'DUPLICATE_WINNER');

  // Undo / clear restores points to 0 and status to upcoming
  const cleared = h.call('admin.saveGameResult', { gameId: 'g2', clear: true }, adminToken);
  assert.equal(cleared.ok, true);
  assert.equal(cleared.data.game.status, 'upcoming');
  assert.equal(cleared.data.overallLeaderboard.length, 0);
});

test('23. Part 3: projector snapshot strips ALL contacts, allergies, and drink details', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, { username: 'privguest', phone: '9876543210', email: 'secretmail@example.com', pin: '2027' });
  h.call('rsvp.startOrResume', {}, u.token);
  h.call('rsvp.answerYes', { act: 1 }, u.token);
  h.call('rsvp.answerYes', { act: 2 }, u.token);
  h.call('rsvp.answerYes', { act: 3 }, u.token);
  h.call('game.savePreferences', { food: 'non_veg', allergies: { none: false, presets: ['Peanuts'], otherText: 'Shellfish' } }, u.token);
  h.call('drinks.save', { isDrinker: true, byob: true, drinks: [{ type: 'beer', brand: 'Heineken', quantity: 6 }], plannedDrinks: 9 }, u.token);

  // Guest token CANNOT fetch projector snapshot
  assert.equal(h.call('admin.getProjectorSnapshot', {}, u.token).ok, false);

  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const raw = JSON.stringify(h.call('admin.getProjectorSnapshot', {}, adminToken).data);
  for (const secret of ['9876543210', 'secretmail@example.com', 'Peanuts', 'Shellfish', 'Heineken', 'non_veg']) {
    assert.equal(raw.includes(secret), false, `Projector leaked: ${secret}`);
  }
  assert.equal(raw.includes('privguest'), true);
});

test('24. Part 3: sinceRev fast-path, overlays (drink/stop), and fake midnight clock persist', () => {
  const h = createNyHarness();
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;

  const snap1 = h.call('admin.getProjectorSnapshot', {}, adminToken).data;
  assert.equal(snap1.unchanged, false);
  const unchanged = h.call('admin.getProjectorSnapshot', { sinceRev: snap1.rev }, adminToken).data;
  assert.equal(unchanged.unchanged, true);

  // Trigger Drink overlay + fake midnight clock
  const d1 = h.call('admin.updateProjectorState', { overlay: 'drink', fakeNowIso: '2027-01-01T00:00:00+05:30' }, adminToken).data;
  assert.equal(d1.projector.overlay, 'drink');
  assert.equal(d1.projector.fakeNowIso, '2027-01-01T00:00:00+05:30');
  assert.ok(d1.snapshot.rev > snap1.rev);

  // Refresh restores exact state
  const refreshed = h.call('admin.getProjectorSnapshot', { sinceRev: snap1.rev }, adminToken).data;
  assert.equal(refreshed.unchanged, false);
  assert.equal(refreshed.projector.overlay, 'drink');
  assert.equal(refreshed.projector.fakeNowIso, '2027-01-01T00:00:00+05:30');

  // Stop overlay sets a 4s auto-expiry
  const s1 = h.call('admin.updateProjectorState', { overlay: 'stop' }, adminToken).data;
  assert.equal(s1.projector.overlay, 'stop');
  assert.ok(s1.projector.overlayEndsAtMs > s1.projector.overlayStartedAtMs);
});

test('25. Part 3: guest music requests enforce 3/hour rolling rate limit and update cleanly in admin', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, { username: 'djguest', phone: '9800000099', email: 'dj@example.com', pin: '2027' });

  const r1 = h.call('music.submitRequest', { song: 'Song One', artist: 'Artist A' }, u.token);
  const r2 = h.call('music.submitRequest', { song: 'Song Two', artist: 'Artist B' }, u.token);
  const r3 = h.call('music.submitRequest', { song: 'Song Three' }, u.token);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r3.ok, true);
  assert.equal(r3.data.quota.remaining, 0);
  assert.ok(r3.data.quota.nextSlotAtMs > Date.now());

  // 4th request inside same hour MUST be blocked server-side!
  const r4 = h.call('music.submitRequest', { song: 'Song Four' }, u.token);
  assert.equal(r4.ok, false);
  assert.equal(r4.error.code, 'MUSIC_RATE_LIMIT');

  // Admin can mark request playing and project it without leaking phone/email
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const upd = h.call('admin.updateMusicRequest', { id: r1.data.request.id, status: 'playing' }, adminToken);
  assert.equal(upd.ok, true);
  assert.equal(upd.data.request.status, 'playing');

  const proj = h.call('admin.updateProjectorState', { centerMode: 'music', activeMusicRequestId: r1.data.request.id }, adminToken);
  assert.equal(proj.ok, true);
  assert.equal(proj.data.snapshot.activeMusic.song, 'Song One');
  const raw = JSON.stringify(proj.data.snapshot);
  assert.equal(raw.includes('9800000099'), false);
  assert.equal(raw.includes('dj@example.com'), false);
});

test('26. Party code entry, guest drink request (cooldown + overlay + cue), admin DRINK cue, regenerate code', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, { username: 'thirsty', phone: '9800000088', email: 'thirsty@example.com', pin: '2027' });
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;

  const party = h.call('admin.getPartyState', {}, adminToken).data;
  const code = party.partyNight.partyCode;
  assert.match(code, /^\d{4}$/);

  // Wrong code rejected
  assert.equal(h.call('party.verifyCode', { code: '0000' === code ? '1111' : '0000' }, u.token).ok, false);
  assert.equal(h.call('party.verifyCode', { code }, u.token).ok, true);

  // Guest requests drink -> triggers guest_drink overlay + drinkCue.kind === 'guest'
  const dr1 = h.call('party.requestDrink', { code }, u.token);
  assert.equal(dr1.ok, true);
  const snap = h.call('admin.getProjectorSnapshot', {}, adminToken).data;
  assert.equal(snap.projector.overlay, 'guest_drink');
  assert.equal(snap.projector.overlayUsername, 'thirsty');
  assert.equal(snap.projector.drinkCue.kind, 'guest');
  assert.equal(snap.partyCode, code);
  assert.equal(snap.drinkRequests[0].username, 'thirsty');

  // Cooldown blocks spam
  const dr2 = h.call('party.requestDrink', { code }, u.token);
  assert.equal(dr2.ok, false);
  assert.equal(dr2.error.code, 'DRINK_COOLDOWN');

  // Admin DRINK button sets admin sound cue
  const adm = h.call('admin.updateProjectorState', { overlay: 'drink' }, adminToken).data;
  assert.equal(adm.projector.drinkCue.kind, 'admin');
  assert.notEqual(adm.projector.drinkCue.id, snap.projector.drinkCue.id);

  // Regenerating code invalidates old code
  const regen = h.call('admin.regeneratePartyCode', {}, adminToken).data;
  assert.notEqual(regen.partyCode, code);
  assert.equal(h.call('party.verifyCode', { code }, u.token).ok, false);
  assert.equal(h.call('party.verifyCode', { code: regen.partyCode }, u.token).ok, true);

  // Zero PII leaked
  const raw = JSON.stringify(regen.snapshot);
  assert.equal(raw.includes('9800000088'), false);
  assert.equal(raw.includes('thirsty@example.com'), false);
});

test('27. Guest drink request hard cap at 5 per user with exact Sarath message', () => {
  const h = createNyHarness();
  const u = registerCompleteGuest(h, { username: 'fivecap', phone: '9800000077', email: 'fivecap@example.com', pin: '2027' });
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;
  const code = h.call('admin.getPartyState', {}, adminToken).data.partyNight.partyCode;

  for (let i = 1; i <= 5; i++) {
    if (i > 1) {
      const gdb = h.getGamesDb();
      gdb.partyNight.drinkRequests.forEach((d) => { d.createdAtMs = Date.now() - 60000; });
      h.setGamesDb(gdb);
    }
    const r = h.call('party.requestDrink', { code }, u.token);
    assert.equal(r.ok, true, `Request ${i} should succeed`);
    assert.equal(r.data.drinkQuota.used, i);
    assert.equal(r.data.drinkQuota.remaining, 5 - i);
    if (i === 5) {
      assert.equal(r.data.drinkQuota.limitReached, true);
      assert.equal(r.data.limitMessage, 'Sarath (The god), says: Adichath mathi myre');
    }
  }

  // 6th request MUST be blocked even after cooldown passes!
  const gdb = h.getGamesDb();
  gdb.partyNight.drinkRequests.forEach((d) => { d.createdAtMs = Date.now() - 60000; });
  h.setGamesDb(gdb);
  const blocked = h.call('party.requestDrink', { code }, u.token);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.code, 'DRINK_LIMIT_REACHED');
  assert.equal(blocked.error.message, 'Sarath (The god), says: Adichath mathi myre');
  // verifyCode also reports limitReached so refresh keeps button disabled
  const vc = h.call('party.verifyCode', { code }, u.token);
  assert.equal(vc.data.drinkQuota.limitReached, true);
  assert.equal(vc.data.drinkQuota.remaining, 0);
});

test('28. NYE 2027 planner lineup preserves saved results, supports skipped status, steps, intro & celebration', () => {
  const h = createNyHarness();
  const a = registerCompleteGuest(h, { username: 'plana', phone: '9800000061', email: 'plana@example.com', pin: '2027' });
  const b = registerCompleteGuest(h, { username: 'planb', phone: '9800000062', email: 'planb@example.com', pin: '2027' });
  const adminToken = h.call('admin.login', { username: ADMIN_USER, password: ADMIN_PASS }).data.token;

  // Save a result on g1 before loading planner lineup
  h.call('admin.saveGameResult', { gameId: 'g1', first: a.state.me.id, second: b.state.me.id }, adminToken);

  // Load planner lineup -> populates all 10 games, preserves g1 results!
  const loaded = h.call('admin.loadPlannerLineup', {}, adminToken);
  assert.equal(loaded.ok, true);
  const names = loaded.data.games.map((g) => g.name);
  assert.deepEqual(names, [
    'Road to the Party',
    'Arm wrestling: Men',
    'Arm wrestling: Women',
    'Balloon Addi',
    'Talayana Adi',
    'Memory game',
    'Party Cars: Limited Space',
    'Chowboys: The Ring',
    'Best outfit',
    'Blindfold photo game',
  ]);
  assert.equal(loaded.data.games[0].results.first, a.state.me.id);
  assert.equal(loaded.data.games[0].status, 'done');
  assert.equal(loaded.data.games[3].timerSeconds, 90);
  assert.match(loaded.data.games[8].meta.prompt, /Judge only the clothes and styling/);

  // Mark unused game skipped
  const skip = h.call('admin.updatePartyGame', { gameId: 'g9', status: 'skipped' }, adminToken);
  assert.equal(skip.ok, true);
  assert.equal(skip.data.game.status, 'skipped');

  // Show game with intro + step 2 + celebrateGame
  const p1 = h.call(
    'admin.updateProjectorState',
    { centerMode: 'game', activeGameId: 'g1', activeStepIndex: 1, triggerIntro: true, celebrateGameId: 'g1' },
    adminToken
  );
  assert.equal(p1.ok, true);
  assert.equal(p1.data.projector.activeStepIndex, 1);
  assert.ok(p1.data.projector.introAtMs > 0);
  assert.equal(p1.data.snapshot.celebrateGame.results.first, 'plana');
  assert.equal(p1.data.snapshot.celebrateGame.results.second, 'planb');

  // Strictly PII-free snapshot
  const raw = JSON.stringify(p1.data.snapshot);
  assert.equal(raw.includes('9800000061'), false);
  assert.equal(raw.includes('plana@example.com'), false);
});

test('29. Live party game engines invariants (knockout, stopwatch, memory, groups8, blindfold)', async () => {
  const eng = await import('../frontend-ny/src/utils/partyGameEngines.js');

  // Deterministic RNG helper
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  // --- KNOCKOUT: 5 players (odd -> bye -> 3 players -> loser=3rd + Final!) ---
  let ko = eng.createKnockoutState(['p1', 'p2', 'p3', 'p4', 'p5'], rng);
  assert.equal(ko.rounds[0].matches.filter((m) => m.bye).length, 1);
  assert.equal(ko.rounds[0].matches.filter((m) => !m.bye).length, 2);
  // Pick invalid winner -> no-op
  const unchanged = eng.pickKnockoutWinner(ko, ko.rounds[0].matches[0].id, 'FAKE', rng);
  assert.equal(unchanged.rounds[0].matches[0].winner, null);
  // Finish round 1
  for (const m of ko.rounds[0].matches) {
    if (!m.bye) ko = eng.pickKnockoutWinner(ko, m.id, m.p1, rng);
  }
  assert.equal(ko.rounds.length, 2); // 3 players remain -> 1 match + 1 bye
  const sfMatch = ko.rounds[1].matches.find((m) => !m.bye);
  ko = eng.pickKnockoutWinner(ko, sfMatch.id, sfMatch.p1, rng);
  assert.equal(ko.places.third, sfMatch.p2); // loser of 3-player semi takes 3rd
  const finalM = ko.rounds[2].matches[0];
  ko = eng.pickKnockoutWinner(ko, finalM.id, finalM.p1, rng);
  assert.equal(ko.phase, 'done');
  assert.equal(ko.places.first, finalM.p1);
  assert.equal(ko.places.second, finalM.p2);
  assert.equal(new Set([ko.places.first, ko.places.second, ko.places.third]).size, 3);
  // Undo restores Final unresolved
  const undone = eng.undoKnockoutMove(ko);
  assert.equal(undone.phase, 'bracket');
  assert.equal(undone.places.first, null);

  // --- KNOCKOUT: 4 players (classic semis -> Final + 3rd-place playoff!) ---
  let ko4 = eng.createKnockoutState(['a', 'b', 'c', 'd'], rng);
  assert.equal(ko4.rounds[0].name, 'Semi-finals');
  ko4 = eng.pickKnockoutWinner(ko4, ko4.rounds[0].matches[0].id, ko4.rounds[0].matches[0].p1, rng);
  ko4 = eng.pickKnockoutWinner(ko4, ko4.rounds[0].matches[1].id, ko4.rounds[0].matches[1].p1, rng);
  assert.ok(ko4.thirdPlaceMatch);
  ko4 = eng.pickKnockoutWinner(ko4, ko4.rounds[1].matches[0].id, ko4.rounds[1].matches[0].p1, rng);
  assert.equal(ko4.phase, 'bracket'); // Waiting on 3rd place match!
  ko4 = eng.pickKnockoutWinner(ko4, ko4.thirdPlaceMatch.id, ko4.thirdPlaceMatch.p2, rng);
  assert.equal(ko4.phase, 'done');
  assert.equal(ko4.places.third, ko4.thirdPlaceMatch.p2);

  // --- BALLOON ADDI STOPWATCH ---
  let sw = eng.createStopwatchState(90);
  sw = eng.startBalloonTurn(sw, 'u1', 1000);
  sw = eng.stopBalloonTurn(sw, 13450); // 12.45s
  sw = eng.startBalloonTurn(sw, 'u2', 20000);
  sw = eng.stopBalloonTurn(sw, 32450); // 12.45s (tie!)
  sw = eng.startBalloonTurn(sw, 'u3', 40000);
  sw = eng.stopBalloonTurn(sw, 45200); // 5.20s (fastest!)
  sw = eng.startBalloonTurn(sw, 'u4', 50000);
  sw = eng.stopBalloonTurn(sw, 145000); // 95s -> DNF!
  const br = eng.rankBalloonEntries(sw);
  assert.equal(br.places.first, 'u3');
  assert.equal(br.hasTieInTop3, true);
  assert.equal(br.ranked[1].rank, 2);
  assert.equal(br.ranked[2].rank, 2);
  assert.equal(br.dnf.length, 1);
  assert.equal(br.dnf[0].userId, 'u4');
  // Cancel active turn leaves saved entries untouched
  sw = eng.startBalloonTurn(sw, 'u5', 150000);
  sw = eng.cancelBalloonTurn(sw);
  assert.equal(sw.activeTurn, null);
  assert.equal(sw.entries.length, 4);
  // Delete entry for redo
  sw = eng.deleteBalloonEntry(sw, 'u3');
  assert.equal(sw.entries.length, 3);

  // --- MEMORY GAME (15->3x5, 20->4x5, 26 cards / 13 pairs, match=+2 & same turn) ---
  const p15 = Array.from({ length: 15 }, (_, i) => 'm' + i);
  let mem15 = eng.createMemoryState(p15, 3, eng.DEFAULT_MEMORY_SIGNS, rng);
  assert.deepEqual(mem15.groups.map((g) => g.players.length), [5, 5, 5]);
  assert.equal(mem15.groups[0].board.length, 26);
  const p20 = Array.from({ length: 20 }, (_, i) => 'n' + i);
  const mem20 = eng.createMemoryState(p20, 4, eng.DEFAULT_MEMORY_SIGNS, rng);
  assert.deepEqual(mem20.groups.map((g) => g.players.length), [5, 5, 5, 5]);
  // Find a matching pair & a mismatch pair on group 1 board
  const board0 = mem15.groups[0].board;
  const firstSign = board0[0].signId;
  const pairIdx = board0.findIndex((c, i) => i > 0 && c.signId === firstSign);
  const turnStartPlayer = mem15.groups[0].players[0];
  mem15 = eng.flipMemoryCard(mem15, 0);
  mem15 = eng.flipMemoryCard(mem15, pairIdx);
  assert.equal(mem15.groups[0].scores[turnStartPlayer], 2);
  assert.equal(mem15.groups[0].turnIndex, 0); // Same player goes again!
  // Now force a mismatch (read updated immutable board!)
  const curBoard0 = mem15.groups[0].board;
  const m1 = curBoard0.findIndex((c) => !c.matched);
  const m2 = curBoard0.findIndex((c, i) => i !== m1 && !c.matched && c.signId !== curBoard0[m1].signId);
  mem15 = eng.flipMemoryCard(mem15, m1);
  mem15 = eng.flipMemoryCard(mem15, m2);
  assert.equal(mem15.groups[0].pendingMismatch, true);
  mem15 = eng.resolveMemoryMismatch(mem15);
  assert.equal(mem15.groups[0].pendingMismatch, false);
  assert.equal(mem15.groups[0].turnIndex, 1); // Passed to next player!
  // Start Final with top 2 per group (6 players) -> fresh 26-card board
  const memFinal = eng.startMemoryFinal(mem15, null, rng);
  assert.equal(memFinal.phase, 'final');
  assert.equal(memFinal.finalGroup.players.length, 6);
  assert.equal(memFinal.finalGroup.board.length, 26);
  // New Karma Sutra image signs + legacy ID fallback mapping
  assert.equal(eng.DEFAULT_MEMORY_SIGNS.length, 13);
  assert.ok(eng.resolveMemorySign('head-spinner').image.startsWith('./memory/'));
  assert.ok(eng.resolveMemorySign('star').image.startsWith('./memory/'));

  // --- GAMING COUCH GROUPS OF 8 ---
  const g8Small = eng.createGroups8State(['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8'], rng);
  assert.equal(g8Small.phase, 'final');
  const g8Big = eng.createGroups8State(Array.from({ length: 17 }, (_, i) => 'c' + i), rng);
  assert.equal(g8Big.phase, 'groups');
  assert.ok(g8Big.groups.every((g) => g.players.length <= 8));
  assert.equal(g8Big.groups.length, 3);

  // --- BLINDFOLD PHOTO GAME ---
  let bf = eng.createBlindfoldPhotoState(['b1', 'b2', 'b3', 'b4'], rng);
  const firstPhotog = bf.firstPhotographer;
  assert.equal(bf.inHall.includes(firstPhotog), false);
  // 0 caught -> repeat round, first photog still NOT in hall
  bf = eng.resolveBlindfoldRound(bf, [], rng);
  assert.equal(bf.round, 1);
  assert.equal(bf.inHall.includes(firstPhotog), false);
  // Catch 1 player -> first photographer automatically joins hall!
  const target1 = bf.inHall[0];
  bf = eng.resolveBlindfoldRound(bf, [target1], rng);
  assert.equal(bf.round, 2);
  assert.equal(bf.currentPhotographer, target1);
  assert.equal(bf.inHall.includes(firstPhotog), true);
  // Catch 2 at once -> game ends with 1 winner + exact 2nd/3rd order
  const twoOut = bf.inHall.slice(0, 2);
  bf = eng.resolveBlindfoldRound(bf, twoOut, rng);
  assert.equal(bf.phase, 'done');
  assert.ok(bf.places.first && bf.places.second && bf.places.third);
  assert.equal(new Set([bf.places.first, bf.places.second, bf.places.third]).size, 3);
  // Undo restores Round 2 playing state
  const bfUndo = eng.undoBlindfoldRound(bf);
  assert.equal(bfUndo.phase, 'playing');
  assert.equal(bfUndo.round, 2);
});





