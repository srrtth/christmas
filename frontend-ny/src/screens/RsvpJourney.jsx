import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Eye, FastForward, Sparkles } from 'lucide-react';
import { apiCall } from '../api/client';
import { APP_CONFIG } from '../config/appConfig';
import { PARTY_CONTENT } from '../config/partyContent';
import { prefersReducedMotion, supportsWebGL } from '../utils/browser';
import NoResponseModal from '../components/NoResponseModal';
import FestiveEffects from '../components/FestiveEffects';

const RsvpScene3D = React.lazy(() => import('../components/RsvpScene3D'));

export default function RsvpJourney({
  state,
  photoUrl,
  onStateUpdate,
  onExitToWelcome,
  onToast,
}) {
  const displayName = state.me?.username
    ? state.me.username.charAt(0).toUpperCase() + state.me.username.slice(1)
    : 'friend';
  const initialAct = typeof state.rsvp.currentAct === 'number' ? state.rsvp.currentAct : 1;
  const [displayAct, setDisplayAct] = useState(initialAct);
  const [showFinale, setShowFinale] = useState(state.rsvp.status === 'confirmed');
  const [scenePhase, setScenePhase] = useState('idle'); // 'idle' | 'advancing' | 'ascending'
  const [noPopup, setNoPopup] = useState(() =>
    state.rsvp.status === 'declined' && state.rsvp.declinedAtAct
      ? { act: state.rsvp.declinedAtAct, emailStatus: 'already_sent' }
      : null
  );
  const [syncing, setSyncing] = useState(false);

  // Double-tap guard ref (instant, synchronous — never waits for React re-render)
  const tapLockRef = useRef(false);
  const mountedRef = useRef(true);

  const [use3d, setUse3d] = useState(() => {
    if (prefersReducedMotion() || !supportsWebGL()) return false;
    try {
      const saved = window.localStorage.getItem(APP_CONFIG.storageKeys.rsvpMode);
      if (saved === '2d') return false;
    } catch {
      // Ignore
    }
    return true;
  });

  const [skipAnim, setSkipAnim] = useState(() => {
    if (prefersReducedMotion()) return true;
    try {
      return window.localStorage.getItem(APP_CONFIG.storageKeys.skipAnimations) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleWebGlFallback = useCallback(() => {
    setUse3d(false);
  }, []);

  function toggle3dMode() {
    const next = !use3d;
    setUse3d(next);
    try {
      window.localStorage.setItem(APP_CONFIG.storageKeys.rsvpMode, next ? '3d' : '2d');
    } catch {
      // Ignore
    }
  }

  function toggleSkipAnim() {
    const next = !skipAnim;
    setSkipAnim(next);
    try {
      window.localStorage.setItem(APP_CONFIG.storageKeys.skipAnimations, next ? '1' : '0');
    } catch {
      // Ignore
    }
  }

  /**
   * Optimistic instant YES handler:
   * Responds visibly on the exact tap frame, saves to server in the background,
   * rolls back with a toast only if the save fails.
   */
  async function handleYes() {
    if (tapLockRef.current) return;
    tapLockRef.current = true;

    const currentAct = displayAct;
    const prevState = state;
    const isFinalStep = currentAct === 3;

    // Instant visual response!
    if (isFinalStep) {
      if (skipAnim) {
        setShowFinale(true);
      } else {
        setScenePhase('ascending');
        window.setTimeout(() => {
          if (mountedRef.current) {
            setScenePhase('idle');
            setShowFinale(true);
          }
        }, 700);
      }
    } else {
      const nextAct = currentAct + 1;
      if (skipAnim) {
        setDisplayAct(nextAct);
      } else {
        setScenePhase('advancing');
        window.setTimeout(() => {
          if (mountedRef.current) {
            setDisplayAct(nextAct);
            setScenePhase('idle');
          }
        }, 320);
      }
    }

    // Save in background
    setSyncing(true);
    try {
      const serverNext = await apiCall('rsvp.answerYes', { act: currentAct });
      if (mountedRef.current) {
        onStateUpdate(serverNext);
      }
    } catch (err) {
      // Roll back cleanly if save failed
      if (mountedRef.current) {
        setScenePhase('idle');
        setShowFinale(false);
        setDisplayAct(
          typeof prevState.rsvp.currentAct === 'number' ? prevState.rsvp.currentAct : currentAct
        );
        onToast({ type: 'error', message: `Couldn't save: ${err.message}` });
      }
    } finally {
      if (mountedRef.current) setSyncing(false);
      window.setTimeout(() => {
        tapLockRef.current = false;
      }, 260);
    }
  }

  /**
   * Optimistic instant NO handler:
   * Opens the popup immediately with "Sending email…", then updates live status once saved.
   */
  async function handleNo() {
    if (tapLockRef.current) return;
    tapLockRef.current = true;

    const currentAct = displayAct;
    // Show popup on the exact tap frame!
    setNoPopup({ act: currentAct, emailStatus: 'sending' });
    setSyncing(true);

    try {
      const res = await apiCall('rsvp.answerNo', { act: currentAct });
      if (mountedRef.current) {
        onStateUpdate(res.state);
        setNoPopup({
          act: currentAct,
          emailStatus: res.emailStatus || (res.emailAlreadySentForAct ? 'already_sent' : 'pending'),
        });
      }
    } catch (err) {
      if (mountedRef.current) {
        setNoPopup(null);
        onToast({ type: 'error', message: `Couldn't save: ${err.message}` });
      }
    } finally {
      if (mountedRef.current) setSyncing(false);
      window.setTimeout(() => {
        tapLockRef.current = false;
      }, 260);
    }
  }

  async function handleApologizeRestart() {
    if (!noPopup || tapLockRef.current) return;
    tapLockRef.current = true;
    const actToRestart = noPopup.act;

    // Instant close & keep guest on the exact same step
    setNoPopup(null);
    setScenePhase('idle');
    setDisplayAct(actToRestart);
    setSyncing(true);

    try {
      const nextState = await apiCall('rsvp.retryAct', { act: actToRestart });
      if (mountedRef.current) {
        onStateUpdate(nextState);
      }
    } catch (err) {
      if (mountedRef.current) {
        onToast({ type: 'error', message: err.message });
      }
    } finally {
      if (mountedRef.current) setSyncing(false);
      window.setTimeout(() => {
        tapLockRef.current = false;
      }, 200);
    }
  }

  if (showFinale) {
    const finale = PARTY_CONTENT.finale;
    const gameReady = Boolean(APP_CONFIG.features.games);
    return (
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-8 safe-top safe-bottom">
        {/* Big fireworks behind card, clearly readable text */}
        <FestiveEffects mode="finale" />
        <div className="animate-pop-in relative z-10 overflow-hidden rounded-[28px] border border-white/30 bg-[#071811]/90 shadow-glowGreen backdrop-blur-md">
          {/* Top photo frame — `object-contain` fits portrait OR landscape without stretching */}
          <div className="relative flex max-h-72 min-h-[190px] w-full items-center justify-center overflow-hidden bg-black/50 p-2">
            <img
              src={finale.image}
              alt={finale.imageAlt}
              className="max-h-64 w-auto max-w-full rounded-xl object-contain"
            />
            <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-green-300/60 bg-festiveGreen/90 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white">
              <Sparkles className="h-3.5 w-3.5" />
              {finale.badge}
            </span>
          </div>

          <div className="space-y-4 p-5 text-left">
            <h1 className="font-display text-2xl font-extrabold leading-snug text-white">
              {finale.title}
            </h1>

            <p className="text-sm leading-relaxed text-white/90">{finale.paragraph1}</p>

            <div className="space-y-2 rounded-2xl border border-green-400/35 bg-black/45 p-3.5 text-sm text-white">
              {finale.details.map((row) => (
                <div key={row.label} className="leading-snug">
                  <span className="mr-1.5">{row.icon}</span>
                  <strong className="text-mint">{row.label}:</strong>{' '}
                  <span className="text-white/95">{row.value}</span>
                </div>
              ))}
            </div>

            <p className="text-sm leading-relaxed text-white/90">{finale.paragraph2}</p>

            <div className="space-y-2 pt-1">
              {gameReady ? (
                <button
                  type="button"
                  onClick={() => {
                    window.location.hash = '#/games';
                  }}
                  className="btn-red w-full"
                >
                  {finale.playGameCta}
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-3.5 text-sm font-bold text-white/80"
                >
                  <span>{finale.playGameCta}</span>
                  <span className="rounded-full bg-festiveRed/85 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">
                    {finale.comingSoonLabel}
                  </span>
                </button>
              )}

              <button type="button" onClick={onExitToWelcome} className="btn-ghost w-full py-2.5 text-xs">
                {finale.backToWelcomeCta}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const act = PARTY_CONTENT.acts[displayAct] || PARTY_CONTENT.acts[1];

  return (
    <div
      className="relative min-h-screen w-full overflow-hidden"
      style={{ backgroundColor: act.theme.bg }}
    >
      {/* Preloaded 2D backdrop shows instantaneously */}
      <img
        src={act.backdrop}
        alt={act.title}
        className={`absolute inset-0 h-full w-full object-cover transition-transform duration-300 ${
          scenePhase === 'advancing' || scenePhase === 'ascending' ? 'scale-105 opacity-80' : 'opacity-90'
        }`}
      />

      {use3d && supportsWebGL() && (
        <Suspense fallback={null}>
          <RsvpScene3D
            act={displayAct}
            phase={scenePhase}
            onWebGlFallback={handleWebGlFallback}
          />
        </Suspense>
      )}

      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-b ${act.theme.overlayGradient}`}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-black/50"
        aria-hidden="true"
      />

      {/* Minimal HUD */}
      <div className="relative z-20 mx-auto flex max-w-lg items-center justify-between px-4 pt-3 safe-top">
        <button
          type="button"
          onClick={onExitToWelcome}
          className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/50 py-1 pl-1.5 pr-3 text-xs font-semibold text-white backdrop-blur-md active:scale-95"
        >
          {photoUrl ? (
            <img src={photoUrl} alt={displayName} className="h-6 w-6 rounded-full object-cover ring-1 ring-mint" />
          ) : (
            <ArrowLeft className="ml-1.5 h-3.5 w-3.5" />
          )}
          {displayName}
        </button>

        <div className="flex items-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={`h-1.5 rounded-full transition-all duration-200 ${
                n === displayAct
                  ? 'w-7 bg-festiveRed'
                  : n < displayAct
                    ? 'w-3 bg-festiveGreen'
                    : 'w-3 bg-white/30'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggle3dMode}
            className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/50 px-2.5 py-1.5 font-mono text-[10px] font-bold text-white backdrop-blur-md active:scale-95"
          >
            <Eye className="h-3 w-3" />
            {use3d ? '3D' : '2D'}
          </button>
          <button
            type="button"
            onClick={toggleSkipAnim}
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 font-mono text-[10px] font-bold backdrop-blur-md active:scale-95 ${
              skipAnim
                ? 'border-mint/60 bg-festiveGreen/30 text-mint'
                : 'border-white/20 bg-black/50 text-white/85'
            }`}
          >
            <FastForward className="h-3 w-3" />
            {skipAnim ? 'Fast' : 'Skip'}
          </button>
        </div>
      </div>

      {/* Bottom Choice Card — crisp, short, instant */}
      <div className="relative z-20 mx-auto flex min-h-[calc(100vh-80px)] max-w-lg flex-col justify-end px-4 pb-6 safe-bottom">
        {scenePhase === 'ascending' ? (
          <div className="mb-10 text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-[0.2em] text-mint">
              Going up…
            </p>
          </div>
        ) : (
          <div
            className={`animate-pop-in rounded-[28px] border p-5 backdrop-blur-lg ${act.theme.panelClass}`}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-mint">
                {act.title}
              </span>
              {syncing && (
                <span className="font-mono text-[10px] text-white/55">saving…</span>
              )}
            </div>

            <h1 className="font-display text-2xl font-extrabold leading-snug text-white">
              {act.question}
            </h1>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleYes}
                className={`rounded-2xl px-4 py-4 font-sans text-lg font-extrabold transition-transform duration-75 active:scale-95 ${act.theme.buttonYesClass}`}
              >
                {act.yesLabel}
              </button>

              <button
                type="button"
                onClick={handleNo}
                className={`rounded-2xl px-4 py-4 font-sans text-lg font-extrabold transition-transform duration-75 active:scale-95 ${act.theme.buttonNoClass}`}
              >
                {act.noLabel}
              </button>
            </div>
          </div>
        )}
      </div>

      {noPopup && (
        <NoResponseModal
          act={noPopup.act}
          emailStatus={noPopup.emailStatus}
          busy={false}
          onApologizeRestart={handleApologizeRestart}
        />
      )}
    </div>
  );
}
