import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiCall, getGuestToken, setGuestToken } from './api/client';
import { APP_CONFIG, isApiConfigured } from './config/appConfig';
import { PARTY_CONTENT } from './config/partyContent';
import { detectInAppBrowser } from './utils/browser';
import SafariBanner from './components/SafariBanner';
import Toast from './components/Toast';
import AuthGate from './screens/AuthGate';
import WelcomeScreen from './screens/WelcomeScreen';
import RsvpJourney from './screens/RsvpJourney';
import AdminConsole from './screens/AdminConsole';
import ProjectorView from './screens/ProjectorView';
import GameHub from './screens/GameHub';
import PartyLiveScreen from './screens/PartyLiveScreen';
import ErrorBoundary from './components/ErrorBoundary';
import LuxuryLoader from './components/LuxuryLoader';
import { lazyWithRetry } from './utils/lazyWithRetry';

const DrinksCheck = lazyWithRetry(() => import('./screens/DrinksCheck'));
const INTENDED_ROUTE_KEY = 'ny_party_intended_route';
const PENDING_PARTY_CODE_KEY = 'ny_party_pending_code';
const APP_STATE_CACHE_KEY = 'ny_party_cached_state_v1';
const GAME_CACHE_KEY = 'ny_party_cached_game_v1';
const DRINKS_CACHE_KEY = 'ny_party_cached_drinks_v1';

