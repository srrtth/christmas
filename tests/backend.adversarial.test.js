'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BACKEND_DIR = path.join(__dirname, '..', 'backend');
const ADMIN_PIN = 'S4nta#2026';
const ADMIN_PIN_HASH = crypto.createHash('sha256').update(ADMIN_PIN).digest('hex');

function createGasHarness(options = {}) {
  const seed = JSON.parse(
    fs.readFileSync(path.join(BACKEND_DIR, 'santa_eshwara_db.seed.json'), 'utf8')
  );
  let fileContent =
    options.initialRawContent !== undefined
      ? options.initialRawContent
      : JSON.stringify(options.initialDb || seed);

  const cacheStore = new Map();
  const propStore = new Map(
    Object.entries({
      DRIVE_FILE_ID: 'drive_file_test_123',
      ADMIN_PIN_HASH: ADMIN_PIN_HASH,
      APP_URL: 'https://srrtth.github.io/christmas',
      ...(options.properties || {}),
    })
  );
  const sentEmails = [];
  const logs = [];
  let lockHeld = false;
  let forceLockTimeout = Boolean(options.forceLockTimeout);
  let remainingQuota = options.emailQuota !== undefined ? options.emailQuota : 100;
  let mailSendHook = options.mailSendHook || null;

  const mockFile = {
    getBlob: () => ({
      getDataAsString: () => fileContent,
    }),
    setContent: (next) => {
      fileContent = next;
    },
  };

  const mockLock = {
    waitLock: () => {
      if (forceLockTimeout) {
        throw new Error('Lock timeout');
      }
      lockHeld = true;
    },
    hasLock: () => lockHeld,
    releaseLock: () => {
      lockHeld = false;
    },
  };

  const sandbox = {
    console: {
      log: (msg) => logs.push({ level: 'INFO', msg }),
      error: (msg) => logs.push({ level: 'ERROR', msg }),
    },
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
    encodeURIComponent,
    DriveApp: {
      getFileById: () => mockFile,
    },
    LockService: {
      getScriptLock: () => mockLock,
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => cacheStore.set(k, String(v)),
        remove: (k) => cacheStore.delete(k),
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
        if (mailSendHook) {
          mailSendHook(payload);
        }
        remainingQuota -= 1;
        sentEmails.push(payload);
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
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (txt) => ({
        _text: txt,
        setMimeType: function () {
          return this;
        },
        getContent: function () {
          return this._text;
        },
      }),
    },
  };

  vm.createContext(sandbox);
  for (const fname of ['db.gs', 'auth.gs', 'derangement.gs', 'mailer.gs', 'main.gs']) {
    const src = fs.readFileSync(path.join(BACKEND_DIR, fname), 'utf8');
    vm.runInContext(src, sandbox, { filename: fname });
  }

  function callApi(action, payload = {}, token = '') {
    const res = sandbox.doPost({
      postData: {
        contents: JSON.stringify({ action, token, payload }),
      },
    });
    return JSON.parse(res.getContent());
  }

  function callRaw(contents) {
    const res = sandbox.doPost({ postData: { contents } });
    return JSON.parse(res.getContent());
  }

  function getLastOtp(email) {
    const matching = sentEmails.filter((m) => m.to === email);
    const last = matching[matching.length - 1];
    assert.ok(last, `Expected an OTP email sent to ${email}`);
    const match = /(\d{6})/.exec(last.body);
    assert.ok(match, 'Expected 6-digit OTP in email body');
    assert.ok(!/^\d{6}/.test(last.subject), 'Subject should not start with raw OTP');
    return match[1];
  }

  return {
    sandbox,
    callApi,
    callRaw,
    sentEmails,
    getLastOtp,
    logs,
    getDbRaw: () => fileContent,
    getDb: () => JSON.parse(fileContent),
    isLockHeld: () => lockHeld,
    setForceLockTimeout: (val) => {
      forceLockTimeout = val;
    },
    setMailSendHook: (fn) => {
      mailSendHook = fn;
    },
    setProp: (k, v) => {
      if (v === null) {
        propStore.delete(k);
      } else {
        propStore.set(k, v);
      }
    },
    clearCache: () => cacheStore.clear(),
  };
}

