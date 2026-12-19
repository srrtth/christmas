/**
 * Database persistence layer backed by a private JSON file in Google Drive.
 *
 * Every mutating endpoint must execute inside `Db.withLock(fn)` so concurrent
 * signups, spins, or Elf Pings cannot overwrite each other (lost-update bug).
 */

var Db = (function () {
  var LOCK_TIMEOUT_MS = 15000;
  var DEFAULT_CONFIG = {
    eventName: 'SANTA at ESHWARA Nilayam',
    phase: 'REGISTRATION',
    spinUnlockIso: '2026-12-22T00:00:00+05:30',
    enforceUnlockTime: true,
    maxBudget: 800,
    exclusions: [],
    shuffledAt: null,
    closedAt: null,
    launchEmailsSentTo: [],
  };

  /**
   * Reads a required script property or throws a typed configuration error.
   *
   * @param {string} key
   * @return {string}
   */
  function getRequiredProperty(key) {
    var value = PropertiesService.getScriptProperties().getProperty(key);
    if (!value || !String(value).trim()) {
      var err = new Error('Missing required script property: ' + key);
      err.code = 'CONFIG_ERROR';
      throw err;
    }
    return String(value).trim();
  }

  /**
   * Normalizes parsed database JSON so missing optional collections never crash handlers.
   *
   * @param {Object} raw
   * @return {Object}
   */
  function normalizeDb(raw) {
    var db = raw && typeof raw === 'object' ? raw : {};
    var cfg = db.config && typeof db.config === 'object' ? db.config : {};

    db.config = {
      eventName: typeof cfg.eventName === 'string' && cfg.eventName.trim()
        ? cfg.eventName.trim()
        : DEFAULT_CONFIG.eventName,
      phase: cfg.phase === 'SPIN_LIVE' || cfg.phase === 'ENDED'
        ? cfg.phase
        : DEFAULT_CONFIG.phase,
      spinUnlockIso: typeof cfg.spinUnlockIso === 'string' && cfg.spinUnlockIso.trim()
        ? cfg.spinUnlockIso.trim()
        : DEFAULT_CONFIG.spinUnlockIso,
      enforceUnlockTime: cfg.enforceUnlockTime !== false,
      maxBudget: typeof cfg.maxBudget === 'number' && cfg.maxBudget > 0
        ? cfg.maxBudget
        : DEFAULT_CONFIG.maxBudget,
      exclusions: Array.isArray(cfg.exclusions) ? cfg.exclusions : [],
      shuffledAt: cfg.shuffledAt || null,
      closedAt: cfg.closedAt || null,
      launchEmailsSentTo: Array.isArray(cfg.launchEmailsSentTo)
        ? cfg.launchEmailsSentTo
        : [],
    };
    db.users = Array.isArray(db.users) ? db.users : [];
    db.elfPings = Array.isArray(db.elfPings) ? db.elfPings : [];
    db.metadata = Array.isArray(db.metadata) ? db.metadata : [];
    db.feedback = Array.isArray(db.feedback) ? db.feedback : [];
    return db;
  }

  /**
   * Loads the Drive file handle for the database JSON.
   *
   * @return {GoogleAppsScript.Drive.File}
   */
  function getDbFile() {
    var fileId = getRequiredProperty('DRIVE_FILE_ID');
    try {
      return DriveApp.getFileById(fileId);
    } catch (driveErr) {
      logError('db.getDbFile_failed', { fileIdPresent: true, message: String(driveErr) });
      var err = new Error('Database storage is temporarily unavailable.');
      err.code = 'STORAGE_ERROR';
      throw err;
    }
  }

  /**
   * Reads and parses the current database snapshot from Drive.
   *
   * @param {GoogleAppsScript.Drive.File=} optFile
   * @return {Object}
   */
  function read(optFile) {
    var file = optFile || getDbFile();
    var content = file.getBlob().getDataAsString('UTF-8');
    if (!content || !content.trim()) {
      return normalizeDb({});
    }
    try {
      var parsed = JSON.parse(content);
      return normalizeDb(parsed);
    } catch (parseErr) {
      logError('db.json_parse_failed', { message: String(parseErr) });
      var err = new Error('Database JSON is corrupted. Restore from latest backup.');
      err.code = 'STORAGE_CORRUPT';
      throw err;
    }
  }

  /**
   * Executes a mutating callback while holding the script-wide lock.
   * Writes the database back only if the callback completes without throwing.
   *
   * @param {function(Object): *} callback
   * @return {*}
   */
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

  /**
   * Executes a short critical section under the script lock without reading/writing Drive.
   * Useful for atomic rate-limit and OTP cache updates.
   *
   * @param {function(): *} callback
   * @return {*}
   */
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
   * Emits structured JSON logs to Stackdriver / Apps Script Executions.
   *
   * @param {string} event
   * @param {Object} details
   */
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

  /**
   * Emits structured informational logs.
   *
   * @param {string} event
   * @param {Object} details
   */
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

  return {
    getRequiredProperty: getRequiredProperty,
    normalizeDb: normalizeDb,
    read: read,
    withLock: withLock,
    withCacheLock: withCacheLock,
    logError: logError,
    logInfo: logInfo,
  };
})();
