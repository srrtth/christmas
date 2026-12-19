import React, { useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Download,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Shield,
  Shuffle,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { apiCall } from '../api/client';

export default function AdminConsole({ onBack, onToast }) {
  const [adminPin, setAdminPin] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(false);

  // Exclusion form
  const [exA, setExA] = useState('');
  const [exB, setExB] = useState('');
  const [bidirectional, setBidirectional] = useState(true);

  // Placeholder form
  const [phName, setPhName] = useState('');
  const [phPhone, setPhPhone] = useState('');
  const [phEmail, setPhEmail] = useState('');

  async function adminCall(action, payload = {}, pinOverride) {
    const token = pinOverride !== undefined ? pinOverride : adminPin;
    return apiCall(action, payload, { token });
  }

  async function handleUnlock(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await adminCall('admin.getDashboard', {}, adminPin.trim());
      setDashboard(data);
      if (data.roster.length >= 2) {
        setExA(data.roster[0].id);
        setExB(data.roster[1].id);
      }
      onToast({ type: 'success', message: 'Host Console unlocked (spoiler-free view).' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh() {
    setLoading(true);
    try {
      const data = await adminCall('admin.getDashboard');
      setDashboard(data);
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleAddExclusion(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await adminCall('admin.setExclusions', {
        mode: 'add',
        a: exA,
        b: exB,
        bidirectional,
      });
      setDashboard(data);
      onToast({ type: 'success', message: 'Exclusion rule added.' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleRemoveExclusion(ex) {
    setLoading(true);
    try {
      const data = await adminCall('admin.setExclusions', {
        mode: 'remove',
        a: ex.a,
        b: ex.b,
      });
      setDashboard(data);
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleAddPlaceholder(e) {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await adminCall('admin.addPlaceholder', {
        name: phName.trim(),
        phone: phPhone.trim(),
        email: phEmail.trim(),
      });
      setDashboard(data);
      if ((!exA || !exB) && data.roster.length >= 2) {
        setExA(data.roster[0].id);
        setExB(data.roster[1].id);
      }
      setPhName('');
      setPhPhone('');
      setPhEmail('');
      onToast({ type: 'success', message: 'Placeholder Elf added!' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleLockAndShuffle() {
    const ok = window.confirm(
      `Lock registration and shuffle ${dashboard.roster.length} Elves? Phase switches to SPIN_LIVE.`
    );
    if (!ok) {
      return;
    }
    setLoading(true);
    try {
      const data = await adminCall('admin.lockAndShuffle');
      setDashboard(data);
      onToast({
        type: 'success',
        message: `Shuffled cleanly via ${data.shuffleStrategy || 'solver'}! Matches locked.`,
      });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleUnlockEnforcement() {
    setLoading(true);
    try {
      const next = !dashboard.config.enforceUnlockTime;
      const data = await adminCall('admin.updateConfig', { enforceUnlockTime: next });
      setDashboard(data);
      onToast({
        type: 'info',
        message: next
          ? 'Dec 22 unlock timestamp enforced.'
          : 'Early spin unlocked for testing!',
      });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleCloseEvent() {
    const ok = window.confirm('Close and archive this event? This makes it read-only.');
    if (!ok) {
      return;
    }
    setLoading(true);
    try {
      const data = await adminCall('admin.closeEvent');
      setDashboard(data);
      onToast({ type: 'success', message: 'Event archived cleanly.' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  async function handleExportJson() {
    setLoading(true);
    try {
      const data = await adminCall('admin.exportJson');
      const blob = new Blob([JSON.stringify(data.database, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `santa-eshwara-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      onToast({ type: 'success', message: 'Full JSON backup downloaded.' });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }

  function userNameById(id) {
    return dashboard?.roster?.find((u) => u.id === id)?.name || id;
  }

  if (!dashboard) {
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
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-gold">
            <Shield className="h-4 w-4" />
            Host Console
          </div>
          <h1 className="mt-2 font-display text-2xl font-extrabold text-white">
            Enter Admin PIN
          </h1>
          <form onSubmit={handleUnlock} className="mt-4 space-y-4">
            <input
              type="password"
              required
              autoComplete="off"
              placeholder="Admin PIN"
              value={adminPin}
              onChange={(e) => setAdminPin(e.target.value)}
              className="input-velvet font-mono tracking-widest"
            />
            <button type="submit" disabled={loading} className="btn-candy w-full">
              <Lock className="h-4 w-4" />
              {loading ? 'Adarsh NRG is thinking…' : 'Unlock Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md space-y-4 px-4 py-5 safe-top safe-bottom">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-white/75 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Exit Admin
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading}
            className="btn-ghost px-3 py-2 text-xs"
            aria-label="Refresh admin dashboard"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={loading}
            className="btn-ghost px-3 py-2 text-xs"
          >
            <Download className="h-4 w-4" />
            Export
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="glass rounded-[28px] p-5">
        <div className="flex items-center justify-between">
          <span className="font-display text-xl font-extrabold text-white">Host Control</span>
          <span className="rounded-full border border-gold/40 bg-gold/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-gold">
            {dashboard.config.phase}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          {[
            { label: 'Waiting List', value: dashboard.stats.totalUsers },
            { label: 'Wishlists', value: dashboard.stats.wishlistReadyCount },
            { label: 'Spun', value: dashboard.stats.spunCount },
            { label: 'Verified', value: dashboard.stats.verifiedCount },
            { label: 'Pings', value: dashboard.stats.pingCount },
            { label: 'Mail Left', value: dashboard.stats.dailyEmailQuotaLeft },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl bg-black/30 py-2.5">
              <div className="font-mono text-lg font-bold text-white">{s.value}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/45">{s.label}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            disabled={loading || dashboard.config.phase === 'ENDED' || dashboard.stats.spunCount > 0}
            onClick={handleLockAndShuffle}
            className="btn-candy w-full py-3 text-sm"
          >
            <Shuffle className="h-4 w-4" />
            {dashboard.config.phase === 'SPIN_LIVE' ? 'Re-Shuffle (0 spun)' : 'Lock & Shuffle'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={handleToggleUnlockEnforcement}
            className="btn-ghost w-full py-2.5 text-xs"
          >
            Unlock Gate: {dashboard.config.enforceUnlockTime ? 'Dec 22 IST Enforced' : 'Early Test Mode ON'}
          </button>

          <a
            href={`https://wa.me/?text=${encodeURIComponent(dashboard.waGroupBlastText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-emerald w-full py-3 text-sm"
          >
            <MessageCircle className="h-4 w-4" />
            WhatsApp Group Blast
          </a>

          {dashboard.config.phase === 'SPIN_LIVE' && (
            <button
              type="button"
              disabled={loading}
              onClick={handleCloseEvent}
              className="btn-ghost w-full py-2.5 text-xs text-white/60"
            >
              <Archive className="h-3.5 w-3.5" />
              Close &amp; Archive Event
            </button>
          )}
        </div>
      </div>

      {/* Exclusions */}
      <div className="glass rounded-[28px] p-5">
        <h2 className="font-display text-lg font-bold text-white">Exclusions</h2>
        <form onSubmit={handleAddExclusion} className="mt-3 space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={exA}
              onChange={(e) => setExA(e.target.value)}
              className="input-velvet py-2.5 text-sm"
            >
              {dashboard.roster.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={exB}
              onChange={(e) => setExB(e.target.value)}
              className="input-velvet py-2.5 text-sm"
            >
              {dashboard.roster.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-white/70">
            <input
              type="checkbox"
              checked={bidirectional}
              onChange={(e) => setBidirectional(e.target.checked)}
              className="h-4 w-4 rounded border-white/20"
            />
            Bidirectional (neither gets the other)
          </label>
          <button type="submit" disabled={loading} className="btn-ghost w-full py-2.5 text-xs">
            <Plus className="h-4 w-4" />
            Add Exclusion Rule
          </button>
        </form>

        <div className="mt-3 space-y-1.5">
          {dashboard.config.exclusions.length === 0 ? (
            <p className="text-xs text-white/40">No exclusion pairs set.</p>
          ) : (
            dashboard.config.exclusions.map((ex, idx) => (
              <div
                key={`${ex.a}-${ex.b}-${idx}`}
                className="flex items-center justify-between rounded-xl bg-black/30 px-3 py-2 text-xs"
              >
                <span>
                  {userNameById(ex.a)}{' '}
                  <span className="text-gold">{ex.bidirectional !== false ? '↔' : '→'}</span>{' '}
                  {userNameById(ex.b)}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveExclusion(ex)}
                  className="text-white/40 hover:text-candy"
                  aria-label="Remove exclusion"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add placeholder latecomer */}
      {dashboard.config.phase === 'REGISTRATION' && (
        <div className="glass rounded-[28px] p-5">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <UserPlus className="h-5 w-5 text-emerald-neon" />
            Add Placeholder Elf
          </h2>
          <form onSubmit={handleAddPlaceholder} className="mt-3 space-y-2.5">
            <input
              type="text"
              required
              placeholder="Name"
              value={phName}
              onChange={(e) => setPhName(e.target.value)}
              className="input-velvet py-2.5"
            />
            <input
              type="tel"
              required
              placeholder="Phone"
              value={phPhone}
              onChange={(e) => setPhPhone(e.target.value)}
              className="input-velvet py-2.5"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={phEmail}
              onChange={(e) => setPhEmail(e.target.value)}
              className="input-velvet py-2.5"
            />
            <button type="submit" disabled={loading} className="btn-emerald w-full py-2.5 text-sm">
              Add Before Shuffle
            </button>
          </form>
        </div>
      )}

      {/* Roster + wa.me nudges */}
      <div className="glass rounded-[28px] p-5">
        <h2 className="font-display text-lg font-bold text-white">Roster &amp; Nudges</h2>
        <div className="mt-3 space-y-2">
          {dashboard.roster.map((u) => (
            <div
              key={u.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/25 px-3 py-2.5"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-white">
                  #{u.elfNumber} {u.name}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-1.5 text-[10px] font-mono">
                  <span className={u.verified ? 'text-emerald-neon' : 'text-gold'}>
                    {u.verified ? 'VERIFIED' : 'PLACEHOLDER'}
                  </span>
                  <span className="text-white/40">•</span>
                  <span className={u.wishlistCount > 0 ? 'text-white/75' : 'text-candy'}>
                    {u.wishlistCount} wishes
                  </span>
                  <span className="text-white/40">•</span>
                  <span className={u.hasSpun ? 'text-emerald-neon' : 'text-white/45'}>
                    {u.hasSpun ? 'SPUN' : 'UNSPUN'}
                  </span>
                </div>
              </div>
              {u.waNudgeUrl && (
                <a
                  href={u.waNudgeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 rounded-xl bg-emerald-neon/15 px-3 py-1.5 text-xs font-bold text-emerald-neon hover:bg-emerald-neon/25"
                >
                  Nudge
                </a>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