function registerVerifiedUser(harness, { name, phone, email }) {
  const req = harness.callApi('auth.requestOtp', { mode: 'signup', name, phone, email });
  assert.equal(req.ok, true, JSON.stringify(req));
  const otp = harness.getLastOtp(email.trim().toLowerCase());
  const ver = harness.callApi('auth.verifyOtp', { name, phone, email, otp });
  assert.equal(ver.ok, true, JSON.stringify(ver));
  return { token: ver.data.token, user: ver.data.state.me, otp };
}

test('derangement: N=20 satisfies bijection, exclusions, and no 2-cycles across 100 runs', () => {
  const h = createGasHarness();
  const users = Array.from({ length: 20 }, (_, i) => ({
    id: `u_${String(i + 1).padStart(2, '0')}`,
    name: `Elf ${i + 1}`,
  }));
  const exclusions = [
    { a: 'u_01', b: 'u_02', bidirectional: true },
    { a: 'u_03', b: 'u_04', bidirectional: true },
    { a: 'u_05', b: 'u_06', bidirectional: false },
  ];

  for (let run = 0; run < 100; run++) {
    const res = h.sandbox.Derangement.solve(users, exclusions);
    assert.equal(res.ok, true, `Run ${run} failed: ${res.error}`);
    const a = res.assignment;
    const received = new Set();
    for (const u of users) {
      const target = a[u.id];
      assert.ok(target && target !== u.id);
      assert.ok(!received.has(target), 'Duplicate recipient');
      received.add(target);
      assert.notEqual(a[target], u.id, 'Forbidden 2-cycle for N>=4');
    }
    assert.equal(received.size, 20);
    assert.notEqual(a.u_01, 'u_02');
    assert.notEqual(a.u_02, 'u_01');
    assert.notEqual(a.u_03, 'u_04');
    assert.notEqual(a.u_04, 'u_03');
    assert.notEqual(a.u_05, 'u_06');
  }
});

test('derangement: tight exclusion graph falls back cleanly to MRV backtracking DFS', () => {
  const h = createGasHarness();
  // Force unique directed Hamiltonian cycle: u1->u2->u3->u4->u5->u6->u1
  const users = Array.from({ length: 6 }, (_, i) => ({ id: `u${i + 1}`, name: `Elf ${i + 1}` }));
  const exclusions = [];
  for (let i = 0; i < 6; i++) {
    const allowed = (i + 1) % 6;
    for (let j = 0; j < 6; j++) {
      if (i !== j && j !== allowed) {
        exclusions.push({ a: users[i].id, b: users[j].id, bidirectional: false });
      }
    }
  }
  const res = h.sandbox.Derangement.solve(users, exclusions);
  assert.equal(res.ok, true);
  for (let i = 0; i < 6; i++) {
    assert.equal(res.assignment[users[i].id], users[(i + 1) % 6].id);
  }
});

test('derangement: unsolvable graph and N<2 fail explicitly with constrainedUsers diagnostic', () => {
  const h = createGasHarness();
  const r1 = h.sandbox.Derangement.solve([{ id: 'u1', name: 'Solo' }], []);
  assert.equal(r1.ok, false);
  assert.equal(r1.code, 'INSUFFICIENT_PARTICIPANTS');

  const users = [
    { id: 'u1', name: 'Blocked' },
    { id: 'u2', name: 'A' },
    { id: 'u3', name: 'B' },
    { id: 'u4', name: 'C' },
  ];
  const exclusions = [
    { a: 'u1', b: 'u2', bidirectional: true },
    { a: 'u1', b: 'u3', bidirectional: true },
    { a: 'u1', b: 'u4', bidirectional: true },
  ];
  const r2 = h.sandbox.Derangement.solve(users, exclusions);
  assert.equal(r2.ok, false);
  assert.equal(r2.code, 'UNSOLVABLE_CONSTRAINTS');
  assert.ok(r2.constrainedUsers.some((u) => u.id === 'u1'));
});

