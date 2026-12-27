import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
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
import ErrorBoundary from './components/ErrorBoundary';

export default function App() {
  const [route, setRoute] = useState(() => window.location.hash || '#/');
  const [appState, setAppState] = useState(null);
  const [lastOtpInfo, setLastOtpInfo] = useState(null);
  const [guestPhotoUrl, setGuestPhotoUrl] = useState(null);
  const [guestPhotoState, setGuestPhotoState] = useState('none'); // 'none' | 'loading' | 'ready' | 'error'
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState(null);
  const [safariDismissed, setSafariDismissed] = useState(false);
  const [serverTime, setServerTime] = useState({
    serverNowIso: null,
    countdownTargetIso: APP_CONFIG.countdownTargetIso,
  });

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

  // Fetch server time once on boot so login screen countdown uses IST server clock
  useEffect(() => {
    if (!isApiConfigured()) return;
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
    } else if (state.rsvp.status === 'confirmed') {
      navigate('#/welcome');
    } else if (state.rsvp.status === 'in_progress' || state.rsvp.status === 'declined') {
      navigate('#/rsvp');
    } else {
      navigate('#/welcome');
    }
  }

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
        } else if (active) {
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
    <div className="relative min-h-screen overflow-x-clip">
      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {iab.isInApp && !safariDismissed && !isAdmin && !isProjector && (
        <SafariBanner appName={iab.app} onDismiss={() => setSafariDismissed(true)} />
      )}

      {!isApiConfigured() && !isAdmin && !isProjector && (
        <div className="mx-auto mt-3 max-w-md px-4">
          <div className="rounded-2xl border border-red-400/50 bg-festiveRed/20 px-4 py-3 text-xs text-white">
            Set <code className="font-mono">VITE_API_URL</code> in{' '}
            <code className="font-mono">frontend-ny/.env.local</code>.
          </div>
        </div>
      )}

      {isProjector ? (
        <ProjectorView onBack={() => navigate('#/admin')} onToast={showToast} />
      ) : isAdmin ? (
        <AdminConsole
          onBack={() => navigate('#/')}
          onOpenProjector={() => navigate('#/admin/projector')}
          onToast={showToast}
        />
      ) : booting ? (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4">
          <Sparkles className="h-10 w-10 animate-float-slow text-mint" />
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">
            Loading…
          </p>
        </div>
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
