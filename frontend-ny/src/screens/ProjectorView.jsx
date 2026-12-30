import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiCall, getAdminToken, setAdminToken } from '../api/client';
import {
  broadcastProjectorSnapshot,
  readCachedProjectorSnapshot,
  subscribeProjectorSnapshot,
} from '../utils/projectorSync';
import { subscribeTabMirror } from '../utils/tabMirror';
import ProjectorStage from '../components/ProjectorStage';

/**
 * Full-screen, display-only projector view (`#/projector` and `#/admin/projector`).
 * - Zero menus or buttons once authenticated.
 * - Instant <10 ms updates from /admin on the same laptop via BroadcastChannel + localStorage mirror.
 * - Automatic Apps Script `sinceRev` polling + reconnect on network hiccups; keeps last state & live countdown.
 */
export default function ProjectorView({ onToast }) {
  const [authed, setAuthed] = useState(Boolean(getAdminToken()));
  const [adminUser, setAdminUser] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [snapshot, setSnapshot] = useState(() => readCachedProjectorSnapshot());
  const [mirrorStream, setMirrorStream] = useState(null);
  const [offline, setOffline] = useState(false);
  const revRef = useRef(snapshot?.rev || 0);
  const lastCueIdRef = useRef(snapshot?.projector?.drinkCue?.id || '');
  const adminAudioRef = useRef(null);
  const guestAudioRef = useRef(null);

  // Preload both tiny AAC drink sound cues (admin 1:10-1:14 @ 1x, guest 1:18-1:20 @ 0.75x)
  useEffect(() => {
    const adminEl = new Audio('./audio/drink-admin.aac');
    adminEl.preload = 'auto';
    adminEl.volume = 1.0;
    const guestEl = new Audio('./audio/drink-guest.aac');
    guestEl.preload = 'auto';
    guestEl.volume = 1.0;
    adminAudioRef.current = adminEl;
    guestAudioRef.current = guestEl;

    // Unlock autoplay quietly on first interaction in projector window (e.g. clicking F11)
    const unlock = () => {
      [adminEl, guestEl].forEach((el) => {
        try {
          el.muted = true;
          const p = el.play();
          if (p && typeof p.then === 'function') {
            p.then(() => {
              el.pause();
              el.currentTime = 0;
              el.muted = false;
            }).catch(() => {
              el.muted = false;
            });
          }
        } catch {
          el.muted = false;
        }
      });
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const playDrinkCueIfNew = useCallback((cue) => {
    if (!cue?.id || cue.id === lastCueIdRef.current) return;
    // Ignore stale cues older than 20 seconds (e.g. page refresh)
    if (cue.atMs && Date.now() - cue.atMs > 20000) {
      lastCueIdRef.current = cue.id;
      return;
    }
    lastCueIdRef.current = cue.id;
    const isGuest = cue.kind === 'guest';
    const el = isGuest ? guestAudioRef.current : adminAudioRef.current;
    if (!el) return;
    try {
      el.pause();
      el.muted = false;
      el.currentTime = 0;
      el.playbackRate = isGuest ? 0.75 : 1.0;
      if ('preservesPitch' in el) el.preservesPitch = !isGuest;
      if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = !isGuest;
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }, []);

  const applySnapshot = useCallback((next) => {
    if (!next?.projector) return;
    if (next.projector.drinkCue) {
      playDrinkCueIfNew(next.projector.drinkCue);
    }
    setSnapshot((prev) => {
      if (typeof next.rev === 'number' && revRef.current && next.rev < revRef.current && !next.ephemeralImageDataUrl) {
        return prev;
      }
      revRef.current = Math.max(revRef.current, next.rev || 0);
      // Preserve one-time local image across background polls while welcome_image mode stays active
      const keepEphemeral =
        next.projector.centerMode === 'welcome_image'
          ? next.ephemeralImageDataUrl !== undefined
            ? next.ephemeralImageDataUrl
            : prev?.ephemeralImageDataUrl || ''
          : '';
      return {
        ...next,
        ephemeralImageDataUrl: keepEphemeral || undefined,
      };
    });
    setOffline(false);
  }, [playDrinkCueIfNew]);

  const pollServer = useCallback(async () => {
    if (!getAdminToken()) return;
    try {
      const res = await apiCall(
        'admin.getProjectorSnapshot',
        { sinceRev: revRef.current || undefined },
        { scope: 'admin' }
      );
      setOffline(false);
      if (!res?.unchanged && res?.projector) {
        applySnapshot(res);
        broadcastProjectorSnapshot(res);
      } else if (res?.serverNowIso) {
        setSnapshot((prev) =>
          prev ? { ...prev, serverNowIso: res.serverNowIso } : prev
        );
      }
    } catch (err) {
      if (err?.code === 'ADMIN_UNAUTHORIZED') {
        setAdminToken('');
        setAuthed(false);
      } else {
        setOffline(true);
      }
    }
  }, [applySnapshot]);

  // Same-laptop instant updates (<10 ms)
  useEffect(() => {
    if (!authed) return undefined;
    return subscribeProjectorSnapshot((snap) => {
      applySnapshot(snap);
    });
  }, [authed, applySnapshot]);

  // Live Chrome tab mirror (YouTube / any tab) over local WebRTC loopback
  useEffect(() => {
    if (!authed) return undefined;
    return subscribeTabMirror((stream) => {
      setMirrorStream(stream);
    });
  }, [authed]);

  // Initial sync + fallback polling for second-device & reconnect recovery
  useEffect(() => {
    if (!authed) return undefined;
    pollServer();
    const id = window.setInterval(pollServer, 3000);
    return () => window.clearInterval(id);
  }, [authed, pollServer]);

  async function handleLogin(e) {
    e.preventDefault();
    setLoggingIn(true);
    try {
      const data = await apiCall(
        'admin.login',
        { username: adminUser.trim(), password: adminPassword.trim() },
        { token: '' }
      );
      setAdminToken(data.token);
      setAdminPassword('');
      setAuthed(true);
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setLoggingIn(false);
    }
  }

  if (!authed) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bottle px-6 text-white">
        <form onSubmit={handleLogin} className="lux-light w-full max-w-sm space-y-5 p-8">
          <div>
            <p className="text-xs font-medium text-emeraldLux">Projector display</p>
            <h1 className="mt-1 font-display text-3xl font-normal text-bottle">Admin sign in</h1>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-bottle/75">Username</label>
            <input
              type="text"
              required
              value={adminUser}
              onChange={(e) => setAdminUser(e.target.value)}
              className="input-light"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-bottle/75">Password</label>
            <input
              type="password"
              required
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              className="input-light"
            />
          </div>
          <button type="submit" disabled={loggingIn} className="btn-primary w-full">
            {loggingIn ? 'Opening projector…' : 'Open projector view'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-bottle">
      <ProjectorStage
        snapshot={snapshot}
        preview={false}
        scope="admin"
        mirrorStream={mirrorStream}
      />
      {/* Tiny passive indicator ONLY when offline/reconnecting — zero menus or buttons */}
      {offline && (
        <div
          className="pointer-events-none fixed bottom-2 right-3 z-50 h-2.5 w-2.5 rounded-full bg-crimson/70"
          title="Reconnecting…"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