test('derangement: N=2 allows mutual exchange; N=3 forbids self and forms 3-cycle', () => {
  const h = createGasHarness();
  const pair = [
    { id: 'u1', name: 'A' },
    { id: 'u2', name: 'B' },
  ];
  const r2 = h.sandbox.Derangement.solve(pair, []);
  assert.equal(r2.ok, true);
  assert.equal(r2.assignment.u1, 'u2');
  assert.equal(r2.assignment.u2, 'u1');

  const trio = [...pair, { id: 'u3', name: 'C' }];
  const r3 = h.sandbox.Derangement.solve(trio, []);
  assert.equal(r3.ok, true);
  assert.notEqual(r3.assignment.u1, 'u1');
  assert.notEqual(r3.assignment.u2, 'u2');
  assert.notEqual(r3.assignment.u3, 'u3');
});

test('auth: OTP rate-limit, brute-force lockout, secret hygiene, and mail-failure rollback', () => {
  const h = createGasHarness();
  const mail = 'alice@example.com';

  // Fail first mail send -> must roll back cooldown so retry works immediately.
  h.setMailSendHook(() => {
    throw new Error('SMTP hiccup');
  });
  const failSend = h.callApi('auth.requestOtp', {
    name: 'Alice',
    phone: '+91 98765 43210',
    email: mail,
  });
  assert.equal(failSend.ok, false);
  assert.equal(failSend.error.code, 'MAIL_FAILED');

  // Immediately retry with working mail.
  h.setMailSendHook(null);
  const okSend = h.callApi('auth.requestOtp', {
    name: 'Alice',
    phone: '09876543210',
    email: 'ALICE@EXAMPLE.COM',
  });
  assert.equal(okSend.ok, true);
  const realOtp = h.getLastOtp(mail);

  // Back-to-back request within cooldown rejected.
  const throttled = h.callApi('auth.requestOtp', {
    name: 'Alice',
    phone: '9876543210',
    email: mail,
  });
  assert.equal(throttled.ok, false);
  assert.equal(throttled.error.code, 'RATE_LIMITED');

  // 5 wrong OTP attempts lock out and delete the active OTP.
  for (let i = 0; i < 4; i++) {
    const wrong = h.callApi('auth.verifyOtp', {
      name: 'Alice',
      phone: '9876543210',
      email: mail,
      otp: realOtp === '000000' ? '111111' : '000000',
    });
    assert.equal(wrong.ok, false);
    assert.equal(wrong.error.code, 'INVALID_OTP');
  }
  const locked = h.callApi('auth.verifyOtp', {
    name: 'Alice',
    phone: '9876543210',
    email: mail,
    otp: realOtp === '000000' ? '111111' : '000000',
  });
  assert.equal(locked.ok, false);
  assert.equal(locked.error.code, 'OTP_LOCKED');

  // Even the real OTP is now rejected.
  const afterLock = h.callApi('auth.verifyOtp', {
    name: 'Alice',
    phone: '9876543210',
    email: mail,
    otp: realOtp,
  });
  assert.equal(afterLock.ok, false);
  assert.equal(afterLock.error.code, 'OTP_EXPIRED');
});

