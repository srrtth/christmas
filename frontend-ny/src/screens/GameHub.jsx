import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import { GAME_CONTENT } from '../config/gameContent';
import RoadToPartyGame from '../components/RoadToPartyGame';
import Leaderboard from '../components/Leaderboard';
import OfficialInviteCard from '../components/OfficialInviteCard';
import FestiveEffects from '../components/FestiveEffects';
import LuxuryLoader from '../components/LuxuryLoader';
import { gameAudio } from '../utils/gameAudio';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const RidePreview3D = lazyWithRetry(() => import('../components/RidePreview3D'));

const PENDING_FINISH_KEY = 'ny_party_pending_game_finish';
const GAME_CACHE_KEY = 'ny_party_cached_game_v1';

function readGameCache() {
  try {
    const raw = window.localStorage.getItem(GAME_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.player ? parsed : null;
  } catch {
    return null;
  }
}

function writeGameCache(data) {
  try {
    if (data?.player) window.localStorage.setItem(GAME_CACHE_KEY, JSON.stringify(data));
    else window.localStorage.removeItem(GAME_CACHE_KEY);
  } catch {}
}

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
  const initialCache = readGameCache();
  const [loading, setLoading] = useState(() => !initialCache);
  const [gameState, setGameStateRaw] = useState(initialCache);
  const [view, setView] = useState(() => {
    if (!initialCache) return 'setup';
    if (initialCache.player?.completedAllTries) return 'home';
    if (!initialCache.player?.preferencesSaved) return 'setup';
    if (!initialCache.player?.practiceCompleted) return 'howto';
    return 'setup';
  }); // 'setup' | 'food' | 'howto' | 'playing' | 'after_run' | 'home'

  const setGameState = useCallback((nextOrFn) => {
    setGameStateRaw((prev) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn;
      writeGameCache(next);
      return next;
    });
  }, []);
  const [ride, setRide] = useState('cab');
  const [bottle, setBottle] = useState('water');
  const [food, setFood] = useState('veg');
  const [allergyNone, setAllergyNone] = useState(true);
  const [allergyPresets, setAllergyPresets] = useState([]);
  const [allergyOther, setAllergyOther] = useState('');
  const [activeRun, setActiveRun] = useState(null);
  const [lastRun, setLastRun] = useState(null);
  const [unsavedRun, setUnsavedRun] = useState(() => readPendingFinish());
  const [lastResultMeta, setLastResultMeta] = useState({ isNewHighScore: false, prevRank: null });
  const [busy, setBusy] = useState(false);
  const [startingRun, setStartingRun] = useState(false);
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  // Stop game music cleanly when leaving GameHub
  useEffect(() => {
    return () => {
      gameAudio.stop();
    };
  }, []);

  // Start the faded 0-17s intro loop immediately on entering the game lobby (even while loading)
  // and keep it running during setup/food/howto. Delay preloading the 3.8MB main track slightly
  // so it never starves game.getState, game-intro.mp3, or the 3D ride preview chunk on mobile.
  useEffect(() => {
    const isLobby = loading || !gameState || view === 'setup' || view === 'food' || view === 'howto';
    if (isLobby && !startingRun) {
      let preloadTimer = null;
      if (!loading && gameState) {
        preloadTimer = window.setTimeout(() => {
          gameAudio.preloadMain();
        }, 1500);
      }
      gameAudio.playIntro();
      const unlock = () => {
        if (!gameAudio.isMuted() && !startingRun) {
          gameAudio.playIntro();
        }
      };
      window.addEventListener('pointerdown', unlock, { once: true });
      return () => {
        if (preloadTimer) window.clearTimeout(preloadTimer);
        window.removeEventListener('pointerdown', unlock);
      };
    }
    if (view === 'after_run' || view === 'home') {
      gameAudio.stopBgm();
    }
    return undefined;
  }, [loading, gameState, view, startingRun]);

  const flushPendingFinish = useCallback(async () => {
    const pending = readPendingFinish();
    if (!pending?.runId) {
      setUnsavedRun(null);
      return { ok: true, recovered: null };
    }
    try {
      const recovered = await apiCall('game.finishRun', pending);
      writePendingFinish(null);
      setUnsavedRun(null);
      if (recovered?.run) setLastRun(recovered.run);
      if (recovered?.player && recovered?.leaderboard) {
        setGameState((prev) =>
          prev
            ? { ...prev, player: recovered.player, leaderboard: recovered.leaderboard }
            : prev
        );
      }
      onToast?.({ type: 'success', message: 'Saved your previous run safely!' });
      return { ok: true, recovered };
    } catch (err) {
      // Clear permanently unrecoverable stale runs so the player is never stuck looping on them
      if (err?.code === 'RUN_NOT_FOUND' || err?.code === 'NO_TRIES_LEFT' || err?.code === 'INVALID_RUN') {
        writePendingFinish(null);
        setUnsavedRun(null);
        return { ok: true, recovered: null, dropped: true };
      }
      setUnsavedRun(pending);
      return { ok: false, error: err };
    }
  }, [onToast]);

  function handleToggleMute() {
    setMuted(gameAudio.toggleMute());
  }

  const loadGameState = useCallback(async () => {
    if (!readGameCache()) {
      setLoading(true);
    }
    try {
      // Auto-retry any unsent score saved before a network drop / crash!
      await flushPendingFinish();

      const data = await apiCall('game.getState');
      setGameState(data);
      if (!data.allowed) {
        onToast?.({ type: 'warning', message: 'Say Yes to the party first to play!' });
        onExitHome();
        return;
      }
      setView((curr) => {
        // Don't kick a player out of an active run/result during background sync
        if (curr === 'playing' || curr === 'after_run' || curr === 'food') return curr;
        if (data.player.completedAllTries) return 'home';
        if (!data.player.preferencesSaved) return 'setup';
        if (!data.player.practiceCompleted) return 'howto';
        return 'setup';
      });
    } catch (err) {
      if (!readGameCache()) {
        onToast?.({ type: 'error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  }, [flushPendingFinish, onExitHome, onToast, setGameState]);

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
    // Always flush any unsaved prior run BEFORE starting a new one so scores are never lost
    if (readPendingFinish()?.runId) {
      setBusy(true);
      const flushed = await flushPendingFinish();
      setBusy(false);
      if (!flushed.ok) {
        onToast({
          type: 'warning',
          message: 'Your previous run is still saving. Tap "Retry save" before starting another try.',
        });
        return;
      }
      if (flushed.recovered?.player?.completedAllTries) {
        setView('home');
        return;
      }
    }

    // Start trimmed 0:20->end track from byte 0 inside the tap handler (zero seek stall!)
    gameAudio.playMain(0);
    setLastResultMeta({ isNewHighScore: false, prevRank: gameState?.player?.rank || null });
    setBusy(true);
    setStartingRun(true);
    try {
      const res = await apiCall('game.startRun', { ride, bottle, isPractice });
      setActiveRun(res.run);
      setView('playing');
    } catch (err) {
      gameAudio.playIntro();
      onToast({ type: 'error', message: err.message });
    } finally {
      setStartingRun(false);
      setBusy(false);
    }
  }

  const handleCrash = useCallback(() => {
    gameAudio.playLose();
  }, []);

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
        setUnsavedRun(payload);
      }

      const prevBest = Number(gameState?.player?.bestScore || 0);
      const prevRank = gameState?.player?.rank || null;

      setBusy(true);
      try {
        const res = await apiCall('game.finishRun', payload);
        writePendingFinish(null);
        setUnsavedRun(null);
        const newScore = Number(res?.run?.score || 0);
        const isHigh = !run.isPractice && newScore > 0 && newScore > prevBest;
        setLastResultMeta({ isNewHighScore: isHigh, prevRank });
        setLastRun(res.run);
        setActiveRun(null);
        setGameState((prev) => ({
          ...prev,
          player: res.player,
          leaderboard: res.leaderboard,
        }));
        setView(res.player.completedAllTries ? 'home' : 'after_run');
      } catch (err) {
        // Keep exact local score visible on after_run with an explicit Retry save button
        setActiveRun(null);
        if (!run.isPractice) {
          setLastRun({
            runId: run.runId,
            isPractice: false,
            distance: stats.distance,
            bottles: stats.bottles,
            score: stats.distance + stats.bottles,
            unsaved: true,
          });
        }
        onToast({
          type: 'warning',
          message: `Connection hiccup — your score (${stats.distance + stats.bottles}) is saved on this device. Tap Retry save.`,
        });
        setView(run.isPractice ? 'setup' : 'after_run');
      } finally {
        setBusy(false);
      }
    },
    [activeRun, gameState, onToast]
  );

  if (loading || !gameState || startingRun) {
    return (
      <LuxuryLoader
        fullScreen
        size="lg"
        label={startingRun ? 'Starting game' : 'Loading game'}
        caption="“Turn your volume up — this night sounds better loud.”"
      />
    );
  }

  const { player, gameConfig, leaderboard, announcements } = gameState;
  const latestAnn = announcements?.[0] || null;
  const olderAnns = announcements?.slice(1) || [];
  const fireworksMode =
    view === 'playing'
      ? 'off'
      : view === 'home' || (view === 'after_run' && lastResultMeta.isNewHighScore)
        ? 'barrage'
        : 'subtle';

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white safe-top safe-bottom">
      <FestiveEffects mode={fireworksMode} />

      {/* Minimal hairline header */}
      <header className="relative z-10 mx-auto flex max-w-2xl items-center justify-between border-b border-white/20 px-5 py-4">
        <button
          type="button"
          onClick={onExitHome}
          className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
        >
          Home
        </button>
        <span className="font-display text-base text-white">Road to the party</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleToggleMute}
            className="border-b border-white/35 pb-0.5 text-xs font-light text-white/85 hover:border-white hover:text-white"
            aria-label={muted ? 'Unmute game music' : 'Mute game music'}
          >
            {muted ? 'Muted' : 'Sound'}
          </button>
          <span className="text-xs font-light text-white/80">
            {player.completedAllTries
              ? 'All 3 done'
              : `Tries ${player.triesUsed}/${player.maxTries}`}
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-2xl px-5 pb-14 pt-6">
        {/* Latest announcement pinned at top */}
        {latestAnn && view !== 'playing' && (
          <div className="mb-6 border-l-2 border-crimson bg-bottleDark/90 px-4 py-3">
            <div className="text-xs font-light text-white/70">Latest update</div>
            <div className="mt-0.5 font-display text-lg font-normal text-white">
              {latestAnn.title}
            </div>
            <p className="mt-1 text-xs font-light leading-relaxed text-white/85">
              {latestAnn.body}
            </p>
          </div>
        )}

        {/* VIEW: Playing Canvas (fireworks off for maximum speed & clarity) */}
        {view === 'playing' && activeRun && (
          <RoadToPartyGame
            ride={activeRun.ride}
            bottle={activeRun.bottle}
            isPractice={Boolean(activeRun.isPractice)}
            onCrash={handleCrash}
            onFinish={handleFinishRun}
          />
        )}

        {/* VIEW: Ride & Bottle Setup */}
        {view === 'setup' && (
          <div className="space-y-8">
            <div className="border-b border-white/20 pb-5">
              <p className="text-xs font-light text-white/75">Mini-game</p>
              <h1 className="mt-1 font-display text-4xl font-normal leading-tight text-white">
                {GAME_CONTENT.title}
              </h1>
              <p className="mt-2 text-sm font-light text-white/80">{GAME_CONTENT.subtitle}</p>
              <p className="mt-3 border-l-2 border-crimson pl-3 text-xs font-normal text-snow">
                Turn your volume to max for the full experience.
              </p>
            </div>

            {!gameConfig.isOpen && (
              <div className="border-l-2 border-crimson bg-bottleDark px-4 py-3 text-sm font-light text-white">
                The game is paused right now. Check back soon.
              </div>
            )}

            <div>
              <p className="mb-3 text-xs font-light text-white/75">
                1. Pick your ride (same speed)
              </p>

              {/* Live rotating 3D showcase of the selected vehicle */}
              <div className="mb-4">
                <Suspense
                  fallback={
                    <div className="flex h-52 items-center justify-center border-y border-white/20">
                      <LuxuryLoader fullScreen={false} size="sm" label="Loading 3D vehicle" />
                    </div>
                  }
                >
                  <RidePreview3D ride={ride} />
                </Suspense>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {GAME_CONTENT.rides.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRide(r.id);
                      gameAudio.playIntro();
                    }}
                    className={`border px-3 py-4 text-center text-sm transition-colors ${
                      ride === r.id
                        ? 'border-emeraldLux bg-emeraldLux text-white font-medium'
                        : 'border-white/25 bg-bottleDark/70 text-white/80 hover:border-white/60'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    {r.short}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-3 text-xs font-light text-white/75">
                2. Party supplies to collect
              </p>
              <div className="grid grid-cols-2 gap-3">
                {GAME_CONTENT.bottles.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setBottle(b.id);
                      gameAudio.playIntro();
                    }}
                    className={`border p-4 text-left transition-colors ${
                      bottle === b.id
                        ? 'border-emeraldLux bg-emeraldLux text-white'
                        : 'border-white/25 bg-bottleDark/70 text-white/85 hover:border-white/60'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    <div className="text-sm font-medium">{b.label}</div>
                    <div
                      className={`mt-1 text-xs font-light ${
                        bottle === b.id ? 'text-white/85' : 'text-white/60'
                      }`}
                    >
                      {b.note}
                    </div>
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
              className="btn-primary w-full py-4"
            >
              {!player.preferencesSaved
                ? 'Next: Food & allergies'
                : !player.practiceCompleted
                  ? 'Next: How to play'
                  : `Start try ${player.triesUsed + 1} of ${player.maxTries}`}
            </button>

            {leaderboard.length > 0 && (
              <div className="border-t border-white/20 pt-8">
                <Leaderboard
                  rows={leaderboard}
                  frozen={gameConfig.leaderboardFrozen}
                  highlightUserId={state.me.id}
                />
              </div>
            )}
          </div>
        )}

        {/* VIEW: One-time Food & Allergies */}
        {view === 'food' && (
          <form onSubmit={handleSaveFood} className="lux-light mx-auto max-w-md space-y-6 p-7">
            <div>
              <h2 className="font-display text-3xl font-normal text-bottle">Quick food check</h2>
              <p className="mt-1.5 text-xs font-light leading-relaxed text-bottle/70">
                Asked once. Allergies stay private — admin only, never on the leaderboard.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {GAME_CONTENT.foods.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFood(f.id)}
                  className={`border py-4 text-sm transition-colors ${
                    food === f.id
                      ? 'border-emeraldLux bg-emeraldLux font-medium text-white'
                      : 'border-bottle/25 bg-ivoryTint text-bottle hover:border-bottle'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="space-y-3 border-t border-bottle/15 pt-5">
              <p className="text-xs font-medium text-bottle/75">Any allergies?</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAllergyNone(true);
                    setAllergyPresets([]);
                    setAllergyOther('');
                  }}
                  className={`border px-3 py-1.5 text-xs transition-colors ${
                    allergyNone
                      ? 'border-emeraldLux bg-emeraldLux text-white'
                      : 'border-bottle/25 bg-ivoryTint text-bottle/80 hover:border-bottle'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  None
                </button>
                {GAME_CONTENT.allergyPresets.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleAllergyPreset(item)}
                    className={`border px-3 py-1.5 text-xs transition-colors ${
                      !allergyNone && allergyPresets.includes(item)
                        ? 'border-crimson bg-crimson text-white'
                        : 'border-bottle/25 bg-ivoryTint text-bottle/80 hover:border-bottle'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <input
                type="text"
                maxLength={240}
                placeholder="Other allergies (optional)"
                value={allergyOther}
                onChange={(e) => {
                  setAllergyOther(e.target.value);
                  if (e.target.value.trim()) setAllergyNone(false);
                }}
                className="input-light text-sm"
              />
            </div>

            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Saving…' : 'Save & continue'}
            </button>
          </form>
        )}

        {/* VIEW: How to play + 1 unscored practice run */}
        {view === 'howto' && (
          <div className="mx-auto max-w-md space-y-6 border-y border-white/25 py-7">
            <div>
              <h2 className="font-display text-3xl font-normal text-white">How to play</h2>
              <p className="mt-3 border-l-2 border-crimson pl-3 text-xs font-normal text-snow">
                Turn your volume to max before you start.
              </p>
            </div>
            <ul className="divide-y divide-white/15 text-sm font-light text-white/90">
              {GAME_CONTENT.howToPlay.map((line, idx) => (
                <li key={line} className="flex gap-4 py-3">
                  <span className="font-display text-white/60">{idx + 1}.</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <div className="space-y-3 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => startRun(true)}
                className="btn-primary w-full"
              >
                Try practice run (unscored)
              </button>
              {gameConfig.isOpen && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => startRun(false)}
                  className="btn-ghost w-full"
                >
                  Skip practice · Start try 1
                </button>
              )}
            </div>
          </div>
        )}

        {/* VIEW: After a run (with climbing leaderboard!) */}
        {view === 'after_run' && (
          <div className="space-y-8">
            <div
              className={`border-y py-8 text-center ${
                lastResultMeta.isNewHighScore ? 'border-crimson bg-bottleDark/70' : 'border-white/25'
              }`}
            >
              {lastResultMeta.isNewHighScore && (
                <p className="mb-2 text-xs font-medium tracking-wide text-snow">
                  New high score
                  {lastResultMeta.prevRank &&
                  player.rank &&
                  player.rank < lastResultMeta.prevRank
                    ? ` · Climbed #${lastResultMeta.prevRank} → #${player.rank}`
                    : player.rank
                      ? ` · Now #${player.rank}`
                      : ''}
                </p>
              )}
              <p className="text-xs font-light text-white/75">
                {lastRun?.isPractice
                  ? 'Practice finished'
                  : `Try ${lastRun?.tryNumber || player.triesUsed} done`}
              </p>
              {!lastRun?.isPractice && lastRun && (
                <div className="mt-2 font-display text-6xl font-normal tabular-nums text-white">
                  {lastRun.score}
                </div>
              )}
              <p className="mt-2 text-xs font-light text-white/75">
                {lastRun?.isPractice
                  ? 'Ready for the real thing? Your 3 scored tries start now.'
                  : `Distance ${lastRun?.distance || 0} + Bottles ${lastRun?.bottles || 0} · Best: ${player.bestScore}`}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                {unsavedRun ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const res = await flushPendingFinish();
                      setBusy(false);
                      if (res.ok && res.recovered?.player?.completedAllTries) {
                        setView('home');
                      } else if (!res.ok) {
                        onToast({
                          type: 'error',
                          message: res.error?.message || 'Still could not reach server — try again.',
                        });
                      }
                    }}
                    className="btn-primary px-8"
                  >
                    {busy ? 'Saving…' : 'Retry save'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setView('setup')}
                    disabled={!gameConfig.isOpen}
                    className="btn-primary px-8"
                  >
                    {lastRun?.isPractice
                      ? 'Pick ride & start try 1'
                      : `Try ${player.triesUsed + 1} of ${player.maxTries}`}
                  </button>
                )}
              </div>
            </div>

            <Leaderboard
              rows={leaderboard}
              frozen={gameConfig.leaderboardFrozen}
              highlightUserId={state.me.id}
              celebrateHighScore={lastResultMeta.isNewHighScore}
            />
          </div>
        )}

        {/* VIEW: All 3 tries complete — Official Invite + Live Leaderboard + Announcements */}
        {view === 'home' && (
          <div className="space-y-10">
            <OfficialInviteCard
              playerType={player.playerType}
              bestScore={player.bestScore}
              rank={player.rank}
              hasDrinksResponse={Boolean(state?.drinks?.hasResponse)}
              onOpenDrinks={() => {
                window.location.hash = '#/drinks';
              }}
            />

            <Leaderboard
              rows={leaderboard}
              frozen={gameConfig.leaderboardFrozen}
              highlightUserId={state.me.id}
              celebrateHighScore={lastResultMeta.isNewHighScore}
            />

            {olderAnns.length > 0 && (
              <div className="border-t border-white/20 pt-6">
                <p className="mb-3 text-xs font-light text-white/65">Earlier updates</p>
                <div className="divide-y divide-white/15">
                  {olderAnns.map((a) => (
                    <div key={a.id} className="py-3 text-xs">
                      <div className="font-medium text-white">{a.title}</div>
                      <p className="mt-0.5 font-light text-white/75">{a.body}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
