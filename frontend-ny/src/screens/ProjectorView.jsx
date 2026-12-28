import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import NewYearCountdown from '../components/NewYearCountdown';
import FestiveEffects from '../components/FestiveEffects';
import Leaderboard from '../components/Leaderboard';

/**
 * Full-screen live projector view: monumental Bodoni Moda countdown + live headcount.
 * Uses `admin.getProjectorStats`, which strictly strips ALL phone numbers and emails server-side.
 */
export default function ProjectorView({ onBack, onToast }) {
  const [stats, setStats] = useState(null);
  const [lbData, setLbData] = useState({ leaderboard: [], leaderboardFrozen: false });
  const [mode, setMode] = useState('headcount'); // 'headcount' | 'leaderboard'
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isNewYear, setIsNewYear] = useState(false);

  const loadStats = useCallback(async () => {
    setLoading(true);
    try {
      const [head, lb] = await Promise.all([
        apiCall('admin.getProjectorStats', {}, { scope: 'admin' }),
        apiCall('admin.getProjectorLeaderboard', {}, { scope: 'admin' }),
      ]);
      setStats(head);
      setLbData(lb);
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (paused) return undefined;
    const id = window.setInterval(loadStats, 20000);
    return () => window.clearInterval(id);
  }, [paused, loadStats]);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  const maxFunnel = Math.max(1, stats?.actFunnel?.[1] || 1);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-bottle px-6 py-6 text-white safe-top safe-bottom md:px-14 md:py-10">
      <FestiveEffects mode={isNewYear || mode === 'leaderboard' ? 'barrage' : 'rich'} />

      <div className="relative z-10 mx-auto max-w-6xl space-y-8 md:space-y-10">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/20 pb-5">
          <div className="flex items-baseline gap-6">
            <button
              type="button"
              onClick={onBack}
              className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
            >
              Back
            </button>
            <div>
              <p className="text-xs font-light text-white/70">Live headcount</p>
              <h1 className="font-display text-3xl font-normal text-white md:text-5xl">
                {stats?.appName || 'New Year 2027'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'headcount' ? 'leaderboard' : 'headcount'))}
              className="btn-primary px-4 py-2 text-xs"
            >
              {mode === 'headcount' ? 'Leaderboard' : 'Headcount'}
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="btn-ghost px-3 py-2 text-xs"
            >
              {paused ? 'Resume' : 'Live'}
            </button>
            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              className="btn-ghost px-3 py-2 text-xs"
            >
              {loading ? '…' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn-ghost px-3 py-2 text-xs"
            >
              Fullscreen
            </button>
          </div>
        </header>

        {/* Monumental Countdown to Jan 1, 2027 00:00 IST */}
        <NewYearCountdown
          serverNowIso={stats?.serverNowIso}
          targetIso={stats?.countdownTargetIso}
          variant="projector"
          onZero={() => setIsNewYear(true)}
        />

        {mode === 'leaderboard' ? (
          <section className="pt-2">
            <Leaderboard
              rows={lbData.leaderboard || []}
              frozen={Boolean(lbData.leaderboardFrozen)}
              projector
              scope="admin"
            />
          </section>
        ) : (
          <>
            {/* KPI hairline grid */}
            <section className="grid grid-cols-2 gap-6 border-b border-white/20 pb-8 md:grid-cols-4 md:gap-10">
              {[
                { label: 'Coming', value: stats?.confirmed ?? '—', accent: 'border-t-emeraldLux' },
                { label: 'Not answered', value: stats?.unanswered ?? '—', accent: 'border-t-white/60' },
                { label: 'Said No', value: stats?.declined ?? '—', accent: 'border-t-crimson' },
                { label: 'Signed up', value: stats?.registeredComplete ?? '—', accent: 'border-t-white/30' },
              ].map((kpi) => (
                <div key={kpi.label} className={`border-t-2 pt-5 text-center ${kpi.accent}`}>
                  <div className="font-display text-6xl font-normal tabular-nums text-white md:text-8xl">
                    {kpi.value}
                  </div>
                  <div className="mt-2 text-sm font-light text-white/75 md:text-base">
                    {kpi.label}
                  </div>
                </div>
              ))}
            </section>

            {/* Step Funnel */}
            <section className="space-y-6">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-2xl font-normal text-white md:text-3xl">
                  How far guests got
                </h2>
                <span className="text-xs font-light text-white/65">
                  {stats?.updatedAt
                    ? `${new Date(stats.updatedAt).toLocaleTimeString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                      })} IST`
                    : '…'}
                </span>
              </div>
              <div className="space-y-5">
                {[
                  { label: 'Choose a pill', count: stats?.actFunnel?.[1] || 0, color: 'bg-emeraldLux' },
                  { label: 'A door has appeared', count: stats?.actFunnel?.[2] || 0, color: 'bg-white' },
                  { label: 'Take the escalator', count: stats?.actFunnel?.[3] || 0, color: 'bg-crimson' },
                  { label: 'Confirmed', count: stats?.actFunnel?.finale || 0, color: 'bg-emeraldLux' },
                ].map((row) => {
                  const pct = Math.min(100, Math.round((row.count / maxFunnel) * 100));
                  return (
                    <div key={row.label} className="space-y-2">
                      <div className="flex items-baseline justify-between text-base md:text-lg">
                        <span className="font-light text-white">{row.label}</span>
                        <span className="font-display text-2xl tabular-nums text-white">
                          {row.count}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-white/15">
                        <div
                          className={`h-full transition-all duration-500 ${row.color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Confirmed guest usernames only (NO phones, NO emails) */}
            <section className="border-t border-white/20 pt-8">
              <h2 className="mb-4 font-display text-2xl font-normal text-white md:text-3xl">
                Who’s coming
              </h2>
              {!stats?.recentConfirmed?.length ? (
                <p className="text-sm font-light text-white/60">Waiting for the first Yes…</p>
              ) : (
                <div className="flex flex-wrap gap-x-6 gap-y-2 text-base font-light text-white/90 md:text-lg">
                  {stats.recentConfirmed.map((g) => (
                    <span key={g.id} className="border-b border-white/25 pb-0.5">
                      @{g.username}
                    </span>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
