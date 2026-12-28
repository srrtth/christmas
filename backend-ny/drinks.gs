/**
 * Drinks Check ("BYOB / Host Shopping List / Snake Slider") module.
 * Reuses `newyear_db.json` inside `Db.withLock` so user, RSVP, and drinks data stay atomic.
 * Individual answers are STRICTLY private (owner + admin only; never on projector/leaderboard).
 */

var Drinks = (function () {
  var DEFAULT_CONFIG = {
    enabled: true,
    ageLimit: 21,
    sliderMax: 10,
    editCutoffIst: '', // ISO IST string e.g. '2026-12-30T23:59:00+05:30'; empty = open
    toggles: {
      ageCheck: false,
      byob: true,
      mixer: true,
      nonAlcoholic: true,
      plannedDrinks: true,
    },
    copy: {
      title: 'Drinks check',
      subtitle: 'Quick pour-cast so the hosts stock up right.',
      homeButtonNew: 'Drinks check 🍻',
      homeButtonEdit: 'Edit my drinks',
      drinkerQuestion: 'Are you a party drinker?',
      drinkerYes: 'Yes, obviously',
      drinkerNo: 'No, keeping it chill',
      nonAlcoholicQuestion: 'No stress! Pick your non-alcoholic poison',
      ageQuestion: 'Quick legal check — are you 21 or older? (Karnataka rules)',
      ageYes: 'Yep, 21+',
      ageNo: 'Nope, under 21',
      underageNote: 'Got you covered with zero-proof drinks instead!',
      byobQuestion: 'BYOB?',
      byobYes: 'Bringing my own',
      byobNo: 'Not bringing',
      byobDrinksQuestion: 'What are you bringing? Pick one or more',
      hostDrinksQuestion: "The host's got you. What's your poison?",
      mixerQuestion: 'Favourite mixer?',
      plannedQuestion: 'How much are you planning to drink?',
      heavyDrinkerLine: 'Easy, legend. Sort your ride home.',
      heavyDrinkerThreshold: 8,
      summaryTitle: 'Your pour summary',
      saveButton: 'Save my drinks',
      savedMessage: 'You’ve completed all the steps! See you at the party — wear something nice.',
      cutoffClosedMessage: 'Editing is closed — the shopping run is already underway.',
      snakeLabels: {
        calm: 'Sober & sprightly',
        yawn: 'Getting a little yawny…',
        droopy: 'Eyes getting heavy',
        snore: 'Flat out & snoring',
      },
    },
    options: {
      drinkTypes: [
        { id: 'beer', label: 'Beer' },
        { id: 'wine', label: 'Wine' },
        { id: 'liquor', label: 'Liquor' },
      ],
      brandsByType: {
        beer: ['Kingfisher', 'Heineken', 'Corona', 'Budweiser', 'Bira', 'Other'],
        wine: ['Red', 'White', 'Rosé', 'Sparkling', 'Other'],
        liquor: ['Whisky', 'Vodka', 'Rum', 'Gin', 'Tequila', 'Other'],
      },
      mixers: ['Soda', 'Coke', 'Sprite', 'Tonic', 'Juice', 'Water / Neat'],
      nonAlcoholicDrinks: [
        'Mocktail',
        'Coke / Pepsi',
        'Fresh lime soda',
        'Juice',
        'Sparkling water',
        'Red Bull',
      ],
    },
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function cleanStr(val, maxLen) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLen || 120);
  }

  function normalizeStringArray(arr, fallback, maxItems) {
    if (!Array.isArray(arr)) return fallback.slice();
    var out = [];
    var seen = {};
    for (var i = 0; i < arr.length && out.length < (maxItems || 20); i++) {
      var s = cleanStr(arr[i], 60);
      if (!s) continue;
      var k = s.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      out.push(s);
    }
    return out.length ? out : fallback.slice();
  }

  function normalizeConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var def = clone(DEFAULT_CONFIG);
    var toggles = src.toggles && typeof src.toggles === 'object' ? src.toggles : {};
    var copy = src.copy && typeof src.copy === 'object' ? src.copy : {};
    var snake = copy.snakeLabels && typeof copy.snakeLabels === 'object' ? copy.snakeLabels : {};
    var opts = src.options && typeof src.options === 'object' ? src.options : {};
    var bbt = opts.brandsByType && typeof opts.brandsByType === 'object' ? opts.brandsByType : {};

    var sliderMax = Number(src.sliderMax);
    if (!isFinite(sliderMax) || sliderMax < 1 || sliderMax > 30) sliderMax = def.sliderMax;
    sliderMax = Math.round(sliderMax);

    var ageLimit = Number(src.ageLimit);
    if (!isFinite(ageLimit) || ageLimit < 18 || ageLimit > 30) ageLimit = def.ageLimit;
    ageLimit = Math.round(ageLimit);

    var heavyThreshold = Number(copy.heavyDrinkerThreshold);
    if (!isFinite(heavyThreshold) || heavyThreshold < 1 || heavyThreshold > sliderMax) {
      heavyThreshold = Math.min(8, sliderMax);
    }

    // Drink types (keep beer/wine/liquor ids stable, allow renaming labels or subset)
    var drinkTypes = def.options.drinkTypes;
    if (Array.isArray(opts.drinkTypes) && opts.drinkTypes.length) {
      var mapped = [];
      for (var d = 0; d < opts.drinkTypes.length; d++) {
        var dt = opts.drinkTypes[d];
        if (!dt || !dt.id) continue;
        var id = cleanStr(dt.id, 24).toLowerCase().replace(/[^a-z0-9_]/g, '');
        if (!id) continue;
        mapped.push({ id: id, label: cleanStr(dt.label || id, 40) });
      }
      if (mapped.length) drinkTypes = mapped;
    }

    var brandsByType = {};
    for (var i = 0; i < drinkTypes.length; i++) {
      var typeId = drinkTypes[i].id;
      var defBrands = def.options.brandsByType[typeId] || ['House choice', 'Other'];
      brandsByType[typeId] = normalizeStringArray(bbt[typeId], defBrands, 20);
    }

    var normalizedCopy = {};
    Object.keys(def.copy).forEach(function (key) {
      if (key === 'snakeLabels' || key === 'heavyDrinkerThreshold') return;
      var val = copy[key];
      normalizedCopy[key] = typeof val === 'string' && val.trim() ? val.trim().slice(0, 220) : def.copy[key];
    });
    normalizedCopy.heavyDrinkerThreshold = Math.round(heavyThreshold);
    normalizedCopy.snakeLabels = {
      calm: cleanStr(snake.calm, 60) || def.copy.snakeLabels.calm,
      yawn: cleanStr(snake.yawn, 60) || def.copy.snakeLabels.yawn,
      droopy: cleanStr(snake.droopy, 60) || def.copy.snakeLabels.droopy,
      snore: cleanStr(snake.snore, 60) || def.copy.snakeLabels.snore,
    };

    var cutoff = cleanStr(src.editCutoffIst, 40);
    if (cutoff && isNaN(Date.parse(cutoff))) cutoff = '';

    return {
      enabled: src.enabled !== false,
      ageLimit: ageLimit,
      sliderMax: sliderMax,
      editCutoffIst: cutoff,
      toggles: {
        ageCheck: toggles.ageCheck === true,
        byob: toggles.byob !== false,
        mixer: toggles.mixer !== false,
        nonAlcoholic: toggles.nonAlcoholic !== false,
        plannedDrinks: toggles.plannedDrinks !== false,
      },
      copy: normalizedCopy,
      options: {
        drinkTypes: drinkTypes,
        brandsByType: brandsByType,
        mixers: normalizeStringArray(opts.mixers, def.options.mixers, 20),
        nonAlcoholicDrinks: normalizeStringArray(
          opts.nonAlcoholicDrinks,
          def.options.nonAlcoholicDrinks,
          20
        ),
      },
    };
  }

  function ensureStore(db) {
    if (!db.drinksConfig || typeof db.drinksConfig !== 'object') {
      db.drinksConfig = normalizeConfig({});
    } else {
      db.drinksConfig = normalizeConfig(db.drinksConfig);
    }
    if (!db.drinksResponses || typeof db.drinksResponses !== 'object') {
      db.drinksResponses = {};
    }
    return { config: db.drinksConfig, responses: db.drinksResponses };
  }

  function isLockedByCutoff(cfg) {
    if (!cfg || !cfg.editCutoffIst) return false;
    var ms = Date.parse(cfg.editCutoffIst);
    return !isNaN(ms) && Date.now() > ms;
  }

  function buildResponse(userId, existing, payload, cfg) {
    if (!cfg.enabled) {
      throw Auth.makeError('DRINKS_CLOSED', 'Drinks check is currently closed.');
    }
    if (isLockedByCutoff(cfg)) {
      throw Auth.makeError('DRINKS_CUTOFF', cfg.copy.cutoffClosedMessage);
    }

    var isDrinker = Boolean(payload.isDrinker);
    var ageConfirmed = false;
    var byob = null;
    var drinks = [];
    var mixer = '';
    var nonAlcoholicChoice = '';
    var plannedDrinks = 0;

    if (isDrinker && cfg.toggles.ageCheck) {
      ageConfirmed = Boolean(payload.ageConfirmed);
      if (!ageConfirmed) {
        // Underage guests are cleanly routed to non-alcoholic choices (no alcohol fields saved)
        isDrinker = false;
      }
    } else if (isDrinker) {
      ageConfirmed = true;
    }

    if (!isDrinker) {
      if (cfg.toggles.nonAlcoholic) {
        nonAlcoholicChoice = cleanStr(payload.nonAlcoholicChoice, 80);
        if (!nonAlcoholicChoice) {
          throw Auth.makeError('MISSING_NON_ALC', 'Pick your preferred non-alcoholic drink.');
        }
      }
    } else {
      if (cfg.toggles.byob) {
        if (typeof payload.byob !== 'boolean') {
          throw Auth.makeError('MISSING_BYOB', 'Let us know if you are bringing your own drinks.');
        }
        byob = payload.byob;
      } else {
        byob = false;
      }

      var validTypes = {};
      for (var t = 0; t < cfg.options.drinkTypes.length; t++) {
        validTypes[cfg.options.drinkTypes[t].id] = true;
      }

      var rawDrinks = Array.isArray(payload.drinks) ? payload.drinks : [];
      if (!rawDrinks.length) {
        throw Auth.makeError('MISSING_DRINKS', 'Pick at least one drink type.');
      }

      var seenTypes = {};
      for (var i = 0; i < rawDrinks.length && drinks.length < 10; i++) {
        var row = rawDrinks[i] || {};
        var type = cleanStr(row.type, 24).toLowerCase();
        if (!validTypes[type]) {
          throw Auth.makeError('INVALID_DRINK_TYPE', 'Unsupported drink type: ' + type);
        }
        if (seenTypes[type]) continue;
        seenTypes[type] = true;

        var brand = cleanStr(row.brand, 80) || 'Any';
        var qty = byob ? Math.round(Number(row.quantity)) : 1;
        if (byob) {
          if (!isFinite(qty) || qty < 1 || qty > 50) {
            throw Auth.makeError('INVALID_QUANTITY', 'Quantity must be between 1 and 50.');
          }
        }
        drinks.push({ type: type, brand: brand, quantity: qty });
      }

      if (!drinks.length) {
        throw Auth.makeError('MISSING_DRINKS', 'Pick at least one valid drink.');
      }

      if (!byob && cfg.toggles.mixer) {
        mixer = cleanStr(payload.mixer, 80);
      }

      if (cfg.toggles.plannedDrinks) {
        var pd = Math.round(Number(payload.plannedDrinks));
        if (!isFinite(pd) || pd < 0 || pd > cfg.sliderMax) {
          throw Auth.makeError(
            'INVALID_PLANNED_DRINKS',
            'Planned drinks must be between 0 and ' + cfg.sliderMax + '.'
          );
        }
        plannedDrinks = pd;
      }
    }

    var nowIso = new Date().toISOString();
    return {
      userId: userId,
      isDrinker: isDrinker,
      ageConfirmed: ageConfirmed,
      byob: byob,
      drinks: drinks,
      mixer: mixer,
      nonAlcoholicChoice: nonAlcoholicChoice,
      plannedDrinks: plannedDrinks,
      createdAt: existing && existing.createdAt ? existing.createdAt : nowIso,
      updatedAt: nowIso,
    };
  }

  function computeAdminOverview(db) {
    var store = ensureStore(db);
    var cfg = store.config;
    var responses = store.responses;

    var guests = [];
    var respondedCount = 0;
    var pendingCount = 0;
    var drinkersCount = 0;
    var nonDrinkersCount = 0;
    var byobCount = 0;
    var hostCount = 0;
    var totalPlannedDrinks = 0;

    // Aggregations
    var shoppingByType = {}; // type -> { guests, plannedSum, brands: { brand -> guestCount } }
    var byobTotals = {}; // type -> { bottles, guests, brands: { brand -> bottles } }
    var mixerTotals = {};
    var nonAlcTotals = {};
    var byobList = [];

    for (var i = 0; i < db.users.length; i++) {
      var u = db.users[i];
      if (!u || !u.id) continue;
      var resp = responses[u.id] || null;
      var rsvpStatus = u.rsvp ? u.rsvp.status : 'not_started';

      if (!resp) {
        pendingCount++;
        guests.push({
          userId: u.id,
          username: u.username,
          email: u.email,
          rsvpStatus: rsvpStatus,
          responded: false,
          response: null,
        });
        continue;
      }

      respondedCount++;
      if (resp.isDrinker) {
        drinkersCount++;
        totalPlannedDrinks += Number(resp.plannedDrinks || 0);
        if (resp.byob) {
          byobCount++;
          byobList.push({
            userId: u.id,
            username: u.username,
            drinks: resp.drinks || [],
            plannedDrinks: resp.plannedDrinks || 0,
          });
          for (var b = 0; b < (resp.drinks || []).length; b++) {
            var bd = resp.drinks[b];
            if (!byobTotals[bd.type]) byobTotals[bd.type] = { bottles: 0, guests: 0, brands: {} };
            var qty = Number(bd.quantity || 1);
            byobTotals[bd.type].bottles += qty;
            byobTotals[bd.type].guests += 1;
            byobTotals[bd.type].brands[bd.brand] =
              (byobTotals[bd.type].brands[bd.brand] || 0) + qty;
          }
        } else {
          hostCount++;
          for (var h = 0; h < (resp.drinks || []).length; h++) {
            var hd = resp.drinks[h];
            if (!shoppingByType[hd.type]) {
              shoppingByType[hd.type] = { guests: 0, plannedSum: 0, brands: {} };
            }
            shoppingByType[hd.type].guests += 1;
            shoppingByType[hd.type].plannedSum += Number(resp.plannedDrinks || 0);
            shoppingByType[hd.type].brands[hd.brand] =
              (shoppingByType[hd.type].brands[hd.brand] || 0) + 1;
          }
          if (resp.mixer) {
            mixerTotals[resp.mixer] = (mixerTotals[resp.mixer] || 0) + 1;
          }
        }
      } else {
        nonDrinkersCount++;
        if (resp.nonAlcoholicChoice) {
          nonAlcTotals[resp.nonAlcoholicChoice] = (nonAlcTotals[resp.nonAlcoholicChoice] || 0) + 1;
        }
      }

      guests.push({
        userId: u.id,
        username: u.username,
        email: u.email,
        rsvpStatus: rsvpStatus,
        responded: true,
        response: resp,
      });
    }

    return {
      config: cfg,
      lockedByCutoff: isLockedByCutoff(cfg),
      stats: {
        totalGuests: db.users.length,
        responded: respondedCount,
        pending: pendingCount,
        drinkers: drinkersCount,
        nonDrinkers: nonDrinkersCount,
        byob: byobCount,
        hostSupplied: hostCount,
        totalPlannedDrinks: totalPlannedDrinks,
      },
      shoppingList: {
        byType: shoppingByType,
        mixers: mixerTotals,
        nonAlcoholic: nonAlcTotals,
      },
      byobSummary: {
        totalsByType: byobTotals,
        list: byobList,
      },
      guests: guests,
    };
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    normalizeConfig: normalizeConfig,
    ensureStore: ensureStore,
    isLockedByCutoff: isLockedByCutoff,
    buildResponse: buildResponse,
    computeAdminOverview: computeAdminOverview,
  };
})();