test('auth: secrets (OTP, PIN, sessionToken) are never persisted raw and phone hijacking is blocked', () => {
  const h = createGasHarness();
  const alice = registerVerifiedUser(h, {
    name: 'Alice',
    phone: '9876543210',
    email: 'alice@example.com',
  });

  const saved = h.callApi(
    'user.saveProfile',
    {
      vibeTag: 'Elf Boss',
      wishlist: [
        { item: 'Coffee Beans', link: 'https://example.com/beans' },
        { item: 'Sketchbook', link: 'javascript:alert(1)' },
      ],
      ick: 'No mugs',
      pin: '4829',
    },
    alice.token
  );
  assert.equal(saved.ok, true);
  // XSS link sanitized out; valid https preserved.
  assert.equal(saved.data.me.wishlist[0].link, 'https://example.com/beans');
  assert.equal(saved.data.me.wishlist[1].link, '');

  const rawDb = h.getDbRaw();
  assert.ok(!rawDb.includes(alice.otp), 'Raw OTP leaked into DB');
  assert.ok(!rawDb.includes(alice.token), 'Raw session token leaked into DB');
  assert.ok(!rawDb.includes('"4829"'), 'Raw PIN leaked into DB');

  // PIN login succeeds with normalized phone.
  const pinLogin = h.callApi('auth.loginPin', { phone: '+91 98765-43210', pin: '4829' });
  assert.equal(pinLogin.ok, true);
  assert.ok(pinLogin.data.token);

  // Old session invalidated on new login.
  const oldState = h.callApi('user.getState', {}, alice.token);
  assert.equal(oldState.ok, false);
  assert.equal(oldState.error.code, 'UNAUTHORIZED');

  // Attacker cannot register a new email using Alice's phone.
  const hijack = h.callApi('auth.requestOtp', {
    name: 'Mallory',
    phone: '9876543210',
    email: 'mallory@example.com',
  });
  assert.equal(hijack.ok, false);
  assert.equal(hijack.error.code, 'ACCOUNT_CONFLICT');
});

test('auth: admin fails closed when ADMIN_PIN_HASH is missing or wrong', () => {
  const h = createGasHarness();
  assert.equal(h.callApi('admin.getDashboard', {}, 'wrong').error.code, 'ADMIN_UNAUTHORIZED');
  assert.equal(h.callApi('admin.getDashboard', {}, '').error.code, 'ADMIN_UNAUTHORIZED');

  h.setProp('ADMIN_PIN_HASH', null);
  assert.equal(h.callApi('admin.getDashboard', {}, ADMIN_PIN).error.code, 'CONFIG_ERROR');
});

