import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { apiCall } from '../api/client';
import { APP_CONFIG } from '../config/appConfig';
import { PARTY_CONTENT } from '../config/partyContent';
import { prefersReducedMotion, supportsWebGL } from '../utils/browser';
import NoResponseModal from '../components/NoResponseModal';
import FestiveEffects from '../components/FestiveEffects';
import { gameAudio } from '../utils/gameAudio';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const RsvpScene3D = lazyWithRetry(() => import('../components/RsvpScene3D'));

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

  // Short double-tap guard ONLY (released after animation/debounce, NEVER held across network latency)
  const tapLockRef = useRef(false);
  const lockTimerRef = useRef(null);
  const phaseTimerRef = useRef(null);
  // Strict FIFO queue so optimistic background saves always reach the server in exact act order
  const saveQueueRef = useRef(Promise.resolve());
  const pendingCountRef = useRef(0);
  const noPopupRef = useRef(noPopup);
  const mountedRef = useRef(true);

  useEffect(() => {
    noPopupRef.current = noPopup;
  }, [noPopup]);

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
      if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
      if (phaseTimerRef.current) window.clearTimeout(phaseTimerRef.current);
    };
  }, []);

  function armTapLock(durationMs) {
    tapLockRef.current = true;
    if (lockTimerRef.current) window.clearTimeout(lockTimerRef.current);
    lockTimerRef.current = window.setTimeout(() => {
      tapLockRef.current = false;
      lockTimerRef.current = null;
    }, durationMs);
  }

  function enqueueSave(taskFn) {
    pendingCountRef.current += 1;
    if (mountedRef.current) setSyncing(true);
    const run = saveQueueRef.current.then(taskFn, taskFn);
    saveQueueRef.current = run.catch(() => {});
    return run.finally(() => {
      pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
      if (mountedRef.current && pendingCountRef.current === 0) {
        setSyncing(false);
      }
    });
  }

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
   * - Advances immediately on the exact tap frame.
   * - Releases tap lock right after the short transition/debounce (NEVER waits for Apps Script!).
   * - Serializes server writes through `saveQueueRef` so rapid Act 1 -> 2 -> 3 taps never race.
   */
  function handleYes() {
    if (tapLockRef.current || showFinale) return;

    const currentAct = displayAct;
    const isFinalStep = currentAct === 3;
    const transitionMs = isFinalStep ? (skipAnim ? 0 : 700) : (skipAnim ? 0 : 320);
    // Unlock right as the next step becomes interactive (220ms floor blocks ghost double-taps)
    armTapLock(Math.max(220, transitionMs));

    if (phaseTimerRef.current) window.clearTimeout(phaseTimerRef.current);
    if (isFinalStep) {
      if (skipAnim) {
        setShowFinale(true);
      } else {
        setScenePhase('ascending');
        phaseTimerRef.current = window.setTimeout(() => {
          phaseTimerRef.current = null;
          if (mountedRef.current) {
            setScenePhase('idle');
            setShowFinale(true);
          }
        }, transitionMs);
      }
    } else {
      const nextAct = currentAct + 1;
      if (skipAnim) {
        setDisplayAct(nextAct);
      } else {
        setScenePhase('advancing');
        phaseTimerRef.current = window.setTimeout(() => {
          phaseTimerRef.current = null;
          if (mountedRef.current) {
            setDisplayAct(nextAct);
            setScenePhase('idle');
          }
        }, transitionMs);
      }
    }

    enqueueSave(async () => {
      try {
        const serverNext = await apiCall('rsvp.answerYes', { act: currentAct });
        if (mountedRef.current) {
          onStateUpdate(serverNext);
        }
      } catch (err) {
        if (mountedRef.current) {
          if (phaseTimerRef.current) {
            window.clearTimeout(phaseTimerRef.current);
            phaseTimerRef.current = null;
          }
          setScenePhase('idle');
          setShowFinale(false);
          setDisplayAct(currentAct);
          onToast({ type: 'error', message: `Couldn't save: ${err.message}` });
        }
        throw err;
      }
    });
  }

  /**
   * Optimistic instant NO handler:
   * - Opens the popup immediately with "Sending email…".
   * - Unlocks after a short debounce so "Click here to start again" never gets blocked
   *   while the "No" email is still sending on the server.
   */
  function handleNo() {
    if (tapLockRef.current || noPopupRef.current) return;
    armTapLock(220);

    const currentAct = displayAct;
    setNoPopup({ act: currentAct, emailStatus: 'sending' });

    enqueueSave(async () => {
      try {
        const res = await apiCall('rsvp.answerNo', { act: currentAct });
        if (mountedRef.current) {
          onStateUpdate(res.state);
          // Only update email status if the user is still looking at this exact popup
          setNoPopup((prev) =>
            prev && prev.act === currentAct
              ? {
                  act: currentAct,
                  emailStatus:
                    res.emailStatus || (res.emailAlreadySentForAct ? 'already_sent' : 'pending'),
                }
              : prev
          );
        }
      } catch (err) {
        if (mountedRef.current) {
          setNoPopup((prev) => (prev && prev.act === currentAct ? null : prev));
          onToast({ type: 'error', message: `Couldn't save: ${err.message}` });
        }
        throw err;
      }
    });
  }

  function handleApologizeRestart() {
    if (!noPopup || tapLockRef.current) return;
    armTapLock(200);
    const actToRestart = noPopup.act;

    setNoPopup(null);
    setScenePhase('idle');
    setDisplayAct(actToRestart);

    enqueueSave(async () => {
      try {
        const nextState = await apiCall('rsvp.retryAct', { act: actToRestart });
        if (mountedRef.current) {
          onStateUpdate(nextState);
        }
      } catch (err) {
        if (mountedRef.current) {
          onToast({ type: 'error', message: err.message });
        }
        throw err;
      }
    });
  }

  if (showFinale) {
    const finale = PARTY_CONTENT.finale;
    const gameReady = Boolean(APP_CONFIG.features.games);
    return (
      <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white safe-top safe-bottom">
        <FestiveEffects mode="barrage" />

        <div className="relative z-10 mx-auto flex min-h-screen max-w-lg flex-col justify-center px-5 py-10">
          <div className="border border-white/25 bg-bottle/95" style={{ borderRadius: '2px' }}>
            {/* Top photo frame — `object-contain` fits portrait or landscape without stretching */}
            <div className="relative flex max-h-72 min-h-[180px] w-full items-center justify-center overflow-hidden border-b border-white/20 bg-bottleDark p-3">
              <img
                src={finale.image}
                alt={finale.imageAlt}
                className="max-h-64 w-auto max-w-full object-contain"
              />
            </div>

            <div className="space-y-5 p-6 md:p-8">
              <p className="text-xs font-light text-white/75">{finale.badge}</p>
              <h1 className="font-display text-3xl font-normal leading-snug text-white">
                {finale.title}
              </h1>

              <p className="text-sm font-light leading-relaxed text-white/90">{finale.paragraph1}</p>

              <div className="space-y-2 border-y border-white/20 py-4 text-sm text-white">
                {finale.details.map((row) => (
                  <div key={row.label} className="flex items-baseline justify-between gap-4">
                    <span className="font-light text-white/70">{row.label}</span>
                    <span className="font-normal text-white">{row.value}</span>
                  </div>
                ))}
              </div>

              <p className="text-sm font-light leading-relaxed text-white/90">{finale.paragraph2}</p>

              <div className="space-y-3 pt-1">
                {gameReady ? (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.preloadMain();
                      gameAudio.playIntro();
                      window.location.hash = '#/games';
                    }}
                    className="btn-primary w-full"
                  >
                    {finale.playGameCta}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full cursor-not-allowed border border-white/25 bg-bottleDark px-5 py-3.5 text-sm text-white/75"
                    style={{ borderRadius: '2px' }}
                  >
                    {finale.playGameCta} · {finale.comingSoonLabel}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    window.location.hash = '#/drinks';
                  }}
                  className="btn-secondary w-full"
                >
                  {finale.drinksCheckCta || 'Drinks check 🍻'}
                </button>

                <button
                  type="button"
                  onClick={onExitToWelcome}
                  className="btn-ghost w-full"
                >
                  {finale.backToWelcomeCta}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const act = PARTY_CONTENT.acts[displayAct] || PARTY_CONTENT.acts[1];

  return (
    <div
      className="relative min-h-screen w-full overflow-hidden bg-bottle text-white"
      style={{ backgroundColor: act.theme.bg }}
    >
      {/* Preloaded 2D backdrop shows instantaneously */}
      <img
        src={act.backdrop}
        alt={act.title}
        className={`absolute inset-0 h-full w-full object-cover transition-transform duration-300 ${
          scenePhase === 'advancing' || scenePhase === 'ascending' ? 'scale-105 opacity-75' : 'opacity-85'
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
        className="pointer-events-none absolute inset-0"
        style={{ backgroundColor: 'rgba(6, 40, 31, 0.42)' }}
        aria-hidden="true"
      />

      {/* Minimal hairline HUD */}
      <div className="relative z-20 mx-auto flex max-w-2xl items-center justify-between border-b border-white/25 bg-bottle/80 px-5 py-3.5 safe-top">
        <button
          type="button"
          onClick={onExitToWelcome}
          className="inline-flex items-center gap-2.5 text-sm font-light text-white hover:opacity-85"
        >
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              className="h-6 w-6 border border-white/40 object-cover"
              style={{ borderRadius: '2px' }}
            />
          ) : (
            <span className="text-white/70">Back</span>
          )}
          <span>{displayName}</span>
        </button>

        <div className="flex items-center gap-3 text-xs">
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={
                n === displayAct
                  ? 'border-b border-crimson pb-0.5 font-medium text-white'
                  : n < displayAct
                    ? 'text-emeraldLux font-medium'
                    : 'text-white/45'
              }
            >
              {n}
            </span>
          ))}
        </div>

        <div className="flex items-center gap-4 text-xs">
          <button
            type="button"
            onClick={toggle3dMode}
            className="border-b border-white/30 pb-0.5 text-white/85 hover:border-white"
          >
            {use3d ? '3D' : '2D'}
          </button>
          <button
            type="button"
            onClick={toggleSkipAnim}
            className={`border-b pb-0.5 ${
              skipAnim
                ? 'border-emeraldLux text-white'
                : 'border-white/30 text-white/85 hover:border-white'
            }`}
          >
            {skipAnim ? 'Fast' : 'Skip'}
          </button>
        </div>
      </div>

      {/* Bottom Choice Bar */}
      <div className="relative z-20 mx-auto flex min-h-[calc(100vh-64px)] max-w-lg flex-col justify-end px-5 pb-8 safe-bottom">
        {scenePhase === 'ascending' ? (
          <div className="mb-12 text-center">
            <p className="font-display text-2xl italic text-white">Going up…</p>
          </div>
        ) : (
          <div className={`border p-6 ${act.theme.panelClass}`} style={{ borderRadius: '2px' }}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-light text-white/75">{act.title}</span>
              {syncing && <span className="text-xs font-light text-white/60">Saving…</span>}
            </div>

            <h1 className="font-display text-3xl font-normal leading-snug text-white">
              {act.question}
            </h1>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleYes}
                className={`px-4 py-3.5 text-[15px] font-medium transition-opacity duration-100 active:opacity-80 ${act.theme.buttonYesClass}`}
                style={{ borderRadius: '2px' }}
              >
                {act.yesLabel}
              </button>

              <button
                type="button"
                onClick={handleNo}
                className={`px-4 py-3.5 text-[15px] font-medium transition-opacity duration-100 active:opacity-80 ${act.theme.buttonNoClass}`}
                style={{ borderRadius: '2px' }}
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
