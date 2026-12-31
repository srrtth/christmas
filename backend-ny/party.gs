/**
 * Part 3: Party-night offline games (10 seeded games), 5/3/1 points overall leaderboard,
 * live projector control state (strictly PII-free), and rate-limited guest music requests.
 * Stored inside `newyear_games_db.json` under `partyNight` inside `GamesDb.withLock`.
 */

var PartyNight = (function () {
  var POINTS_FIRST = 5;
  var POINTS_SECOND = 3;
  var POINTS_THIRD = 1;
  var MAX_MUSIC_PER_HOUR = 3;
  var MUSIC_WINDOW_MS = 60 * 60 * 1000;
  var STOP_OVERLAY_DURATION_MS = 4000;
  var GUEST_DRINK_OVERLAY_MS = 3000; // Matches 3.0s clip (1:18-1:21) at 1.0x speed
  var INTRO_DURATION_MS = 2800;
  var CELEBRATE_DURATION_MS = 10000;
  var DRINK_REQUEST_COOLDOWN_MS = 20000;
  var MAX_DRINK_REQUESTS_PER_USER = 5;
  var DRINK_LIMIT_MESSAGE = 'Sarath (The god), says: Adichath mathi myre';
  var VALID_DRINK_REQ_STATUS = { pending: true, served: true, dismissed: true };
  var VALID_STATUS = { upcoming: true, live: true, done: true, skipped: true };
  var VALID_GAME_TYPES = {
    standard: true,
    online: true,
    knockout: true,
    stopwatch: true,
    memory: true,
    groups8: true,
    blindfold_photo: true,
  };
  var BEST_OUTFIT_PROMPT =
    'These photos are numbered entries in a party outfit contest. Judge only the clothes and styling, not faces or bodies. Consider creativity, coordination and party spirit. Give 1st, 2nd and 3rd by number, with one kind sentence for each.';
  var VALID_CENTER = {
    countdown: true,
    game: true,
    message: true,
    announcement: true,
    welcome_image: true,
    music: true,
    youtube: true,
    party_code: true,
    welcome_guide: true,
    blank: true,
  };
  var VALID_FW = { off: true, subtle: true, rich: true, barrage: true };
  var VALID_TEXT_SIZE = { sm: true, md: true, lg: true };
  var VALID_MUSIC_STATUS = { queued: true, playing: true, played: true, dismissed: true };

  function seedGames() {
    return [
      {
        id: 'g1',
        order: 1,
        name: 'Road to the Party',
        type: 'online',
        rules: 'Swipe left/right to dodge police, swipe up to jump potholes, grab bottles! 1 practice + 3 scored tries. Best try counts. Top 3 earn 5, 3 and 1 points.',
        steps: [
          'Swipe left or right to change lanes. Swipe up to jump over potholes.',
          'Dodge police barricades — hitting one ends the try.',
          'Collect bottles for points. One practice run, then 3 scored tries.',
          'Your best try counts! Top 3 earn 5, 3 and 1 points.',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: 'road_to_party',
        meta: {},
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g2',
        order: 2,
        name: 'Arm wrestling: Men',
        type: 'knockout',
        rules: 'Men compete one-on-one. Loser is knocked out. Semi-final losers play for 3rd. Final decides 1st and 2nd.',
        steps: [
          'Men compete one-on-one in random knockout matches.',
          'Winner advances to the next round. Loser is knocked out.',
          'Semi-final losers play the playoff for 3rd place.',
          'Finalists battle for 1st (5 pts) and 2nd (3 pts)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { category: 'Men' },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g3',
        order: 3,
        name: 'Arm wrestling: Women',
        type: 'knockout',
        rules: 'Women compete one-on-one. Loser is knocked out. Semi-final losers play for 3rd. Final decides 1st and 2nd.',
        steps: [
          'Women compete one-on-one in random knockout matches.',
          'Winner advances to the next round. Loser is knocked out.',
          'Semi-final losers play the playoff for 3rd place.',
          'Finalists battle for 1st (5 pts) and 2nd (3 pts)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { category: 'Women' },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g4',
        order: 4,
        name: 'Balloon Addi',
        type: 'stopwatch',
        rules: 'Blindfold on. Find the balloon and burst it with your hands. You may use the chair. Fastest time wins!',
        steps: [
          'Put the blindfold on. The balloon moves up and down on a thread.',
          'Use only your hands to find and burst it. Chair is optional.',
          'If using the chair, two helpers stand beside you for safety.',
          '90 seconds max — fastest burst wins! (No burst = no time.)',
        ],
        timerSeconds: 90,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { maxSeconds: 90 },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g5',
        order: 5,
        name: 'Talayana Adi',
        type: 'knockout',
        rules: 'One leg only! Use your pillow to knock your rival off balance. Both feet down and you’re out.',
        steps: [
          'Stand on one leg inside the floor circle holding a pillow.',
          'Use your pillow to knock your rival off balance.',
          'First player to put both feet down is knocked out.',
          'Knockout bracket decides 1st (5), 2nd (3) and 3rd (1)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: {},
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g6',
        order: 6,
        name: 'Memory game',
        type: 'memory',
        rules: 'Call two cards. Match them for 2 points. Remember what you see!',
        steps: [
          'Players split at random into 3 or 4 even groups.',
          '26 cards (13 pairs), numbered 1–26. Call two card numbers!',
          'Match a pair for +2 pts and go again. Miss passes the turn.',
          'Top 2 per group play the fresh Final board for 1st, 2nd and 3rd!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: {},
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g7',
        order: 7,
        name: 'Party Cars: Limited Space',
        type: 'groups8',
        rules: 'Play at play.gamingcouch.com with phones as controllers (up to 8 at a time). Top 2 per group reach the final.',
        steps: [
          'Open play.gamingcouch.com on your phone as a controller.',
          'Up to 8 players race together per round.',
          'Top 2 in each group advance to the Final.',
          'Final decides 1st (5 pts), 2nd (3 pts) and 3rd (1 pt)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { externalUrl: 'https://play.gamingcouch.com' },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g8',
        order: 8,
        name: 'Chowboys: The Ring',
        type: 'groups8',
        rules: 'Play at play.gamingcouch.com with phones as controllers (up to 8 at a time). Top 2 per group reach the final.',
        steps: [
          'Open play.gamingcouch.com on your phone as a controller.',
          'Up to 8 players battle together per round.',
          'Top 2 in each group advance to the Final.',
          'Final decides 1st (5 pts), 2nd (3 pts) and 3rd (1 pt)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { externalUrl: 'https://play.gamingcouch.com' },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g9',
        order: 9,
        name: 'Best outfit',
        type: 'standard',
        rules: 'Optional contest! Numbered full-length photos in the same spot and light. AI judges clothes and styling once — final result!',
        steps: [
          'Opt in if you want to enter — numbered photo in the same spot and light.',
          'Judged solely on clothes, creativity, coordination and party spirit.',
          'One AI run decides 1st (5 pts), 2nd (3 pts) and 3rd (1 pt)!',
          'All photos and the chat are deleted right afterwards.',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: { prompt: BEST_OUTFIT_PROMPT },
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
      {
        id: 'g10',
        order: 10,
        name: 'Blindfold photo game',
        type: 'blindfold_photo',
        rules: 'Blindfolded photographer takes 3 photos in the hall. Anyone in a photo is out and shoots next! Last player left wins.',
        steps: [
          'First photographer is picked at random, blindfolded, with a helper.',
          'Stand in one spot, turn, and take 3 photos across the hall.',
          'Anyone caught in a photo is OUT (and becomes the next photographer).',
          'Last player left wins 1st (5), previous out 2nd (3), before that 3rd (1)!',
        ],
        timerSeconds: 0,
        status: 'upcoming',
        currentPlayers: [],
        linkedOnlineGame: null,
        meta: {},
        state: null,
        results: { first: null, second: null, third: null, updatedAtIso: null },
      },
    ];
  }

  function defaultProjector() {
    return {
      centerMode: 'countdown',
      activeGameId: null,
      activeStepIndex: null,
      introAtMs: null,
      celebrateGameId: null,
      celebrateAtMs: null,
      activeMessage: { title: '', body: '', imageUrl: '' },
      activeYoutube: { videoId: '', url: '', title: '' },
      activeAnnouncementId: null,
      activeMusicRequestId: null,
      overlay: null, // 'drink' | 'stop' | 'guest_drink' | null
      overlayUsername: '',
      overlayStartedAtMs: null,
      overlayEndsAtMs: null,
      drinkCue: null, // { id, kind: 'guest' | 'admin', username, atMs }
      timer: {
        running: false,
        durationSec: 0,
        endsAtMs: null,
        remainingSec: 0,
      },
      toggles: {
        showPlayers: true,
        showLeaderboard: true,
        showCountdown: true,
        showFireworks: true,
      },
      countdownPosition: 'top', // 'top' | 'bottom'
      fireworksIntensity: 'rich', // 'off' | 'subtle' | 'rich' | 'barrage'
      textSize: 'md', // 'sm' | 'md' | 'lg'
      zoom: 1, // 0.5 to 1.5 (overscan / projector fit)
      fakeNowIso: null, // Admin rehearsal helper for midnight override test
    };
  }

  function generatePartyCode() {
    var entropy = Utilities.getUuid() + ':' + Date.now();
    var num = parseInt(Auth.sha256Hex(entropy).slice(0, 6), 16) % 9000;
    return String(1000 + num);
  }

  function defaultPartyNight() {
    return {
      rev: 1,
      partyCode: generatePartyCode(),
      updatedAtIso: new Date().toISOString(),
      games: seedGames(),
      projector: defaultProjector(),
      musicRequests: [],
      drinkRequests: [],
    };
  }

  function sanitizeSteps(steps) {
    if (!Array.isArray(steps)) return [];
    var out = [];
    for (var i = 0; i < steps.length && out.length < 8; i++) {
      var s = String(steps[i] || '').trim().slice(0, 220);
      if (s) out.push(s);
    }
    return out;
  }

  function sanitizeGameState(state) {
    if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
    try {
      var json = JSON.stringify(state);
      if (json.length > 48000) return null;
      return JSON.parse(json);
    } catch (e) {
      return null;
    }
  }

  function normalizeGame(raw, fallbackOrder) {
    var g = raw && typeof raw === 'object' ? raw : {};
    var res = g.results && typeof g.results === 'object' ? g.results : {};
    var fallbackType = g.linkedOnlineGame === 'road_to_party' ? 'online' : 'standard';
    return {
      id: String(g.id || 'g' + fallbackOrder),
      order: typeof g.order === 'number' && isFinite(g.order) ? Math.max(1, Math.round(g.order)) : fallbackOrder,
      name: String(g.name || 'Game ' + fallbackOrder).trim().slice(0, 80) || 'Game ' + fallbackOrder,
      type: VALID_GAME_TYPES[g.type] ? g.type : fallbackType,
      rules: String(g.rules || '').trim().slice(0, 600),
      steps: sanitizeSteps(g.steps),
      timerSeconds:
        typeof g.timerSeconds === 'number' && isFinite(g.timerSeconds)
          ? Math.max(0, Math.min(3600, Math.round(g.timerSeconds)))
          : 0,
      status: VALID_STATUS[g.status] ? g.status : 'upcoming',
      currentPlayers: Array.isArray(g.currentPlayers)
        ? g.currentPlayers.map(function (id) { return String(id); }).slice(0, 40)
        : [],
      linkedOnlineGame: g.linkedOnlineGame ? String(g.linkedOnlineGame) : null,
      meta: g.meta && typeof g.meta === 'object' && !Array.isArray(g.meta) ? sanitizeGameState(g.meta) || {} : {},
      state: sanitizeGameState(g.state),
      results: {
        first: res.first ? String(res.first) : null,
        second: res.second ? String(res.second) : null,
        third: res.third ? String(res.third) : null,
        updatedAtIso: res.updatedAtIso || null,
      },
    };
  }

  function normalizePartyNight(raw) {
    if (!raw || typeof raw !== 'object') return defaultPartyNight();
    var games = Array.isArray(raw.games) && raw.games.length ? raw.games : seedGames();
    var normGames = [];
    for (var i = 0; i < games.length; i++) {
      normGames.push(normalizeGame(games[i], i + 1));
    }
    normGames.sort(function (a, b) {
      return a.order - b.order;
    });

    var dp = defaultProjector();
    var p = raw.projector && typeof raw.projector === 'object' ? raw.projector : {};
    var toggles = p.toggles && typeof p.toggles === 'object' ? p.toggles : {};
    var msg = p.activeMessage && typeof p.activeMessage === 'object' ? p.activeMessage : {};
    var yt = p.activeYoutube && typeof p.activeYoutube === 'object' ? p.activeYoutube : {};
    var timer = p.timer && typeof p.timer === 'object' ? p.timer : {};

    return {
      rev: typeof raw.rev === 'number' && isFinite(raw.rev) ? Math.max(1, Math.floor(raw.rev)) : 1,
      partyCode:
        typeof raw.partyCode === 'string' && /^\d{4}$/.test(raw.partyCode.trim())
          ? raw.partyCode.trim()
          : generatePartyCode(),
      updatedAtIso: raw.updatedAtIso || new Date().toISOString(),
      games: normGames,
      projector: {
        centerMode: VALID_CENTER[p.centerMode] ? p.centerMode : dp.centerMode,
        activeGameId: p.activeGameId ? String(p.activeGameId) : null,
        activeStepIndex:
          typeof p.activeStepIndex === 'number' && isFinite(p.activeStepIndex) && p.activeStepIndex >= 0
            ? Math.min(7, Math.floor(p.activeStepIndex))
            : null,
        introAtMs: typeof p.introAtMs === 'number' ? p.introAtMs : null,
        celebrateGameId: p.celebrateGameId ? String(p.celebrateGameId) : null,
        celebrateAtMs: typeof p.celebrateAtMs === 'number' ? p.celebrateAtMs : null,
        activeMessage: {
          title: String(msg.title || '').slice(0, 120),
          body: String(msg.body || '').slice(0, 500),
          imageUrl: String(msg.imageUrl || '').slice(0, 300),
        },
        activeYoutube: {
          videoId: /^[A-Za-z0-9_-]{11}$/.test(String(yt.videoId || '')) ? String(yt.videoId) : '',
          url: String(yt.url || '').slice(0, 300),
          title: String(yt.title || '').slice(0, 120),
        },
        activeAnnouncementId: p.activeAnnouncementId ? String(p.activeAnnouncementId) : null,
        activeMusicRequestId: p.activeMusicRequestId ? String(p.activeMusicRequestId) : null,
        overlay:
          p.overlay === 'drink' || p.overlay === 'stop' || p.overlay === 'guest_drink'
            ? p.overlay
            : null,
        overlayUsername: String(p.overlayUsername || '').slice(0, 40),
        overlayStartedAtMs: typeof p.overlayStartedAtMs === 'number' ? p.overlayStartedAtMs : null,
        overlayEndsAtMs: typeof p.overlayEndsAtMs === 'number' ? p.overlayEndsAtMs : null,
        drinkCue:
          p.drinkCue && typeof p.drinkCue === 'object' && p.drinkCue.id
            ? {
                id: String(p.drinkCue.id),
                kind: p.drinkCue.kind === 'guest' ? 'guest' : 'admin',
                username: String(p.drinkCue.username || '').slice(0, 40),
                atMs: typeof p.drinkCue.atMs === 'number' ? p.drinkCue.atMs : 0,
              }
            : null,
        timer: {
          running: Boolean(timer.running),
          durationSec: typeof timer.durationSec === 'number' ? Math.max(0, Math.round(timer.durationSec)) : 0,
          endsAtMs: typeof timer.endsAtMs === 'number' ? timer.endsAtMs : null,
          remainingSec: typeof timer.remainingSec === 'number' ? Math.max(0, Math.round(timer.remainingSec)) : 0,
        },
        toggles: {
          showPlayers: toggles.showPlayers !== false,
          showLeaderboard: toggles.showLeaderboard !== false,
          showCountdown: toggles.showCountdown !== false,
          showFireworks: toggles.showFireworks !== false,
        },
        countdownPosition: p.countdownPosition === 'bottom' ? 'bottom' : 'top',
        fireworksIntensity: VALID_FW[p.fireworksIntensity] ? p.fireworksIntensity : 'rich',
        textSize: VALID_TEXT_SIZE[p.textSize] ? p.textSize : 'md',
        zoom:
          typeof p.zoom === 'number' && isFinite(p.zoom)
            ? Math.max(0.5, Math.min(1.5, Math.round(p.zoom * 100) / 100))
            : 1,
        fakeNowIso: typeof p.fakeNowIso === 'string' && p.fakeNowIso.trim() ? p.fakeNowIso.trim() : null,
      },
      musicRequests: Array.isArray(raw.musicRequests) ? raw.musicRequests : [],
      drinkRequests: Array.isArray(raw.drinkRequests) ? raw.drinkRequests : [],
    };
  }

  function ensure(gdb) {
    gdb.partyNight = normalizePartyNight(gdb.partyNight);
    return gdb.partyNight;
  }

  function bumpRev(pn) {
    pn.rev = (pn.rev || 0) + 1;
    pn.updatedAtIso = new Date().toISOString();
    return pn.rev;
  }

  function buildUserMap(mainDb) {
    var map = {};
    var users = mainDb && Array.isArray(mainDb.users) ? mainDb.users : [];
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      if (!u || !u.id) continue;
      map[u.id] = u;
    }
    return map;
  }

  /**
   * Public-safe registered player list for projector left rail.
   * Strictly NO phones, emails, allergies, or drink details!
   */
  function buildPublicPlayers(mainDb) {
    var out = [];
    var users = mainDb && Array.isArray(mainDb.users) ? mainDb.users : [];
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      if (!u || u.registrationStatus !== 'complete') continue;
      out.push({
        userId: u.id,
        username: u.username,
        hasPhoto: Boolean(u.photo && u.photo.fileId),
        photoUpdatedAt: u.photo ? u.photo.updatedAt : null,
      });
    }
    out.sort(function (a, b) {
      return String(a.username || '').localeCompare(String(b.username || ''));
    });
    return out;
  }

  /**
   * Purely derived overall leaderboard summing 3 / 2 / 1 points across ALL party games.
   * Editing or undoing any game result can NEVER double-count points.
   * Ranking: standard competition ranking (1, 1, 3) for equal points.
   */
  function computeOverallLeaderboard(mainDb, gdb) {
    var pn = normalizePartyNight(gdb.partyNight);
    var userMap = buildUserMap(mainDb);
    var totals = {}; // userId -> { points, wins, seconds, thirds, gamesScored, breakdown: [] }

    function ensureRow(uid) {
      if (!totals[uid]) {
        totals[uid] = {
          userId: uid,
          points: 0,
          wins: 0,
          seconds: 0,
          thirds: 0,
          gamesScored: 0,
          breakdown: [],
        };
      }
      return totals[uid];
    }

    function award(uid, game, place, pts) {
      if (!uid || !userMap[uid]) return;
      var row = ensureRow(uid);
      row.points += pts;
      row.gamesScored += 1;
      if (place === 1) row.wins += 1;
      else if (place === 2) row.seconds += 1;
      else if (place === 3) row.thirds += 1;
      row.breakdown.push({
        gameId: game.id,
        gameName: game.name,
        place: place,
        points: pts,
      });
    }

    for (var i = 0; i < pn.games.length; i++) {
      var g = pn.games[i];
      var r = g.results || {};
      if (r.first) award(r.first, g, 1, POINTS_FIRST);
      if (r.second) award(r.second, g, 2, POINTS_SECOND);
      if (r.third) award(r.third, g, 3, POINTS_THIRD);
    }

    var rows = [];
    var keys = Object.keys(totals);
    for (var k = 0; k < keys.length; k++) {
      var uid = keys[k];
      var u = userMap[uid];
      var t = totals[uid];
      rows.push({
        userId: uid,
        username: u.username,
        hasPhoto: Boolean(u.photo && u.photo.fileId),
        photoUpdatedAt: u.photo ? u.photo.updatedAt : null,
        points: t.points,
        wins: t.wins,
        seconds: t.seconds,
        thirds: t.thirds,
        gamesScored: t.gamesScored,
        breakdown: t.breakdown,
      });
    }

    rows.sort(function (a, b) {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return String(a.username || '').localeCompare(String(b.username || ''));
    });

    // Standard competition ranking: 1, 1, 3 (equal points share the same rank)
    for (var idx = 0; idx < rows.length; idx++) {
      if (idx > 0 && rows[idx].points === rows[idx - 1].points) {
        rows[idx].rank = rows[idx - 1].rank;
      } else {
        rows[idx].rank = idx + 1;
      }
    }

    return rows;
  }

  function suggestGame1Top3(mainDb, gdb) {
    var lb = GamesDb.buildLeaderboard(mainDb, gdb);
    return {
      first: lb[0] ? { userId: lb[0].userId, username: lb[0].username, score: lb[0].score } : null,
      second: lb[1] ? { userId: lb[1].userId, username: lb[1].username, score: lb[1].score } : null,
      third: lb[2] ? { userId: lb[2].userId, username: lb[2].username, score: lb[2].score } : null,
    };
  }

  function sanitizeMusicRequests(requests) {
    var list = Array.isArray(requests) ? requests : [];
    var out = [];
    for (var i = list.length - 1; i >= 0; i--) {
      var m = list[i];
      if (!m) continue;
      out.push({
        id: m.id,
        userId: m.userId,
        username: m.username,
        song: m.song,
        artist: m.artist || '',
        status: VALID_MUSIC_STATUS[m.status] ? m.status : 'queued',
        createdAtIso: m.createdAtIso,
        createdAtMs: m.createdAtMs,
      });
      if (out.length >= 60) break;
    }
    return out;
  }

  function computeMusicQuota(requests, userId, nowMs) {
    var cutoff = nowMs - MUSIC_WINDOW_MS;
    var recent = [];
    var list = Array.isArray(requests) ? requests : [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || m.userId !== userId) continue;
      var ts = typeof m.createdAtMs === 'number' ? m.createdAtMs : Date.parse(m.createdAtIso || 0) || 0;
      if (ts > cutoff) {
        recent.push(ts);
      }
    }
    recent.sort(function (a, b) {
      return a - b;
    });
    var used = recent.length;
    var remaining = Math.max(0, MAX_MUSIC_PER_HOUR - used);
    var nextSlotAtMs = remaining === 0 && recent.length > 0 ? recent[0] + MUSIC_WINDOW_MS : null;
    return {
      maxPerHour: MAX_MUSIC_PER_HOUR,
      windowMs: MUSIC_WINDOW_MS,
      usedInWindow: used,
      remaining: remaining,
      nextSlotAtMs: nextSlotAtMs,
    };
  }

  /**
   * Builds strictly PII-free projector snapshot.
   * NEVER includes phones, emails, allergies, or drink details.
   */
  function buildProjectorSnapshot(mainDb, gdb, sinceRev) {
    var pn = normalizePartyNight(gdb.partyNight);
    var appCfg = Db.getAppConfig(mainDb);
    var serverNowMs = Date.now();

    if (typeof sinceRev === 'number' && sinceRev > 0 && sinceRev === pn.rev) {
      return {
        unchanged: true,
        rev: pn.rev,
        serverNowIso: new Date(serverNowMs).toISOString(),
        countdownTargetIso: appCfg.countdownTargetIso || '2027-01-01T00:00:00+05:30',
      };
    }

    var activeGame = null;
    if (pn.projector.activeGameId) {
      for (var i = 0; i < pn.games.length; i++) {
        if (pn.games[i].id === pn.projector.activeGameId) {
          activeGame = pn.games[i];
          break;
        }
      }
    }

    var activeAnnouncement = null;
    if (pn.projector.activeAnnouncementId) {
      var anns = gdb.announcements || [];
      for (var a = 0; a < anns.length; a++) {
        if (anns[a].id === pn.projector.activeAnnouncementId) {
          activeAnnouncement = {
            id: anns[a].id,
            title: anns[a].title,
            body: anns[a].body,
          };
          break;
        }
      }
    }

    var activeMusic = null;
    if (pn.projector.activeMusicRequestId) {
      for (var mr = 0; mr < pn.musicRequests.length; mr++) {
        if (pn.musicRequests[mr].id === pn.projector.activeMusicRequestId) {
          activeMusic = {
            id: pn.musicRequests[mr].id,
            username: pn.musicRequests[mr].username,
            song: pn.musicRequests[mr].song,
            artist: pn.musicRequests[mr].artist || '',
            status: pn.musicRequests[mr].status,
          };
          break;
        }
      }
    }

    // Expire timed overlays ("stop" / "guest_drink") server-side if elapsed
    var proj = JSON.parse(JSON.stringify(pn.projector));
    if (
      (proj.overlay === 'stop' || proj.overlay === 'guest_drink') &&
      proj.overlayEndsAtMs &&
      serverNowMs >= proj.overlayEndsAtMs
    ) {
      proj.overlay = null;
      proj.overlayUsername = '';
      proj.overlayStartedAtMs = null;
      proj.overlayEndsAtMs = null;
    }

    var publicPlayers = buildPublicPlayers(mainDb);
    var playerNameMap = {};
    for (var pIdx = 0; pIdx < publicPlayers.length; pIdx++) {
      playerNameMap[publicPlayers[pIdx].userId] = publicPlayers[pIdx];
    }

    var celebrateGame = null;
    if (proj.celebrateGameId) {
      for (var cg = 0; cg < pn.games.length; cg++) {
        if (pn.games[cg].id === proj.celebrateGameId) {
          var rawCg = pn.games[cg];
          celebrateGame = {
            id: rawCg.id,
            order: rawCg.order,
            name: rawCg.name,
            results: {
              first: rawCg.results.first && playerNameMap[rawCg.results.first]
                ? playerNameMap[rawCg.results.first].username
                : null,
              second: rawCg.results.second && playerNameMap[rawCg.results.second]
                ? playerNameMap[rawCg.results.second].username
                : null,
              third: rawCg.results.third && playerNameMap[rawCg.results.third]
                ? playerNameMap[rawCg.results.third].username
                : null,
            },
          };
          break;
        }
      }
    }

    var activeGamePublic = activeGame
      ? {
          id: activeGame.id,
          order: activeGame.order,
          name: activeGame.name,
          type: activeGame.type || 'standard',
          rules: activeGame.rules,
          steps: activeGame.steps || [],
          timerSeconds: activeGame.timerSeconds,
          status: activeGame.status,
          meta: activeGame.meta || {},
          state: activeGame.state || null,
          currentPlayers: (activeGame.currentPlayers || [])
            .map(function (uid) {
              return playerNameMap[uid] || null;
            })
            .filter(Boolean),
          results: {
            first: activeGame.results.first && playerNameMap[activeGame.results.first]
              ? playerNameMap[activeGame.results.first].username
              : null,
            second: activeGame.results.second && playerNameMap[activeGame.results.second]
              ? playerNameMap[activeGame.results.second].username
              : null,
            third: activeGame.results.third && playerNameMap[activeGame.results.third]
              ? playerNameMap[activeGame.results.third].username
              : null,
          },
        }
      : null;

    var overallLb = computeOverallLeaderboard(mainDb, gdb).map(function (row) {
      return {
        rank: row.rank,
        userId: row.userId,
        username: row.username,
        hasPhoto: row.hasPhoto,
        photoUpdatedAt: row.photoUpdatedAt,
        points: row.points,
        wins: row.wins,
        gamesScored: row.gamesScored,
      };
    });

    return {
      unchanged: false,
      rev: pn.rev,
      updatedAtIso: pn.updatedAtIso,
      serverNowIso: new Date(serverNowMs).toISOString(),
      countdownTargetIso: appCfg.countdownTargetIso || '2027-01-01T00:00:00+05:30',
      appName: appCfg.appName,
      projector: proj,
      players: publicPlayers,
      leaderboard: overallLb,
      activeGame: activeGamePublic,
      celebrateGame: celebrateGame,
      activeAnnouncement: activeAnnouncement,
      activeMusic: activeMusic,
      musicQueue: sanitizeMusicRequests(pn.musicRequests).slice(0, 12),
      partyCode: pn.partyCode,
      drinkRequests: sanitizeDrinkRequests(pn.drinkRequests).slice(0, 15),
    };
  }

  function computeDrinkQuota(requests, userId) {
    var list = Array.isArray(requests) ? requests : [];
    var used = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].userId === userId) used++;
    }
    return {
      used: used,
      max: MAX_DRINK_REQUESTS_PER_USER,
      remaining: Math.max(0, MAX_DRINK_REQUESTS_PER_USER - used),
      limitReached: used >= MAX_DRINK_REQUESTS_PER_USER,
    };
  }

  function sanitizeDrinkRequests(requests) {
    var list = Array.isArray(requests) ? requests : [];
    var out = [];
    for (var i = list.length - 1; i >= 0; i--) {
      var d = list[i];
      if (!d) continue;
      out.push({
        id: d.id,
        userId: d.userId,
        username: d.username,
        status: VALID_DRINK_REQ_STATUS[d.status] ? d.status : 'pending',
        createdAtIso: d.createdAtIso,
        createdAtMs: d.createdAtMs,
      });
      if (out.length >= 50) break;
    }
    return out;
  }

  function ensurePersistedPartyCode(cachedGdb) {
    if (
      cachedGdb &&
      cachedGdb.partyNight &&
      typeof cachedGdb.partyNight.partyCode === 'string' &&
      /^\d{4}$/.test(cachedGdb.partyNight.partyCode)
    ) {
      return cachedGdb.partyNight.partyCode;
    }
    return GamesDb.withLock(function (lockedGdb) {
      var pn = ensure(lockedGdb);
      return pn.partyCode;
    });
  }

  return {
    POINTS_FIRST: POINTS_FIRST,
    POINTS_SECOND: POINTS_SECOND,
    POINTS_THIRD: POINTS_THIRD,
    MAX_MUSIC_PER_HOUR: MAX_MUSIC_PER_HOUR,
    MUSIC_WINDOW_MS: MUSIC_WINDOW_MS,
    STOP_OVERLAY_DURATION_MS: STOP_OVERLAY_DURATION_MS,
    GUEST_DRINK_OVERLAY_MS: GUEST_DRINK_OVERLAY_MS,
    INTRO_DURATION_MS: INTRO_DURATION_MS,
    CELEBRATE_DURATION_MS: CELEBRATE_DURATION_MS,
    DRINK_REQUEST_COOLDOWN_MS: DRINK_REQUEST_COOLDOWN_MS,
    MAX_DRINK_REQUESTS_PER_USER: MAX_DRINK_REQUESTS_PER_USER,
    DRINK_LIMIT_MESSAGE: DRINK_LIMIT_MESSAGE,
    VALID_STATUS: VALID_STATUS,
    VALID_GAME_TYPES: VALID_GAME_TYPES,
    BEST_OUTFIT_PROMPT: BEST_OUTFIT_PROMPT,
    VALID_CENTER: VALID_CENTER,
    VALID_FW: VALID_FW,
    VALID_TEXT_SIZE: VALID_TEXT_SIZE,
    VALID_MUSIC_STATUS: VALID_MUSIC_STATUS,
    VALID_DRINK_REQ_STATUS: VALID_DRINK_REQ_STATUS,
    seedGames: seedGames,
    sanitizeSteps: sanitizeSteps,
    sanitizeGameState: sanitizeGameState,
    generatePartyCode: generatePartyCode,
    ensurePersistedPartyCode: ensurePersistedPartyCode,
    defaultPartyNight: defaultPartyNight,
    normalizePartyNight: normalizePartyNight,
    ensure: ensure,
    bumpRev: bumpRev,
    buildPublicPlayers: buildPublicPlayers,
    computeOverallLeaderboard: computeOverallLeaderboard,
    suggestGame1Top3: suggestGame1Top3,
    sanitizeMusicRequests: sanitizeMusicRequests,
    sanitizeDrinkRequests: sanitizeDrinkRequests,
    computeDrinkQuota: computeDrinkQuota,
    computeMusicQuota: computeMusicQuota,
    buildProjectorSnapshot: buildProjectorSnapshot,
  };
})();

/* ==================== Guest Music Request Handlers ==================== */

function handleMusicGetRequests(token) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  var gdb = GamesDb.readCached();
  var pn = PartyNight.normalizePartyNight(gdb.partyNight);
  var nowMs = Date.now();
  return {
    quota: PartyNight.computeMusicQuota(pn.musicRequests, user.id, nowMs),
    queue: PartyNight.sanitizeMusicRequests(pn.musicRequests).slice(0, 20),
    serverNowIso: new Date(nowMs).toISOString(),
  };
}

function handleMusicSubmitRequest(token, payload) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  requireCompleteRegistration(user);

  var song = cleanText(payload && payload.song, 100);
  var artist = cleanText(payload && payload.artist, 80);
  if (!song || song.length < 2) {
    throw Auth.makeError('INVALID_SONG', 'Enter a song name (at least 2 characters).');
  }

  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var nowMs = Date.now();
    var quota = PartyNight.computeMusicQuota(pn.musicRequests, user.id, nowMs);
    if (quota.remaining <= 0) {
      var waitMin = Math.max(1, Math.ceil(((quota.nextSlotAtMs || nowMs) - nowMs) / 60000));
      throw Auth.makeError(
        'MUSIC_RATE_LIMIT',
        'Limit reached (3 requests per hour). Try again in ~' + waitMin + ' min.',
        { nextSlotAtMs: quota.nextSlotAtMs, remaining: 0 }
      );
    }

    var item = {
      id: 'mus_' + Utilities.getUuid().slice(0, 10),
      userId: user.id,
      username: user.username,
      song: song,
      artist: artist,
      status: 'queued',
      createdAtIso: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
    };
    pn.musicRequests.push(item);
    // Cap history cleanly to latest 150 requests so JSON stays compact
    if (pn.musicRequests.length > 150) {
      pn.musicRequests = pn.musicRequests.slice(pn.musicRequests.length - 150);
    }
    PartyNight.bumpRev(pn);

    return {
      request: item,
      quota: PartyNight.computeMusicQuota(pn.musicRequests, user.id, nowMs),
      queue: PartyNight.sanitizeMusicRequests(pn.musicRequests).slice(0, 20),
      serverNowIso: new Date(nowMs).toISOString(),
    };
  });
}