test('lifecycle: placeholder claim, spoiler-free projections, idempotent spin, gift tracker, pings, and archive', () => {
  const h = createGasHarness();
  const u1 = registerVerifiedUser(h, { name: 'Sarath', phone: '9000000001', email: 's@test.com' });
  const u2 = registerVerifiedUser(h, { name: 'Maya', phone: '9000000002', email: 'm@test.com' });
  const u3 = registerVerifiedUser(h, { name: 'Kiran', phone: '9000000003', email: 'k@test.com' });

  // Admin adds latecomer placeholder before shuffle.
  const ph = h.callApi(
    'admin.addPlaceholder',
    { name: 'Late Elf', phone: '9000000004', email: 'late@test.com' },
    ADMIN_PIN
  );
  assert.equal(ph.ok, true);
  assert.equal(ph.data.roster.length, 4);

  // Admin sets exclusion Sarath <-> Maya.
  const ex = h.callApi(
    'admin.setExclusions',
    { mode: 'add', a: 'u_01', b: 'u_02', bidirectional: true },
    ADMIN_PIN
  );
  assert.equal(ex.ok, true);

  // Wheel blocked before shuffle.
  assert.equal(h.callApi('wheel.spin', {}, u1.token).error.code, 'WHEEL_LOCKED');

  // Lock & Shuffle; dashboard must stay spoiler-free (no assignedToId).
  const shuffled = h.callApi('admin.lockAndShuffle', {}, ADMIN_PIN);
  assert.equal(shuffled.ok, true);
  assert.equal(shuffled.data.config.phase, 'SPIN_LIVE');
  assert.ok(!JSON.stringify(shuffled.data.roster).includes('assignedToId'));

  // Spin blocked while Dec 22 gate is in future.
  assert.equal(h.callApi('wheel.spin', {}, u1.token).error.code, 'WHEEL_LOCKED');

  // Unspun user's state must NOT leak target OR contact info of lobby members.
  const preState = h.callApi('user.getState', {}, u1.token);
  assert.equal(preState.ok, true);
  assert.equal(preState.data.target, null);
  assert.equal(preState.data.me.assignedToId, undefined);
  assert.ok(!JSON.stringify(preState.data.lobby).includes('9000000002'));
  assert.ok(!JSON.stringify(preState.data.lobby).includes('m@test.com'));

  // Wishlists locked once SPIN_LIVE.
  assert.equal(
    h.callApi('user.saveProfile', { vibeTag: 'Late edit' }, u1.token).error.code,
    'PROFILE_LOCKED'
  );

  // Open unlock gate for testing.
  const cfg = h.callApi('admin.updateConfig', { enforceUnlockTime: false }, ADMIN_PIN);
  assert.equal(cfg.ok, true);

  // Latecomer verifies OTP AFTER shuffle and claims placeholder with intact assignment!
  const late = registerVerifiedUser(h, {
    name: 'Late Elf',
    phone: '9000000004',
    email: 'late@test.com',
  });
  assert.equal(late.user.id, 'u_04');

  // Spin u1 and verify idempotency on retry.
  const spin1 = h.callApi('wheel.spin', {}, u1.token);
  assert.equal(spin1.ok, true);
  assert.equal(spin1.data.alreadySpun, false);
  const assignedTargetId = spin1.data.target.id;
  assert.notEqual(assignedTargetId, 'u_01');
  assert.notEqual(assignedTargetId, 'u_02'); // Exclusion respected!

  const spinRetry = h.callApi('wheel.spin', {}, u1.token);
  assert.equal(spinRetry.ok, true);
  assert.equal(spinRetry.data.alreadySpun, true);
  assert.equal(spinRetry.data.target.id, assignedTargetId);

  // Reshuffle now blocked because someone spun.
  assert.equal(h.callApi('admin.lockAndShuffle', {}, ADMIN_PIN).error.code, 'ALREADY_SPUN');

  // Resolve target session token for ping reply tests.
  const tokenById = { u_02: u2.token, u_03: u3.token, u_04: late.token };
  const targetToken = tokenById[assignedTargetId];
  const bystanderId = ['u_02', 'u_03', 'u_04'].find((id) => id !== assignedTargetId);
  const bystanderToken = tokenById[bystanderId];

  // Gift status update reflects anonymously to target.
  const gUp = h.callApi('gift.updateStatus', { status: 'WRAPPED' }, u1.token);
  assert.equal(gUp.ok, true);
  const targetStateAfterGift = h.callApi('user.getState', {}, targetToken);
  assert.equal(targetStateAfterGift.data.incomingSanta.giftStatus, 'WRAPPED');
  assert.equal(targetStateAfterGift.data.incomingSanta.fromId, undefined);

  // Elf Pings: max 3 outgoing, 4th blocked.
  for (let i = 1; i <= 3; i++) {
    const p = h.callApi('ping.send', { q: `Hint ${i}?` }, u1.token);
    assert.equal(p.ok, true);
  }
  assert.equal(h.callApi('ping.send', { q: 'One more?' }, u1.token).error.code, 'PING_LIMIT');

  // Target sees ping WITHOUT fromId; bystander cannot reply; target replies once only.
  const tState = h.callApi('user.getState', {}, targetToken);
  assert.equal(tState.data.incomingSanta.unansweredCount, 3);
  const pingId = tState.data.incomingSanta.pings[0].id;
  assert.equal(tState.data.incomingSanta.pings[0].fromId, undefined);

  assert.equal(
    h.callApi('ping.reply', { pingId, a: 'Spoof' }, bystanderToken).error.code,
    'PING_NOT_FOUND'
  );
  assert.equal(h.callApi('ping.reply', { pingId, a: 'Size L!' }, targetToken).ok, true);
  assert.equal(
    h.callApi('ping.reply', { pingId, a: 'Changed mind' }, targetToken).error.code,
    'ALREADY_REPLIED'
  );

  // Close event -> ENDED is read-only for spins/pings, feedback still works.
  const closed = h.callApi('admin.closeEvent', {}, ADMIN_PIN);
  assert.equal(closed.ok, true);
  assert.equal(closed.data.config.phase, 'ENDED');
  assert.equal(h.callApi('gift.updateStatus', { status: 'DROPPED' }, u1.token).error.code, 'EVENT_NOT_LIVE');
  assert.equal(
    h.callApi(
      'feedback.submit',
      { rating: 5, bestFeature: 'Spin Wheel', roast: 'Great', nextAppIdea: 'Trip splitter' },
      u1.token
    ).ok,
    true
  );
});

