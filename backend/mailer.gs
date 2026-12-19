/**
 * Branded email delivery using Google Apps Script MailApp (100 free emails/day).
 *
 * Security & Reliability:
 * - Escapes all interpolated user strings to prevent HTML injection.
 * - `sendDec22LaunchEmails` is idempotent: records sent user IDs so retries
 *   never double-email participants.
 */

var Mailer = (function () {
  var DEFAULT_EVENT_NAME = 'SANTA at ESHWARA Nilayam';

  /**
   * Escapes HTML special characters for safe template interpolation.
   *
   * @param {string} value
   * @return {string}
   */
  function escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Reads optional public app URL from Script Properties.
   *
   * @return {string}
   */
  function getAppUrl() {
    var configured = PropertiesService.getScriptProperties().getProperty('APP_URL');
    if (configured && /^https:\/\//i.test(configured.trim())) {
      return configured.trim();
    }
    return '';
  }

  /**
   * Wraps email inner HTML in the Midnight Velvet & Neon Tinsel layout.
   *
   * @param {string} heading
   * @param {string} bodyHtml
   * @return {string}
   */
  function renderShell(heading, bodyHtml) {
    return (
      '<div style="background:#080C0A;padding:28px 16px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#F8FAFC;">' +
      '<div style="max-width:460px;margin:0 auto;background:#101714;border:1px solid rgba(255,255,255,0.12);border-radius:20px;padding:28px 24px;">' +
      '<div style="font-size:12px;letter-spacing:0.18em;text-transform:uppercase;color:#F5C542;font-weight:700;">' +
      escapeHtml(DEFAULT_EVENT_NAME) +
      '</div>' +
      '<h1 style="font-size:24px;margin:10px 0 14px;color:#FFFFFF;line-height:1.25;">' +
      escapeHtml(heading) +
      '</h1>' +
      bodyHtml +
      '<div style="margin-top:24px;padding-top:16px;border-top:1px solid rgba(255,255,255,0.08);font-size:12px;color:#94A3B8;">' +
      'Budget cap: &#8377;800 &middot; No coffee mugs pls &middot; Keep it chaotic &amp; wholesome' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  /**
   * Sends a 6-digit login/verification OTP email.
   *
   * @param {string} email
   * @param {string} name
   * @param {string} otp
   */
  function sendOtpEmail(email, name, otp) {
    var remaining = MailApp.getRemainingDailyQuota();
    if (remaining < 1) {
      var quotaErr = new Error('Daily email quota reached. Try again tomorrow or ask admin.');
      quotaErr.code = 'EMAIL_QUOTA_EXCEEDED';
      throw quotaErr;
    }

    MailApp.sendEmail({
      to: email,
      subject: 'Your Eshwara Nilayam Secret Santa code',
      body:
        'Hey ' +
        (name || 'Elf') +
        ',\n\nYour 6-digit login code is: ' +
        otp +
        '\n\nThis code expires in 10 minutes.\n' +
        'If you did not request this, you can safely ignore it.\n\n' +
        'See you inside,\n' +
        'Eshwara Nilayam Secret Santa',
    });
  }

  /**
   * Sends the Dec 22 Spin Live launch email to one participant.
   *
   * @param {Object} user
   * @param {number} maxBudget
   */
  function sendLaunchEmail(user, maxBudget) {
    var appUrl = getAppUrl();
    var ctaHtml = appUrl
      ? '<div style="margin:22px 0 8px;">' +
        '<a href="' +
        escapeHtml(appUrl) +
        '" style="display:inline-block;background:#FF3B5C;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;padding:13px 24px;border-radius:999px;">Spin the Wheel Now &#127873;</a>' +
        '</div>'
      : '';
    var safeName = escapeHtml(user.name || 'Elf');
    var htmlBody = renderShell(
      'The Wheel Is LIVE!',
      '<p style="font-size:15px;line-height:1.6;color:#CBD5E1;margin:0 0 14px;">' +
        'Rise and shine, ' +
        safeName +
        '! The Secret Santa vault at Eshwara Nilayam is officially unlocked. ' +
        'Spin the wheel to meet your target (budget cap: <strong>&#8377;' +
        escapeHtml(String(maxBudget || 800)) +
        '</strong>).' +
        '</p>' +
        ctaHtml +
        '<p style="font-size:13px;line-height:1.5;color:#94A3B8;margin:12px 0 0;">' +
        'Tip: Open in Safari (not inside WhatsApp) so your login stays saved!' +
        '</p>'
    );

    MailApp.sendEmail({
      to: user.email,
      subject: 'The Secret Santa Wheel is LIVE at Eshwara Nilayam!',
      body:
        'Hey ' +
        (user.name || 'Elf') +
        '!\n\nThe Secret Santa wheel is now LIVE. Log in and spin to see your match' +
        (appUrl ? ': ' + appUrl : '.') +
        '\nBudget cap: Rs. ' +
        (maxBudget || 800) +
        '\n\nSANTA at ESHWARA Nilayam',
      htmlBody: htmlBody,
      name: DEFAULT_EVENT_NAME,
    });
  }

  return {
    escapeHtml: escapeHtml,
    sendOtpEmail: sendOtpEmail,
    sendLaunchEmail: sendLaunchEmail,
  };
})();

/**
 * Time-Driven Trigger entrypoint scheduled for Dec 22, 2026 at 00:05 IST.
 * Idempotent: skips any user whose ID is already recorded in `config.launchEmailsSentTo`.
 */
function sendDec22LaunchEmails() {
  var result = Db.withLock(function (db) {
    if (db.config.phase !== 'SPIN_LIVE') {
      Db.logInfo('mailer.launch_skipped_phase', { phase: db.config.phase });
      return { sent: 0, skipped: db.users.length, failed: 0, phase: db.config.phase };
    }

    var alreadySent = {};
    for (var i = 0; i < db.config.launchEmailsSentTo.length; i++) {
      alreadySent[db.config.launchEmailsSentTo[i]] = true;
    }

    var sent = 0;
    var skipped = 0;
    var failed = 0;

    for (var j = 0; j < db.users.length; j++) {
      var user = db.users[j];
      if (!user.email || alreadySent[user.id] || user.hasSpun) {
        skipped++;
        continue;
      }
      if (MailApp.getRemainingDailyQuota() < 1) {
        Db.logError('mailer.launch_quota_exhausted', { sentSoFar: sent, remainingUsers: db.users.length - j });
        break;
      }
      try {
        Mailer.sendLaunchEmail(user, db.config.maxBudget);
        db.config.launchEmailsSentTo.push(user.id);
        alreadySent[user.id] = true;
        sent++;
      } catch (mailErr) {
        failed++;
        Db.logError('mailer.launch_send_failed', { userId: user.id, message: String(mailErr) });
      }
    }

    Db.logInfo('mailer.launch_completed', { sent: sent, skipped: skipped, failed: failed });
    return { sent: sent, skipped: skipped, failed: failed, phase: db.config.phase };
  });

  return result;
}
