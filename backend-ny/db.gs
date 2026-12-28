/**
 * Database & photo storage layer for New Year Party App.
 * Completely isolated from the Christmas database (new DRIVE_FILE_ID & PHOTOS_FOLDER_ID).
 *
 * Every mutating operation must execute inside `Db.withLock(fn)`.
 */

var Db = (function () {
  var LOCK_TIMEOUT_MS = 20000;
  var DB_SNAP_PREFIX = 'ny_db_snap_v1_';
  var DB_SNAP_MAX_CHUNKS = 3;
  var DB_SNAP_CHUNK_SIZE = 85000;
  var DB_SNAP_TTL_SEC = 6;
  var DEFAULT_CONFIG = {
    noEmailSubject: 'You said no?!',
    appName: 'Sree Eshwara Nilayam — New Year 2027',
    eventDateIso: '2026-12-31T18:00:00+05:30',
    countdownTargetIso: '2027-01-01T00:00:00+05:30',
    phase: 'RSVP',
    features: {
      countdown: true,
      games: false,
    },
  };

  function getOptionalProperty(key, fallback) {
    var val = PropertiesService.getScriptProperties().getProperty(key);
    if (val === null || val === undefined || !String(val).trim()) {
      return fallback !== undefined ? fallback : '';
    }
    return String(val).trim();
  }

  function getRequiredProperty(key) {
    var val = getOptionalProperty(key, '');
    if (!val) {
      var err = new Error('Missing required script property: ' + key);
      err.code = 'CONFIG_ERROR';
      throw err;
    }
    return val;
  }

  function getAppConfig(db) {
    var cfg = db && db.config ? db.config : DEFAULT_CONFIG;
    return {
      appName: getOptionalProperty('APP_NAME', cfg.appName || DEFAULT_CONFIG.appName),
      appUrl: getOptionalProperty('APP_URL', ''),
      senderName: getOptionalProperty('SENDER_NAME', cfg.appName || DEFAULT_CONFIG.appName),
      senderEmail: getOptionalProperty('SENDER_EMAIL', ''),
      replyToEmail: getOptionalProperty('REPLY_TO_EMAIL', ''),
      timezone: getOptionalProperty('EVENT_TIMEZONE', 'Asia/Kolkata'),
      eventDateIso: cfg.eventDateIso || DEFAULT_CONFIG.eventDateIso,
      countdownTargetIso: cfg.countdownTargetIso || DEFAULT_CONFIG.countdownTargetIso,
      noEmailSubject: getOptionalProperty('NO_EMAIL_SUBJECT', 'You said no?!'),
      neutralNoEmailSubject: getOptionalProperty('NO_EMAIL_SUBJECT', 'You said no?!'),
      phase: cfg.phase || DEFAULT_CONFIG.phase,
      features: cfg.features || { countdown: false, games: false },
    };
  }

  function normalizeDb(raw) {
    var db = raw && typeof raw === 'object' ? raw : {};
    var cfg = db.config && typeof db.config === 'object' ? db.config : {};
    var features = cfg.features && typeof cfg.features === 'object' ? cfg.features : {};

    db.schemaVersion = 1;
    db.config = {
      appName:
        typeof cfg.appName === 'string' && cfg.appName.trim()
          ? cfg.appName.trim()
          : DEFAULT_CONFIG.appName,
      eventDateIso:
        typeof cfg.eventDateIso === 'string' && cfg.eventDateIso.trim()
          ? cfg.eventDateIso.trim()
          : DEFAULT_CONFIG.eventDateIso,
      countdownTargetIso:
        typeof cfg.countdownTargetIso === 'string' && cfg.countdownTargetIso.trim()
          ? cfg.countdownTargetIso.trim()
          : DEFAULT_CONFIG.countdownTargetIso,
      phase: typeof cfg.phase === 'string' && cfg.phase.trim() ? cfg.phase.trim() : DEFAULT_CONFIG.phase,
      neutralNoEmailSubject:
        typeof cfg.neutralNoEmailSubject === 'string' && cfg.neutralNoEmailSubject.trim()
          ? cfg.neutralNoEmailSubject.trim()
          : DEFAULT_CONFIG.neutralNoEmailSubject,
      features: {
        countdown: Boolean(features.countdown),
        games: Boolean(features.games),
      },
    };
    db.users = Array.isArray(db.users) ? db.users : [];
    db.adminSessions = Array.isArray(db.adminSessions) ? db.adminSessions : [];
    db.campaigns = Array.isArray(db.campaigns) ? db.campaigns : [];
    db.emailOutbox = Array.isArray(db.emailOutbox) ? db.emailOutbox : [];
    db.stage2Slots = db.stage2Slots && typeof db.stage2Slots === 'object' ? db.stage2Slots : {};
    db.drinksConfig =
      db.drinksConfig && typeof db.drinksConfig === 'object' ? db.drinksConfig : null;
    db.drinksResponses =
      db.drinksResponses && typeof db.drinksResponses === 'object' ? db.drinksResponses : {};
    return db;
  }

  function getDbFile() {
    var fileId = getRequiredProperty('DRIVE_FILE_ID');
    try {
      return DriveApp.getFileById(fileId);
    } catch (driveErr) {
      logError('db.getDbFile_failed', { message: String(driveErr) });
      var err = new Error('Database storage is temporarily unavailable.');
      err.code = 'STORAGE_ERROR';
      throw err;
    }
  }

  function getPhotosFolder() {
    var folderId = getRequiredProperty('PHOTOS_FOLDER_ID');
    try {
      return DriveApp.getFolderById(folderId);
    } catch (driveErr) {
      logError('db.getPhotosFolder_failed', { message: String(driveErr) });
      var err = new Error('Photo storage folder is temporarily unavailable.');
      err.code = 'STORAGE_ERROR';
      throw err;
    }
  }

  function read(optFile) {
    var file = optFile || getDbFile();
    var content = file.getBlob().getDataAsString('UTF-8');
    if (!content || !content.trim()) {
      return normalizeDb({});
    }
    try {
      return normalizeDb(JSON.parse(content));
    } catch (parseErr) {
      logError('db.json_parse_failed', { message: String(parseErr) });
      var err = new Error('Database JSON is corrupted. Restore from latest backup.');
      err.code = 'STORAGE_CORRUPT';
      throw err;
    }
  }

  function invalidateDbSnapshot() {
    try {
      var cache = CacheService.getScriptCache();
      var keys = [DB_SNAP_PREFIX + 'meta'];
      for (var i = 0; i < DB_SNAP_MAX_CHUNKS; i++) {
        keys.push(DB_SNAP_PREFIX + i);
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
      var metaRaw = cache.get(DB_SNAP_PREFIX + 'meta');
      if (metaRaw) {
        var meta = JSON.parse(metaRaw);
        if (meta && meta.chunks >= 1 && meta.chunks <= DB_SNAP_MAX_CHUNKS) {
          var chunkKeys = [];
          for (var i = 0; i < meta.chunks; i++) chunkKeys.push(DB_SNAP_PREFIX + i);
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

    var db = read();
    if (cache) {
      try {
        var serialized = JSON.stringify(db);
        var numChunks = Math.ceil(serialized.length / DB_SNAP_CHUNK_SIZE);
        if (numChunks >= 1 && numChunks <= DB_SNAP_MAX_CHUNKS) {
          var ttl = typeof maxAgeSec === 'number' && maxAgeSec > 0 ? maxAgeSec : DB_SNAP_TTL_SEC;
          var entries = {};
          for (var idx = 0; idx < numChunks; idx++) {
            entries[DB_SNAP_PREFIX + idx] = serialized.slice(
              idx * DB_SNAP_CHUNK_SIZE,
              (idx + 1) * DB_SNAP_CHUNK_SIZE
            );
          }
          entries[DB_SNAP_PREFIX + 'meta'] = JSON.stringify({ chunks: numChunks });
          if (typeof cache.putAll === 'function') {
            cache.putAll(entries, ttl);
          } else {
            var eKeys = Object.keys(entries);
            for (var p = 0; p < eKeys.length; p++) cache.put(eKeys[p], entries[eKeys[p]], ttl);
          }
        }
      } catch (e) {}
    }
    return db;
  }

  function withLock(callback) {
    var lock = LockService.getScriptLock();
    var acquired = false;
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
      acquired = true;
    } catch (lockErr) {
      logError('db.lock_timeout', { message: String(lockErr) });
      var err = new Error('Server is busy handling another request. Please retry.');
      err.code = 'LOCK_TIMEOUT';
      err.retryable = true;
      throw err;
    }

    try {
      var file = getDbFile();
      var db = read(file);
      var result = callback(db);
      file.setContent(JSON.stringify(db));
      invalidateDbSnapshot();
      return result;
    } finally {
      if (acquired) {
        try {
          if (lock.hasLock()) {
            lock.releaseLock();
          }
        } catch (releaseErr) {
          logError('db.lock_release_failed', { message: String(releaseErr) });
        }
      }
    }
  }

  function withCacheLock(callback) {
    var lock = LockService.getScriptLock();
    var acquired = false;
    try {
      lock.waitLock(LOCK_TIMEOUT_MS);
      acquired = true;
    } catch (lockErr) {
      logError('db.cache_lock_timeout', { message: String(lockErr) });
      var err = new Error('Server is busy. Please retry in a moment.');
      err.code = 'LOCK_TIMEOUT';
      err.retryable = true;
      throw err;
    }

    try {
      return callback();
    } finally {
      if (acquired) {
        try {
          if (lock.hasLock()) {
            lock.releaseLock();
          }
        } catch (releaseErr) {
          logError('db.cache_lock_release_failed', { message: String(releaseErr) });
        }
      }
    }
  }

  /**
   * Stores a private photo binary inside PHOTOS_FOLDER_ID.
   */
  function savePhotoFile(filename, bytes, mimeType) {
    var folder = getPhotosFolder();
    var blob = Utilities.newBlob(bytes, mimeType, filename);
    var file = folder.createFile(blob);
    var savedId = file.getId();
    logInfo('db.photo_saved', {
      fileId: savedId,
      name: filename,
      folderId: folder.getId(),
      folderName: folder.getName(),
      sizeBytes: bytes.length,
    });
    return {
      fileId: savedId,
      folderId: folder.getId(),
      folderName: folder.getName(),
      name: filename,
      sizeBytes: bytes.length,
    };
  }

  /**
   * Read-only diagnostic listing files currently inside PHOTOS_FOLDER_ID.
   */
  function inspectPhotosFolder(limit) {
    var folder = getPhotosFolder();
    var files = folder.getFiles();
    var list = [];
    var cap = limit || 50;
    while (files.hasNext() && list.length < cap) {
      var f = files.next();
      list.push({
        id: f.getId(),
        name: f.getName(),
        sizeBytes: f.getSize(),
        mimeType: f.getMimeType(),
        trashed: f.isTrashed(),
        createdAt: f.getDateCreated ? f.getDateCreated().toISOString() : null,
      });
    }
    return {
      folderId: folder.getId(),
      folderName: folder.getName(),
      fileCount: list.length,
      files: list,
    };
  }

  function inspectFileById(fileId) {
    if (!fileId) return { exists: false };
    try {
      var f = DriveApp.getFileById(fileId);
      var parents = [];
      var pIt = f.getParents();
      while (pIt.hasNext()) {
        var p = pIt.next();
        parents.push({ id: p.getId(), name: p.getName() });
      }
      return {
        exists: true,
        id: f.getId(),
        name: f.getName(),
        sizeBytes: f.getSize(),
        trashed: f.isTrashed(),
        parents: parents,
      };
    } catch (err) {
      return { exists: false, error: String(err).slice(0, 120) };
    }
  }

  /**
   * Reads a photo file back as a data URL string, cached in CacheService when <= 90 KB.
   */
  function readPhotoDataUrl(fileId, mimeType) {
    if (!fileId) {
      return null;
    }
    var cacheKey = 'ny_img_' + String(fileId).slice(0, 48);
    var cache = null;
    try {
      cache = CacheService.getScriptCache();
      var cached = cache.get(cacheKey);
      if (cached) {
        return cached;
      }
    } catch (cacheReadErr) {
      // Fall through to Drive read
    }

    try {
      var file = DriveApp.getFileById(fileId);
      var blob = file.getBlob();
      var b64 = Utilities.base64Encode(blob.getBytes());
      var resolvedMime = mimeType || blob.getContentType() || 'image/jpeg';
      var dataUrl = 'data:' + resolvedMime + ';base64,' + b64;
      if (cache && dataUrl.length <= 90000) {
        try {
          cache.put(cacheKey, dataUrl, 21600); // 6 hours
        } catch (cacheWriteErr) {
          // Ignore cache write errors
        }
      }
      return dataUrl;
    } catch (err) {
      logError('db.readPhotoDataUrl_failed', { fileId: fileId, message: String(err) });
      return null;
    }
  }

  /**
   * Batch-reads photo thumbnails using a single CacheService.getAll() RPC and only hits
   * Drive for cache misses. Dramatically cuts latency on leaderboard/projector loads.
   */
  function readPhotoDataUrlsBatch(entries) {
    var result = {};
    if (!Array.isArray(entries) || !entries.length) {
      return result;
    }
    var keys = [];
    var entryByKey = {};
    for (var i = 0; i < entries.length; i++) {
      var item = entries[i];
      if (!item || !item.userId || !item.fileId) continue;
      var k = 'ny_img_' + String(item.fileId).slice(0, 48);
      if (!entryByKey[k]) {
        keys.push(k);
        entryByKey[k] = [];
      }
      entryByKey[k].push(item);
    }

    var cache = null;
    var cachedMap = {};
    try {
      cache = CacheService.getScriptCache();
      if (typeof cache.getAll === 'function') {
        cachedMap = cache.getAll(keys) || {};
      } else {
        for (var c = 0; c < keys.length; c++) {
          var v = cache.get(keys[c]);
          if (v) cachedMap[keys[c]] = v;
        }
      }
    } catch (e) {}

    var toCache = {};
    for (var j = 0; j < keys.length; j++) {
      var key = keys[j];
      var targets = entryByKey[key];
      var dataUrl = cachedMap[key] || null;
      if (!dataUrl) {
        try {
          var ref = targets[0];
          var file = DriveApp.getFileById(ref.fileId);
          var blob = file.getBlob();
          var b64 = Utilities.base64Encode(blob.getBytes());
          var resolvedMime = ref.mimeType || blob.getContentType() || 'image/jpeg';
          dataUrl = 'data:' + resolvedMime + ';base64,' + b64;
          if (dataUrl.length <= 90000) {
            toCache[key] = dataUrl;
          }
        } catch (err) {
          logError('db.readPhotoBatch_failed', { fileId: targets[0].fileId, message: String(err) });
          dataUrl = null;
        }
      }
      if (dataUrl) {
        for (var t = 0; t < targets.length; t++) {
          result[targets[t].userId] = dataUrl;
        }
      }
    }

    var writeKeys = Object.keys(toCache);
    if (cache && writeKeys.length > 0) {
      try {
        if (typeof cache.putAll === 'function') {
          cache.putAll(toCache, 21600);
        } else {
          for (var w = 0; w < writeKeys.length; w++) {
            cache.put(writeKeys[w], toCache[writeKeys[w]], 21600);
          }
        }
      } catch (e) {}
    }

    return result;
  }

  function trashPhotoFile(fileId) {
    if (!fileId) {
      return;
    }
    try {
      CacheService.getScriptCache().remove('ny_img_' + String(fileId).slice(0, 48));
    } catch (cacheErr) {
      // Ignore
    }
    try {
      DriveApp.getFileById(fileId).setTrashed(true);
    } catch (err) {
      logError('db.trashPhotoFile_failed', { fileId: fileId, message: String(err) });
    }
  }

  function logError(event, details) {
    console.error(
      JSON.stringify({
        level: 'ERROR',
        event: event,
        at: new Date().toISOString(),
        details: details || {},
      })
    );
  }

  function logInfo(event, details) {
    console.log(
      JSON.stringify({
        level: 'INFO',
        event: event,
        at: new Date().toISOString(),
        details: details || {},
      })
    );
  }

  function getCachedMetaTime() {
    var cache = null;
    try {
      cache = CacheService.getScriptCache();
      var cached = cache.get('ny_meta_cfg_v1');
      if (cached) {
        var parsed = JSON.parse(cached);
        return {
          serverNowIso: new Date().toISOString(),
          countdownTargetIso: parsed.countdownTargetIso || '2027-01-01T00:00:00+05:30',
          timezone: parsed.timezone || 'Asia/Kolkata',
        };
      }
    } catch (e) {}

    var db = read();
    var appCfg = getAppConfig(db);
    var out = {
      countdownTargetIso: appCfg.countdownTargetIso || '2027-01-01T00:00:00+05:30',
      timezone: appCfg.timezone || 'Asia/Kolkata',
    };
    if (cache) {
      try {
        cache.put('ny_meta_cfg_v1', JSON.stringify(out), 60);
      } catch (e) {}
    }
    return {
      serverNowIso: new Date().toISOString(),
      countdownTargetIso: out.countdownTargetIso,
      timezone: out.timezone,
    };
  }

  function invalidateConfigCache() {
    try {
      CacheService.getScriptCache().remove('ny_meta_cfg_v1');
    } catch (e) {}
  }

  return {
    getOptionalProperty: getOptionalProperty,
    getRequiredProperty: getRequiredProperty,
    getAppConfig: getAppConfig,
    getCachedMetaTime: getCachedMetaTime,
    invalidateConfigCache: invalidateConfigCache,
    normalizeDb: normalizeDb,
    read: read,
    readCached: readCached,
    invalidateDbSnapshot: invalidateDbSnapshot,
    withLock: withLock,
    withCacheLock: withCacheLock,
    savePhotoFile: savePhotoFile,
    inspectPhotosFolder: inspectPhotosFolder,
    inspectFileById: inspectFileById,
    readPhotoDataUrl: readPhotoDataUrl,
    readPhotoDataUrlsBatch: readPhotoDataUrlsBatch,
    trashPhotoFile: trashPhotoFile,
    logError: logError,
    logInfo: logInfo,
  };
})();

/**
 * Owner-only helper (run manually from Apps Script editor; NOT exposed via doPost).
 * Creates timestamped Drive backup copies before resetting New Year DB and Games DB.
 * Pass `true` only if you also want uploaded photos moved to Drive Trash.
 */
function resetNewYearDb(trashPhotos) {
  var props = PropertiesService.getScriptProperties();
  var stamp = new Date().toISOString().replace(/[:.]/g, '-');
  var summary = { backups: [], resetMain: false, resetGames: false, trashedPhotos: 0 };

  var mainId = props.getProperty('DRIVE_FILE_ID');
  if (mainId) {
    var mainFile = DriveApp.getFileById(mainId);
    var mainParents = mainFile.getParents();
    var mainBackup = mainParents.hasNext()
      ? mainFile.makeCopy('backup_newyear_db_' + stamp + '.json', mainParents.next())
      : mainFile.makeCopy('backup_newyear_db_' + stamp + '.json');
    summary.backups.push({ file: 'main', backupId: mainBackup.getId(), name: mainBackup.getName() });
    mainFile.setContent(JSON.stringify(Db.normalizeDb({}), null, 2));
    summary.resetMain = true;
  }

  var gamesId = props.getProperty('GAMES_DRIVE_FILE_ID');
  if (gamesId) {
    var gamesFile = DriveApp.getFileById(gamesId);
    var gamesParents = gamesFile.getParents();
    var gamesBackup = gamesParents.hasNext()
      ? gamesFile.makeCopy('backup_newyear_games_db_' + stamp + '.json', gamesParents.next())
      : gamesFile.makeCopy('backup_newyear_games_db_' + stamp + '.json');
    summary.backups.push({ file: 'games', backupId: gamesBackup.getId(), name: gamesBackup.getName() });
    gamesFile.setContent(
      JSON.stringify(
        {
          schemaVersion: 1,
          gameConfig: {
            isOpen: true,
            leaderboardFrozen: false,
            frozenAtIso: null,
            frozenSnapshot: null,
            maxTries: 3,
          },
          players: {},
          announcements: [],
          resetHistory: [],
        },
        null,
        2
      )
    );
    summary.resetGames = true;
  }

  if (trashPhotos === true) {
    var folderId = props.getProperty('PHOTOS_FOLDER_ID');
    if (folderId) {
      var files = DriveApp.getFolderById(folderId).getFiles();
      while (files.hasNext()) {
        files.next().setTrashed(true);
        summary.trashedPhotos++;
      }
    }
  }

  try {
    CacheService.getScriptCache().removeAll([
      'ny_meta_cfg_v1',
      'ny_lb_cache_v1',
      'ny_ann_cache_v1',
      'ny_db_snap_v1_meta',
      'ny_db_snap_v1_0',
      'ny_db_snap_v1_1',
      'ny_db_snap_v1_2',
      'ny_gdb_snap_v1_meta',
      'ny_gdb_snap_v1_0',
      'ny_gdb_snap_v1_1',
      'ny_gdb_snap_v1_2',
    ]);
  } catch (e) {}

  Db.logInfo('db.reset_complete', summary);
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}