/* ==================== Route Handlers ==================== */

function handleDrinksGetState(token) {
  var db = Db.readCached();
  var user = Auth.requireGuestSession(db, token);
  var store = Drinks.ensureStore(db);
  return {
    config: store.config,
    lockedByCutoff: Drinks.isLockedByCutoff(store.config),
    response: store.responses[user.id] || null,
    serverNowIso: new Date().toISOString(),
  };
}

function handleDrinksSave(token, payload) {
  return Db.withLock(function (db) {
    var user = Auth.requireGuestSession(db, token);
    requireCompleteRegistration(user);
    var store = Drinks.ensureStore(db);
    var existing = store.responses[user.id] || null;
    var record = Drinks.buildResponse(user.id, existing, payload || {}, store.config);
    store.responses[user.id] = record;
    return {
      saved: true,
      response: record,
      state: buildGuestState(db, user),
    };
  });
}

function handleAdminGetDrinksOverview(token) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  return Drinks.computeAdminOverview(db);
}

function handleAdminUpdateDrinksConfig(token, payload) {
  return Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    var nextCfg = Drinks.normalizeConfig(payload || {});
    db.drinksConfig = nextCfg;
    Db.logInfo('drinks.config_updated', {
      enabled: nextCfg.enabled,
      sliderMax: nextCfg.sliderMax,
      ageLimit: nextCfg.ageLimit,
      editCutoffIst: nextCfg.editCutoffIst,
    });
    return { saved: true, config: nextCfg };
  });
}

