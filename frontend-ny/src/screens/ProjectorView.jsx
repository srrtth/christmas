import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Maximize2, Pause, Play, RefreshCw, Sparkles } from 'lucide-react';
import { apiCall } from '../api/client';
import NewYearCountdown from '../components/NewYearCountdown';
import FestiveEffects from '../components/FestiveEffects';
import Leaderboard from '../components/Leaderboard';

/**
 * Full-screen live projector view: HUGE New Year 2027 countdown + live headcount.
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
    <div className="relative min-h-screen bg-evergreen px-6 py-6 text-white safe-top safe-bottom md:px-12 md:py-10">
      <FestiveEffects mode={isNewYear ? 'finale' : 'start'} />

      <div className="relative z-10 mx-auto max-w-6xl space-y-6 md:space-y-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onBack} className="btn-ghost px-3 py-2 text-xs">
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div>
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-mint">
                <Sparkles className="h-4 w-4" />
                Live headcount
              </div>
              <h1 className="font-display text-2xl font-extrabold text-white md:text-4xl">
                {stats?.appName || 'New Year 2027'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMode((m) => (m === 'headcount' ? 'leaderboard' : 'headcount'))}
              className="btn-green px-3 py-2 text-xs"
            >
              {mode === 'headcount' ? 'Leaderboard' : 'Headcount'}
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="btn-ghost px-3 py-2 text-xs"
            >
              {paused ? <Play className="h-4 w-4 text-mint" /> : <Pause className="h-4 w-4 text-white" />}
              {paused ? 'Resume' : 'Live'}
            </button>
            <button
              type="button"
              onClick={loadStats}
              disabled={loading}
              className="btn-ghost px-3 py-2 text-xs"
              aria-label="Refresh"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="btn-ghost px-3 py-2 text-xs"
              aria-label="Fullscreen"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* BIG Projector Countdown to Jan 1, 2027 00:00 IST */}
        <NewYearCountdown
          serverNowIso={stats?.serverNowIso}
          targetIso={stats?.countdownTargetIso}
          variant="projector"
          onZero={() => setIsNewYear(true)}
        />

        {mode === 'leaderboard' ? (
          <div className="glass rounded-[32px] p-6 md:p-8">
            <Leaderboard
              rows={lbData.leaderboard || []}
              frozen={Boolean(lbData.leaderboardFrozen)}
              projector
              scope="admin"
            />
          </div>
        ) : (
          <>
        {/* KPI cards */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
          {[
            { label: 'Coming', value: stats?.confirmed ?? '—', tone: 'border-green-400/50 bg-festiveGreen/20 text-mint' },
            { label: 'Not answered', value: stats?.unanswered ?? '—', tone: 'border-white/30 bg-white/10 text-white' },
            { label: 'Said No', value: stats?.declined ?? '—', tone: 'border-red-400/50 bg-festiveRed/20 text-red-300' },
            { label: 'Signed up', value: stats?.registeredComplete ?? '—', tone: 'border-white/25 bg-pine/80 text-white' },
          ].map((kpi) => (
            <div
              key={kpi.label}
              className={`rounded-[32px] border p-6 text-center backdrop-blur-lg md:p-8 ${kpi.tone}`}
            >
              <div className="font-mono text-5xl font-extrabold tracking-tight md:text-7xl">
                {kpi.value}
              </div>
              <div className="mt-2 font-sans text-sm font-bold uppercase tracking-[0.12em] text-white/85 md:text-base">
                {kpi.label}
              </div>
            </div>
          ))}
        </div>

        {/* Step Funnel */}
        <div className="glass rounded-[32px] p-6 md:p-8">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white md:text-2xl">
              How far guests got
            </h2>
            <span className="font-mono text-xs text-white/60">
              {stats?.updatedAt
                ? `${new Date(stats.updatedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
                : '…'}
            </span>
          </div>
          <div className="space-y-4">
            {[
              { label: 'Choose a pill', count: stats?.actFunnel?.[1] || 0, color: 'bg-festiveGreen' },
              { label: 'A door has appeared', count: stats?.actFunnel?.[2] || 0, color: 'bg-white' },
              { label: 'Take the escalator', count: stats?.actFunnel?.[3] || 0, color: 'bg-festiveRed' },
              { label: 'Confirmed', count: stats?.actFunnel?.finale || 0, color: 'bg-mint' },
            ].map((row) => {
              const pct = Math.min(100, Math.round((row.count / maxFunnel) * 100));
              return (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm md:text-base">
                    <span className="font-semibold text-white">{row.label}</span>
                    <span className="font-mono font-bold text-white">{row.count}</span>
                  </div>
                  <div className="h-4 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${row.color}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Confirmed guest usernames only (NO phones, NO emails) */}
        <div className="glass rounded-[32px] p-6 md:p-8">
          <h2 className="mb-4 font-display text-xl font-bold text-white md:text-2xl">
            Who’s coming
          </h2>
          {!stats?.recentConfirmed?.length ? (
            <p className="text-sm text-white/60">Waiting for the first Yes…</p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {stats.recentConfirmed.map((g) => (
                <span
                  key={g.id}
                  className="rounded-full border border-green-400/45 bg-festiveGreen/25 px-4 py-1.5 font-sans text-sm font-bold text-white md:text-base"
                >
                  @{g.username}
                </span>
              ))}
            </div>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}
