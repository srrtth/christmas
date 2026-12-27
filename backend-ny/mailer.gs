/**
 * Branded festive HTML email templates (red, green, white + static stars/fireworks),
 * persistent outbox queue, dedupe, retries, IST scheduling, and optional Resend adapter.
 * Every email ALWAYS sends both a mobile-friendly HTML body and a plain-text fallback.
 */

var Mailer = (function () {
  var MAX_ATTEMPTS = 3;
  var RETRY_BACKOFF_MINUTES = [2, 10, 30];
  var STALE_SENDING_MS = 5 * 60 * 1000;

  // Kept for in-app popup contract
  var NO_EXACT_MESSAGE = 'Ano? Enna poyi OOmbikko!!';
  var NO_TRANSLATION_EN = 'In an authentic English: Oh, is it? Then go suck it!';
  var NO_TRANSLATION_HI = 'In an authentic Hindi: अच्छा? तो जा के चूस!';

  // Exact "No" email body (easy to edit here)
  var NO_EMAIL_SUBJECT = 'You said no?!';
  var NO_EMAIL_BODY = 'Da enna poyi oomb partykk varatha ninne urumb kadikatt';

  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Single branded HTML shell used by every email:
   * - Red (#DC2626), green (#16A34A), and white (#FFFFFF) on deep evergreen (#071811)
   * - Static stars/fireworks (Unicode + CSS stripes) — zero animation, reads great with images blocked
   * - Mobile-friendly table layout with dark-mode-safe inline colors
   */
  function renderShell(appCfg, heading, bodyHtml, options) {
    var opts = options || {};
    var appName = appCfg.appName || 'New Year’s Eve at Sree Eshwara Nilayam';
    var senderLabel = appCfg.senderName || appName;
    var ctaHtml = '';

    if (opts.ctaLabel && opts.ctaUrl) {
      ctaHtml =
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px auto 6px;">' +
        '<tr>' +
        '<td align="center" bgcolor="#DC2626" style="border-radius:999px;background-color:#DC2626;">' +
        '<a href="' +
        escapeHtml(opts.ctaUrl) +
        '" style="display:inline-block;padding:13px 26px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px;">' +
        escapeHtml(opts.ctaLabel) +
        '</a>' +
        '</td>' +
        '</tr>' +
        '</table>';
    } else if (opts.ctaLabel) {
      ctaHtml =
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px auto 6px;">' +
        '<tr>' +
        '<td align="center" bgcolor="#14532D" style="border-radius:999px;border:1px solid #4ADE80;padding:11px 22px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;color:#FFFFFF;">' +
        escapeHtml(opts.ctaLabel) +
        ' (Coming soon)' +
        '</td>' +
        '</tr>' +
        '</table>';
    }

    return (
      '<!doctype html>' +
      '<html lang="en">' +
      '<head>' +
      '<meta charset="utf-8" />' +
      '<meta name="viewport" content="width=device-width,initial-scale=1" />' +
      '<meta name="color-scheme" content="dark light" />' +
      '<meta name="supported-color-schemes" content="dark light" />' +
      '<title>' + escapeHtml(heading) + '</title>' +
      '</head>' +
      '<body style="margin:0;padding:0;background-color:#06130E;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Arial,sans-serif;color:#FFFFFF;">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#06130E" style="background-color:#06130E;padding:24px 12px;">' +
      '<tr>' +
      '<td align="center">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#0B2118;border:2px solid #16A34A;border-radius:20px;overflow:hidden;">' +
      // Top festive red/white/green bar
      '<tr>' +
      '<td style="height:6px;line-height:6px;font-size:0;background-color:#DC2626;">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td width="34%" height="6" bgcolor="#DC2626" style="font-size:0;line-height:0;">&nbsp;</td>' +
      '<td width="32%" height="6" bgcolor="#FFFFFF" style="font-size:0;line-height:0;">&nbsp;</td>' +
      '<td width="34%" height="6" bgcolor="#16A34A" style="font-size:0;line-height:0;">&nbsp;</td>' +
      '</tr></table>' +
      '</td>' +
      '</tr>' +
      // Static stars & fireworks header (works with images blocked)
      '<tr>' +
      '<td align="center" bgcolor="#081912" style="background-color:#081912;padding:22px 20px 14px;border-bottom:1px solid #1E3A2F;">' +
      '<div style="font-size:18px;letter-spacing:8px;line-height:1.2;color:#FFFFFF;margin-bottom:8px;">&#10022; &#127878; &#10024; &#127879; &#10022;</div>' +
      '<div style="font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#4ADE80;">' +
      escapeHtml(appName) +
      '</div>' +
      '<div style="margin-top:4px;font-size:12px;color:#FCA5A5;font-weight:600;">Sree Eshwara Nilayam &bull; 31 December</div>' +
      '</td>' +
      '</tr>' +
      // Main content
      '<tr>' +
      '<td style="padding:26px 24px 22px;background-color:#0B2118;color:#FFFFFF;">' +
      '<h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:800;color:#FFFFFF;">' +
      escapeHtml(heading) +
      '</h1>' +
      bodyHtml +
      ctaHtml +
      '</td>' +
      '</tr>' +
      // Footer
      '<tr>' +
      '<td align="center" bgcolor="#07150F" style="background-color:#07150F;padding:16px 20px;border-top:1px solid #1E3A2F;">' +
      '<div style="font-size:12px;color:#FFFFFF;font-weight:700;margin-bottom:4px;">&#10023; Sent automatically from the ' +
      escapeHtml(senderLabel) +
      ' app &#10023;</div>' +
      '<div style="font-size:11px;color:#CBD5E1;line-height:1.5;">Sree Eshwara Nilayam &bull; New Year’s Eve 2027 (IST)</div>' +
      '</td>' +
      '</tr>' +
      '</table>' +
      '</td>' +
      '</tr>' +
      '</table>' +
      '</body>' +
      '</html>'
    );
  }

  function formatParagraphsHtml(text) {
    var safe = escapeHtml(text || '');
    return safe
      .split(/\n{2,}/)
      .map(function (block) {
        return (
          '<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          block.replace(/\n/g, '<br/>') +
          '</p>'
        );
      })
      .join('');
  }

  /**
   * Builds rendered subject, text body, and branded HTML body for all supported templates.
   */
  function renderTemplate(appCfg, template, params) {
    var p = params && typeof params === 'object' ? params : {};
    var username = String(p.username || 'friend');
    var appUrl = appCfg.appUrl ? String(appCfg.appUrl).replace(/\/+$/, '') : '';
    var gamesEnabled = Boolean(appCfg.features && appCfg.features.games);

    switch (template) {
      case 'email_verify': {
        var verifyOtp = String(p.otp || '000000');
        var vSubject = 'Your party entry code';
        var vText =
          'Hey ' +
          username +
          '! Your secret party code is ' +
          verifyOtp +
          '. It expires in 10 minutes. Don’t share it, not even with God.';
        var vBody =
          '<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          'Hey ' + escapeHtml(username) + '! Your secret party code is ' +
          '<strong style="color:#4ADE80;">' + escapeHtml(verifyOtp) + '</strong>. ' +
          'It expires in 10 minutes. Don’t share it, not even with God.' +
          '</p>' +
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px;">' +
          '<tr>' +
          '<td align="center" bgcolor="#06130E" style="background-color:#06130E;border:2px dashed #DC2626;border-radius:14px;padding:18px;font-family:Courier New,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#FFFFFF;">' +
          escapeHtml(verifyOtp) +
          '</td>' +
          '</tr>' +
          '</table>';
        return {
          subject: vSubject,
          bodyText: vText,
          bodyHtml: renderShell(appCfg, 'Your party entry code', vBody),
        };
      }

      case 'welcome': {
        var wSubject = 'Welcome, ' + username + '!';
        var wText =
          'Hey ' +
          username +
          '! Your account and photo are saved. Hop back into the app and finish the steps to lock in your spot for New Year’s Eve at Sree Eshwara Nilayam.' +
          (appUrl ? '\n\n' + appUrl : '');
        return {
          subject: wSubject,
          bodyText: wText,
          bodyHtml: renderShell(
            appCfg,
            'Hey ' + username + '!',
            '<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#F8FAFC;">Your account and photo are saved. Follow the next steps in the app to lock in your spot for New Year’s Eve at Sree Eshwara Nilayam.</p>',
            appUrl ? { ctaLabel: 'Open the app', ctaUrl: appUrl } : {}
          ),
        };
      }

      case 'pin_reset': {
        var otp = String(p.otp || '000000');
        var rSubject = 'Reset your party PIN';
        var rText =
          'Hey ' +
          username +
          ', your 6-digit PIN reset code is ' +
          otp +
          '. It expires in 10 minutes. Ignore this if you didn’t ask for it.';
        var rBody =
          '<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          'Hey ' + escapeHtml(username) + ', use this code to pick a new PIN:' +
          '</p>' +
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 14px;">' +
          '<tr>' +
          '<td align="center" bgcolor="#06130E" style="background-color:#06130E;border:2px dashed #4ADE80;border-radius:14px;padding:18px;font-family:Courier New,monospace;font-size:34px;font-weight:800;letter-spacing:10px;color:#FFFFFF;">' +
          escapeHtml(otp) +
          '</td>' +
          '</tr>' +
          '</table>' +
          '<p style="margin:0;font-size:13px;color:#CBD5E1;">Expires in 10 minutes. Ignore if you didn’t ask for it.</p>';
        return {
          subject: rSubject,
          bodyText: rText,
          bodyHtml: renderShell(appCfg, 'Reset your PIN', rBody),
        };
      }

      case 'no_response': {
        var nSubject = appCfg.noEmailSubject || NO_EMAIL_SUBJECT;
        var nText = NO_EMAIL_BODY + (appUrl ? '\n\nChanged your mind? ' + appUrl : '');
        var nBody =
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 14px;">' +
          '<tr>' +
          '<td bgcolor="#450A0A" style="background-color:#450A0A;border:2px solid #DC2626;border-radius:14px;padding:18px;color:#FFFFFF;">' +
          '<p style="margin:0;font-size:20px;line-height:1.45;font-weight:800;color:#FFFFFF;">' +
          escapeHtml(NO_EMAIL_BODY) +
          '</p>' +
          '</td>' +
          '</tr>' +
          '</table>' +
          '<p style="margin:0;font-size:14px;line-height:1.55;color:#CBD5E1;">Changed your mind? You can always jump back in and ask for one more chance.</p>';
        return {
          subject: nSubject,
          bodyText: nText,
          bodyHtml: renderShell(
            appCfg,
            'You said no?!',
            nBody,
            appUrl ? { ctaLabel: 'Try again', ctaUrl: appUrl } : {}
          ),
        };
      }

      case 'rsvp_confirmed': {
        var iSubject = 'You’re invited, ' + username + '! 🎉';
        var iText =
          'You’re invited! Thanks for making it through all the steps.\n' +
          '31 December, Sree Eshwara Nilayam.\n' +
          'Want the time and more party details? Finish the game and top the leaderboard to win exciting prizes.' +
          (gamesEnabled && appUrl ? '\n\nPlay the game: ' + appUrl + '/#/games' : '');
        var iBody =
          '<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          'You’re invited! Thanks for making it through all the steps.' +
          '</p>' +
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">' +
          '<tr>' +
          '<td bgcolor="#062115" style="background-color:#062115;border:1px solid #4ADE80;border-radius:14px;padding:14px 16px;font-size:15px;line-height:1.55;color:#FFFFFF;font-weight:700;">' +
          '31 December, Sree Eshwara Nilayam.' +
          '</td>' +
          '</tr>' +
          '</table>' +
          '<p style="margin:0;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          'Want the time and more party details? Finish the game and top the leaderboard to win exciting prizes.' +
          '</p>';
        return {
          subject: iSubject,
          bodyText: iText,
          bodyHtml: renderShell(
            appCfg,
            'You’re invited, ' + username + '! 🎉',
            iBody,
            gamesEnabled && appUrl
              ? { ctaLabel: 'Play the game', ctaUrl: appUrl + '/#/games' }
              : { ctaLabel: 'Play the game' }
          ),
        };
      }

      case 'game_invite': {
        var gSubject = 'Thanks for playing — you’re officially invited! 🎉';
        var gMap = appCfg.mapUrl || 'https://maps.app.goo.gl/5Vk1uhMbb3ji4iBC8';
        var gText =
          'Hey ' +
          username +
          '!\n\nThanks for playing, you’re officially invited!\n\n' +
          'Date: 31 December\n' +
          'Time: 6:00 PM onwards\n' +
          'Venue: Sree Eshwara Nilayam\n' +
          'Map: ' +
          gMap +
          (p.playerType ? '\n\nYour party type: ' + p.playerType : '') +
          (p.bestScore !== undefined ? '\nBest score: ' + p.bestScore : '') +
          (appUrl ? '\n\nLeaderboard & updates: ' + appUrl : '');
        var gBody =
          '<p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#F8FAFC;">' +
          'Hey ' + escapeHtml(username) + '! Thanks for playing, you’re officially invited! &#127881;' +
          '</p>' +
          '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">' +
          '<tr>' +
          '<td bgcolor="#062115" style="background-color:#062115;border:1px solid #4ADE80;border-radius:14px;padding:16px;font-size:15px;line-height:1.7;color:#FFFFFF;">' +
          '<strong>Date:</strong> 31 December<br/>' +
          '<strong>Time:</strong> 6:00 PM onwards<br/>' +
          '<strong>Venue:</strong> Sree Eshwara Nilayam' +
          (p.playerType ? '<br/><strong>Your type:</strong> ' + escapeHtml(p.playerType) : '') +
          (p.bestScore !== undefined ? '<br/><strong>Best score:</strong> ' + escapeHtml(String(p.bestScore)) : '') +
          '</td>' +
          '</tr>' +
          '</table>';
        return {
          subject: gSubject,
          bodyText: gText,
          bodyHtml: renderShell(appCfg, 'You’re officially invited! 🎉', gBody, {
            ctaLabel: 'Open Map',
            ctaUrl: gMap,
          }),
        };
      }

      case 'announcement': {
        var aSubject = String(p.subject || ('Announcement — ' + (appCfg.appName || 'New Year 2027'))).slice(0, 140);
        var aBody = String(p.bodyText || '').slice(0, 4000);
        var aPers = aBody.replace(/\{\{\s*username\s*\}\}/gi, username);
        return {
          subject: aSubject,
          bodyText: aPers + (appUrl ? '\n\n' + appUrl : ''),
          bodyHtml: renderShell(
            appCfg,
            aSubject,
            formatParagraphsHtml(aPers),
            appUrl ? { ctaLabel: 'Open the app', ctaUrl: appUrl } : {}
          ),
        };
      }

      case 'reminder': {
        var subject5 = String(p.subject || ('Reminder: ' + (appCfg.appName || 'New Year 2027'))).slice(0, 140);
        var body5 = String(
          p.bodyText ||
            'Quick reminder to finish your steps before 31 December at Sree Eshwara Nilayam!'
        ).slice(0, 4000);
        var personalized5 = body5.replace(/\{\{\s*username\s*\}\}/gi, username);
        return {
          subject: subject5,
          bodyText: personalized5 + (appUrl ? '\n\n' + appUrl : ''),
          bodyHtml: renderShell(
            appCfg,
            subject5,
            formatParagraphsHtml(personalized5),
            appUrl ? { ctaLabel: 'Open the app', ctaUrl: appUrl } : {}
          ),
        };
      }

      case 'custom': {
        var subject6 = String(p.subject || ('Note from ' + (appCfg.appName || 'New Year 2027'))).slice(0, 140);
        var body6 = String(p.bodyText || '').slice(0, 4000);
        var personalized6 = body6.replace(/\{\{\s*username\s*\}\}/gi, username);
        return {
          subject: subject6,
          bodyText: personalized6 + (appUrl ? '\n\n' + appUrl : ''),
          bodyHtml: renderShell(
            appCfg,
            subject6,
            formatParagraphsHtml(personalized6),
            appUrl ? { ctaLabel: 'Open the app', ctaUrl: appUrl } : {}
          ),
        };
      }

      default:
        throw Auth.makeError('INVALID_TEMPLATE', 'Unsupported email template: ' + template);
    }
  }

  function findByDedupeKey(db, dedupeKey) {
    if (!dedupeKey) return null;
    for (var i = db.emailOutbox.length - 1; i >= 0; i--) {
      if (db.emailOutbox[i].dedupeKey === dedupeKey) {
        return db.emailOutbox[i];
      }
    }
    return null;
  }

  function hasDedupeKey(db, dedupeKey) {
    return Boolean(findByDedupeKey(db, dedupeKey));
  }

  function generateOutboxId(db) {
    var next = db.emailOutbox.length + 1;
    return 'em_' + Utilities.getUuid().slice(0, 10) + '_' + next;
  }

  function enqueueEmail(db, opts) {
    var dedupeKey = opts.dedupeKey ? String(opts.dedupeKey) : '';
    if (dedupeKey && hasDedupeKey(db, dedupeKey)) {
      return { queued: false, duplicate: true, email: null };
    }
    var appCfg = Db.getAppConfig(db);
    var rendered = renderTemplate(appCfg, opts.template, opts.params || {});
    var nowIso = new Date().toISOString();
    var scheduledForIso = opts.scheduledForIso || nowIso;
    var status = Date.parse(scheduledForIso) > Date.now() + 15000 ? 'scheduled' : 'pending';

    var entry = {
      id: generateOutboxId(db),
      dedupeKey: dedupeKey,
      campaignId: opts.campaignId || null,
      userId: opts.userId || null,
      toEmail: Auth.normalizeEmail(opts.toEmail),
      template: opts.template,
      subject: rendered.subject,
      bodyText: rendered.bodyText,
      bodyHtml: rendered.bodyHtml,
      status: status,
      attempts: 0,
      maxAttempts: MAX_ATTEMPTS,
      attemptsLog: [],
      lastAttemptAtIso: null,
      scheduledForIso: scheduledForIso,
      nextRetryAtIso: null,
      sentAt: null,
      lastError: null,
      createdAt: nowIso,
    };

    db.emailOutbox.push(entry);
    return { queued: true, duplicate: false, email: entry };
  }

  function getProvider() {
    var p = Db.getOptionalProperty('EMAIL_PROVIDER', 'mailapp').toLowerCase();
    return p === 'resend' ? 'resend' : 'mailapp';
  }

  function getRemainingQuota() {
    if (getProvider() === 'resend') return 9999;
    try {
      return MailApp.getRemainingDailyQuota();
    } catch (e) {
      return 0;
    }
  }

  function sendViaProvider(appCfg, message) {
    var provider = getProvider();
    if (provider === 'resend') {
      var apiKey = Db.getRequiredProperty('RESEND_API_KEY');
      var fromEmail = Db.getRequiredProperty('SENDER_EMAIL');
      var payload = {
        from: appCfg.senderName + ' <' + fromEmail + '>',
        to: [message.toEmail],
        subject: message.subject,
        text: message.bodyText,
        html: message.bodyHtml,
      };
      if (appCfg.replyToEmail) {
        payload.reply_to = appCfg.replyToEmail;
      }
      var res = UrlFetchApp.fetch('https://api.resend.com/emails', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + apiKey },
        payload: JSON.stringify(payload),
        muteHttpExceptions: true,
      });
      var code = res.getResponseCode();
      if (code < 200 || code >= 300) {
        var err = new Error('Resend HTTP ' + code + ': ' + res.getContentText().slice(0, 180));
        err.code = 'MAIL_SEND_FAILED';
        throw err;
      }
      return;
    }

    if (MailApp.getRemainingDailyQuota() < 1) {
      var qErr = new Error('Daily MailApp quota exhausted.');
      qErr.code = 'EMAIL_QUOTA_EXCEEDED';
      throw qErr;
    }
    var mailOptions = {
      to: message.toEmail,
      subject: message.subject,
      body: message.bodyText,
      htmlBody: message.bodyHtml,
    };
    if (appCfg.replyToEmail) {
      mailOptions.replyTo = appCfg.replyToEmail;
    }
    MailApp.sendEmail(mailOptions);
  }

  function refreshCampaignCounts(db) {
    for (var c = 0; c < db.campaigns.length; c++) {
      var cmp = db.campaigns[c];
      var counts = { total: 0, sent: 0, failed: 0, pending: 0, scheduled: 0, skipped: 0 };
      for (var i = 0; i < db.emailOutbox.length; i++) {
        var item = db.emailOutbox[i];
        if (item.campaignId !== cmp.id) continue;
        counts.total++;
        if (counts[item.status] !== undefined) counts[item.status]++;
      }
      cmp.counts = counts;
      if (counts.pending > 0) cmp.status = 'sending';
      else if (counts.scheduled > 0) cmp.status = 'scheduled';
      else if (counts.failed > 0 && counts.sent > 0) cmp.status = 'partial_failed';
      else if (counts.failed > 0 && counts.sent === 0) cmp.status = 'failed';
      else if (counts.total > 0) cmp.status = 'completed';
    }
  }

  function processQueue(optOptions) {
    var opts = optOptions || {};
    var onlyId = opts.onlyEmailId || null;
    var maxBatch = typeof opts.maxBatch === 'number' ? opts.maxBatch : 25;
    var nowMs = Date.now();

    var claimed = Db.withLock(function (db) {
      var appCfg = Db.getAppConfig(db);
      var quotaLeft = getRemainingQuota();
      var toSend = [];

      for (var i = 0; i < db.emailOutbox.length; i++) {
        if (toSend.length >= maxBatch || toSend.length >= quotaLeft) break;
        var item = db.emailOutbox[i];
        if (onlyId && item.id !== onlyId) continue;
        if (item.status === 'sent' || item.status === 'skipped') continue;
        if (item.status === 'sending') {
          var lastAttemptMs = Date.parse(item.lastAttemptAtIso || '');
          if (!isNaN(lastAttemptMs) && nowMs - lastAttemptMs < STALE_SENDING_MS && !opts.force) {
            continue;
          }
        }
        if (item.attempts >= (item.maxAttempts || MAX_ATTEMPTS) && !opts.force) continue;
        if (!item.toEmail || !Auth.isValidEmail(item.toEmail)) {
          item.status = 'skipped';
          item.lastError = 'Invalid recipient email';
          continue;
        }
        var schedMs = Date.parse(item.scheduledForIso || '');
        if (!isNaN(schedMs) && schedMs > nowMs && !opts.force) continue;
        if (item.status === 'failed' && !opts.force) {
          var retryMs = Date.parse(item.nextRetryAtIso || '');
          if (!isNaN(retryMs) && retryMs > nowMs) continue;
        }
        item.status = 'sending';
        item.lastAttemptAtIso = new Date(nowMs).toISOString();
        item.attempts = (item.attempts || 0) + 1;
        toSend.push({
          id: item.id,
          toEmail: item.toEmail,
          subject: item.subject,
          bodyText: item.bodyText,
          bodyHtml: item.bodyHtml,
          attempts: item.attempts,
        });
      }

      refreshCampaignCounts(db);
      return { appCfg: appCfg, items: toSend };
    });

    if (!claimed.items.length) {
      return { sent: 0, failed: 0, quotaBlocked: getRemainingQuota() < 1, statuses: {} };
    }

    var results = [];
    for (var j = 0; j < claimed.items.length; j++) {
      var msg = claimed.items[j];
      try {
        sendViaProvider(claimed.appCfg, msg);
        results.push({ id: msg.id, ok: true, at: new Date().toISOString() });
      } catch (sendErr) {
        var isQuota = sendErr && sendErr.code === 'EMAIL_QUOTA_EXCEEDED';
        results.push({
          id: msg.id,
          ok: false,
          quotaExceeded: isQuota,
          at: new Date().toISOString(),
          error: String(sendErr && sendErr.message ? sendErr.message : sendErr).slice(0, 240),
        });
        if (isQuota) {
          for (var k = j + 1; k < claimed.items.length; k++) {
            results.push({
              id: claimed.items[k].id,
              ok: false,
              quotaExceeded: true,
              at: new Date().toISOString(),
              error: 'Deferred due to daily quota limit.',
            });
          }
          break;
        }
      }
    }

    var sentCount = 0;
    var failedCount = 0;
    var statuses = {};
    Db.withLock(function (db) {
      var byId = {};
      for (var r = 0; r < results.length; r++) byId[results[r].id] = results[r];
      for (var i = 0; i < db.emailOutbox.length; i++) {
        var item = db.emailOutbox[i];
        var res = byId[item.id];
        if (!res) continue;
        if (!Array.isArray(item.attemptsLog)) item.attemptsLog = [];
        item.attemptsLog.push({
          at: res.at || new Date().toISOString(),
          ok: Boolean(res.ok),
          provider: getProvider(),
          error: res.ok ? null : res.error,
        });
        if (item.attemptsLog.length > 10) {
          item.attemptsLog = item.attemptsLog.slice(item.attemptsLog.length - 10);
        }
        if (res.ok) {
          item.status = 'sent';
          item.sentAt = res.at;
          item.lastError = null;
          item.nextRetryAtIso = null;
          sentCount++;
          statuses[item.id] = { status: 'sent', error: null };
        } else if (res.quotaExceeded) {
          item.status = 'pending';
          item.attempts = Math.max(0, (item.attempts || 1) - 1);
          item.lastError = res.error;
          statuses[item.id] = { status: 'pending', error: res.error };
        } else {
          item.status = 'failed';
          item.lastError = res.error;
          var backoffMin =
            RETRY_BACKOFF_MINUTES[Math.min(item.attempts - 1, RETRY_BACKOFF_MINUTES.length - 1)] || 30;
          item.nextRetryAtIso = new Date(Date.now() + backoffMin * 60 * 1000).toISOString();
          failedCount++;
          statuses[item.id] = { status: 'failed', error: res.error };
        }
      }
      for (var m = 0; m < db.emailOutbox.length; m++) {
        var em = db.emailOutbox[m];
        if (em.template === 'no_response' && em.status === 'sent' && statuses[em.id] && em.dedupeKey) {
          var match = /^no_response:([^:]+):act([123])$/.exec(em.dedupeKey);
          if (match) {
            for (var uIdx = 0; uIdx < db.users.length; uIdx++) {
              if (db.users[uIdx].id === match[1] && db.users[uIdx].rsvp && db.users[uIdx].rsvp.acts) {
                var actSlot = db.users[uIdx].rsvp.acts[match[2]];
                if (actSlot && !actSlot.noEmailSentAt) actSlot.noEmailSentAt = em.sentAt;
                break;
              }
            }
          }
        }
      }
      refreshCampaignCounts(db);
    });

    Db.logInfo('mailer.queue_processed', { sent: sentCount, failed: failedCount });
    return {
      sent: sentCount,
      failed: failedCount,
      quotaBlocked: getRemainingQuota() < 1,
      statuses: statuses,
    };
  }

  function sendDirectEmail(appCfg, message) {
    sendViaProvider(appCfg, message);
  }

  return {
    NO_EXACT_MESSAGE: NO_EXACT_MESSAGE,
    NO_TRANSLATION_EN: NO_TRANSLATION_EN,
    NO_TRANSLATION_HI: NO_TRANSLATION_HI,
    NO_EMAIL_SUBJECT: NO_EMAIL_SUBJECT,
    NO_EMAIL_BODY: NO_EMAIL_BODY,
    escapeHtml: escapeHtml,
    renderTemplate: renderTemplate,
    findByDedupeKey: findByDedupeKey,
    enqueueEmail: enqueueEmail,
    refreshCampaignCounts: refreshCampaignCounts,
    processQueue: processQueue,
    sendDirectEmail: sendDirectEmail,
    getRemainingQuota: getRemainingQuota,
    getProvider: getProvider,
  };
})();

