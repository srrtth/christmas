/**
 * Part 2: "Road to the Party" game persistence, fairness/anti-cheat,
 * per-game leaderboard (extensible for Part 3), announcements, and private allergy records.
 * Stored in a separate Drive JSON file (`GAMES_DRIVE_FILE_ID`, auto-created on first write).
 */

var GamesDb = (function () {
  var GAME_ID = 'road_to_party';
  var MAX_TRIES = 3;
  var VALID_RIDES = { cab: true, bike: true, auto: true };
  var VALID_BOTTLES = { alcohol: true, water: true };
  var VALID_FOODS = { veg: true, non_veg: true };
  var MAP_URL = 'https://maps.app.goo.gl/5Vk1uhMbb3ji4iBC8';
  var LOCK_TIMEOUT_MS = 20000;
  var GDB_SNAP_PREFIX = 'ny_gdb_snap_v1_';
  var GDB_SNAP_MAX_CHUNKS = 3;
  var GDB_SNAP_CHUNK_SIZE = 85000;
  var GDB_SNAP_TTL_SEC = 5;
  var MAX_PENDING_RUNS = 5;

  // Player types based strictly on ride + bottle + food (NEVER allergies!)
  var PLAYER_TYPES = {
    'cab:alcohol:non_veg': 'Full Tank Legend',
    'cab:alcohol:veg': 'VIP Lounge Cruiser',
    'cab:water:non_veg': 'Smooth Operator',
    'cab:water:veg': 'Zen Chauffeur',
    'bike:alcohol:non_veg': 'Turbo Party Rebel',
    'bike:alcohol:veg': 'Midnight Rider',
    'bike:water:non_veg': 'Streetwise Sprinter',
    'bike:water:veg': 'Hydration Hero',
    'auto:alcohol:non_veg': 'Meter-Down Maverick',
    'auto:alcohol:veg': 'Turbo Rickshaw Boss',
    'auto:water:non_veg': 'Masala Express',
    'auto:water:veg': 'Eco Auto Captain',
  };

  function defaultDb() {
    return {
      schemaVersion: 1,
      gameConfig: {
        isOpen: true,
        leaderboardFrozen: false,
        frozenAtIso: null,
        frozenSnapshot: null,
        maxTries: MAX_TRIES,
      },
      players: {},
      announcements: [],
      resetHistory: [],
      partyNight: null,
    };
  }

  function normalizeDb(raw) {
    var d = raw && typeof raw === 'object' ? raw : {};
    var cfg = d.gameConfig && typeof d.gameConfig === 'object' ? d.gameConfig : {};
    return {
      schemaVersion: 1,
      gameConfig: {
        isOpen: cfg.isOpen !== false,
        leaderboardFrozen: Boolean(cfg.leaderboardFrozen),
        frozenAtIso: cfg.frozenAtIso || null,
        frozenSnapshot: Array.isArray(cfg.frozenSnapshot) ? cfg.frozenSnapshot : null,
        maxTries: typeof cfg.maxTries === 'number' && cfg.maxTries > 0 ? cfg.maxTries : MAX_TRIES,
      },
      players: d.players && typeof d.players === 'object' ? d.players : {},
      announcements: Array.isArray(d.announcements) ? d.announcements : [],
      resetHistory: Array.isArray(d.resetHistory) ? d.resetHistory : [],
      partyNight: d.partyNight && typeof d.partyNight === 'object' ? d.partyNight : null,
    };
  }

  function getOrCreateGamesFile() {
    var props = PropertiesService.getScriptProperties();
    var fileId = props.getProperty('GAMES_DRIVE_FILE_ID');
    if (fileId && String(fileId).trim()) {
      try {
        return DriveApp.getFileById(String(fileId).trim());
      } catch (e) {
        Db.logError('games.file_lookup_failed', { message: String(e) });
      }
    }

    // Double-checked lock avoids creating duplicate game JSON files under parallel cold starts.
    var lock = LockService.getScriptLock();
    var acquired = false;
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
      acquired = true;
      var recheck = props.getProperty('GAMES_DRIVE_FILE_ID');
      if (recheck && String(recheck).trim()) {
        return DriveApp.getFileById(String(recheck).trim());
      }

      var content = JSON.stringify(defaultDb());
      var created = null;
      try {
        var mainId = props.getProperty('DRIVE_FILE_ID');
        if (mainId && String(mainId).trim()) {
          var mainFile = DriveApp.getFileById(String(mainId).trim());
          var parents = mainFile.getParents();
          if (parents.hasNext()) {
            created = parents.next().createFile('newyear_games_db.json', content, 'application/json');
          }
        }
      } catch (parentErr) {
        Db.logError('games.parent_lookup_failed', { message: String(parentErr) });
      }
      if (!created) {
        created = DriveApp.createFile('newyear_games_db.json', content, 'application/json');
      }
      props.setProperty('GAMES_DRIVE_FILE_ID', created.getId());
      Db.logInfo('games.db_created', { fileId: created.getId() });
      return created;
    } finally {
      if (acquired) {
        try {
          if (lock.hasLock()) lock.releaseLock();
        } catch (e) {}
      }
    }
  }

  function invalidateCache() {
    try {
      var cache = CacheService.getScriptCache();
      var keys = ['ny_lb_cache_v1', 'ny_ann_cache_v1', GDB_SNAP_PREFIX + 'meta'];
      for (var i = 0; i < GDB_SNAP_MAX_CHUNKS; i++) {
        keys.push(GDB_SNAP_PREFIX + i);
      }
      if (typeof cache.removeAll === 'function') {
        cache.removeAll(keys);
      } else {
        for (var j = 0; j < keys.length; j++) cache.remove(keys[j]);
      }
    } catch (e) {}
  }

  function readCached(maxAgeSec) {
    var cache = null;
    try {
      cache = CacheService.getScriptCache();
      var metaRaw = cache.get(GDB_SNAP_PREFIX + 'meta');
      if (metaRaw) {
        var meta = JSON.parse(metaRaw);
        if (meta && meta.chunks >= 1 && meta.chunks <= GDB_SNAP_MAX_CHUNKS) {
          var chunkKeys = [];
          for (var i = 0; i < meta.chunks; i++) chunkKeys.push(GDB_SNAP_PREFIX + i);
          var joined = '';
          var complete = true;
          if (typeof cache.getAll === 'function') {
            var map = cache.getAll(chunkKeys);
            for (var k = 0; k < chunkKeys.length; k++) {
              if (typeof map[chunkKeys[k]] !== 'string') {
                complete = false;
                break;
              }
              joined += map[chunkKeys[k]];
            }
          } else {
            for (var c = 0; c < chunkKeys.length; c++) {
              var part = cache.get(chunkKeys[c]);
              if (typeof part !== 'string') {
                complete = false;
                break;
              }
              joined += part;
            }
          }
          if (complete && joined) {
            return normalizeDb(JSON.parse(joined));
          }
        }
      }
    } catch (e) {}

    var gdb = read();
    if (cache) {
      try {
        var serialized = JSON.stringify(gdb);
        var numChunks = Math.ceil(serialized.length / GDB_SNAP_CHUNK_SIZE);
        if (numChunks >= 1 && numChunks <= GDB_SNAP_MAX_CHUNKS) {
          var ttl = typeof maxAgeSec === 'number' && maxAgeSec > 0 ? maxAgeSec : GDB_SNAP_TTL_SEC;
          var entries = {};
          for (var idx = 0; idx < numChunks; idx++) {
            entries[GDB_SNAP_PREFIX + idx] = serialized.slice(
              idx * GDB_SNAP_CHUNK_SIZE,
              (idx + 1) * GDB_SNAP_CHUNK_SIZE
            );
          }
          entries[GDB_SNAP_PREFIX + 'meta'] = JSON.stringify({ chunks: numChunks });
          if (typeof cache.putAll === 'function') {
            cache.putAll(entries, ttl);
          } else {
            var eKeys = Object.keys(entries);
            for (var p = 0; p < eKeys.length; p++) cache.put(eKeys[p], entries[eKeys[p]], ttl);
          }
        }
      } catch (e) {}
    }
    return gdb;
  }

  function getCachedLeaderboard(mainDb, gdb) {
    try {
      var cache = CacheService.getScriptCache();
      var hit = cache.get('ny_lb_cache_v1');
      if (hit) return JSON.parse(hit);
      var fresh = buildLeaderboard(mainDb, gdb);
      var str = JSON.stringify(fresh);
      if (str.length <= 90000) {
        cache.put('ny_lb_cache_v1', str, 8); // 8s TTL — live feel without hammering Drive
      }
      return fresh;
    } catch (e) {
      return buildLeaderboard(mainDb, gdb);
    }
  }

  function getCachedAnnouncements(gdb) {
    try {
      var cache = CacheService.getScriptCache();
      var hit = cache.get('ny_ann_cache_v1');
      if (hit) return JSON.parse(hit);
      var sorted = (gdb.announcements || []).slice().sort(function (a, b) {
        return (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0);
      });
      var str = JSON.stringify(sorted);
      if (str.length <= 90000) {
        cache.put('ny_ann_cache_v1', str, 15);
      }
      return sorted;
    } catch (e) {
      return (gdb.announcements || []).slice().sort(function (a, b) {
        return (Date.parse(b.createdAt || 0) || 0) - (Date.parse(a.createdAt || 0) || 0);
      });
    }
  }

  function read(optFile) {
    var file = optFile || getOrCreateGamesFile();
    var raw = file.getBlob().getDataAsString('UTF-8');
    if (!raw || !raw.trim()) {
      return defaultDb();
    }
    try {
      return normalizeDb(JSON.parse(raw));
    } catch (err) {
      Db.logError('games.json_corrupt', { message: String(err) });
      throw Auth.makeError('STORAGE_CORRUPT', 'Game database JSON is corrupted.');
    }
  }

  function withLock(callback) {
    var lock = LockService.getScriptLock();
    var acquired = false;
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
      acquired = true;
    } catch (lockErr) {
      var err = new Error('Game server busy. Please retry.');
      err.code = 'LOCK_TIMEOUT';
      err.retryable = true;
      throw err;
    }
    try {
      var file = getOrCreateGamesFile();
      var gdb = read(file);
      var result = callback(gdb);
      file.setContent(JSON.stringify(gdb));
      invalidateCache();
      return result;
    } finally {
      if (acquired) {
        try {
          if (lock.hasLock()) lock.releaseLock();
        } catch (e) {}
      }
    }
  }

  function ensurePlayer(gdb, userId) {
    if (!gdb.players[userId] || typeof gdb.players[userId] !== 'object') {
      gdb.players[userId] = {
        userId: userId,
        food: null,
        allergies: { presets: [], otherText: '', none: false },
        preferencesSavedAt: null,
        practiceCompleted: false,
        triesUsed: 0,
        activeRun: null,
        pendingRuns: [],
        runs: [],
        scoresByGame: {
          road_to_party: {
            bestScore: 0,
            bestDistance: 0,
            bestBottles: 0,
            bestRide: null,
            bestBottle: null,
            bestAchievedAtIso: null,
            lastRunAtIso: null,
          },
        },
        playerType: null,
        finalInviteEmailSentAt: null,
        updatedAt: new Date().toISOString(),
      };
    }
    var p = gdb.players[userId];
    if (!p.scoresByGame || typeof p.scoresByGame !== 'object') {
      p.scoresByGame = {};
    }
    if (!p.scoresByGame[GAME_ID]) {
      p.scoresByGame[GAME_ID] = {
        bestScore: 0,
        bestDistance: 0,
        bestBottles: 0,
        bestRide: null,
        bestBottle: null,
        bestAchievedAtIso: null,
        lastRunAtIso: null,
      };
    }
    if (!Array.isArray(p.runs)) p.runs = [];
    if (!Array.isArray(p.pendingRuns)) p.pendingRuns = [];
    if (!p.allergies || typeof p.allergies !== 'object') {
      p.allergies = { presets: [], otherText: '', none: false };
    }
    if (!Array.isArray(p.allergies.presets)) p.allergies.presets = [];
    return p;
  }

  function computePlayerType(ride, bottle, food) {
    var key = String(ride || 'cab') + ':' + String(bottle || 'water') + ':' + String(food || 'veg');
    return PLAYER_TYPES[key] || 'Party Legend';
  }

  /**
   * Builds public leaderboard strictly WITHOUT phones, emails, or allergies.
   * Tie-break: earlier `bestAchievedAtIso` ranks higher.
   */
  function buildLeaderboard(mainDb, gdb) {
    if (gdb.gameConfig.leaderboardFrozen && Array.isArray(gdb.gameConfig.frozenSnapshot)) {
      return gdb.gameConfig.frozenSnapshot;
    }

    var userMap = {};
    for (var i = 0; i < mainDb.users.length; i++) {
      userMap[mainDb.users[i].id] = mainDb.users[i];
    }

    var rows = [];
    var keys = Object.keys(gdb.players || {});
    for (var k = 0; k < keys.length; k++) {
      var p = gdb.players[keys[k]];
      var scoreRec = p && p.scoresByGame ? p.scoresByGame[GAME_ID] : null;
      if (!scoreRec || !p.triesUsed || p.triesUsed < 1 || !scoreRec.bestAchievedAtIso) {
        continue;
      }
      var u = userMap[p.userId];
      if (!u) continue;
      rows.push({
        userId: p.userId,
        username: u.username,
        hasPhoto: Boolean(u.photo && u.photo.fileId),
        photoUpdatedAt: u.photo ? u.photo.updatedAt : null,
        score: scoreRec.bestScore || 0,
        distance: scoreRec.bestDistance || 0,
        bottles: scoreRec.bestBottles || 0,
        ride: scoreRec.bestRide || 'cab',
        bottle: scoreRec.bestBottle || 'water',
        achievedAtIso: scoreRec.bestAchievedAtIso,
        triesUsed: p.triesUsed || 0,
        playerType: p.playerType || null,
      });
    }

    rows.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return (Date.parse(a.achievedAtIso || 0) || 0) - (Date.parse(b.achievedAtIso || 0) || 0);
    });

    for (var r = 0; r < rows.length; r++) {
      rows[r].rank = r + 1;
    }
    return rows;
  }

  /**
   * Anti-cheat plausibility bounds based on server elapsed time.
   * Generous enough for lag/slow networks while blocking fabricated massive scores.
   */
  function validateRunStats(distance, bottles, elapsedMs) {
    var d = Math.floor(Number(distance));
    var b = Math.floor(Number(bottles));
    if (!isFinite(d) || d < 0 || !isFinite(b) || b < 0) {
      throw Auth.makeError('INVALID_SCORE', 'Invalid score values.');
    }
    var safeSec = Math.max(2, (Math.max(1000, elapsedMs) + 15000) / 1000);
    var maxDistance = Math.ceil(safeSec * 45) + 120;
    var maxBottles = Math.ceil(safeSec * 4) + 12;
    if (d > maxDistance || b > maxBottles || d > 100000 || b > 5000) {
      throw Auth.makeError('SCORE_REJECTED', 'Score exceeded plausible limits for this run.');
    }
    return { distance: d, bottles: b, score: d + b };
  }

  function sanitizePlayerState(p, maxTries, leaderboard) {
    var scoreRec = p.scoresByGame[GAME_ID];
    var myRank = null;
    if (Array.isArray(leaderboard)) {
      for (var i = 0; i < leaderboard.length; i++) {
        if (leaderboard[i].userId === p.userId) {
          myRank = leaderboard[i].rank;
          break;
        }
      }
    }
    return {
      preferencesSaved: Boolean(p.preferencesSavedAt),
      food: p.food,
      allergies: p.allergies,
      practiceCompleted: Boolean(p.practiceCompleted),
      triesUsed: p.triesUsed || 0,
      triesRemaining: Math.max(0, maxTries - (p.triesUsed || 0)),
      maxTries: maxTries,
      activeRun: p.activeRun
        ? {
            runId: p.activeRun.runId,
            ride: p.activeRun.ride,
            bottle: p.activeRun.bottle,
            isPractice: Boolean(p.activeRun.isPractice),
            startedAtMs: p.activeRun.startedAtMs,
          }
        : null,
      runs: p.runs.slice(),
      bestScore: scoreRec.bestScore || 0,
      bestDistance: scoreRec.bestDistance || 0,
      bestBottles: scoreRec.bestBottles || 0,
      bestRide: scoreRec.bestRide,
      bestBottle: scoreRec.bestBottle,
      bestAchievedAtIso: scoreRec.bestAchievedAtIso,
      rank: myRank,
      playerType: p.playerType,
      completedAllTries: (p.triesUsed || 0) >= maxTries,
      finalInviteEmailSentAt: p.finalInviteEmailSentAt || null,
    };
  }

  function computeAdminAnalytics(mainDb, gdb) {
    var rides = { cab: 0, bike: 0, auto: 0 };
    var bottles = { alcohol: 0, water: 0 };
    var foods = { veg: 0, non_veg: 0, unset: 0 };
    var allergyRows = [];
    var userMap = {};
    for (var i = 0; i < mainDb.users.length; i++) {
      userMap[mainDb.users[i].id] = mainDb.users[i];
    }

    var playersCount = 0;
    var finishedCount = 0;
    var keys = Object.keys(gdb.players || {});
    for (var k = 0; k < keys.length; k++) {
      var p = gdb.players[keys[k]];
      if (!p) continue;
      playersCount++;
      if ((p.triesUsed || 0) >= (gdb.gameConfig.maxTries || MAX_TRIES)) finishedCount++;

      if (p.food === 'veg') foods.veg++;
      else if (p.food === 'non_veg') foods.non_veg++;
      else foods.unset++;

      var scoreRec = p.scoresByGame && p.scoresByGame[GAME_ID];
      if (scoreRec && scoreRec.bestRide && rides[scoreRec.bestRide] !== undefined) {
        rides[scoreRec.bestRide]++;
      }
      if (scoreRec && scoreRec.bestBottle && bottles[scoreRec.bestBottle] !== undefined) {
        bottles[scoreRec.bestBottle]++;
      }

      var u = userMap[p.userId];
      if (p.preferencesSavedAt) {
        allergyRows.push({
          userId: p.userId,
          username: u ? u.username : p.userId,
          food: p.food,
          none: Boolean(p.allergies && p.allergies.none),
          presets: p.allergies && Array.isArray(p.allergies.presets) ? p.allergies.presets : [],
          otherText: p.allergies && p.allergies.otherText ? p.allergies.otherText : '',
          triesUsed: p.triesUsed || 0,
          bestScore: scoreRec ? scoreRec.bestScore || 0 : 0,
          playerType: p.playerType || null,
        });
      }
    }

    return {
      playersCount: playersCount,
      finishedCount: finishedCount,
      rides: rides,
      bottles: bottles,
      foods: foods,
      allergyList: allergyRows,
    };
  }

  return {
    GAME_ID: GAME_ID,
    MAX_TRIES: MAX_TRIES,
    MAX_PENDING_RUNS: MAX_PENDING_RUNS,
    MAP_URL: MAP_URL,
    VALID_RIDES: VALID_RIDES,
    VALID_BOTTLES: VALID_BOTTLES,
    VALID_FOODS: VALID_FOODS,
    PLAYER_TYPES: PLAYER_TYPES,
    read: read,
    readCached: readCached,
    withLock: withLock,
    ensurePlayer: ensurePlayer,
    computePlayerType: computePlayerType,
    buildLeaderboard: buildLeaderboard,
    getCachedLeaderboard: getCachedLeaderboard,
    getCachedAnnouncements: getCachedAnnouncements,
    invalidateCache: invalidateCache,
    validateRunStats: validateRunStats,
    sanitizePlayerState: sanitizePlayerState,
    computeAdminAnalytics: computeAdminAnalytics,
  };
})();