function readCachedAppState() {
  try {
    const raw = window.localStorage.getItem(APP_STATE_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.me?.id ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedAppState(nextState) {
  try {
    if (nextState?.me?.id) {
      window.localStorage.setItem(APP_STATE_CACHE_KEY, JSON.stringify(nextState));
    } else {
      window.localStorage.removeItem(APP_STATE_CACHE_KEY);
    }
  } catch {}
}

function clearAllSessionCaches() {
  try {
    window.localStorage.removeItem(APP_STATE_CACHE_KEY);
    window.localStorage.removeItem(GAME_CACHE_KEY);
    window.localStorage.removeItem(DRINKS_CACHE_KEY);
  } catch {}
}

export default function App() {
  const initialToken = getGuestToken();
  const initialCachedState = initialToken ? readCachedAppState() : null;
  const [route, setRoute] = useState(() => window.location.hash || '#/');
  const [appState, setAppStateRaw] = useState(initialCachedState);
  const [lastOtpInfo, setLastOtpInfo] = useState(null);
  const [guestPhotoUrl, setGuestPhotoUrl] = useState(null);
  const [guestPhotoState, setGuestPhotoState] = useState('none'); // 'none' | 'loading' | 'ready' | 'error'
  const [booting, setBooting] = useState(() => Boolean(initialToken && !initialCachedState));
  const [toast, setToast] = useState(null);
  const [safariDismissed, setSafariDismissed] = useState(false);
  const [serverTime, setServerTime] = useState({
    serverNowIso: initialCachedState?.config?.serverNowIso || null,
    countdownTargetIso:
      initialCachedState?.config?.countdownTargetIso || APP_CONFIG.countdownTargetIso,
  });

  const setAppState = useCallback((nextOrFn) => {
    setAppStateRaw((prev) => {
      const next = typeof nextOrFn === 'function' ? nextOrFn(prev) : nextOrFn;
      writeCachedAppState(next);
      return next;
    });
  }, []);

  const toastTimerRef = useRef(null);
  const iab = detectInAppBrowser();

  const navigate = useCallback((hash) => {
    window.location.hash = hash;
    setRoute(hash);
  }, []);

  const showToast = useCallback((nextToast) => {
    setToast(nextToast);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4000);
  }, []);

  useEffect(() => {
    function handleHash() {
      setRoute(window.location.hash || '#/');
    }
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  // Fetch server time only when logged out; logged-in `user.getState` already includes `config.serverNowIso`
  useEffect(() => {
    if (!isApiConfigured() || getGuestToken()) return;
    apiCall('meta.time', {}, { token: '' })
      .then((t) => {
        if (t?.serverNowIso) {
          setServerTime({
            serverNowIso: t.serverNowIso,
            countdownTargetIso: t.countdownTargetIso || APP_CONFIG.countdownTargetIso,
          });
        }
      })
      .catch(() => {});
  }, []);

  function routeForState(state) {
    if (!state.me.emailVerified) {
      navigate('#/verify');
    } else if (state.me.registrationStatus !== 'complete') {
      navigate('#/register');
    } else {
      let intended = '';
      try {
        intended = window.sessionStorage.getItem(INTENDED_ROUTE_KEY) || '';
        if (intended) window.sessionStorage.removeItem(INTENDED_ROUTE_KEY);
      } catch {}
      if (intended === '#/drinks') {
        navigate('#/drinks');
      } else if (intended && intended.startsWith('#/party')) {
        navigate(intended);
      } else if (state.rsvp.status === 'confirmed') {
        navigate('#/welcome');
      } else if (state.rsvp.status === 'in_progress' || state.rsvp.status === 'declined') {
        navigate('#/rsvp');
      } else {
        navigate('#/welcome');
      }
    }
  }

  // Remember `#/drinks` or QR `#/party?code=XXXX` deep-link if guest hits it while logged out
  useEffect(() => {
    const h = window.location.hash || '';
    if (h === '#/drinks' || h === '#drinks') {
      try {
        window.sessionStorage.setItem(INTENDED_ROUTE_KEY, '#/drinks');
      } catch {}
    } else if (h.startsWith('#/party') || h.startsWith('#party')) {
      try {
        window.sessionStorage.setItem(INTENDED_ROUTE_KEY, h.startsWith('#/') ? h : `#/${h.slice(1)}`);
        const qIdx = h.indexOf('?');
        if (qIdx >= 0) {
          const code = new URLSearchParams(h.slice(qIdx + 1)).get('code') || '';
          const clean = code.replace(/\D+/g, '').slice(0, 4);
          if (clean.length === 4) {
            window.sessionStorage.setItem(PENDING_PARTY_CODE_KEY, clean);
          }
        }
      } catch {}
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const token = getGuestToken();
      if (!token || !isApiConfigured()) {
        if (active) setBooting(false);
        return;
      }
      try {
        const state = await apiCall('user.getState');
        if (active) {
          setAppState(state);
          if (state.config?.serverNowIso) {
            setServerTime({
              serverNowIso: state.config.serverNowIso,
              countdownTargetIso:
                state.config.countdownTargetIso || APP_CONFIG.countdownTargetIso,
            });
          }
          const h = window.location.hash || '#/';
          if (!h.startsWith('#/admin')) {
            routeForState(state);
          }
        }
      } catch (err) {
        if (err.code === 'UNAUTHORIZED') {
          setGuestToken('');
          clearAllSessionCaches();
          setAppState(null);
        } else if (active && !readCachedAppState()) {
          showToast({ type: 'error', message: err.message });
        }
      } finally {
        if (active) setBooting(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [showToast]);

  function handleAuthenticated(token, state, otpInfo = null) {
    setGuestToken(token);
    setAppState(state);
    setLastOtpInfo(otpInfo);
    routeForState(state);
  }

  function handleVerified(state) {
    setAppState(state);
    routeForState(state);
  }

  function handlePhotoCompleted(state) {
    setAppState(state);
    navigate('#/welcome');
  }

  async function handleLogout() {
    try {
      await apiCall('auth.logout', {}, { scope: 'guest' });
    } catch {
      // Clear local token regardless
    }
    setGuestToken('');
    clearAllSessionCaches();
    setAppState(null);
    setGuestPhotoUrl(null);
    setGuestPhotoState('none');
    navigate('#/');
    showToast({ type: 'info', message: 'Signed out.' });
  }

  async function handleStartOrResumeRsvp() {
    // Move immediately for snappy UX; save start state in background if not started yet
    navigate('#/rsvp');
    try {
      const nextState = await apiCall('rsvp.startOrResume');
      setAppState(nextState);
    } catch {
      // Handled gracefully when user interacts
    }
  }

  async function handleChangeRsvp() {
    const nextState = await apiCall('rsvp.changeAnswer');
    setAppState(nextState);
    navigate('#/rsvp');
  }

  const isAdmin = route === '#/admin' || route === '#admin';
  const isProjector = route === '#/admin/projector' || route === '#projector';

  return (
    <ErrorBoundary>
    <div className="relative min-h-screen overflow-x-clip bg-bottle text-white">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {iab.isInApp && !safariDismissed && !isAdmin && !isProjector && (
        <SafariBanner appName={iab.app} onDismiss={() => setSafariDismissed(true)} />
      )}

      {!isApiConfigured() && !isAdmin && !isProjector && (
        <div className="mx-auto mt-3 max-w-md px-4">
          <div className="border-l-2 border-crimson bg-bottleDark px-4 py-3 text-xs text-white">
            Set <code>VITE_API_URL</code> in <code>frontend-ny/.env.local</code>.
          </div>
        </div>
      )}

      {isProjector ? (
        <ProjectorView onToast={showToast} />
      ) : isAdmin ? (
        <AdminConsole
          onBack={() => navigate('#/')}
          onOpenProjector={() => navigate('#/admin/projector')}
          onToast={showToast}
        />
      ) : booting ? (
        <LuxuryLoader fullScreen size="lg" label="Loading app" />
      ) : !appState ? (
        <AuthGate
          serverNowIso={serverTime.serverNowIso}
          countdownTargetIso={serverTime.countdownTargetIso}
          onAuthenticated={handleAuthenticated}
          onVerified={handleVerified}
          onPhotoCompleted={handlePhotoCompleted}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : !appState.me.emailVerified ? (
        <AuthGate
          pendingVerifyUser={appState.me}
          initialOtpInfo={lastOtpInfo}
          serverNowIso={serverTime.serverNowIso}
          countdownTargetIso={serverTime.countdownTargetIso}
          onAuthenticated={handleAuthenticated}
          onVerified={handleVerified}
          onPhotoCompleted={handlePhotoCompleted}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : appState.me.registrationStatus !== 'complete' ? (
        <AuthGate
          pendingPhotoUser={appState.me}
          serverNowIso={serverTime.serverNowIso}
          countdownTargetIso={serverTime.countdownTargetIso}
          onAuthenticated={handleAuthenticated}
          onVerified={handleVerified}
          onPhotoCompleted={handlePhotoCompleted}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : route === '#/drinks' || route === '#drinks' ? (
        <React.Suspense fallback={<LuxuryLoader fullScreen size="lg" label="Loading drinks check" />}>
          <DrinksCheck
            state={appState}
            onExitHome={() => navigate('#/welcome')}
            onStateUpdate={setAppState}
            onToast={showToast}
          />
        </React.Suspense>
      ) : route.startsWith('#/party') || route.startsWith('#party') ? (
        <PartyLiveScreen
          state={appState}
          onExitHome={() => navigate('#/welcome')}
          onToast={showToast}
        />
      ) : route === '#/games' || route === '#games' ? (
        <GameHub
          state={appState}
          onExitHome={() => navigate('#/welcome')}
          onToast={showToast}
        />
      ) : route === '#/rsvp' || route === '#/rsvp/finale' ? (
        <RsvpJourney
          state={appState}
          photoUrl={guestPhotoUrl}
          onStateUpdate={setAppState}
          onExitToWelcome={() => navigate('#/welcome')}
          onToast={showToast}
        />
      ) : (
        <>
          <WelcomeScreen
            state={appState}
            photoUrl={guestPhotoUrl}
            photoState={guestPhotoState}
            onPhotoUpdate={(url, status) => {
              setGuestPhotoUrl(url);
              setGuestPhotoState(status);
            }}
            onStartOrResumeRsvp={handleStartOrResumeRsvp}
            onChangeRsvp={handleChangeRsvp}
            onLogout={handleLogout}
            onToast={showToast}
          />
          <footer className="relative z-10 pb-6 text-center safe-bottom">
            <div className="text-[11px] text-white/45">{PARTY_CONTENT.brand.footerText}</div>
          </footer>
        </>
      )}
    </div>
    </ErrorBoundary>
  );
}