/**
 * Time-Driven Trigger entrypoint (schedule every 5–10 minutes).
 */
function processEmailQueue() {
  return Mailer.processQueue({ maxBatch: 30 });
}

/**
 * Manual owner-only test helper (run from Apps Script editor, NOT exposed via doPost).
 * Sends all 3 branded HTML emails (OTP, No, Invite) to a test recipient and logs status.
 */
function sendTestBrandedEmails(recipientEmail) {
  var to = recipientEmail || 'josuesheldonwillick@gmail.com';
  var appCfg = Db.getAppConfig(Db.read());
  var samples = [
    { template: 'email_verify', params: { username: 'Joss', otp: '482915' } },
    { template: 'no_response', params: { username: 'Joss', act: 1 } },
    { template: 'rsvp_confirmed', params: { username: 'Joss' } },
  ];
  var results = [];
  for (var i = 0; i < samples.length; i++) {
    var s = samples[i];
    var rendered = Mailer.renderTemplate(appCfg, s.template, s.params);
    try {
      Mailer.sendDirectEmail(appCfg, {
        toEmail: to,
        subject: rendered.subject,
        bodyText: rendered.bodyText,
        bodyHtml: rendered.bodyHtml,
      });
      results.push({ template: s.template, subject: rendered.subject, status: 'sent' });
      Db.logInfo('mailer.test_sent', { template: s.template, to: to, subject: rendered.subject });
    } catch (err) {
      results.push({ template: s.template, subject: rendered.subject, status: 'failed', error: String(err) });
      Db.logError('mailer.test_failed', { template: s.template, to: to, error: String(err) });
    }
  }
  console.log(JSON.stringify({ to: to, remainingQuota: Mailer.getRemainingQuota(), results: results }, null, 2));
  return results;
}
