import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiCall } from '../api/client';
import { APP_CONFIG } from '../config/appConfig';
import { PARTY_CONTENT } from '../config/partyContent';
import { getCachedPhoto, setCachedPhoto } from '../utils/photoCache';
import FestiveEffects from './FestiveEffects';
import PartyQrCode from './PartyQrCode';
import ProjectorGameBoard from './ProjectorGameBoard';

function pad(n) {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

function splitRemaining(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  return {
    totalSec,
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    minutes: Math.floor((totalSec % 3600) / 60),
    seconds: totalSec % 60,
  };
}

function formatTimer(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${pad(m)}:${pad(r)}`;
}

/**
 * Shared projector display component rendered identically in:
 * - Full-screen `#/projector` (display only, zero buttons/menus)
 * - Scaled live preview inside `/admin` -> Projector tab
 *
 * Privacy: renders strictly names, photos, points, games, music titles, and announcements.
 */
export default function ProjectorStage({
  snapshot,
  preview = false,
  scope = 'admin',
  mirrorStream = null,
  mirrorActive = false,
  mirrorVisible = true,
}) {
  const [photos, setPhotos] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [stopExpired, setStopExpired] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);
  const lastIntroMsRef = useRef(null);
  const serverOffsetRef = useRef(0);
  const railRef = useRef(null);
  const mirrorVideoRef = useRef(null);

  const showMirror = Boolean((mirrorStream || mirrorActive) && mirrorVisible);

  useEffect(() => {
    const el = mirrorVideoRef.current;
    if (!el) return;
    if (mirrorStream && showMirror) {
      el.srcObject = mirrorStream;
      el.play?.().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [mirrorStream, showMirror]);

  const proj = snapshot?.projector || {
    centerMode: 'countdown',
    toggles: { showPlayers: true, showLeaderboard: true, showCountdown: true, showFireworks: true },
    countdownPosition: 'top',
    fireworksIntensity: 'rich',
    textSize: 'md',
    overlay: null,
    timer: { running: false, remainingSec: 0, endsAtMs: null },
    activeMessage: { title: '', body: '', imageUrl: '' },
    fakeNowIso: null,
  };

  const toggles = proj.toggles || {
    showPlayers: true,
    showLeaderboard: true,
    showCountdown: true,
    showFireworks: true,
  };

  useEffect(() => {
    if (snapshot?.serverNowIso) {
      const sMs = Date.parse(snapshot.serverNowIso);
      if (!isNaN(sMs)) serverOffsetRef.current = sMs - Date.now();
    }
  }, [snapshot?.serverNowIso]);

  // 1-second tick keeps countdown & game timer live even if network drops!
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  // Animated game intro curtain (2.8s) whenever admin starts a game or clicks Play intro
  useEffect(() => {
    const introMs = proj.introAtMs;
    if (!introMs || introMs === lastIntroMsRef.current) return undefined;
    lastIntroMsRef.current = introMs;
    const age = Date.now() + serverOffsetRef.current - introMs;
    if (age > 4500) return undefined; // Don't replay stale intro on late page reload
    setIntroVisible(true);
    const t = window.setTimeout(() => setIntroVisible(false), 2850);
    return () => window.clearTimeout(t);
  }, [proj.introAtMs]);

  // Auto-expire timed overlays ("Stop drinking!" 4s / guest drink alert 3s)
  useEffect(() => {
    if ((proj.overlay !== 'stop' && proj.overlay !== 'guest_drink') || !proj.overlayEndsAtMs) {
      setStopExpired(false);
      return undefined;
    }
    const left = proj.overlayEndsAtMs - (Date.now() + serverOffsetRef.current);
    if (left <= 0) {
      setStopExpired(true);
      return undefined;
    }
    setStopExpired(false);
    const t = window.setTimeout(() => setStopExpired(true), left);
    return () => window.clearTimeout(t);
  }, [proj.overlay, proj.overlayEndsAtMs]);

  // Batch-load public thumbnails for left player rail + right leaderboard
  const allUsers = useMemo(() => {
    const map = new Map();
    (snapshot?.players || []).forEach((p) => {
      if (p.hasPhoto) map.set(p.userId, p);
    });
    (snapshot?.leaderboard || []).forEach((p) => {
      if (p.hasPhoto) map.set(p.userId, p);
    });
    return Array.from(map.values());
  }, [snapshot?.players, snapshot?.leaderboard]);

  useEffect(() => {
    if (!allUsers.length) return;
    const immediate = {};
    const missing = [];
    allUsers.forEach((u) => {
      const cached = getCachedPhoto(u.userId, u.photoUpdatedAt, true);
      if (cached) immediate[u.userId] = cached;
      else if (!photos[u.userId]) missing.push(u.userId);
    });
    if (Object.keys(immediate).length) {
      setPhotos((prev) => ({ ...prev, ...immediate }));
    }
    if (!missing.length) return;
    let active = true;
    apiCall('game.getLeaderboardPhotos', { userIds: missing.slice(0, 30) }, { scope })
      .then((res) => {
        if (!active || !res?.photos) return;
        setPhotos((prev) => ({ ...prev, ...res.photos }));
        allUsers.forEach((u) => {
          if (res.photos[u.userId]) {
            setCachedPhoto(u.userId, u.photoUpdatedAt, res.photos[u.userId], true);
          }
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [allUsers, scope]);

  // Gentle auto-scroll on the left players list when content overflows
  useEffect(() => {
    if (preview || !toggles.showPlayers) return undefined;
    const el = railRef.current;
    if (!el) return undefined;
    let dir = 1;
    const id = window.setInterval(() => {
      if (!el || el.scrollHeight <= el.clientHeight + 8) return;
      el.scrollTop += dir * 0.7;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) dir = -1;
      else if (el.scrollTop <= 1) dir = 1;
    }, 35);
    return () => window.clearInterval(id);
  }, [preview, toggles.showPlayers, snapshot?.players?.length]);

  const targetMs = useMemo(() => {
    const parsed = Date.parse(snapshot?.countdownTargetIso || APP_CONFIG.countdownTargetIso);
    return isNaN(parsed) ? Date.parse('2027-01-01T00:00:00+05:30') : parsed;
  }, [snapshot?.countdownTargetIso]);

  // Support admin rehearsal fake clock for testing the midnight override!
  const effectiveNowMs = useMemo(() => {
    if (proj.fakeNowIso) {
      const f = Date.parse(proj.fakeNowIso);
      if (!isNaN(f)) return f;
    }
    return nowMs + serverOffsetRef.current;
  }, [proj.fakeNowIso, nowMs]);

  const remainingMs = Math.max(0, targetMs - effectiveNowMs);
  const parts = splitRemaining(remainingMs);
  const isMidnight = parts.totalSec === 0;

  const timerSecLeft = useMemo(() => {
    const tm = proj.timer;
    if (!tm) return 0;
    if (tm.running && tm.endsAtMs) {
      return Math.max(0, Math.ceil((tm.endsAtMs - (nowMs + serverOffsetRef.current)) / 1000));
    }
    return Math.max(0, tm.remainingSec || 0);
  }, [proj.timer, nowMs]);

  const activeOverlay =
    proj.overlay === 'drink'
      ? 'drink'
      : (proj.overlay === 'stop' || proj.overlay === 'guest_drink') && !stopExpired
        ? proj.overlay
        : null;

  const fireworksMode = isMidnight || (proj.celebrateGameId && snapshot?.celebrateGame)
    ? 'barrage'
    : !toggles.showFireworks || proj.centerMode === 'blank'
      ? 'off'
      : proj.fireworksIntensity || 'rich';

  const textScaleClass =
    proj.textSize === 'lg' ? 'text-[1.12rem]' : proj.textSize === 'sm' ? 'text-[0.88rem]' : 'text-base';
  const zoomFactor =
    typeof proj.zoom === 'number' && isFinite(proj.zoom)
      ? Math.max(0.5, Math.min(1.5, proj.zoom))
      : 1;
  const contentZoomStyle =
    !preview && zoomFactor !== 1
      ? {
          transform: `scale(${zoomFactor})`,
          transformOrigin: 'center center',
        }
      : undefined;

  const isBlank = !isMidnight && !showMirror && proj.centerMode === 'blank';
  const centerOccupied =
    showMirror || (proj.centerMode !== 'countdown' && proj.centerMode !== 'blank');
  const isMemoryWide =
    !showMirror &&
    proj.centerMode === 'game' &&
    snapshot?.activeGame?.type === 'memory' &&
    (proj.activeStepIndex === null || proj.activeStepIndex === undefined);
  const isWelcomeGuideWide = !showMirror && proj.centerMode === 'welcome_guide';
  const showLeftRail = toggles.showPlayers && !isMemoryWide && !isWelcomeGuideWide;
  const showRightRail = toggles.showLeaderboard && !isMemoryWide && !isWelcomeGuideWide;

  const players = snapshot?.players || [];
  const leaderboard = snapshot?.leaderboard || [];
  const activeGame = snapshot?.activeGame || null;
  const celebrateGame = proj.celebrateGameId ? snapshot?.celebrateGame || null : null;
  const activeAnn = snapshot?.activeAnnouncement || null;
  const activeMusic = snapshot?.activeMusic || null;
  const activeMsg = proj.activeMessage || { title: '', body: '', imageUrl: '' };
  const activeYt = proj.activeYoutube || { videoId: '', url: '', title: '' };

  function renderCountdownBlock(compact) {
    if (!toggles.showCountdown) return null;
    if (compact) {
      return (
        <div className="flex items-center justify-center gap-6 border-y border-white/20 bg-bottleDark/90 px-6 py-2.5">
          <span className="text-xs font-light tracking-wide text-white/70">2027 · IST</span>
          <span className="font-display text-2xl tabular-nums text-white md:text-3xl">
            {pad(parts.days)}d : {pad(parts.hours)}h : {pad(parts.minutes)}m : {pad(parts.seconds)}s
          </span>
        </div>
      );
    }
    return (
      <div className="text-center">
        <p className="text-xs font-light tracking-wide text-white/75 md:text-sm">
          Countdown to 1 January 2027 · IST
        </p>
        <div className="mt-5 grid grid-cols-4 gap-4 md:gap-8">
          {[
            { label: 'Days', val: pad(parts.days) },
            { label: 'Hours', val: pad(parts.hours) },
            { label: 'Minutes', val: pad(parts.minutes) },
            { label: 'Seconds', val: pad(parts.seconds) },
          ].map((u) => (
            <div key={u.label} className="border-l border-white/20 pl-3 first:border-l-0 first:pl-0">
              <div className="font-display text-5xl font-normal tabular-nums text-white md:text-8xl">
                {u.val}
              </div>
              <div className="mt-1.5 text-xs font-light text-white/70 md:text-sm">{u.label}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  function renderCenterContent() {
    if (showMirror) {
      if (preview) {
        return (
          <div className="flex aspect-video w-full max-w-2xl flex-col items-center justify-center border border-emeraldLux bg-bottleDark p-6 text-center">
            <p className="text-xs font-medium text-emeraldLux">Live Chrome tab mirror</p>
            <p className="mt-2 font-display text-2xl text-white">YouTube / Chrome tab live</p>
            <p className="mt-1 text-[11px] font-light text-white/60">
              Streaming directly to the projector screen
            </p>
          </div>
        );
      }
      return (
        <div className="flex h-full w-full items-center justify-center overflow-hidden border border-white/25 bg-black">
          <video
            ref={mirrorVideoRef}
            autoPlay
            playsInline
            muted
            className="max-h-full max-w-full object-contain"
          />
        </div>
      );
    }

    if (proj.centerMode === 'game' && activeGame) {
      return (
        <ProjectorGameBoard
          game={activeGame}
          players={players}
          stepIndex={proj.activeStepIndex}
          timerSecLeft={timerSecLeft}
          timerRunning={Boolean(proj.timer?.running)}
          serverOffsetMs={serverOffsetRef.current}
        />
      );
    }

    if (proj.centerMode === 'announcement' && activeAnn) {
      return (
        <div className="lux-light w-full max-w-2xl border-t-4 border-crimson px-8 py-10 text-center">
          <p className="text-xs font-medium text-crimson">Announcement</p>
          <h2 className="mt-2 font-display text-4xl font-normal text-bottle md:text-5xl">
            {activeAnn.title}
          </h2>
          <p className="mt-4 whitespace-pre-line text-lg font-light leading-relaxed text-bottle/90 md:text-2xl">
            {activeAnn.body}
          </p>
        </div>
      );
    }

    if (proj.centerMode === 'message') {
      return (
        <div className="lux-light w-full max-w-2xl border-t-4 border-emeraldLux px-8 py-10 text-center">
          {activeMsg.title && (
            <h2 className="font-display text-4xl font-normal text-bottle md:text-6xl">
              {activeMsg.title}
            </h2>
          )}
          {activeMsg.body && (
            <p className="mt-4 whitespace-pre-line text-lg font-light leading-relaxed text-bottle/90 md:text-2xl">
              {activeMsg.body}
            </p>
          )}
        </div>
      );
    }

    if (proj.centerMode === 'music' && activeMusic) {
      return (
        <div className="w-full max-w-xl border-y-2 border-emeraldLux bg-bottleDark/95 px-8 py-10 text-center">
          <p className="text-xs font-medium text-emeraldLux">Music request · Up next</p>
          <h2 className="mt-3 font-display text-4xl font-normal leading-tight text-white md:text-6xl">
            {activeMusic.song}
          </h2>
          {activeMusic.artist && (
            <p className="mt-2 text-xl font-light text-white/85 md:text-2xl">{activeMusic.artist}</p>
          )}
          <p className="mt-5 text-sm font-light text-white/70">
            Requested by <span className="font-medium text-white">@{activeMusic.username}</span>
          </p>
        </div>
      );
    }

    if (proj.centerMode === 'youtube' && activeYt.videoId) {
      if (preview) {
        // Avoid double-audio playback inside the admin laptop preview
        return (
          <div className="flex aspect-video w-full max-w-2xl flex-col items-center justify-center border border-crimson bg-bottleDark p-6 text-center">
            <p className="text-xs font-medium text-crimson">YouTube live on projector</p>
            <p className="mt-2 font-display text-2xl text-white">
              {activeYt.title || activeYt.videoId}
            </p>
            <p className="mt-1 text-[11px] font-light text-white/60">
              Preview muted so audio plays only on the projector
            </p>
          </div>
        );
      }
      let listParam = '';
      try {
        if (activeYt.url) {
          const parsedUrl = new URL(activeYt.url);
          const listId = parsedUrl.searchParams.get('list');
          if (listId && /^[A-Za-z0-9_-]+$/.test(listId)) {
            listParam = `&list=${encodeURIComponent(listId)}`;
          }
        }
      } catch {}
      return (
        <div className="w-full max-w-4xl space-y-2">
          <div className="aspect-video w-full overflow-hidden border border-white/30 bg-black">
            <iframe
              key={`${activeYt.videoId}-${listParam}`}
              src={`https://www.youtube-nocookie.com/embed/${activeYt.videoId}?autoplay=1&rel=0&modestbranding=1${listParam}`}
              title={activeYt.title || 'YouTube Video'}
              className="h-full w-full"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
            />
          </div>
          {activeYt.title && (
            <p className="text-center text-sm font-light text-white/80">{activeYt.title}</p>
          )}
        </div>
      );
    }

    if (proj.centerMode === 'party_code' && snapshot?.partyCode) {
      return (
        <div className="lux-light flex w-full max-w-xl flex-col items-center gap-5 border-t-4 border-emeraldLux px-8 py-8 text-center">
          <p className="text-xs font-medium tracking-widest text-emeraldLux">
            Scan to enter the party
          </p>
          <div className="border-2 border-bottle/20 bg-softWhite p-3">
            <PartyQrCode code={snapshot.partyCode} size={preview ? 120 : 280} />
          </div>
          <div>
            <p className="text-xs font-light text-bottle/70">Or open the app &amp; enter code</p>
            <div className="mt-1 font-display text-5xl tracking-[0.28em] text-bottle md:text-7xl">
              {snapshot.partyCode}
            </div>
          </div>
          <p className="text-xs font-light text-bottle/65">
            Ask for drinks &amp; request songs live from your phone
          </p>
        </div>
      );
    }

    if (proj.centerMode === 'welcome_guide' && snapshot?.partyCode) {
      return (
        <div className="lux-light grid w-full max-w-5xl items-center gap-8 border-t-4 border-crimson px-8 py-8 text-left md:grid-cols-12 md:px-10 md:py-10">
          {/* LEFT: QR + Party Code */}
          <div className="flex flex-col items-center gap-4 text-center md:col-span-5 md:border-r md:border-bottle/15 md:pr-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emeraldLux">
              Welcome to 2027
            </p>
            <div className="border-2 border-bottle/20 bg-softWhite p-3">
              <PartyQrCode code={snapshot.partyCode} size={preview ? 110 : 250} />
            </div>
            <div>
              <p className="text-xs font-light text-bottle/70">Party entry code</p>
              <div className="font-display text-5xl tracking-[0.26em] text-bottle md:text-6xl">
                {snapshot.partyCode}
              </div>
            </div>
            <p className="text-xs font-medium text-bottle/75">
              srrtth.github.io/christmas
            </p>
          </div>

          {/* RIGHT: Clear 3-step guest instructions */}
          <div className="space-y-5 md:col-span-7">
            <div>
              <p className="text-xs font-medium tracking-widest text-crimson">
                {snapshot?.appName || 'Sree Eshwara Nilayam'}
              </p>
              <h2 className="mt-1 font-display text-3xl font-normal leading-tight text-bottle md:text-5xl">
                How to join the fun tonight
              </h2>
            </div>

            <ol className="space-y-4">
              <li className="flex items-start gap-4 border-b border-bottle/15 pb-3.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-bottle font-display text-base text-white">
                  1
                </span>
                <div>
                  <p className="font-display text-lg text-bottle md:text-2xl">Scan &amp; enter the party</p>
                  <p className="text-xs font-light leading-relaxed text-bottle/80 md:text-base">
                    Scan the QR code (or open the app → <strong>Enter party</strong> → enter code{' '}
                    <strong>{snapshot.partyCode}</strong>). New? Sign up in 30 seconds!
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4 border-b border-bottle/15 pb-3.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-crimson font-display text-base text-white">
                  2
                </span>
                <div>
                  <p className="font-display text-lg text-bottle md:text-2xl">Ask for a drink 🍻</p>
                  <p className="text-xs font-light leading-relaxed text-bottle/80 md:text-base">
                    Inside the live party screen, tap <strong>Ask for a drink</strong> to pop up on the big screen (up to 5 per guest!).
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-4">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-emeraldLux font-display text-base text-white">
                  3
                </span>
                <div>
                  <p className="font-display text-lg text-bottle md:text-2xl">Request songs</p>
                  <p className="text-xs font-light leading-relaxed text-bottle/80 md:text-base">
                    From your <strong>Home</strong> screen, add songs straight to the DJ queue (up to 3 songs per hour).
                  </p>
                </div>
              </li>
            </ol>

            <p className="pt-1 text-xs font-light text-bottle/65 md:text-sm">
              Don’t forget to play <strong>Road to the Party</strong> &amp; finish your <strong>Drinks check</strong> from Home!
            </p>
          </div>
        </div>
      );
    }

    if (proj.centerMode === 'welcome_image') {
      const imgUrl =
        snapshot?.ephemeralImageDataUrl || activeMsg.imageUrl || PARTY_CONTENT.welcome.image;
      return (
        <div className="w-full max-w-3xl overflow-hidden border border-white/30 bg-bottleDark">
          <img
            src={imgUrl}
            alt="New Year Welcome"
            className="max-h-[60vh] w-full object-contain"
          />
        </div>
      );
    }

    return renderCountdownBlock(false);
  }

  return (
    <div
      className={`relative overflow-hidden bg-bottle text-white ${
        preview ? 'aspect-video w-full border border-white/25' : 'h-screen w-screen'
      } ${textScaleClass}`}
    >
      {!preview && <FestiveEffects mode={fireworksMode} />}

      {/* Static subtle backdrop in admin preview so preview stays silky-fast */}
      {preview && !isBlank && (
        <div className="pointer-events-none absolute inset-0 bg-bottle" aria-hidden="true" />
      )}

      {/* BLANK SCREEN MODE (overridden automatically at midnight!) */}
      {isBlank ? (
        <div className="absolute inset-0 bg-bottle" />
      ) : (
        <div className="relative z-10 h-full w-full" style={contentZoomStyle}>
          {isMidnight ? (
        /* MIDNIGHT OVERRIDE — overrides EVERYTHING */
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-8 text-center">
          <p className="text-sm font-light tracking-widest text-white/80 md:text-lg">
            1 January 2027 · 00:00 IST
          </p>
          <h1 className="mt-4 font-display text-6xl font-normal italic leading-tight text-white md:text-9xl">
            Happy New Year 2027!
          </h1>
          <p className="mt-6 text-lg font-light text-white/85 md:text-2xl">
            {snapshot?.appName || 'Sree Eshwara Nilayam'}
          </p>
        </div>
      ) : (
        /* MAIN 3-COLUMN STAGE */
        <div className="relative z-10 flex h-full w-full flex-col">
          {/* Compact docked countdown (top) */}
          {centerOccupied && proj.countdownPosition === 'top' && renderCountdownBlock(true)}

          <div className="grid min-h-0 flex-1 grid-cols-12 gap-4 px-5 py-5 md:gap-6 md:px-8 md:py-6">
            {/* LEFT: Registered Players Rail (auto-scroll) */}
            {showLeftRail && (
              <aside className="col-span-3 flex min-h-0 flex-col border-r border-white/20 pr-4">
                <div className="mb-3 flex items-baseline justify-between border-b border-white/15 pb-2">
                  <h3 className="font-display text-lg font-normal text-white md:text-2xl">
                    Players
                  </h3>
                  <span className="text-xs font-light tabular-nums text-white/70">
                    {players.length}
                  </span>
                </div>
                <div ref={railRef} className="min-h-0 flex-1 space-y-2.5 overflow-hidden pr-1">
                  {players.length === 0 ? (
                    <p className="text-xs font-light text-white/55">Waiting for guests…</p>
                  ) : (
                    players.map((p) => {
                      const img = photos[p.userId];
                      return (
                        <div key={p.userId} className="flex items-center gap-3">
                          {img ? (
                            <img
                              src={img}
                              alt={p.username}
                              className="h-9 w-9 shrink-0 border border-white/35 object-cover md:h-11 md:w-11"
                              style={{ borderRadius: '2px' }}
                            />
                          ) : (
                            <div
                              className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/30 bg-emeraldLux font-display text-xs text-white md:h-11 md:w-11"
                              style={{ borderRadius: '2px' }}
                            >
                              {p.username.slice(0, 2)}
                            </div>
                          )}
                          <span className="truncate text-sm font-light text-white/95 md:text-base">
                            @{p.username}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            )}

            {/* CENTER: Countdown OR Active Game / Message / Announcement / Music / Welcome Image */}
            <main
              className={`flex min-h-0 flex-col items-center justify-center px-2 ${
                showLeftRail && showRightRail
                  ? 'col-span-6'
                  : showLeftRail || showRightRail
                    ? 'col-span-9'
                    : 'col-span-12'
              }`}
            >
              {renderCenterContent()}
            </main>

            {/* RIGHT: Overall Leaderboard (5/3/1 pts, standard tie ranking) */}
            {showRightRail && (
              <aside className="col-span-3 flex min-h-0 flex-col border-l border-white/20 pl-4">
                <div className="mb-3 flex items-baseline justify-between border-b border-white/15 pb-2">
                  <h3 className="font-display text-lg font-normal text-white md:text-2xl">
                    Standings
                  </h3>
                  <span className="text-[11px] font-light text-white/65">5 · 3 · 1 pts</span>
                </div>
                <div className="min-h-0 flex-1 space-y-2 overflow-hidden">
                  {leaderboard.length === 0 ? (
                    <p className="text-xs font-light text-white/55">
                      Points appear after Game 1 results.
                    </p>
                  ) : (
                    leaderboard.slice(0, 12).map((row) => {
                      const img = photos[row.userId];
                      return (
                        <div
                          key={row.userId}
                          className={`flex items-center justify-between gap-2 border-b pb-2 transition-all duration-500 ${
                            row.rank === 1
                              ? 'border-crimson bg-crimson/15 px-2 py-1.5'
                              : 'border-white/15'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="w-6 shrink-0 font-display text-sm tabular-nums text-white/80 md:text-base">
                              #{row.rank}
                            </span>
                            {img ? (
                              <img
                                src={img}
                                alt={row.username}
                                className="h-7 w-7 shrink-0 border border-white/35 object-cover md:h-9 md:w-9"
                                style={{ borderRadius: '2px' }}
                              />
                            ) : (
                              <div
                                className="flex h-7 w-7 shrink-0 items-center justify-center border border-white/30 bg-pine font-display text-[10px] text-white md:h-9 md:w-9"
                                style={{ borderRadius: '2px' }}
                              >
                                {row.username.slice(0, 2)}
                              </div>
                            )}
                            <span className="truncate text-sm font-normal text-white md:text-base">
                              @{row.username}
                            </span>
                          </div>
                          <span className="shrink-0 font-display text-lg tabular-nums text-white md:text-2xl">
                            {row.points}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </aside>
            )}
          </div>

          {/* Compact docked countdown (bottom) */}
          {centerOccupied && proj.countdownPosition === 'bottom' && renderCountdownBlock(true)}

          {/* Subtle party entry code badge inside projector frame (never overlaps admin page!) */}
          {snapshot?.partyCode && (
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 border border-white/30 bg-bottleDark/90 px-4 py-1.5 text-center whitespace-nowrap">
              <span className="text-[11px] font-light text-white/75">Join party · Code </span>
              <span className="font-display text-lg tracking-[0.2em] text-white">
                {snapshot.partyCode}
              </span>
            </div>
          )}
        </div>
          )}
        </div>
      )}

      {/* ANIMATED GAME INTRO CURTAIN (2.8s when starting a game) */}
      {!isMidnight && !preview && introVisible && activeGame && (
        <div
          key={`intro-${proj.introAtMs}`}
          className="ny-intro-curtain pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-bottle/95 px-8 text-center"
        >
          <p className="text-sm font-medium tracking-[0.28em] text-emeraldLux md:text-lg">
            GAME {activeGame.order}
          </p>
          <div className="my-4 h-px w-24 bg-crimson" />
          <h2 className="font-display text-6xl font-normal leading-tight text-white md:text-8xl">
            {activeGame.name}
          </h2>
          {activeGame.rules && (
            <p className="mt-5 max-w-2xl text-lg font-light text-white/80 md:text-2xl">
              {activeGame.rules}
            </p>
          )}
        </div>
      )}

      {/* WINNER CELEBRATION PODIUM (+ fireworks barrage) */}
      {!isMidnight && !activeOverlay && celebrateGame && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-bottle/88 px-6 text-center">
          <p className="text-xs font-medium tracking-[0.28em] text-emeraldLux md:text-base">
            {celebrateGame.name} · Winners
          </p>
          <h2 className="mt-2 font-display text-4xl font-normal text-white md:text-7xl">
            Congratulations!
          </h2>
          <div className="ny-podium-rise mt-8 flex w-full max-w-3xl flex-wrap items-end justify-center gap-4 md:gap-6">
            {celebrateGame.results?.second && (
              <div className="w-44 border-t-4 border-white/60 bg-bottleDark/95 px-4 py-6 md:w-52">
                <p className="text-xs font-light text-white/75">2nd · +3 pts</p>
                <p className="mt-2 font-display text-2xl text-white md:text-3xl">
                  @{celebrateGame.results.second}
                </p>
              </div>
            )}
            {celebrateGame.results?.first && (
              <div className="w-52 border-t-4 border-crimson bg-crimson/25 px-5 py-9 md:w-64">
                <p className="text-xs font-medium tracking-widest text-white/90">1st · +5 pts</p>
                <p className="mt-2 font-display text-3xl text-white md:text-5xl">
                  @{celebrateGame.results.first}
                </p>
              </div>
            )}
            {celebrateGame.results?.third && (
              <div className="w-44 border-t-4 border-emeraldLux bg-bottleDark/95 px-4 py-5 md:w-52">
                <p className="text-xs font-light text-white/75">3rd · +1 pt</p>
                <p className="mt-2 font-display text-2xl text-white md:text-3xl">
                  @{celebrateGame.results.third}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* GUEST DRINK REQUEST OVERLAY (3s + 1.0x sound cue) */}
      {!isMidnight && activeOverlay === 'guest_drink' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-crimson/95 px-6 text-center">
          <p className="text-sm font-medium tracking-widest text-white/85 md:text-xl">
            Drink request
          </p>
          <div className="mt-2 animate-pulse font-display text-5xl font-normal text-white md:text-8xl">
            @{proj.overlayUsername || 'Guest'} wants a drink! 🍻
          </div>
          <p className="mt-4 text-lg font-light text-white/90 md:text-2xl">
            Someone pour them one right now!
          </p>
        </div>
      )}

      {/* DRINK! / STOP DRINKING! OVERLAY (above stage, below midnight override) */}
      {!isMidnight && activeOverlay === 'drink' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-crimson/95 px-6 text-center">
          <div className="animate-pulse font-display text-7xl font-medium tracking-wide text-white md:text-[10rem]">
            DRINK! 🍻
          </div>
          <p className="mt-4 text-xl font-light text-white/90 md:text-3xl">
            Bottoms up, everyone!
          </p>
        </div>
      )}

      {!isMidnight && activeOverlay === 'stop' && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-emeraldLux/95 px-6 text-center">
          <div className="font-display text-6xl font-normal text-white md:text-9xl">
            Stop drinking!
          </div>
          <p className="mt-4 text-lg font-light text-white/90 md:text-2xl">
            Back to the party in a moment…
          </p>
        </div>
      )}
    </div>
  );
}