function handleAdminSendDrinksReminder(token, payload) {
  var mode = String((payload && payload.mode) || 'reminder').toLowerCase(); // 'reminder' | 'invite'
  var targetUserId = payload && payload.userId ? String(payload.userId) : null;
  var queuedIds = [];

  var outcome = Db.withLock(function (db) {
    Auth.requireAdminSession(db, token);
    var store = Drinks.ensureStore(db);
    var queued = 0;
    var skipped = 0;

    for (var i = 0; i < db.users.length; i++) {
      var u = db.users[i];
      if (!u || !u.email || !Auth.isValidEmail(u.email)) continue;
      if (targetUserId && u.id !== targetUserId) continue;
      if (u.registrationStatus !== 'complete') continue;
      if (store.responses[u.id]) {
        skipped++;
        continue;
      }
      if (mode === 'invite' && (!u.rsvp || u.rsvp.status !== 'confirmed')) {
        skipped++;
        continue;
      }

      var template = mode === 'invite' ? 'drinks_check_invite' : 'drinks_reminder';
      var dedupeKey =
        mode === 'invite'
          ? 'drinks_check_invite:' + u.id
          : 'drinks_reminder:' + u.id + ':' + new Date().toISOString().slice(0, 10);

      var enq = Mailer.enqueueEmail(db, {
        dedupeKey: dedupeKey,
        userId: u.id,
        toEmail: u.email,
        template: template,
        params: { username: u.username },
      });
      if (enq.queued && enq.email) {
        queued++;
        queuedIds.push(enq.email.id);
      } else {
        skipped++;
      }
    }

    return { queued: queued, skipped: skipped };
  });

  var dispatched = queuedIds.length ? Mailer.processQueue({ maxBatch: 25 }) : { sent: 0, failed: 0 };
  return {
    queuedCount: outcome.queued,
    skippedCount: outcome.skipped,
    dispatched: dispatched,
  };
}

