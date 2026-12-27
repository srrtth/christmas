import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  Lock,
  LogOut,
  Mail,
  MonitorPlay,
  RefreshCw,
  Search,
  Send,
  Shield,
  Users,
} from 'lucide-react';
import { apiCall, getAdminToken, setAdminToken } from '../api/client';
import AdminGamePanel from '../components/AdminGamePanel';

function formatIst(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
}

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function AdminConsole({ onBack, onOpenProjector, onToast }) {
  const [authed, setAuthed] = useState(Boolean(getAdminToken()));
  const [adminUser, setAdminUser] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [activeTab, setActiveTab] = useState('guests'); // 'guests' | 'emails'
  const [loading, setLoading] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [guests, setGuests] = useState([]);
  const [guestQuery, setGuestQuery] = useState('');
  const [guestFilter, setGuestFilter] = useState('all');
  const [thumbCache, setThumbCache] = useState({});

  // Email composer state
  const [template, setTemplate] = useState('reminder');
  const [audience, setAudience] = useState('all');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [sendMode, setSendMode] = useState('now'); // 'now' | 'schedule'
  const [scheduleIst, setScheduleIst] = useState('2026-12-31T18:00');
  const [testEmail, setTestEmail] = useState('');
  const [preview, setPreview] = useState(null);
  const [emailLogs, setEmailLogs] = useState([]);

  const handleAuthError = useCallback(
    (err) => {
      if (err?.code === 'ADMIN_UNAUTHORIZED') {
        setAdminToken('');
        setAuthed(false);
        setDashboard(null);
      }
      onToast({ type: 'error', message: err.message });
    },
    [onToast]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, guestRes, logRes] = await Promise.all([
        apiCall('admin.getDashboard', {}, { scope: 'admin' }),
        apiCall('admin.getGuests', { query: guestQuery, status: guestFilter }, { scope: 'admin' }),
        apiCall('admin.getEmailLogs', { limit: 80 }, { scope: 'admin' }),
      ]);
      setDashboard(dash);
      setGuests(guestRes.guests || []);
      setEmailLogs(logRes.logs || []);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }, [guestQuery, guestFilter, handleAuthError]);

  useEffect(() => {
    if (authed) {
      loadAll();
    }
  }, [authed, loadAll]);

  async function handleAdminLogin(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiCall(
        'admin.login',
        { username: adminUser.trim(), password: adminPassword.trim() },
        { token: '' }
      );
      setAdminToken(data.token);
      setAdminPassword('');
      setAuthed(true);
      onToast({ type: 'success', message: 'Admin console unlocked.' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleAdminLogout() {
    try {
      await apiCall('admin.logout', {}, { scope: 'admin' });
    } catch {
      // Clear local session regardless
    }
    setAdminToken('');
    setAuthed(false);
    setDashboard(null);
  }

  async function loadThumb(userId) {
    if (thumbCache[userId]) return;
    setThumbCache((prev) => ({ ...prev, [userId]: 'loading' }));
    try {
      const res = await apiCall('admin.getGuestPhoto', { userId, thumb: true }, { scope: 'admin' });
      setThumbCache((prev) => ({ ...prev, [userId]: res.dataUrl || 'none' }));
    } catch {
      setThumbCache((prev) => ({ ...prev, [userId]: 'none' }));
    }
  }

  async function handleExport(format) {
    try {
      const res = await apiCall('admin.exportGuests', { format }, { scope: 'admin' });
      if (format === 'csv') {
        downloadText(res.filename, res.content, 'text/csv;charset=utf-8');
      } else {
        downloadText(res.filename, JSON.stringify(res, null, 2), 'application/json');
      }
      onToast({ type: 'success', message: `Exported ${res.filename}` });
    } catch (err) {
      handleAuthError(err);
    }
  }

  async function handlePreview() {
    setLoading(true);
    try {
      const res = await apiCall(
        'admin.previewEmail',
        { template, audience, subject, bodyText },
        { scope: 'admin' }
      );
      setPreview(res);
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleTestSend() {
    if (!testEmail.trim()) {
      onToast({ type: 'warning', message: 'Enter a test email address first.' });
      return;
    }
    setLoading(true);
    try {
      await apiCall(
        'admin.testSendEmail',
        { toEmail: testEmail.trim(), template, subject, bodyText },
        { scope: 'admin' }
      );
      onToast({ type: 'success', message: `Test email sent to ${testEmail.trim()}` });
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleTestNoEmail(actNum) {
    if (!testEmail.trim()) {
      onToast({ type: 'warning', message: 'Enter a test email address first.' });
      return;
    }
    setLoading(true);
    try {
      const res = await apiCall(
        'admin.testNoEmail',
        { toEmail: testEmail.trim(), act: actNum },
        { scope: 'admin' }
      );
      onToast({
        type: res.status === 'sent' ? 'success' : 'error',
        message: `No (Step ${actNum}) → ${res.status}${res.error ? `: ${res.error}` : ''}`,
      });
      await loadAll();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateCampaign(e) {
    e.preventDefault();
    const ok = window.confirm(
      sendMode === 'now'
        ? `Send this ${template} email NOW to "${audience}" guests?`
        : `Schedule this ${template} email for ${scheduleIst} IST to "${audience}" guests?`
    );
    if (!ok) return;

    setLoading(true);
    try {
      const scheduledForIst = sendMode === 'schedule' ? `${scheduleIst}:00+05:30` : '';
      const res = await apiCall(
        'admin.createCampaign',
        {
          template,
          audience,
          subject: subject.trim(),
          bodyText: bodyText.trim(),
          sendNow: sendMode === 'now',
          scheduledForIst,
        },
        { scope: 'admin' }
      );
      onToast({
        type: 'success',
        message:
          sendMode === 'now'
            ? `Queued ${res.queuedCount} emails (sent ${res.dispatched?.sent ?? 0}).`
            : `Scheduled ${res.queuedCount} emails for IST.`,
      });
      setPreview(null);
      await loadAll();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleRetryEmail(emailId) {
    setLoading(true);
    try {
      await apiCall('admin.retryEmail', { emailId }, { scope: 'admin' });
      onToast({ type: 'success', message: 'Retry attempted.' });
      await loadAll();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  async function handleProcessQueueNow() {
    setLoading(true);
    try {
      const res = await apiCall('admin.processQueueNow', {}, { scope: 'admin' });
      onToast({ type: 'info', message: `Queue processed: ${res.sent} sent, ${res.failed} failed.` });
      await loadAll();
    } catch (err) {
      handleAuthError(err);
    } finally {
      setLoading(false);
    }
  }

  if (!authed) {
    return (
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-5 py-10 safe-top safe-bottom">
        <button
          type="button"
          onClick={onBack}
          className="mb-4 inline-flex items-center gap-1.5 self-start text-sm text-white/60 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to app
        </button>

        <div className="glass rounded-[28px] p-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-mint">
            <Shield className="h-4 w-4" />
            Admin
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-white">
            Admin sign in
          </h1>
          <form onSubmit={handleAdminLogin} className="mt-5 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/75">
                Username / Email
              </label>
              <input
                type="text"
                autoComplete="username"
                required
                value={adminUser}
                onChange={(e) => setAdminUser(e.target.value)}
                className="input-festive"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/75">
                Password
              </label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={adminPassword}
                onChange={(e) => setAdminPassword(e.target.value)}
                className="input-festive font-mono"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-green w-full">
              <Lock className="h-4 w-4" />
              {loading ? 'Checking…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 safe-top safe-bottom md:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="btn-ghost px-3 py-2 text-xs">
            <ArrowLeft className="h-4 w-4" />
            App
          </button>
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold">
              Admin Console • Role: admin
            </div>
            <h1 className="font-display text-2xl font-extrabold text-white">
              {dashboard?.config?.appName || 'New Year Party'}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onOpenProjector} className="btn-green px-4 py-2 text-xs">
            <MonitorPlay className="h-4 w-4" />
            Projector View
          </button>
          <button type="button" onClick={loadAll} disabled={loading} className="btn-ghost px-3 py-2 text-xs">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={handleAdminLogout} className="btn-ghost px-3 py-2 text-xs">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Low Mail Quota Warning */}
      {typeof dashboard?.stats?.dailyEmailQuotaLeft === 'number' &&
        dashboard.stats.dailyEmailQuotaLeft < 25 && (
          <div className="rounded-2xl border border-red-400/60 bg-festiveRed/25 px-4 py-3 text-xs font-semibold text-white">
            Low daily email quota: only <strong>{dashboard.stats.dailyEmailQuotaLeft}</strong>{' '}
            {dashboard.stats.emailProvider} email(s) left today. Set <code>EMAIL_PROVIDER=resend</code>{' '}
            in Apps Script Properties if you need more than 100/day.
          </div>
        )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {[
          { label: 'Total', value: dashboard?.stats?.totalAccounts ?? 0 },
          { label: 'Complete', value: dashboard?.stats?.registeredComplete ?? 0 },
          { label: 'Confirmed', value: dashboard?.stats?.confirmed ?? 0 },
          { label: 'Declined', value: dashboard?.stats?.declined ?? 0 },
          { label: 'Unanswered', value: dashboard?.stats?.unanswered ?? 0 },
          { label: 'Mail Quota', value: dashboard?.stats?.dailyEmailQuotaLeft ?? '—' },
        ].map((s) => (
          <div key={s.label} className="glass rounded-2xl p-3.5 text-center">
            <div className="font-mono text-2xl font-bold text-white">{s.value}</div>
            <div className="text-[10px] uppercase tracking-wider text-white/50">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('guests')}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition ${
            activeTab === 'guests' ? 'bg-festiveGreen text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'
          }`}
        >
          <Users className="h-4 w-4" />
          Guests ({guests.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('emails')}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition ${
            activeTab === 'emails' ? 'bg-festiveRed text-white' : 'bg-white/10 text-white/80 hover:bg-white/15'
          }`}
        >
          <Mail className="h-4 w-4" />
          Emails
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('game')}
          className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-bold transition ${
            activeTab === 'game' ? 'bg-white text-evergreen' : 'bg-white/10 text-white/80 hover:bg-white/15'
          }`}
        >
          Game &amp; Updates
        </button>
      </div>

      {activeTab === 'guests' && (
        <div className="glass space-y-4 rounded-[28px] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-white/40" />
                <input
                  type="search"
                  placeholder="Search username, email, phone…"
                  value={guestQuery}
                  onChange={(e) => setGuestQuery(e.target.value)}
                  className="input-obsidian py-2 pl-9 text-sm"
                />
              </div>
              <select
                value={guestFilter}
                onChange={(e) => setGuestFilter(e.target.value)}
                className="input-obsidian w-auto py-2 text-sm"
              >
                <option value="all">All statuses</option>
                <option value="confirmed">Confirmed</option>
                <option value="declined">Declined</option>
                <option value="unanswered">Unanswered</option>
                <option value="pending_photo">Pending photo</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => handleExport('csv')} className="btn-ghost px-3 py-2 text-xs">
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button type="button" onClick={() => handleExport('json')} className="btn-ghost px-3 py-2 text-xs">
                <Download className="h-3.5 w-3.5" /> JSON
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-white/10 font-mono text-[11px] uppercase tracking-wider text-white/45">
                <tr>
                  <th className="py-2.5 pr-3">Guest</th>
                  <th className="py-2.5 pr-3">Contacts</th>
                  <th className="py-2.5 pr-3">Registration</th>
                  <th className="py-2.5 pr-3">RSVP Status</th>
                  <th className="py-2.5 pr-3">Act Reached</th>
                  <th className="py-2.5">Updated (IST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {guests.map((g) => {
                  const thumb = thumbCache[g.id];
                  return (
                    <tr key={g.id} className="align-middle hover:bg-white/[0.03]">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-3">
                          {thumb && thumb.startsWith('data:') ? (
                            <img
                              src={thumb}
                              alt={g.username}
                              className="h-10 w-10 rounded-full border border-white/20 object-cover"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => loadThumb(g.id)}
                              disabled={!g.hasPhoto || thumb === 'loading'}
                              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/10 font-mono text-[10px] text-gold hover:bg-white/20 disabled:opacity-40"
                              title={g.hasPhoto ? 'Load photo' : 'No photo'}
                            >
                              {thumb === 'loading' ? '…' : g.username.slice(0, 2).toUpperCase()}
                            </button>
                          )}
                          <div>
                            <div className="font-bold text-white">@{g.username}</div>
                            <div className="font-mono text-[10px] text-white/40">{g.id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-white/75">
                        <div>{g.email}</div>
                        <div className="text-white/50">{g.phone}</div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`w-fit rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              g.registrationStatus === 'complete'
                                ? 'bg-festiveGreen/25 text-mint'
                                : 'bg-white/15 text-white'
                            }`}
                          >
                            {g.registrationStatus}
                          </span>
                          <span
                            className={`w-fit font-mono text-[10px] ${
                              g.emailVerified ? 'text-mint' : 'text-red-300'
                            }`}
                          >
                            {g.emailVerified ? 'email verified' : 'otp pending'}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                            g.rsvpStatus === 'confirmed'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : g.rsvpStatus === 'declined'
                                ? 'bg-crimson/20 text-rose-200'
                                : 'bg-white/10 text-white/75'
                          }`}
                        >
                          {g.rsvpStatus}
                        </span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-white/80">
                        Max {g.maxActReached === 4 ? 'Finale' : `Act ${g.maxActReached}`}
                        <div className="text-[10px] text-white/45">
                          No: {g.noCounts[1]}/{g.noCounts[2]}/{g.noCounts[3]}
                        </div>
                      </td>
                      <td className="py-3 font-mono text-xs text-white/55">
                        {formatIst(g.updatedAt)}
                      </td>
                    </tr>
                  );
                })}
                {!guests.length && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-sm text-white/45">
                      No guests match this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'game' && (
        <AdminGamePanel onToast={onToast} onAuthError={handleAuthError} />
      )}

      {activeTab === 'emails' && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Composer */}
          <form onSubmit={handleCreateCampaign} className="glass space-y-4 rounded-[28px] p-5">
            <h2 className="font-display text-lg font-bold text-white">Send Reminder or Custom Email</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/55">
                  Template
                </label>
                <select value={template} onChange={(e) => setTemplate(e.target.value)} className="input-obsidian py-2 text-sm">
                  <option value="reminder">Reminder</option>
                  <option value="custom">Custom Message</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/55">
                  Audience
                </label>
                <select value={audience} onChange={(e) => setAudience(e.target.value)} className="input-obsidian py-2 text-sm">
                  <option value="all">All guests</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="declined">Declined</option>
                  <option value="unanswered">Not yet answered</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/55">
                Subject
              </label>
              <input
                type="text"
                required
                maxLength={140}
                placeholder="e.g., Reminder: Confirm your New Year RSVP!"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="input-obsidian py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wider text-white/55">
                Message Body (supports {'{{username}}'})
              </label>
              <textarea
                required
                rows={4}
                maxLength={4000}
                placeholder="Hey {{username}}, we are counting down to Dec 31..."
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="input-obsidian py-2.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-white/80">
                <input type="radio" name="sendMode" checked={sendMode === 'now'} onChange={() => setSendMode('now')} />
                Send Now
              </label>
              <label className="flex items-center gap-2 text-xs text-white/80">
                <input type="radio" name="sendMode" checked={sendMode === 'schedule'} onChange={() => setSendMode('schedule')} />
                Schedule (IST)
              </label>
              {sendMode === 'schedule' && (
                <input
                  type="datetime-local"
                  value={scheduleIst}
                  onChange={(e) => setScheduleIst(e.target.value)}
                  className="input-obsidian w-auto py-1.5 text-xs"
                />
              )}
            </div>

            {/* Test send row */}
            <div className="space-y-2">
              <div className="flex gap-2">
                <input
                  type="email"
                  placeholder="Test email address…"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  className="input-festive py-2 text-xs"
                />
                <button type="button" onClick={handleTestSend} disabled={loading} className="btn-ghost shrink-0 px-3 py-2 text-xs">
                  Test Send
                </button>
                <button type="button" onClick={handlePreview} disabled={loading} className="btn-ghost shrink-0 px-3 py-2 text-xs">
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-white/75">
                <span>Test “No” emails:</span>
                {[1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={loading}
                    onClick={() => handleTestNoEmail(n)}
                    className="rounded-lg bg-festiveRed/30 px-2.5 py-1 font-mono text-[10px] font-bold text-white hover:bg-festiveRed/50"
                  >
                    Step {n}
                  </button>
                ))}
              </div>
            </div>

            {preview && (
              <div className="rounded-2xl border border-white/25 bg-black/40 p-3.5 text-xs">
                <div className="font-mono text-[10px] uppercase tracking-wider text-mint">
                  Preview • {preview.recipientCount} recipients
                </div>
                <div className="mt-1 font-bold text-white">{preview.subject}</div>
                <pre className="mt-2 whitespace-pre-wrap font-sans text-white/85">{preview.bodyText}</pre>
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-green w-full">
              <Send className="h-4 w-4" />
              {sendMode === 'now' ? 'Send now' : 'Schedule (IST)'}
            </button>
          </form>

          {/* Delivery Logs */}
          <div className="glass space-y-4 rounded-[28px] p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">Delivery Logs</h2>
              <button type="button" onClick={handleProcessQueueNow} disabled={loading} className="btn-ghost px-3 py-1.5 text-xs">
                Flush Queue
              </button>
            </div>
            <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
              {emailLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-2xl border border-white/10 bg-black/30 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-bold text-white">{log.toEmail}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                        log.status === 'sent'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : log.status === 'failed'
                            ? 'bg-crimson/20 text-rose-200'
                            : 'bg-gold/20 text-gold'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <div className="mt-1 text-white/70">
                    <span className="font-mono text-[10px] uppercase text-white/45">{log.template}</span> •{' '}
                    {log.subject}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-mono text-white/45">
                    <span>
                      Attempts: {log.attempts}/{log.maxAttempts} •{' '}
                      {log.sentAt ? formatIst(log.sentAt) : formatIst(log.scheduledForIso)}
                    </span>
                    {log.status !== 'sent' && (
                      <button
                        type="button"
                        onClick={() => handleRetryEmail(log.id)}
                        className="text-gold hover:underline"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                  {log.lastError && <div className="mt-1 text-[10px] text-rose-300">{log.lastError}</div>}
                </div>
              ))}
              {!emailLogs.length && (
                <p className="py-8 text-center text-sm text-white/45">No emails queued yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
