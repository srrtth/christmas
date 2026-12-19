import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  apiCall,
  getStoredSessionToken,
  isApiConfigured,
  setStoredSessionToken,
} from './api/client';
import {
  collectMetadataPayload,
  detectInAppBrowser,
  getConsentState,
  getOrCreateVisitorId,
  saveConsentState,
} from './utils/metadata';
import BottomNav from './components/BottomNav';
import CookieSheet from './components/CookieSheet';
import SafariBanner from './components/SafariBanner';
import Toast from './components/Toast';
import AuthGate from './screens/AuthGate';
import Lobby from './screens/Lobby';
import Wishlist from './screens/Wishlist';
import MissionHQ from './screens/MissionHQ';
import VibeCheck from './screens/VibeCheck';
import AdminConsole from './screens/AdminConsole';

const SNOWFLAKES = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  left: `${(i * 7.3 + 4) % 98}%`,
  size: `${3 + (i % 3) * 2}px`,
  duration: `${10 + (i % 5) * 3}s`,
  delay: `${-(i * 1.9)}s`,
}));

export default function App() {
  const [routeHash, setRouteHash] = useState(() => window.location.hash || '');
  const [appState, setAppState] = useState(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState('lobby');
  const [toast, setToast] = useState(null);
  const [showCookieSheet, setShowCookieSheet] = useState(() => !getConsentState());
  const [safariDismissed, setSafariDismissed] = useState(false);

  const toastTimerRef = useRef(null);
  const footerTapRef = useRef({ count: 0, timer: null });
  const iab = detectInAppBrowser();

  const showToast = useCallback((nextToast) => {
    setToast(nextToast);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  const syncMetadata = useCallback(async (events = [], incrementVisit = false) => {
    if (!isApiConfigured()) {
      return;
    }
    const payload = collectMetadataPayload(events, incrementVisit);
    if (!payload) {
      return;
    }
    try {
      await apiCall('meta.sync', payload);
    } catch {
      // Telemetry failure must never disrupt user experience.
    }
  }, []);

  const trackEvent = useCallback(
    (type) => {
      syncMetadata([{ type, at: new Date().toISOString() }], false);
    },
    [syncMetadata]
  );

  useEffect(() => {
    function handleHash() {
      setRouteHash(window.location.hash || '');
    }
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      getOrCreateVisitorId();
      const token = getStoredSessionToken();
      if (!token || !isApiConfigured()) {
        if (active) {
          setBooting(false);
        }
        return;
      }
      try {
        const state = await apiCall('user.getState');
        if (active) {
          setAppState(state);
          syncMetadata([], true);
        }
      } catch (err) {
        if (err.code === 'UNAUTHORIZED') {
          setStoredSessionToken('');
        } else if (active) {
          showToast({ type: 'error', message: err.message });
        }
      } finally {
        if (active) {
          setBooting(false);
        }
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [showToast, syncMetadata]);

  function handleAuthenticated(token, state, isNewUser) {
    setStoredSessionToken(token);
    setAppState(state);
    setActiveTab(isNewUser ? 'wishlist' : 'lobby');
    syncMetadata([{ type: 'session_started', at: new Date().toISOString() }], true);
    showToast({
      type: 'success',
      message: isNewUser
        ? `Welcome Elf #${state.me.elfNumber}! Drop 3 wishes under ₹${state.config.maxBudget}.`
        : `Welcome back, ${state.me.name}!`,
    });
  }

  function handleLogout() {
    setStoredSessionToken('');
    setAppState(null);
    setActiveTab('lobby');
    showToast({ type: 'info', message: 'Signed out cleanly.' });
  }

  function handleCookieDecision(accepted) {
    saveConsentState(accepted);
    setShowCookieSheet(false);
    if (accepted) {
      syncMetadata([{ type: 'consent_accepted', at: new Date().toISOString() }], true);
    }
  }

  function handleFooterTap() {
    const tracker = footerTapRef.current;
    tracker.count += 1;
    if (tracker.timer) {
      window.clearTimeout(tracker.timer);
    }
    if (tracker.count >= 5) {
      tracker.count = 0;
      window.location.hash = '#admin';
      return;
    }
    tracker.timer = window.setTimeout(() => {
      tracker.count = 0;
    }, 1800);
  }

  const isAdminRoute = routeHash === '#admin';

  return (
    <div className="relative min-h-screen overflow-x-clip">
      {/* Decorative snow */}
      <div className="snow-layer" aria-hidden="true">
        {SNOWFLAKES.map((flake) => (
          <span
            key={flake.id}
            className="snowflake"
            style={{
              left: flake.left,
              width: flake.size,
              height: flake.size,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
            }}
          />
        ))}
      </div>

      <Toast toast={toast} onDismiss={() => setToast(null)} />

      {iab.isInApp && !safariDismissed && !isAdminRoute && (
        <SafariBanner appName={iab.app} onDismiss={() => setSafariDismissed(true)} />
      )}

      <main className="relative z-10">
        {!isApiConfigured() && !isAdminRoute && (
          <div className="mx-auto mt-4 max-w-md px-4">
            <div className="rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3 text-xs text-gold">
              Setup required: set <code className="font-mono">VITE_API_URL</code> in{' '}
              <code className="font-mono">frontend/.env.production</code> and rebuild.
            </div>
          </div>
        )}

        {isAdminRoute ? (
          <AdminConsole
            onBack={() => {
              window.location.hash = '';
            }}
            onToast={showToast}
          />
        ) : booting ? (
          <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4">
            <div className="animate-float-slow text-5xl">🎅</div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-white/50">
              Checking Nice List…
            </p>
          </div>
        ) : !appState ? (
          <AuthGate
            onAuthenticated={handleAuthenticated}
            onToast={showToast}
            onTrackEvent={trackEvent}
          />
        ) : (
          <div className="mx-auto w-full max-w-md px-4 pt-4 safe-top safe-bottom-nav">
            {activeTab === 'lobby' && (
              <Lobby
                state={appState}
                onGoToTab={setActiveTab}
                onToast={showToast}
                onTrackEvent={trackEvent}
              />
            )}
            {activeTab === 'wishlist' && (
              <Wishlist
                key={appState.me.id}
                state={appState}
                onStateUpdate={setAppState}
                onToast={showToast}
                onTrackEvent={trackEvent}
              />
            )}
            {activeTab === 'mission' && (
              <MissionHQ
                state={appState}
                onStateUpdate={setAppState}
                onToast={showToast}
                onTrackEvent={trackEvent}
              />
            )}
            {activeTab === 'vibe' && (
              <VibeCheck
                key={appState.me.id}
                state={appState}
                onStateUpdate={setAppState}
                onToast={showToast}
                onLogout={handleLogout}
              />
            )}

            {/* Hidden 5-tap trigger for #admin */}
            <footer className="mt-8 space-y-1 text-center">
              <button
                type="button"
                onClick={handleFooterTap}
                className="text-[11px] text-white/30 select-none"
              >
                SANTA at ESHWARA Nilayam
              </button>
              <div className="font-mono text-[9px] uppercase tracking-[0.26em] text-white/[0.14] select-none">
                sar high performance
              </div>
            </footer>

            <BottomNav
              activeTab={activeTab}
              onChange={setActiveTab}
              pingBadge={appState.incomingSanta?.unansweredCount || 0}
            />
          </div>
        )}
      </main>

      {showCookieSheet && !isAdminRoute && (
        <CookieSheet
          onAccept={() => handleCookieDecision(true)}
          onDecline={() => handleCookieDecision(false)}
        />
      )}
    </div>
  );
}