function handleAdminExportDrinks(token, payload) {
  var db = Db.read();
  Auth.requireAdminSession(db, token);
  var format = String((payload && payload.format) || 'csv').toLowerCase();
  var overview = Drinks.computeAdminOverview(db);

  var rows = overview.guests.map(function (g) {
    var r = g.response;
    var drinksText = r && r.drinks
      ? r.drinks.map(function (d) { return d.type + ':' + d.brand + 'x' + d.quantity; }).join(' | ')
      : '';
    return {
      userId: g.userId,
      username: g.username,
      email: g.email,
      rsvpStatus: g.rsvpStatus,
      responded: g.responded ? 'yes' : 'no',
      isDrinker: r ? (r.isDrinker ? 'yes' : 'no') : '',
      ageConfirmed: r ? (r.ageConfirmed ? 'yes' : 'no') : '',
      byob: r && r.byob !== null ? (r.byob ? 'yes' : 'no') : '',
      drinks: drinksText,
      mixer: r ? r.mixer || '' : '',
      nonAlcoholicChoice: r ? r.nonAlcoholicChoice || '' : '',
      plannedDrinks: r ? r.plannedDrinks : '',
      updatedAt: r ? r.updatedAt : '',
    };
  });

  if (format === 'json') {
    return { filename: 'newyear_drinks.json', rows: rows, stats: overview.stats };
  }

  var cols = [
    'userId',
    'username',
    'email',
    'rsvpStatus',
    'responded',
    'isDrinker',
    'ageConfirmed',
    'byob',
    'drinks',
    'mixer',
    'nonAlcoholicChoice',
    'plannedDrinks',
    'updatedAt',
  ];
  var lines = [cols.join(',')];
  for (var i = 0; i < rows.length; i++) {
    var vals = [];
    for (var c = 0; c < cols.length; c++) vals.push(csvCell(rows[i][cols[c]]));
    lines.push(vals.join(','));
  }
  return { filename: 'newyear_drinks.csv', content: lines.join('\n') };
}