/* ==================== Admin Part 3 Handlers ==================== */

function handleAdminGetPartyState(token) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.readCached();
  var code = PartyNight.ensurePersistedPartyCode(gdb);
  if (!gdb.partyNight) gdb = GamesDb.readCached();
  var pn = PartyNight.normalizePartyNight(gdb.partyNight);
  pn.partyCode = code;
  return {
    partyNight: {
      rev: pn.rev,
      partyCode: pn.partyCode,
      updatedAtIso: pn.updatedAtIso,
      games: pn.games,
      projector: pn.projector,
      musicRequests: PartyNight.sanitizeMusicRequests(pn.musicRequests),
      drinkRequests: PartyNight.sanitizeDrinkRequests(pn.drinkRequests),
    },
    game1Suggestion: PartyNight.suggestGame1Top3(mainDb, gdb),
    overallLeaderboard: PartyNight.computeOverallLeaderboard(mainDb, gdb),
    players: PartyNight.buildPublicPlayers(mainDb),
    announcements: GamesDb.getCachedAnnouncements(gdb),
    snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
  };
}

function handleAdminGetProjectorSnapshot(token, payload) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.readCached();
  PartyNight.ensurePersistedPartyCode(gdb);
  if (!gdb.partyNight) gdb = GamesDb.readCached();
  var sinceRev = payload && typeof payload.sinceRev === 'number' ? payload.sinceRev : null;
  return PartyNight.buildProjectorSnapshot(mainDb, gdb, sinceRev);
}

