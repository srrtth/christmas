import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Megaphone, Play, RefreshCw, Sparkles } from 'lucide-react';
import { apiCall } from '../api/client';
import { GAME_CONTENT } from '../config/gameContent';
import RoadToPartyGame from '../components/RoadToPartyGame';
import Leaderboard from '../components/Leaderboard';
import OfficialInviteCard from '../components/OfficialInviteCard';
import FestiveEffects from '../components/FestiveEffects';

const PENDING_FINISH_KEY = 'ny_party_pending_game_finish';

function readPendingFinish() {
  try {
    const raw = window.localStorage.getItem(PENDING_FINISH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writePendingFinish(payload) {
  try {
    if (payload) window.localStorage.setItem(PENDING_FINISH_KEY, JSON.stringify(payload));
    else window.localStorage.removeItem(PENDING_FINISH_KEY);
  } catch {}
}

export default function GameHub({ state, onExitHome, onToast }) {
  const [loading, setLoading] = useState(true);
  const [gameState, setGameState] = useState(null);
  const [view, setView] = useState('setup'); // 'setup' | 'food' | 'howto' | 'playing' | 'after_run' | 'home'
  const [ride, setRide] = useState('cab');
  const [bottle, setBottle] = useState('water');
  const [food, setFood] = useState('veg');
  const [allergyNone, setAllergyNone] = useState(true);
  const [allergyPresets, setAllergyPresets] = useState([]);
  const [allergyOther, setAllergyOther] = useState('');
  const [activeRun, setActiveRun] = useState(null);
  const [lastRun, setLastRun] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadGameState = useCallback(async () => {
    setLoading(true);
    try {
      // Auto-retry any unsent score saved before a network drop / crash!
      const pending = readPendingFinish();
      if (pending?.runId) {
        try {
          const recovered = await apiCall('game.finishRun', pending);
          writePendingFinish(null);
          setLastRun(recovered.run);
          onToast?.({ type: 'success', message: 'Saved your previous run safely!' });
        } catch {
          // Leave queued if still offline
        }
      }

      const data = await apiCall('game.getState');
      setGameState(data);
      if (!data.allowed) {
        onToast?.({ type: 'warning', message: 'Say Yes to the party first to play!' });
        onExitHome();
        return;
      }
      if (data.player.completedAllTries) {
        setView('home');
      } else if (!data.player.preferencesSaved) {
        setView('setup');
      } else if (!data.player.practiceCompleted) {
        setView('howto');
      } else {
        setView('setup');
      }
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, [onExitHome, onToast]);

  useEffect(() => {
    loadGameState();
  }, [loadGameState]);

  function toggleAllergyPreset(item) {
    setAllergyNone(false);
    setAllergyPresets((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  }

  async function handleSaveFood(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiCall('game.savePreferences', {
        food,
        allergies: {
          none: allergyNone || (allergyPresets.length === 0 && !allergyOther.trim()),
          presets: allergyNone ? [] : allergyPresets,
          otherText: allergyNone ? '' : allergyOther.trim(),
        },
      });
      setGameState((prev) => ({ ...prev, player: res.player }));
      setView(res.player.practiceCompleted ? 'setup' : 'howto');
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function startRun(isPractice) {
    setBusy(true);
    try {
      const res = await apiCall('game.startRun', { ride, bottle, isPractice });
      setActiveRun(res.run);
      setView('playing');
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  const handleFinishRun = useCallback(
    async (stats) => {
      const run = activeRun;
      if (!run) return;
      const payload = {
        runId: run.runId,
        distance: stats.distance,
        bottles: stats.bottles,
        hitObstacle: stats.hitObstacle,
        durationMs: stats.durationMs,
      };
      if (!run.isPractice) {
        writePendingFinish(payload);
      }

      setBusy(true);
      try {
        const res = await apiCall('game.finishRun', payload);
        writePendingFinish(null);
        setLastRun(res.run);
        setActiveRun(null);
        setGameState((prev) => ({
          ...prev,
          player: res.player,
          leaderboard: res.leaderboard,
        }));
        setView(res.player.completedAllTries ? 'home' : 'after_run');
      } catch (err) {
        onToast({
          type: 'warning',
          message: `Connection issue — score kept locally, retrying on refresh. (${err.message})`,
        });
        setView(run.isPractice ? 'setup' : 'after_run');
      } finally {
        setBusy(false);
      }
    },
    [activeRun, onToast]
  );

  if (loading || !gameState) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4">
        <Sparkles className="h-9 w-9 animate-float-slow text-mint" />
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-white/70">Loading game…</p>
      </div>
    );
  }

  const { player, gameConfig, leaderboard, announcements } = gameState;
  const latestAnn = announcements?.[0] || null;
  const olderAnns = announcements?.slice(1) || [];

  return (
    <div className="relative mx-auto min-h-screen w-full max-w-md px-4 py-5 safe-top safe-bottom">
      {player.completedAllTries && <FestiveEffects mode="finale" />}

      {/* Header */}
      <div className="relative z-10 mb-4 flex items-center justify-between">
        <button type="button" onClick={onExitHome} className="btn-ghost px-3 py-1.5 text-xs">
          <ArrowLeft className="h-3.5 w-3.5" />
          Home
        </button>
        <span className="rounded-full border border-white/25 bg-pine/90 px-3 py-1 font-mono text-[11px] font-bold text-mint">
          {player.completedAllTries
            ? 'All 3 done'
            : `Tries: ${player.triesUsed}/${player.maxTries}`}
        </span>
      </div>

      {/* Latest announcement pinned at top */}
      {latestAnn && view !== 'playing' && (
        <div className="relative z-10 mb-4 rounded-2xl border border-red-400/50 bg-festiveRed/20 p-3.5">
          <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-red-200">
            <Megaphone className="h-3.5 w-3.5" />
            Latest update
          </div>
          <div className="mt-1 font-bold text-white">{latestAnn.title}</div>
          <p className="mt-0.5 text-xs leading-relaxed text-white/85">{latestAnn.body}</p>
        </div>
      )}

      {/* VIEW: Playing Canvas */}
      {view === 'playing' && activeRun && (
        <div className="relative z-10">
          <RoadToPartyGame
            ride={activeRun.ride}
            bottle={activeRun.bottle}
            isPractice={Boolean(activeRun.isPractice)}
            onFinish={handleFinishRun}
          />
        </div>
      )}

      {/* VIEW: Ride & Bottle Setup */}
      {view === 'setup' && (
        <div className="glass animate-pop-in relative z-10 space-y-5 rounded-[28px] p-5">
          <div>
            <h1 className="font-display text-3xl font-extrabold text-white">{GAME_CONTENT.title}</h1>
            <p className="mt-1 text-sm text-white/80">{GAME_CONTENT.subtitle}</p>
          </div>

          {!gameConfig.isOpen && (
            <div className="rounded-2xl border border-red-400/50 bg-festiveRed/20 p-3 text-xs text-white">
              The game is paused right now. Check back soon!
            </div>
          )}

          <div>
            <div className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-mint">
              1. Pick your ride (same speed)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {GAME_CONTENT.rides.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRide(r.id)}
                  className={`flex flex-col items-center rounded-2xl border px-2 py-3 text-xs font-bold transition active:scale-95 ${
                    ride === r.id
                      ? 'border-mint bg-festiveGreen/30 text-white shadow-glowGreen'
                      : 'border-white/20 bg-black/35 text-white/75'
                  }`}
                >
                  <span className="text-2xl">{r.emoji}</span>
                  <span className="mt-1">{r.short}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-mint">
              2. Party supplies to collect
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {GAME_CONTENT.bottles.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBottle(b.id)}
                  className={`flex flex-col items-center rounded-2xl border p-3 text-center transition active:scale-95 ${
                    bottle === b.id
                      ? 'border-mint bg-festiveGreen/30 text-white shadow-glowGreen'
                      : 'border-white/20 bg-black/35 text-white/75'
                  }`}
                >
                  <span className="text-2xl">{b.emoji}</span>
                  <span className="mt-1 text-xs font-bold">{b.label}</span>
                  <span className="mt-0.5 text-[10px] text-white/60">{b.note}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={busy || (!player.preferencesSaved ? false : !gameConfig.isOpen)}
            onClick={() => {
              if (!player.preferencesSaved) setView('food');
              else if (!player.practiceCompleted) setView('howto');
              else startRun(false);
            }}
            className="btn-green w-full"
          >
            <Play className="h-4 w-4" />
            {!player.preferencesSaved
              ? 'Next: Food & allergies'
              : !player.practiceCompleted
                ? 'Next: How to play'
                : `Start Try ${player.triesUsed + 1} of ${player.maxTries}`}
          </button>

          {leaderboard.length > 0 && (
            <div className="pt-2">
              <Leaderboard rows={leaderboard} frozen={gameConfig.leaderboardFrozen} />
            </div>
          )}
        </div>
      )}

      {/* VIEW: One-time Food & Allergies */}
      {view === 'food' && (
        <form onSubmit={handleSaveFood} className="glass animate-pop-in relative z-10 space-y-5 rounded-[28px] p-5">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-white">Quick food check</h2>
            <p className="mt-1 text-xs text-white/70">
              Asked once. Allergies stay private (admin only, never on the leaderboard).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {GAME_CONTENT.foods.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFood(f.id)}
                className={`rounded-2xl border p-4 text-center font-bold transition ${
                  food === f.id
                    ? 'border-mint bg-festiveGreen/30 text-white shadow-glowGreen'
                    : 'border-white/20 bg-black/35 text-white/75'
                }`}
              >
                <div className="text-2xl">{f.emoji}</div>
                <div className="mt-1 text-sm">{f.label}</div>
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            <div className="font-mono text-xs font-bold uppercase tracking-wider text-mint">
              Any allergies?
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setAllergyNone(true);
                  setAllergyPresets([]);
                  setAllergyOther('');
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold ${
                  allergyNone
                    ? 'border-mint bg-festiveGreen/40 text-white'
                    : 'border-white/20 bg-black/35 text-white/75'
                }`}
              >
                None
              </button>
              {GAME_CONTENT.allergyPresets.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => toggleAllergyPreset(item)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-bold ${
                    !allergyNone && allergyPresets.includes(item)
                      ? 'border-red-300 bg-festiveRed/45 text-white'
                      : 'border-white/20 bg-black/35 text-white/75'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={240}
              placeholder="Other allergies (optional)…"
              value={allergyOther}
              onChange={(e) => {
                setAllergyOther(e.target.value);
                if (e.target.value.trim()) setAllergyNone(false);
              }}
              className="input-festive py-2.5 text-sm"
            />
          </div>

          <button type="submit" disabled={busy} className="btn-green w-full">
            {busy ? 'Saving…' : 'Save & continue'}
          </button>
        </form>
      )}

      {/* VIEW: How to play + 1 unscored practice run */}
      {view === 'howto' && (
        <div className="glass animate-pop-in relative z-10 space-y-4 rounded-[28px] p-5">
          <h2 className="font-display text-2xl font-extrabold text-white">How to play</h2>
          <ul className="space-y-2 text-sm text-white/90">
            {GAME_CONTENT.howToPlay.map((line) => (
              <li key={line} className="flex gap-2 rounded-xl bg-black/30 px-3 py-2">
                <span className="text-mint">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => startRun(true)}
              className="btn-white w-full"
            >
              Try practice run (unscored)
            </button>
            {gameConfig.isOpen && (
              <button
                type="button"
                disabled={busy}
                onClick={() => startRun(false)}
                className="btn-green w-full"
              >
                Skip practice • Start Try 1
              </button>
            )}
          </div>
        </div>
      )}

      {/* VIEW: After a run (with climbing leaderboard!) */}
      {view === 'after_run' && (
        <div className="relative z-10 space-y-4">
          <div className="glass animate-pop-in rounded-[28px] p-5 text-center">
            <div className="font-mono text-xs uppercase tracking-wider text-mint">
              {lastRun?.isPractice ? 'Practice finished!' : `Try ${lastRun?.tryNumber || player.triesUsed} done`}
            </div>
            {!lastRun?.isPractice && lastRun && (
              <div className="mt-2 font-mono text-5xl font-extrabold text-white">
                {lastRun.score}
              </div>
            )}
            <p className="mt-1 text-xs text-white/75">
              {lastRun?.isPractice
                ? 'Ready for the real thing? Your 3 scored tries start now.'
                : `Distance ${lastRun?.distance || 0} + Bottles ${lastRun?.bottles || 0} • Best: ${player.bestScore}`}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setView('setup')}
                disabled={!gameConfig.isOpen}
                className="btn-green flex-1"
              >
                <RefreshCw className="h-4 w-4" />
                {lastRun?.isPractice
                  ? 'Pick ride & start Try 1'
                  : `Try ${player.triesUsed + 1} of ${player.maxTries}`}
              </button>
            </div>
          </div>

          <Leaderboard
            rows={leaderboard}
            frozen={gameConfig.leaderboardFrozen}
            highlightUserId={state.me.id}
          />
        </div>
      )}

      {/* VIEW: All 3 tries complete — Official Invite + Player Type + Live Leaderboard + Announcements */}
      {view === 'home' && (
        <div className="relative z-10 space-y-4">
          <OfficialInviteCard
            playerType={player.playerType}
            bestScore={player.bestScore}
            rank={player.rank}
          />

          <Leaderboard
            rows={leaderboard}
            frozen={gameConfig.leaderboardFrozen}
            highlightUserId={state.me.id}
          />

          {olderAnns.length > 0 && (
            <div className="glass space-y-2.5 rounded-[28px] p-4">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/60">
                Earlier updates
              </div>
              {olderAnns.map((a) => (
                <div key={a.id} className="rounded-xl bg-black/30 p-3 text-xs">
                  <div className="font-bold text-white">{a.title}</div>
                  <p className="mt-0.5 text-white/75">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