test('concurrency & storage: lock timeout, corrupt JSON, and bad payloads handled safely', () => {
  const h = createGasHarness();
  h.setForceLockTimeout(true);
  const lockedRes = h.callApi('auth.requestOtp', {
    name: 'Test',
    phone: '9876543210',
    email: 'test@example.com',
  });
  assert.equal(lockedRes.ok, false);
  assert.equal(lockedRes.error.code, 'LOCK_TIMEOUT');
  assert.equal(lockedRes.error.retryable, true);
  assert.equal(h.isLockHeld(), false);

  const hCorrupt = createGasHarness({ initialRawContent: '{bad json' });
  const cRes = hCorrupt.callApi('auth.requestOtp', {
    name: 'Test',
    phone: '9876543210',
    email: 'test@example.com',
  });
  assert.equal(cRes.ok, false);
  assert.equal(cRes.error.code, 'STORAGE_CORRUPT');

  assert.equal(h.callRaw('not-json').error.code, 'BAD_REQUEST');
  assert.equal(h.callRaw('[1,2,3]').error.code, 'BAD_REQUEST');
  assert.equal(h.callRaw(JSON.stringify({ action: 'x'.repeat(70000) })).error.code, 'PAYLOAD_TOO_LARGE');
});

test('mailer: launch blast is idempotent across partial failure and escapes HTML', () => {
  const h = createGasHarness();
  assert.equal(h.sandbox.Mailer.escapeHtml('<script>"x"</script>'), '&lt;script&gt;&quot;x&quot;&lt;/script&gt;');

  registerVerifiedUser(h, { name: '<b>A</b>', phone: '9000000001', email: 'a@test.com' });
  registerVerifiedUser(h, { name: 'B', phone: '9000000002', email: 'b@test.com' });

  // Skipped in REGISTRATION phase.
  const preRun = h.sandbox.sendDec22LaunchEmails();
  assert.equal(preRun.sent, 0);

  h.callApi('admin.lockAndShuffle', {}, ADMIN_PIN);

  // Fail delivery ONLY for b@test.com on first run.
  let failB = true;
  h.setMailSendHook((m) => {
    if (failB && m.to === 'b@test.com') {
      throw new Error('Temporary bounce');
    }
  });
  const firstRun = h.sandbox.sendDec22LaunchEmails();
  assert.equal(firstRun.sent, 1);
  assert.equal(firstRun.failed, 1);

  // Second run sends ONLY to b@test.com, never double-emails a@test.com!
  failB = false;
  const secondRun = h.sandbox.sendDec22LaunchEmails();
  assert.equal(secondRun.sent, 1);
  assert.equal(secondRun.skipped, 1);

  // Verify HTML escaping in email sent to user A.
  const emailA = h.sentEmails.find((m) => m.to === 'a@test.com' && m.subject.includes('LIVE'));
  assert.ok(emailA.htmlBody.includes('&lt;b&gt;A&lt;/b&gt;'));
  assert.ok(!emailA.htmlBody.includes('<b>A</b>'));
});

test('metadata: enforces consent opt-in and ignores spoofed userId', () => {
  const h = createGasHarness();
  const declined = h.callApi('meta.sync', {
    visitorUuid: '550e8400-e29b-41d4-a716-446655440000',
    consent: { accepted: false },
  });
  assert.equal(declined.ok, true);
  assert.equal(declined.data.synced, false);
  assert.equal(h.getDb().metadata.length, 0);

  const accepted = h.callApi('meta.sync', {
    visitorUuid: '550e8400-e29b-41d4-a716-446655440000',
    userId: 'u_spoofed',
    consent: { accepted: true, version: 'v1' },
    device: { platform: 'iOS', screen: '393x852' },
    events: [{ type: 'visit' }],
  });
  assert.equal(accepted.ok, true);
  assert.equal(h.getDb().metadata[0].userId, null);
});