function handleAdminUpdatePartyGame(token, payload) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var gameId = cleanText(payload && payload.gameId, 24);
  if (!gameId) throw Auth.makeError('BAD_REQUEST', 'gameId is required.');

  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var target = null;
    for (var i = 0; i < pn.games.length; i++) {
      if (pn.games[i].id === gameId) {
        target = pn.games[i];
        break;
      }
    }
    if (!target) throw Auth.makeError('NOT_FOUND', 'Game not found.');

    if (typeof payload.name === 'string' && payload.name.trim()) {
      target.name = cleanText(payload.name, 80);
    }
    if (payload.type && PartyNight.VALID_GAME_TYPES[payload.type]) {
      target.type = payload.type;
    }
    if (typeof payload.rules === 'string') {
      target.rules = String(payload.rules).trim().slice(0, 600);
    }
    if (Array.isArray(payload.steps)) {
      target.steps = PartyNight.sanitizeSteps(payload.steps);
    }
    if (typeof payload.order === 'number' && isFinite(payload.order)) {
      target.order = Math.max(1, Math.min(99, Math.round(payload.order)));
    }
    if (typeof payload.timerSeconds === 'number' && isFinite(payload.timerSeconds)) {
      target.timerSeconds = Math.max(0, Math.min(3600, Math.round(payload.timerSeconds)));
    }
    if (payload.status && PartyNight.VALID_STATUS[payload.status]) {
      target.status = payload.status;
    }
    if (payload.meta && typeof payload.meta === 'object' && !Array.isArray(payload.meta)) {
      target.meta = PartyNight.sanitizeGameState(payload.meta) || {};
    }
    if (payload.state !== undefined) {
      target.state = payload.state === null ? null : PartyNight.sanitizeGameState(payload.state);
    }
    if (Array.isArray(payload.currentPlayers)) {
      var seen = {};
      var validPlayers = [];
      for (var p = 0; p < payload.currentPlayers.length && validPlayers.length < 40; p++) {
        var uid = String(payload.currentPlayers[p] || '').trim();
        if (uid && !seen[uid]) {
          seen[uid] = true;
          validPlayers.push(uid);
        }
      }
      target.currentPlayers = validPlayers;
    }

    pn.games.sort(function (a, b) {
      return a.order - b.order;
    });
    PartyNight.bumpRev(pn);

    return {
      game: target,
      games: pn.games,
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminSaveGameResult(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var gameId = cleanText(payload && payload.gameId, 24);
  if (!gameId) throw Auth.makeError('BAD_REQUEST', 'gameId is required.');

  var clear = Boolean(payload && payload.clear);
  var first = clear ? null : payload.first ? String(payload.first).trim() : null;
  var second = clear ? null : payload.second ? String(payload.second).trim() : null;
  var third = clear ? null : payload.third ? String(payload.third).trim() : null;

  var picks = [first, second, third].filter(Boolean);
  var unique = {};
  for (var u = 0; u < picks.length; u++) {
    if (unique[picks[u]]) {
      throw Auth.makeError('DUPLICATE_WINNER', 'Pick a different player for 1st, 2nd, and 3rd.');
    }
    unique[picks[u]] = true;
  }

  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var target = null;
    for (var i = 0; i < pn.games.length; i++) {
      if (pn.games[i].id === gameId) {
        target = pn.games[i];
        break;
      }
    }
    if (!target) throw Auth.makeError('NOT_FOUND', 'Game not found.');

    target.results = {
      first: first,
      second: second,
      third: third,
      updatedAtIso: clear ? null : new Date().toISOString(),
    };
    if (clear && target.status === 'done') {
      target.status = 'upcoming';
    } else if (!clear && picks.length > 0) {
      target.status = 'done';
    }
    PartyNight.bumpRev(pn);

    return {
      game: target,
      games: pn.games,
      overallLeaderboard: PartyNight.computeOverallLeaderboard(mainDb, gdb),
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminUpdateProjectorState(token, payload) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var patch = payload && typeof payload === 'object' ? payload : {};

  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var proj = pn.projector;
    var nowMs = Date.now();

    if (patch.resetToDefault) {
      pn.projector = PartyNight.normalizePartyNight({ games: pn.games, musicRequests: pn.musicRequests }).projector;
      PartyNight.bumpRev(pn);
      return {
        projector: pn.projector,
        snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
      };
    }

    if (patch.centerMode && PartyNight.VALID_CENTER[patch.centerMode]) {
      proj.centerMode = patch.centerMode;
    }
    if (patch.activeGameId !== undefined) {
      proj.activeGameId = patch.activeGameId ? String(patch.activeGameId) : null;
    }
    if (patch.activeStepIndex !== undefined) {
      proj.activeStepIndex =
        typeof patch.activeStepIndex === 'number' && isFinite(patch.activeStepIndex) && patch.activeStepIndex >= 0
          ? Math.min(7, Math.floor(patch.activeStepIndex))
          : null;
    }
    if (patch.triggerIntro) {
      proj.introAtMs = nowMs;
    } else if (patch.clearIntro) {
      proj.introAtMs = null;
    }
    if (patch.celebrateGameId !== undefined) {
      proj.celebrateGameId = patch.celebrateGameId ? String(patch.celebrateGameId) : null;
      proj.celebrateAtMs = patch.celebrateGameId ? nowMs : null;
    }
    if (patch.clearCelebration) {
      proj.celebrateGameId = null;
      proj.celebrateAtMs = null;
    }
    if (patch.activeAnnouncementId !== undefined) {
      proj.activeAnnouncementId = patch.activeAnnouncementId ? String(patch.activeAnnouncementId) : null;
    }
    if (patch.activeMusicRequestId !== undefined) {
      proj.activeMusicRequestId = patch.activeMusicRequestId ? String(patch.activeMusicRequestId) : null;
    }
    if (patch.activeMessage && typeof patch.activeMessage === 'object') {
      proj.activeMessage = {
        title: String(patch.activeMessage.title || '').slice(0, 120),
        body: String(patch.activeMessage.body || '').slice(0, 500),
        imageUrl: String(patch.activeMessage.imageUrl || '').slice(0, 300),
      };
    }
    if (patch.activeYoutube && typeof patch.activeYoutube === 'object') {
      var rawYtId = String(patch.activeYoutube.videoId || '').trim();
      proj.activeYoutube = {
        videoId: /^[A-Za-z0-9_-]{11}$/.test(rawYtId) ? rawYtId : '',
        url: String(patch.activeYoutube.url || '').slice(0, 300),
        title: String(patch.activeYoutube.title || '').slice(0, 120),
      };
    }
    if (patch.overlay !== undefined) {
      if (patch.overlay === 'drink') {
        proj.overlay = 'drink';
        proj.overlayUsername = '';
        proj.overlayStartedAtMs = nowMs;
        proj.overlayEndsAtMs = null;
        proj.drinkCue = {
          id: 'cue_' + Utilities.getUuid().slice(0, 10),
          kind: 'admin',
          username: '',
          atMs: nowMs,
        };
      } else if (patch.overlay === 'stop') {
        proj.overlay = 'stop';
        proj.overlayUsername = '';
        proj.overlayStartedAtMs = nowMs;
        proj.overlayEndsAtMs = nowMs + PartyNight.STOP_OVERLAY_DURATION_MS;
      } else {
        proj.overlay = null;
        proj.overlayUsername = '';
        proj.overlayStartedAtMs = null;
        proj.overlayEndsAtMs = null;
      }
    }
    if (patch.toggles && typeof patch.toggles === 'object') {
      if (typeof patch.toggles.showPlayers === 'boolean') proj.toggles.showPlayers = patch.toggles.showPlayers;
      if (typeof patch.toggles.showLeaderboard === 'boolean') proj.toggles.showLeaderboard = patch.toggles.showLeaderboard;
      if (typeof patch.toggles.showCountdown === 'boolean') proj.toggles.showCountdown = patch.toggles.showCountdown;
      if (typeof patch.toggles.showFireworks === 'boolean') proj.toggles.showFireworks = patch.toggles.showFireworks;
    }
    if (patch.countdownPosition === 'top' || patch.countdownPosition === 'bottom') {
      proj.countdownPosition = patch.countdownPosition;
    }
    if (patch.fireworksIntensity && PartyNight.VALID_FW[patch.fireworksIntensity]) {
      proj.fireworksIntensity = patch.fireworksIntensity;
    }
    if (patch.textSize && PartyNight.VALID_TEXT_SIZE[patch.textSize]) {
      proj.textSize = patch.textSize;
    }
    if (typeof patch.zoom === 'number' && isFinite(patch.zoom)) {
      proj.zoom = Math.max(0.5, Math.min(1.5, Math.round(patch.zoom * 100) / 100));
    }
    if (patch.fakeNowIso !== undefined) {
      proj.fakeNowIso = patch.fakeNowIso ? String(patch.fakeNowIso).trim() : null;
    }
    if (patch.timerAction && typeof patch.timerAction === 'object') {
      var act = patch.timerAction.action;
      if (act === 'start') {
        var dur = Math.max(0, Math.round(Number(patch.timerAction.durationSec) || proj.timer.remainingSec || proj.timer.durationSec || 60));
        proj.timer = {
          running: true,
          durationSec: dur,
          endsAtMs: nowMs + dur * 1000,
          remainingSec: dur,
        };
      } else if (act === 'pause') {
        var left = proj.timer.running && proj.timer.endsAtMs
          ? Math.max(0, Math.ceil((proj.timer.endsAtMs - nowMs) / 1000))
          : proj.timer.remainingSec || 0;
        proj.timer = {
          running: false,
          durationSec: proj.timer.durationSec || left,
          endsAtMs: null,
          remainingSec: left,
        };
      } else if (act === 'reset') {
        var base = Math.max(0, Math.round(Number(patch.timerAction.durationSec) || proj.timer.durationSec || 0));
        proj.timer = {
          running: false,
          durationSec: base,
          endsAtMs: null,
          remainingSec: base,
        };
      }
    }

    PartyNight.bumpRev(pn);
    return {
      projector: proj,
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminLoadPlannerLineup(token) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var seeded = PartyNight.seedGames();
    var existingById = {};
    for (var i = 0; i < pn.games.length; i++) {
      existingById[pn.games[i].id] = pn.games[i];
    }
    pn.games = seeded.map(function (tpl) {
      var prev = existingById[tpl.id];
      if (!prev) return tpl;
      return {
        id: tpl.id,
        order: tpl.order,
        name: tpl.name,
        type: tpl.type,
        rules: tpl.rules,
        steps: tpl.steps,
        timerSeconds: tpl.timerSeconds,
        status: prev.results && (prev.results.first || prev.results.second || prev.results.third) ? 'done' : prev.status || 'upcoming',
        currentPlayers: prev.currentPlayers || [],
        linkedOnlineGame: tpl.linkedOnlineGame,
        meta: tpl.meta || {},
        state: prev.type === tpl.type ? prev.state || null : null,
        results: prev.results || tpl.results,
      };
    });
    PartyNight.bumpRev(pn);
    return {
      games: pn.games,
      overallLeaderboard: PartyNight.computeOverallLeaderboard(mainDb, gdb),
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminUpdateMusicRequest(token, payload) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var id = cleanText(payload && payload.id, 30);
  var status = payload && payload.status ? String(payload.status).trim() : '';
  if (!id || !PartyNight.VALID_MUSIC_STATUS[status]) {
    throw Auth.makeError('BAD_REQUEST', 'Valid request id and status are required.');
  }
  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var found = null;
    for (var i = 0; i < pn.musicRequests.length; i++) {
      if (pn.musicRequests[i].id === id) {
        pn.musicRequests[i].status = status;
        found = pn.musicRequests[i];
        break;
      }
    }
    if (!found) throw Auth.makeError('NOT_FOUND', 'Music request not found.');
    PartyNight.bumpRev(pn);
    return {
      request: found,
      musicRequests: PartyNight.sanitizeMusicRequests(pn.musicRequests),
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminResetPartyNight(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var clearResults = Boolean(payload && payload.clearResults);
  var clearMusic = Boolean(payload && payload.clearMusic);
  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    if (clearResults) {
      for (var i = 0; i < pn.games.length; i++) {
        pn.games[i].results = { first: null, second: null, third: null, updatedAtIso: null };
        pn.games[i].status = 'upcoming';
        pn.games[i].currentPlayers = [];
      }
    }
    if (clearMusic) {
      pn.musicRequests = [];
    }
    pn.projector = PartyNight.defaultPartyNight().projector;
    PartyNight.bumpRev(pn);
    return {
      reset: true,
      partyNight: pn,
      overallLeaderboard: PartyNight.computeOverallLeaderboard(mainDb, gdb),
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminExportPartyResults(token, payload) {
  var mainDb = Db.read();
  Auth.requireAdminSession(mainDb, token);
  var gdb = GamesDb.read();
  var pn = PartyNight.normalizePartyNight(gdb.partyNight);
  var lb = PartyNight.computeOverallLeaderboard(mainDb, gdb);
  var format = String((payload && payload.format) || 'csv').toLowerCase();

  var nameById = {};
  for (var i = 0; i < mainDb.users.length; i++) {
    nameById[mainDb.users[i].id] = mainDb.users[i].username;
  }

  var gameRows = pn.games.map(function (g) {
    return {
      order: g.order,
      name: g.name,
      status: g.status,
      first: g.results.first ? nameById[g.results.first] || g.results.first : '',
      second: g.results.second ? nameById[g.results.second] || g.results.second : '',
      third: g.results.third ? nameById[g.results.third] || g.results.third : '',
    };
  });

  if (format === 'json') {
    return {
      format: 'json',
      filename: 'newyear-party-results.json',
      exportedAt: new Date().toISOString(),
      overallLeaderboard: lb,
      games: gameRows,
    };
  }

  var lines = ['SECTION,RANK_OR_ORDER,NAME,POINTS_OR_FIRST,WINS_OR_SECOND,GAMES_OR_THIRD,STATUS'];
  for (var r = 0; r < lb.length; r++) {
    lines.push([
      'OVERALL',
      csvCell(lb[r].rank),
      csvCell(lb[r].username),
      csvCell(lb[r].points),
      csvCell(lb[r].wins),
      csvCell(lb[r].gamesScored),
      'ranked',
    ].join(','));
  }
  for (var gIdx = 0; gIdx < gameRows.length; gIdx++) {
    var gr = gameRows[gIdx];
    lines.push([
      'GAME',
      csvCell(gr.order),
      csvCell(gr.name),
      csvCell(gr.first),
      csvCell(gr.second),
      csvCell(gr.third),
      csvCell(gr.status),
    ].join(','));
  }
  return { format: 'csv', filename: 'newyear-party-results.csv', content: lines.join('\n') };
}

/* ==================== Party Entry Code & Guest Drink Requests ==================== */

function handlePartyVerifyCode(token, payload) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  var code = String((payload && payload.code) || '').replace(/\D+/g, '').slice(0, 4);
  if (code.length !== 4) {
    throw Auth.makeError('INVALID_PARTY_CODE', 'Enter the 4-digit code shown on the projector.');
  }
  var gdb = GamesDb.readCached();
  var currentCode = PartyNight.ensurePersistedPartyCode(gdb);
  if (code !== currentCode) {
    throw Auth.makeError('INVALID_PARTY_CODE', 'Wrong party code — check the projector screen.');
  }
  var pn = PartyNight.normalizePartyNight(gdb.partyNight);
  return {
    verified: true,
    partyCode: currentCode,
    drinkQuota: PartyNight.computeDrinkQuota(pn.drinkRequests, user.id),
  };
}

function handlePartyRequestDrink(token, payload) {
  var mainDb = Db.readCached();
  var user = Auth.requireGuestSession(mainDb, token);
  requireCompleteRegistration(user);
  var code = String((payload && payload.code) || '').replace(/\D+/g, '').slice(0, 4);

  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    if (!code || code !== pn.partyCode) {
      throw Auth.makeError('INVALID_PARTY_CODE', 'Party code expired or wrong — re-enter from projector.');
    }
    var quotaBefore = PartyNight.computeDrinkQuota(pn.drinkRequests, user.id);
    if (quotaBefore.limitReached) {
      throw Auth.makeError('DRINK_LIMIT_REACHED', PartyNight.DRINK_LIMIT_MESSAGE, quotaBefore);
    }
    var nowMs = Date.now();
    // 20-second per-guest cooldown so nobody spams the projector
    for (var i = pn.drinkRequests.length - 1; i >= 0; i--) {
      var prev = pn.drinkRequests[i];
      if (prev && prev.userId === user.id && nowMs - (prev.createdAtMs || 0) < PartyNight.DRINK_REQUEST_COOLDOWN_MS) {
        var waitSec = Math.max(1, Math.ceil((PartyNight.DRINK_REQUEST_COOLDOWN_MS - (nowMs - prev.createdAtMs)) / 1000));
        throw Auth.makeError('DRINK_COOLDOWN', 'Easy! Wait ' + waitSec + 's before asking again.', {
          retryAfterSec: waitSec,
        });
      }
    }

    var item = {
      id: 'drk_' + Utilities.getUuid().slice(0, 10),
      userId: user.id,
      username: user.username,
      status: 'pending',
      createdAtIso: new Date(nowMs).toISOString(),
      createdAtMs: nowMs,
    };
    pn.drinkRequests.push(item);
    if (pn.drinkRequests.length > 200) {
      pn.drinkRequests = pn.drinkRequests.slice(pn.drinkRequests.length - 200);
    }

    pn.projector.overlay = 'guest_drink';
    pn.projector.overlayUsername = user.username;
    pn.projector.overlayStartedAtMs = nowMs;
    pn.projector.overlayEndsAtMs = nowMs + PartyNight.GUEST_DRINK_OVERLAY_MS;
    pn.projector.drinkCue = {
      id: 'cue_' + Utilities.getUuid().slice(0, 10),
      kind: 'guest',
      username: user.username,
      atMs: nowMs,
    };
    PartyNight.bumpRev(pn);

    var quotaAfter = PartyNight.computeDrinkQuota(pn.drinkRequests, user.id);
    return {
      sent: true,
      request: item,
      cooldownSec: Math.round(PartyNight.DRINK_REQUEST_COOLDOWN_MS / 1000),
      drinkQuota: quotaAfter,
      limitMessage: quotaAfter.limitReached ? PartyNight.DRINK_LIMIT_MESSAGE : null,
    };
  });
}

function handleAdminRegeneratePartyCode(token) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var nextCode = PartyNight.generatePartyCode();
    if (nextCode === pn.partyCode) {
      nextCode = String(((Number(nextCode) - 1000 + 137) % 9000) + 1000);
    }
    pn.partyCode = nextCode;
    PartyNight.bumpRev(pn);
    return {
      partyCode: pn.partyCode,
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}

function handleAdminUpdateDrinkRequest(token, payload) {
  var mainDb = Db.readCached();
  Auth.requireAdminSession(mainDb, token);
  var id = cleanText(payload && payload.id, 30);
  var status = payload && payload.status ? String(payload.status).trim() : '';
  if (!id || !PartyNight.VALID_DRINK_REQ_STATUS[status]) {
    throw Auth.makeError('BAD_REQUEST', 'Valid request id and status are required.');
  }
  return GamesDb.withLock(function (gdb) {
    var pn = PartyNight.ensure(gdb);
    var found = null;
    for (var i = 0; i < pn.drinkRequests.length; i++) {
      if (pn.drinkRequests[i].id === id) {
        pn.drinkRequests[i].status = status;
        found = pn.drinkRequests[i];
        break;
      }
    }
    if (!found) throw Auth.makeError('NOT_FOUND', 'Drink request not found.');
    PartyNight.bumpRev(pn);
    return {
      request: found,
      drinkRequests: PartyNight.sanitizeDrinkRequests(pn.drinkRequests),
      snapshot: PartyNight.buildProjectorSnapshot(mainDb, gdb, null),
    };
  });
}
