import React, { useCallback, useEffect, useState } from 'react';
import { apiCall, getAdminToken, setAdminToken } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';
import AdminGamePanel from '../components/AdminGamePanel';
import AdminDrinksPanel from '../components/AdminDrinksPanel';
import AdminProjectorPanel from '../components/AdminProjectorPanel';
import AdminPartyGamesPanel from '../components/AdminPartyGamesPanel';
import AdminOverallLeaderboard from '../components/AdminOverallLeaderboard';
import AdminAnnouncementsPanel from '../components/AdminAnnouncementsPanel';

function formatIst(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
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
  const [activeTab, setActiveTab] = useState('projector'); // 'projector'|'games'|'leaderboard'|'guests'|'drinks'|'announcements'|'messages'
  const [loading, setLoading] = useState(false);

  const [dashboard, setDashboard] = useState(null);
  const [partyState, setPartyState] = useState(null);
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

  const loadPartyState = useCallback(async () => {
    try {
      const party = await apiCall('admin.getPartyState', {}, { scope: 'admin' });
      setPartyState(party);
      if (party?.snapshot) {
        broadcastProjectorSnapshot(party.snapshot);
      }
    } catch (err) {
      handleAuthError(err);
    }
  }, [handleAuthError]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dash, guestRes, logRes, party] = await Promise.all([
        apiCall('admin.getDashboard', {}, { scope: 'admin' }),
        apiCall('admin.getGuests', { query: guestQuery, status: guestFilter }, { scope: 'admin' }),
        apiCall('admin.getEmailLogs', { limit: 80 }, { scope: 'admin' }),
        apiCall('admin.getPartyState', {}, { scope: 'admin' }),
      ]);
      setDashboard(dash);
      setGuests(guestRes.guests || []);
      setEmailLogs(logRes.logs || []);
      setPartyState(party);
      if (party?.snapshot) {
        broadcastProjectorSnapshot(party.snapshot);
      }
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
      <div className="min-h-screen bg-bottle text-white safe-top safe-bottom">
        <header className="mx-auto flex max-w-6xl items-center justify-between border-b border-white/20 px-6 py-5 md:px-12">
          <span className="font-display text-lg text-white">Sree Eshwara Nilayam</span>
          <button
            type="button"
            onClick={onBack}
            className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
          >
            Back to app
          </button>
        </header>

        <main className="mx-auto flex min-h-[calc(100vh-73px)] max-w-md flex-col justify-center px-5 py-10">
          <p className="text-sm font-light text-white/75">Admin</p>
          <h1 className="mt-2 font-display text-4xl font-normal text-white">Admin sign in</h1>

          <section className="lux-light mt-7 p-7">
            <form onSubmit={handleAdminLogin} className="space-y-6">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                  Username or email
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  required
                  value={adminUser}
                  onChange={(e) => setAdminUser(e.target.value)}
                  className="input-light"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-bottle/75">
                  Password
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="input-light"
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? 'Checking…' : 'Sign in'}
              </button>
            </form>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bottle text-white safe-top safe-bottom">
      {/* Top editorial bar */}
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-b border-white/20 px-6 py-5 md:px-10">
        <div className="flex items-center gap-5">
          <button
            type="button"
            onClick={onBack}
            className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
          >
            App
          </button>
          <div>
            <p className="text-xs font-light text-white/65">Admin console</p>
            <h1 className="font-display text-2xl font-normal text-white">
              {dashboard?.config?.appName || 'New Year 2027'}
            </h1>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={onOpenProjector} className="btn-primary px-4 py-2 text-xs">
            Projector view
          </button>
          <button
            type="button"
            onClick={loadAll}
            disabled={loading}
            className="btn-ghost px-3 py-2 text-xs"
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="border-b border-white/40 pb-0.5 text-xs font-light text-white/80 hover:border-white hover:text-white"
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8 md:px-10">
        {/* Low Mail Quota Warning */}
        {typeof dashboard?.stats?.dailyEmailQuotaLeft === 'number' &&
          dashboard.stats.dailyEmailQuotaLeft < 25 && (
            <div className="border-l-2 border-crimson bg-bottleDark px-4 py-3 text-xs text-white">
              Low daily email quota: only <strong>{dashboard.stats.dailyEmailQuotaLeft}</strong>{' '}
              {dashboard.stats.emailProvider} email(s) left today. Set{' '}
              <code>EMAIL_PROVIDER=brevo</code> (300/day free) in Apps Script Properties if needed.
            </div>
          )}

        {/* KPI hairline strip */}
        <section className="grid grid-cols-2 gap-6 border-b border-white/20 pb-8 md:grid-cols-6">
          {[
            { label: 'Total', value: dashboard?.stats?.totalAccounts ?? 0 },
            { label: 'Complete', value: dashboard?.stats?.registeredComplete ?? 0 },
            { label: 'Confirmed', value: dashboard?.stats?.confirmed ?? 0 },
            { label: 'Declined', value: dashboard?.stats?.declined ?? 0 },
            { label: 'Unanswered', value: dashboard?.stats?.unanswered ?? 0 },
            { label: 'Mail quota', value: dashboard?.stats?.dailyEmailQuotaLeft ?? '—' },
          ].map((s) => (
            <div key={s.label}>
              <div className="font-display text-4xl font-normal tabular-nums text-white">
                {s.value}
              </div>
              <div className="mt-1 text-xs font-light text-white/65">{s.label}</div>
            </div>
          ))}
        </section>

        {/* 7 Exact Underline Navigation Tabs */}
        <nav className="flex gap-6 overflow-x-auto border-b border-white/20 text-sm whitespace-nowrap">
          {[
            { id: 'projector', label: 'Projector' },
            { id: 'games', label: 'Games' },
            { id: 'leaderboard', label: 'Leaderboard' },
            { id: 'guests', label: `Guests (${guests.length})` },
            { id: 'drinks', label: 'Drinks' },
            { id: 'announcements', label: 'Announcements' },
            { id: 'messages', label: 'Messages' },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setActiveTab(tabItem.id)}
              className={`-mb-px shrink-0 pb-3 transition-colors ${
                activeTab === tabItem.id
                  ? 'border-b-2 border-crimson font-medium text-white'
                  : 'font-light text-white/65 hover:text-white'
              }`}
            >
              {tabItem.label}
            </button>
          ))}
        </nav>

        {activeTab === 'projector' && (
          <AdminProjectorPanel
            partyState={partyState}
            onPartyUpdate={setPartyState}
            onOpenProjector={() => {
              const w = window.open('#/projector', 'ny_projector_window');
              if (!w) onOpenProjector?.();
            }}
            onToast={onToast}
            onAuthError={handleAuthError}
          />
        )}

        {activeTab === 'games' && (
          <div className="space-y-12">
            <AdminPartyGamesPanel
              partyState={partyState}
              onPartyUpdate={setPartyState}
              onToast={onToast}
              onAuthError={handleAuthError}
            />
            <div className="border-t border-white/25 pt-10">
              <p className="mb-4 text-xs font-medium text-emeraldLux">
                Game 1 online controls (Road to the Party)
              </p>
              <AdminGamePanel onToast={onToast} onAuthError={handleAuthError} />
            </div>
          </div>
        )}

        {activeTab === 'leaderboard' && (
          <AdminOverallLeaderboard
            partyState={partyState}
            onPartyUpdate={setPartyState}
            onToast={onToast}
            onAuthError={handleAuthError}
          />
        )}

        {activeTab === 'guests' && (
          <section className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-1 flex-wrap items-end gap-4">
                <div className="min-w-[220px] flex-1">
                  <label className="mb-1 block text-xs font-light text-white/65">Search</label>
                  <input
                    type="search"
                    placeholder="Username, email, phone…"
                    value={guestQuery}
                    onChange={(e) => setGuestQuery(e.target.value)}
                    className="input-festive py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-light text-white/65">Status</label>
                  <select
                    value={guestFilter}
                    onChange={(e) => setGuestFilter(e.target.value)}
                    className="border-0 border-b border-white/35 bg-bottle py-2 pr-6 text-sm text-white focus:border-white focus:outline-none"
                    style={{ borderRadius: 0 }}
                  >
                    <option value="all">All statuses</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="declined">Declined</option>
                    <option value="unanswered">Unanswered</option>
                    <option value="pending_photo">Pending photo</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  className="btn-ghost px-3 py-2 text-xs"
                >
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  className="btn-ghost px-3 py-2 text-xs"
                >
                  Export JSON
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="border-b border-white/25 text-xs font-light text-white/65">
                  <tr>
                    <th className="py-3 pr-3 font-normal">Guest</th>
                    <th className="py-3 pr-3 font-normal">Contacts</th>
                    <th className="py-3 pr-3 font-normal">Registration</th>
                    <th className="py-3 pr-3 font-normal">RSVP</th>
                    <th className="py-3 pr-3 font-normal">Act reached</th>
                    <th className="py-3 font-normal">Updated (IST)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {guests.map((g) => {
                    const thumb = thumbCache[g.id];
                    return (
                      <tr key={g.id} className="align-middle hover:bg-bottleDark/50">
                        <td className="py-3.5 pr-3">
                          <div className="flex items-center gap-3">
                            {thumb && thumb.startsWith('data:') ? (
                              <img
                                src={thumb}
                                alt={g.username}
                                className="h-10 w-10 border border-white/30 object-cover"
                                style={{ borderRadius: '2px' }}
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={() => loadThumb(g.id)}
                                disabled={!g.hasPhoto || thumb === 'loading'}
                                className="flex h-10 w-10 items-center justify-center border border-white/25 bg-bottleDark font-display text-xs text-white hover:border-white disabled:opacity-45"
                                style={{ borderRadius: '2px' }}
                                title={g.hasPhoto ? 'Load photo' : 'No photo'}
                              >
                                {thumb === 'loading' ? '…' : g.username.slice(0, 2)}
                              </button>
                            )}
                            <div>
                              <div className="font-normal text-white">@{g.username}</div>
                              <div className="text-[11px] font-light text-white/50">{g.id}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs font-light text-white/85">
                          <div>{g.email}</div>
                          <div className="text-white/55">{g.phone}</div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs">
                          <div className="text-white">{g.registrationStatus}</div>
                          <div
                            className={`text-[11px] font-light ${
                              g.emailVerified ? 'text-mint' : 'text-white/55'
                            }`}
                          >
                            {g.emailVerified ? 'Email verified' : 'Code pending'}
                          </div>
                        </td>
                        <td className="py-3.5 pr-3 text-xs">
                          <span
                            className={
                              g.rsvpStatus === 'confirmed'
                                ? 'border-b border-emeraldLux pb-0.5 text-white'
                                : g.rsvpStatus === 'declined'
                                  ? 'border-b border-crimson pb-0.5 text-white'
                                  : 'text-white/70'
                            }
                          >
                            {g.rsvpStatus}
                          </span>
                        </td>
                        <td className="py-3.5 pr-3 text-xs font-light text-white/85">
                          <div>Max {g.maxActReached === 4 ? 'Finale' : `Act ${g.maxActReached}`}</div>
                          <div className="text-[11px] text-white/50">
                            No: {g.noCounts[1]}/{g.noCounts[2]}/{g.noCounts[3]}
                          </div>
                        </td>
                        <td className="py-3.5 text-xs font-light text-white/65">
                          {formatIst(g.updatedAt)}
                        </td>
                      </tr>
                    );
                  })}
                  {!guests.length && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm font-light text-white/55">
                        No guests match this filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'announcements' && (
          <AdminAnnouncementsPanel
            partyState={partyState}
            onPartyUpdate={setPartyState}
            onReloadParty={loadPartyState}
            onToast={onToast}
            onAuthError={handleAuthError}
          />
        )}

        {activeTab === 'drinks' && (
          <AdminDrinksPanel onToast={onToast} onAuthError={handleAuthError} />
        )}

        {activeTab === 'messages' && (
          <div className="grid gap-10 lg:grid-cols-2">
            {/* Composer on crisp soft-white contrast panel */}
            <form onSubmit={handleCreateCampaign} className="lux-light space-y-5 p-6 md:p-8">
              <h2 className="font-display text-2xl font-normal text-bottle">
                Send reminder or message
              </h2>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-bottle/70">Template</label>
                  <select
                    value={template}
                    onChange={(e) => setTemplate(e.target.value)}
                    className="w-full border-0 border-b border-bottle/30 bg-transparent py-2 text-sm text-bottle focus:border-bottle focus:outline-none"
                    style={{ borderRadius: 0 }}
                  >
                    <option value="reminder">Reminder</option>
                    <option value="custom">Custom message</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-bottle/70">Audience</label>
                  <select
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    className="w-full border-0 border-b border-bottle/30 bg-transparent py-2 text-sm text-bottle focus:border-bottle focus:outline-none"
                    style={{ borderRadius: 0 }}
                  >
                    <option value="all">All guests</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="declined">Declined</option>
                    <option value="unanswered">Not yet answered</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-bottle/70">Subject</label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  placeholder="Reminder: confirm your New Year RSVP"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="input-light text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-bottle/70">
                  Message body (supports {'{{username}}'})
                </label>
                <textarea
                  required
                  rows={4}
                  maxLength={4000}
                  placeholder="Hey {{username}}, we are counting down to 31 December..."
                  value={bodyText}
                  onChange={(e) => setBodyText(e.target.value)}
                  className="input-light text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-bottle/80">
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="sendMode"
                    checked={sendMode === 'now'}
                    onChange={() => setSendMode('now')}
                  />
                  Send now
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="sendMode"
                    checked={sendMode === 'schedule'}
                    onChange={() => setSendMode('schedule')}
                  />
                  Schedule (IST)
                </label>
                {sendMode === 'schedule' && (
                  <input
                    type="datetime-local"
                    value={scheduleIst}
                    onChange={(e) => setScheduleIst(e.target.value)}
                    className="border-b border-bottle/30 bg-transparent py-1 text-xs text-bottle focus:outline-none"
                  />
                )}
              </div>

              {/* Test send row */}
              <div className="space-y-3 border-t border-bottle/15 pt-4">
                <div className="flex flex-wrap items-end gap-2">
                  <input
                    type="email"
                    placeholder="Test email address"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    className="input-light flex-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleTestSend}
                    disabled={loading}
                    className="border border-bottle/35 px-3 py-2 text-xs text-bottle hover:border-bottle"
                    style={{ borderRadius: '2px' }}
                  >
                    Test send
                  </button>
                  <button
                    type="button"
                    onClick={handlePreview}
                    disabled={loading}
                    className="border border-bottle/35 px-3 py-2 text-xs text-bottle hover:border-bottle"
                    style={{ borderRadius: '2px' }}
                  >
                    Preview
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-bottle/70">
                  <span>Test “No” emails:</span>
                  {[1, 2, 3].map((n) => (
                    <button
                      key={n}
                      type="button"
                      disabled={loading}
                      onClick={() => handleTestNoEmail(n)}
                      className="border border-crimson/50 px-2.5 py-1 text-xs text-crimson hover:bg-crimson hover:text-white"
                      style={{ borderRadius: '2px' }}
                    >
                      Step {n}
                    </button>
                  ))}
                </div>
              </div>

              {preview && (
                <div className="border-l-2 border-emeraldLux bg-ivoryTint p-4 text-xs text-bottle">
                  <div className="text-[11px] font-medium text-emeraldLux">
                    Preview · {preview.recipientCount} recipients
                  </div>
                  <div className="mt-1 font-display text-base">{preview.subject}</div>
                  <pre className="mt-2 whitespace-pre-wrap font-sans font-light text-bottle/85">
                    {preview.bodyText}
                  </pre>
                </div>
              )}

              <button type="submit" disabled={loading} className="btn-primary w-full">
                {sendMode === 'now' ? 'Send now' : 'Schedule (IST)'}
              </button>
            </form>

            {/* Delivery Logs */}
            <section className="space-y-4">
              <div className="flex items-baseline justify-between border-b border-white/20 pb-3">
                <h2 className="font-display text-2xl font-normal text-white">Delivery logs</h2>
                <button
                  type="button"
                  onClick={handleProcessQueueNow}
                  disabled={loading}
                  className="border-b border-white/40 pb-0.5 text-xs text-white hover:border-white"
                >
                  Flush queue
                </button>
              </div>
              <div className="max-h-[540px] divide-y divide-white/10 overflow-y-auto pr-1">
                {emailLogs.map((log) => (
                  <div key={log.id} className="py-3.5 text-xs">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-normal text-white">{log.toEmail}</span>
                      <span
                        className={`shrink-0 ${
                          log.status === 'sent'
                            ? 'text-mint'
                            : log.status === 'failed'
                              ? 'text-crimson'
                              : 'text-white/70'
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="mt-1 font-light text-white/75">
                      {log.template} · {log.subject}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-light text-white/50">
                      <span>
                        Attempts {log.attempts}/{log.maxAttempts} ·{' '}
                        {log.sentAt ? formatIst(log.sentAt) : formatIst(log.scheduledForIso)}
                      </span>
                      {log.status !== 'sent' && (
                        <button
                          type="button"
                          onClick={() => handleRetryEmail(log.id)}
                          className="border-b border-white/40 text-white hover:border-white"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                    {log.lastError && (
                      <div className="mt-1 text-[11px] text-crimson">{log.lastError}</div>
                    )}
                  </div>
                ))}
                {!emailLogs.length && (
                  <p className="py-10 text-center text-sm font-light text-white/55">
                    No emails queued yet.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
