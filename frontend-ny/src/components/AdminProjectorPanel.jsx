import React, { useEffect, useRef, useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';
import { tabMirrorSender } from '../utils/tabMirror';
import { drinkAudio } from '../utils/drinkAudio';
import ProjectorStage from './ProjectorStage';
import PartyQrCode from './PartyQrCode';

function extractYouTubeId(input) {
  const s = String(input || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : '';
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const m = /\/(embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/.exec(u.pathname);
      if (m) return m[2];
    }
  } catch {
    const m = /(?:v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(s);
    if (m) return m[1];
  }
  return '';
}

function extractYouTubeListId(input) {
  try {
    const u = new URL(String(input || '').trim());
    const list = u.searchParams.get('list');
    return list && /^[A-Za-z0-9_-]+$/.test(list) ? list : '';
  } catch {
    return '';
  }
}

function buildYouTubeOpenUrl(input) {
  const s = String(input || '').trim();
  if (!s) return 'https://www.youtube.com';
  if (/^https?:\/\//i.test(s)) return s;
  const id = extractYouTubeId(s);
  if (id) return `https://www.youtube.com/watch?v=${id}`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(s)}`;
}

/**
 * Resizes an uploaded one-time welcome image purely in the browser (never uploaded to Drive/DB).
 */
function readImageAsCompactDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format.'));
      img.onload = () => {
        const maxDim = 1280;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const scale = maxDim / Math.max(w, h);
          w = Math.round(w * scale);
          h = Math.round(h * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

export default function AdminProjectorPanel({
  partyState,
  onPartyUpdate,
  onOpenProjector,
  onToast,
  onAuthError,
}) {
  const [busy, setBusy] = useState(false);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [welcomeImgUrl, setWelcomeImgUrl] = useState('');
  const [ephemeralPreview, setEphemeralPreview] = useState('');
  const [selectedAnnId, setSelectedAnnId] = useState('');
  const [ytInput, setYtInput] = useState('');
  const [ytTitle, setYtTitle] = useState('');
  const [mirrorActive, setMirrorActive] = useState(() => tabMirrorSender.isActive());
  const [mirrorVisible, setMirrorVisible] = useState(() => tabMirrorSender.isVisible());
  const [mirrorLabel, setMirrorLabel] = useState('');
  const [showQrPreview, setShowQrPreview] = useState(false);
  const projectorAudioUnlockedRef = useRef(false);

  // Track whether #/projector tab is open & audio-unlocked so DRINK! plays once with zero echo
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return undefined;
    const ch = new BroadcastChannel('ny_party_audio_state_v1');
    const onMsg = (ev) => {
      if (ev?.data?.type === 'PROJECTOR_AUDIO') {
        projectorAudioUnlockedRef.current = Boolean(ev.data.unlocked);
      }
    };
    ch.addEventListener('message', onMsg);
    try {
      ch.postMessage({ type: 'PING' });
    } catch {}
    return () => {
      ch.removeEventListener('message', onMsg);
      ch.close();
    };
  }, []);

  async function handleStartMirror() {
    try {
      const label = await tabMirrorSender.start((active, tabName, visible) => {
        setMirrorActive(active);
        setMirrorLabel(tabName || '');
        if (typeof visible === 'boolean') setMirrorVisible(visible);
      });
      setMirrorActive(true);
      setMirrorVisible(true);
      setMirrorLabel(label);
      onToast?.({ type: 'success', message: `Mirroring "${label}" live to projector!` });
    } catch (err) {
      if (err?.name !== 'NotAllowedError') {
        onToast?.({ type: 'error', message: err.message });
      }
    }
  }

  function handleToggleMirrorOverlay() {
    if (!mirrorActive) {
      handleStartMirror();
      return;
    }
    const next = tabMirrorSender.setVisible(!mirrorVisible);
    setMirrorVisible(next);
    onToast?.({
      type: 'info',
      message: next
        ? 'YouTube overlay ON (shown on projector)'
        : 'YouTube overlay OFF (music keeps playing in background)',
    });
  }

  function handleStopMirror() {
    tabMirrorSender.stop();
    setMirrorActive(false);
    setMirrorVisible(false);
    setMirrorLabel('');
    onToast?.({ type: 'info', message: 'Stopped tab mirror — projector returned to previous screen.' });
  }

  const snapshot = partyState?.snapshot || null;
  const proj = partyState?.partyNight?.projector || {
    toggles: { showPlayers: true, showLeaderboard: true, showCountdown: true, showFireworks: true },
    countdownPosition: 'top',
    fireworksIntensity: 'rich',
    textSize: 'md',
    zoom: 1,
    centerMode: 'countdown',
    overlay: null,
    fakeNowIso: null,
  };
  const currentZoom =
    typeof proj.zoom === 'number' && isFinite(proj.zoom)
      ? Math.max(0.5, Math.min(1.5, Math.round(proj.zoom * 100) / 100))
      : 1;
  const adjustZoom = (delta) => {
    const next = Math.max(0.5, Math.min(1.5, Math.round((currentZoom + delta) * 20) / 20));
    patchProjector({ zoom: next });
  };
  const announcements = partyState?.announcements || [];
  const musicRequests = partyState?.partyNight?.musicRequests || [];
  const drinkRequests = partyState?.partyNight?.drinkRequests || [];
  const partyCode = partyState?.partyNight?.partyCode || snapshot?.partyCode || '—';
  const isCodeShown = proj.centerMode === 'party_code';
  const isWelcomeGuideShown = proj.centerMode === 'welcome_guide';

  async function patchProjector(patch, optimisticLabel = '') {
    // Guarantee sound plays on laptop/projector speakers when Admin presses DRINK!
    // If #/projector isn't unlocked yet, play directly inside this user click gesture (zero echo!).
    if (patch.overlay === 'drink' && !projectorAudioUnlockedRef.current) {
      drinkAudio.play('admin');
    }

    // Optimistically push to the extended display IMMEDIATELY (<10 ms) before Apps Script responds!
    if (snapshot && !patch.resetToDefault) {
      const nextProj = {
        ...snapshot.projector,
        ...patch,
        toggles: patch.toggles
          ? { ...snapshot.projector.toggles, ...patch.toggles }
          : snapshot.projector.toggles,
      };
      if (patch.overlay === 'drink') {
        nextProj.overlayUsername = '';
        nextProj.overlayEndsAtMs = null;
        nextProj.drinkCue = {
          id: `opt_${Date.now()}`,
          kind: 'admin',
          username: '',
          atMs: Date.now(),
        };
      } else if (patch.overlay === 'stop') {
        nextProj.overlayEndsAtMs = Date.now() + 4000;
      } else if (patch.overlay === null) {
        nextProj.overlayEndsAtMs = null;
      }
      const nextSnap = {
        ...snapshot,
        projector: nextProj,
        rev: (snapshot.rev || 0) + 1,
      };
      if (patch.activeAnnouncementId) {
        const ann = announcements.find((a) => a.id === patch.activeAnnouncementId);
        if (ann) nextSnap.activeAnnouncement = { id: ann.id, title: ann.title, body: ann.body };
      }
      if (patch.activeMusicRequestId) {
        const mr = musicRequests.find((m) => m.id === patch.activeMusicRequestId);
        if (mr) nextSnap.activeMusic = mr;
      }
      broadcastProjectorSnapshot(nextSnap);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, projector: nextProj },
              snapshot: nextSnap,
            }
          : prev
      );
    }

    setBusy(true);
    try {
      const res = await apiCall('admin.updateProjectorState', patch, { scope: 'admin' });
      if (res?.snapshot) {
        broadcastProjectorSnapshot(res.snapshot);
        onPartyUpdate?.((prev) =>
          prev
            ? {
                ...prev,
                partyNight: { ...prev.partyNight, projector: res.projector },
                snapshot: res.snapshot,
              }
            : prev
        );
      }
      if (optimisticLabel) onToast?.({ type: 'success', message: optimisticLabel });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateCode() {
    if (!window.confirm('Generate a new 4-digit party code? Guests will need to re-enter it.')) return;
    setBusy(true);
    try {
      const res = await apiCall('admin.regeneratePartyCode', {}, { scope: 'admin' });
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, partyCode: res.partyCode },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
      onToast?.({ type: 'success', message: `New party code: ${res.partyCode}` });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function updateDrinkRequestStatus(id, status) {
    setBusy(true);
    try {
      const res = await apiCall('admin.updateDrinkRequest', { id, status }, { scope: 'admin' });
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, drinkRequests: res.drinkRequests },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function updateMusicStatus(id, status, showOnScreen = false) {
    setBusy(true);
    try {
      const res = await apiCall('admin.updateMusicRequest', { id, status }, { scope: 'admin' });
      if (res?.snapshot) {
        broadcastProjectorSnapshot(res.snapshot);
        onPartyUpdate?.((prev) =>
          prev
            ? {
                ...prev,
                partyNight: { ...prev.partyNight, musicRequests: res.musicRequests },
                snapshot: res.snapshot,
              }
            : prev
        );
      }
      if (showOnScreen) {
        await patchProjector({ centerMode: 'music', activeMusicRequestId: id }, 'Showing song on projector!');
      }
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleOneTimeImageUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readImageAsCompactDataUrl(file);
      setEphemeralPreview(dataUrl);
      // Broadcast directly to projector over local BroadcastChannel — NEVER saved to Drive or DB!
      if (snapshot) {
        const nextSnap = {
          ...snapshot,
          projector: { ...snapshot.projector, centerMode: 'welcome_image', overlay: null },
          ephemeralImageDataUrl: dataUrl,
          rev: (snapshot.rev || 0) + 1,
        };
        broadcastProjectorSnapshot(nextSnap);
        onPartyUpdate?.((prev) =>
          prev
            ? {
                ...prev,
                partyNight: {
                  ...prev.partyNight,
                  projector: { ...prev.partyNight.projector, centerMode: 'welcome_image', overlay: null },
                },
                snapshot: nextSnap,
              }
            : prev
        );
      }
      // Persist only centerMode (NOT the image bytes) so projector stays on welcome_image
      apiCall(
        'admin.updateProjectorState',
        { centerMode: 'welcome_image', overlay: null, activeMessage: { title: '', body: '', imageUrl: '' } },
        { scope: 'admin' }
      ).catch(() => {});
      onToast?.({ type: 'success', message: 'One-time image shown on projector (not saved to DB)!' });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    }
  }

  async function handleResetDefault() {
    if (!window.confirm('Reset the projector screen back to the default countdown view?')) return;
    setEphemeralPreview('');
    await patchProjector({ resetToDefault: true }, 'Projector reset to default.');
  }

  const parsedYtId = extractYouTubeId(ytInput);
  const parsedYtListId = extractYouTubeListId(ytInput);
  const isYtOnProjector = proj.centerMode === 'youtube';

  return (
    <div className="space-y-8">
      {/* Top row: Live scaled preview + DRINK/STOP big buttons */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-light text-white/70">Live preview</p>
              <h2 className="font-display text-2xl font-normal text-white">Projector stage</h2>
            </div>
            <button
              type="button"
              onClick={onOpenProjector}
              className="btn-ghost px-4 py-2 text-xs"
            >
              Open full projector window
            </button>
          </div>
          <ProjectorStage
            snapshot={snapshot}
            preview
            scope="admin"
            mirrorActive={mirrorActive}
            mirrorVisible={mirrorVisible}
          />
          <p className="text-[11px] font-light text-white/60">
            Extended display syncs instantaneously (&lt;10 ms) via BroadcastChannel + saves to server for refreshes and second devices.
          </p>
        </div>

        {/* Big action buttons + Party Entry Code */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-4">
          <div className="space-y-3 border border-emeraldLux bg-bottleDark px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-light text-white/70">Projector entry code</p>
                <p className="font-display text-3xl tracking-[0.22em] text-white">{partyCode}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleRegenerateCode}
                className="btn-ghost px-3 py-1.5 text-xs"
              >
                New code
              </button>
            </div>

            <button
              type="button"
              onClick={() =>
                patchProjector(
                  { centerMode: isWelcomeGuideShown ? 'countdown' : 'welcome_guide', overlay: null },
                  isWelcomeGuideShown
                    ? 'Welcome guide hidden from projector'
                    : 'Showing Welcome guide + QR on projector!'
                )
              }
              className={`w-full py-2.5 text-xs font-medium transition-opacity hover:opacity-90 ${
                isWelcomeGuideShown
                  ? 'bg-crimson text-white'
                  : 'border border-white/40 bg-white text-bottle'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {isWelcomeGuideShown ? 'Hide welcome guide' : 'Show welcome guide + QR'}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() =>
                  patchProjector(
                    { centerMode: isCodeShown ? 'countdown' : 'party_code', overlay: null },
                    isCodeShown ? 'Code hidden from projector' : 'Showing Code + QR on projector!'
                  )
                }
                className={`py-2.5 text-xs font-medium transition-opacity hover:opacity-90 ${
                  isCodeShown ? 'bg-crimson text-white' : 'bg-emeraldLux text-white'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {isCodeShown ? 'Hide code on screen' : 'Show code + QR'}
              </button>
              <button
                type="button"
                onClick={() => setShowQrPreview((v) => !v)}
                className="btn-ghost py-2.5 text-xs"
              >
                {showQrPreview ? 'Hide QR here' : 'Preview QR'}
              </button>
            </div>

            {showQrPreview && partyCode && partyCode !== '—' && (
              <div className="flex justify-center border-t border-white/15 pt-3">
                <PartyQrCode code={partyCode} size={156} />
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-white/15 pt-2">
              <button
                type="button"
                onClick={() => drinkAudio.play('admin')}
                className="border border-white/25 py-1.5 text-[11px] text-white/85 hover:border-white"
                style={{ borderRadius: '2px' }}
              >
                Test admin cue (1:10)
              </button>
              <button
                type="button"
                onClick={() => drinkAudio.play('guest')}
                className="border border-white/25 py-1.5 text-[11px] text-white/85 hover:border-white"
                style={{ borderRadius: '2px' }}
              >
                Test guest cue (1:18–1:21)
              </button>
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-xs font-light text-white/70">Instant party cues</p>
            <button
              type="button"
              onClick={() => patchProjector({ overlay: 'drink' }, 'DRINK! overlay live')}
              className="w-full bg-crimson py-6 font-display text-3xl text-white transition-opacity hover:opacity-90"
              style={{ borderRadius: '2px' }}
            >
              DRINK! 🍻
            </button>
            <button
              type="button"
              onClick={() => patchProjector({ overlay: 'stop' }, 'Stop drinking! (auto-returns in 4s)')}
              className="w-full bg-emeraldLux py-5 font-display text-2xl text-white transition-opacity hover:opacity-90"
              style={{ borderRadius: '2px' }}
            >
              Stop (4s)
            </button>
            <button
              type="button"
              onClick={handleToggleMirrorOverlay}
              className={`w-full border py-3.5 text-sm font-medium transition-colors ${
                mirrorActive && mirrorVisible
                  ? 'border-crimson bg-crimson text-white'
                  : mirrorActive
                    ? 'border-emeraldLux bg-bottleDark text-emeraldLux hover:bg-emeraldLux hover:text-white'
                    : 'border-white/35 bg-bottleDark text-white hover:border-white'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {mirrorActive
                ? mirrorVisible
                  ? 'YouTube overlay: ON (click to hide)'
                  : 'YouTube overlay: OFF (click to show)'
                : 'YouTube overlay: OFF (pick tab)'}
            </button>
            <button
              type="button"
              onClick={() =>
                patchProjector({ centerMode: 'countdown', overlay: null }, 'Back to countdown')
              }
              className="btn-ghost w-full py-3 text-sm"
            >
              Return to countdown
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 border-t border-white/20 pt-4">
            <button
              type="button"
              onClick={() => patchProjector({ centerMode: 'blank' }, 'Projector blanked')}
              className="btn-ghost py-3 text-xs"
            >
              Blank screen
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleResetDefault}
              className="border border-crimson/60 py-3 text-xs text-white hover:bg-crimson/20"
              style={{ borderRadius: '2px' }}
            >
              Reset default
            </button>
            <button
              type="button"
              onClick={() =>
                patchProjector(
                  { fakeNowIso: proj.fakeNowIso ? null : '2027-01-01T00:00:00+05:30' },
                  proj.fakeNowIso ? 'Exited fake midnight test' : 'Fake midnight override ON!'
                )
              }
              className={`col-span-2 border py-2.5 text-xs ${
                proj.fakeNowIso
                  ? 'border-crimson bg-crimson text-white'
                  : 'border-white/30 text-white/85 hover:border-white'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {proj.fakeNowIso ? 'Stop midnight test (restore real clock)' : 'Test midnight override'}
            </button>
          </div>
        </div>
      </div>

      {/* Layout toggles & display tuning */}
      <section className="grid gap-6 border-y border-white/20 py-6 md:grid-cols-3">
        <div className="space-y-3">
          <p className="text-xs font-medium text-white/75">Show / hide sections</p>
          <div className="grid grid-cols-2 gap-2">
            {[
              { key: 'showPlayers', label: 'Players' },
              { key: 'showLeaderboard', label: 'Leaderboard' },
              { key: 'showCountdown', label: 'Countdown' },
              { key: 'showFireworks', label: 'Fireworks' },
            ].map((item) => {
              const on = proj.toggles?.[item.key] !== false;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => patchProjector({ toggles: { [item.key]: !on } })}
                  className={`border py-2.5 text-xs transition-colors ${
                    on
                      ? 'border-emeraldLux bg-emeraldLux text-white'
                      : 'border-white/25 bg-bottleDark text-white/60 hover:border-white'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {item.label}: {on ? 'On' : 'Off'}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-white/75">Countdown position &amp; text size</p>
          <div className="flex gap-2">
            {['top', 'bottom'].map((pos) => (
              <button
                key={pos}
                type="button"
                onClick={() => patchProjector({ countdownPosition: pos })}
                className={`flex-1 border py-2.5 text-xs capitalize ${
                  proj.countdownPosition === pos
                    ? 'border-white bg-white text-bottle font-medium'
                    : 'border-white/25 text-white/80 hover:border-white'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {pos}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {[
              { id: 'sm', label: 'Small text' },
              { id: 'md', label: 'Normal' },
              { id: 'lg', label: 'Large text' },
            ].map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => patchProjector({ textSize: sz.id })}
                className={`flex-1 border py-2.5 text-xs ${
                  proj.textSize === sz.id
                    ? 'border-white bg-white text-bottle font-medium'
                    : 'border-white/25 text-white/80 hover:border-white'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {sz.label}
              </button>
            ))}
          </div>
          <div className="space-y-1.5 pt-1">
            <p className="text-[11px] font-light text-white/65">
              Projector zoom (fit screen if edges get clipped)
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => adjustZoom(-0.05)}
                disabled={currentZoom <= 0.5}
                className="flex-1 border border-white/35 bg-bottleDark py-2 font-display text-xl text-white hover:border-white disabled:opacity-40"
                style={{ borderRadius: '2px' }}
                aria-label="Zoom out projector"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => patchProjector({ zoom: 1 })}
                className="min-w-[78px] border border-emeraldLux bg-emeraldLux/25 px-3 py-2 text-center text-sm font-medium tabular-nums text-white hover:bg-emeraldLux/40"
                style={{ borderRadius: '2px' }}
                title="Click to reset zoom to 100%"
              >
                {Math.round(currentZoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => adjustZoom(0.05)}
                disabled={currentZoom >= 1.5}
                className="flex-1 border border-white/35 bg-bottleDark py-2 font-display text-xl text-white hover:border-white disabled:opacity-40"
                style={{ borderRadius: '2px' }}
                aria-label="Zoom in projector"
              >
                +
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-medium text-white/75">Fireworks intensity</p>
          <div className="grid grid-cols-2 gap-2">
            {['off', 'subtle', 'rich', 'barrage'].map((fw) => (
              <button
                key={fw}
                type="button"
                onClick={() => patchProjector({ fireworksIntensity: fw })}
                className={`border py-2.5 text-xs capitalize ${
                  proj.fireworksIntensity === fw
                    ? 'border-crimson bg-crimson text-white font-medium'
                    : 'border-white/25 text-white/80 hover:border-white'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {fw}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Center content launchers */}
      <section className="grid gap-6 md:grid-cols-3">
        <div className="lux-light space-y-3 p-5">
          <h3 className="font-display text-xl text-bottle">Custom message</h3>
          <input
            type="text"
            maxLength={120}
            placeholder="Headline"
            value={msgTitle}
            onChange={(e) => setMsgTitle(e.target.value)}
            className="input-light text-sm"
          />
          <textarea
            rows={2}
            maxLength={500}
            placeholder="Message text"
            value={msgBody}
            onChange={(e) => setMsgBody(e.target.value)}
            className="input-light text-sm"
          />
          <button
            type="button"
            onClick={() =>
              patchProjector(
                {
                  centerMode: 'message',
                  activeMessage: { title: msgTitle.trim(), body: msgBody.trim(), imageUrl: '' },
                },
                'Custom message shown!'
              )
            }
            disabled={!msgTitle.trim() && !msgBody.trim()}
            className="btn-primary w-full py-2.5 text-xs"
          >
            Show message
          </button>
        </div>

        <div className="lux-light space-y-3 p-5">
          <h3 className="font-display text-xl text-bottle">Show announcement</h3>
          <select
            value={selectedAnnId}
            onChange={(e) => setSelectedAnnId(e.target.value)}
            className="input-light text-sm"
          >
            <option value="">Pick an announcement…</option>
            {announcements.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!selectedAnnId}
            onClick={() =>
              patchProjector(
                { centerMode: 'announcement', activeAnnouncementId: selectedAnnId },
                'Announcement shown!'
              )
            }
            className="btn-secondary w-full py-2.5 text-xs"
          >
            Show announcement
          </button>
        </div>

        <div className="lux-light space-y-3 p-5">
          <h3 className="font-display text-xl text-bottle">Welcome image</h3>
          <label
            className="flex cursor-pointer items-center justify-center border border-dashed border-bottle/45 bg-ivoryTint px-3 py-2.5 text-center text-xs font-medium text-bottle hover:border-bottle"
            style={{ borderRadius: '2px' }}
          >
            Upload image (one-time, not saved)
            <input
              type="file"
              accept="image/*"
              onChange={handleOneTimeImageUpload}
              className="hidden"
            />
          </label>
          {ephemeralPreview && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-emeraldLux">
              <span>Live on projector (local only)</span>
              <button
                type="button"
                onClick={() => {
                  setEphemeralPreview('');
                  patchProjector({ centerMode: 'countdown', overlay: null }, 'Cleared one-time image');
                }}
                className="border-b border-bottle/35 text-bottle hover:border-bottle"
              >
                Clear
              </button>
            </div>
          )}
          <input
            type="url"
            placeholder="Or image URL (blank = default welcome)"
            value={welcomeImgUrl}
            onChange={(e) => setWelcomeImgUrl(e.target.value)}
            className="input-light text-sm"
          />
          <button
            type="button"
            onClick={() => {
              setEphemeralPreview('');
              patchProjector(
                {
                  centerMode: 'welcome_image',
                  activeMessage: { title: '', body: '', imageUrl: welcomeImgUrl.trim() },
                },
                'Welcome image shown!'
              );
            }}
            className="btn-primary w-full py-2.5 text-xs"
          >
            Show welcome URL
          </button>
        </div>
      </section>

      {/* Live Chrome Tab Mirror (REAL YouTube browsing/playlists/audio straight to projector!) */}
      <section className="border-2 border-emeraldLux bg-bottleDark p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-emeraldLux">Live YouTube &amp; any tab mirror</p>
            <h3 className="font-display text-2xl font-normal text-white">
              Share your YouTube Chrome tab onto the projector
            </h3>
            <p className="mt-1 text-xs font-light text-white/75">
              Open real YouTube in a Chrome tab, browse &amp; play anything (even embed-blocked videos or mixes), and mirror it live at 60 fps right onto the projector stage.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.open('https://www.youtube.com', '_blank', 'noopener,noreferrer')}
              className="btn-ghost px-4 py-2.5 text-xs"
            >
              1. Open YouTube tab
            </button>
            {mirrorActive ? (
              <button
                type="button"
                onClick={handleStopMirror}
                className="btn-primary px-5 py-2.5 text-xs"
              >
                Stop mirroring
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartMirror}
                className="btn-secondary px-5 py-2.5 text-xs"
              >
                2. Mirror YouTube tab to projector
              </button>
            )}
          </div>
        </div>
        {mirrorActive && (
          <div className="border-l-4 border-crimson bg-crimson/15 px-4 py-2.5 text-xs text-white">
            <strong>Live on projector:</strong> {mirrorLabel || 'Chrome tab'} — control play, pause, and search directly in your YouTube tab. Audio plays straight from that tab (mirror is muted to avoid echo).
          </div>
        )}
      </section>

      {/* Optional single-video URL embedder */}
      <section className="lux-light space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-crimson">Video &amp; music player</p>
            <h3 className="font-display text-2xl text-bottle">YouTube viewer</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!parsedYtId && !isYtOnProjector}
              onClick={() => {
                if (isYtOnProjector) {
                  patchProjector({ centerMode: 'countdown', overlay: null }, 'YouTube hidden from projector');
                  return;
                }
                patchProjector(
                  {
                    centerMode: 'youtube',
                    overlay: null,
                    activeYoutube: {
                      videoId: parsedYtId,
                      url: ytInput.trim(),
                      title: ytTitle.trim(),
                    },
                  },
                  'Showing YouTube live on projector!'
                );
              }}
              className={`border px-4 py-2 text-xs font-medium transition-colors disabled:opacity-40 ${
                isYtOnProjector
                  ? 'border-crimson bg-crimson text-white'
                  : 'border-emeraldLux bg-emeraldLux text-white'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {isYtOnProjector ? 'Projector: ON (click to hide)' : 'Show on projector: OFF'}
            </button>
            <a
              href="https://www.youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="border border-bottle/35 px-3 py-2 text-xs text-bottle hover:border-bottle"
              style={{ borderRadius: '2px' }}
            >
              Open YouTube tab
            </a>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <input
            type="text"
            placeholder="Paste YouTube link, video ID, or song search…"
            value={ytInput}
            onChange={(e) => setYtInput(e.target.value)}
            className="input-light text-sm md:col-span-6"
          />
          <input
            type="text"
            maxLength={120}
            placeholder="Optional label on screen"
            value={ytTitle}
            onChange={(e) => setYtTitle(e.target.value)}
            className="input-light text-sm md:col-span-3"
          />
          <div className="flex gap-2 md:col-span-3">
            <button
              type="button"
              onClick={() =>
                window.open(buildYouTubeOpenUrl(ytInput), '_blank', 'noopener,noreferrer')
              }
              className="btn-primary flex-1 px-3 py-2.5 text-xs"
            >
              {parsedYtId ? 'Chrome tab' : 'Search YT tab'}
            </button>
          </div>
        </div>

        {/* Inline YouTube player bar right inside Admin (paused while live on projector to avoid double audio) */}
        {parsedYtId ? (
          isYtOnProjector ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-crimson bg-ivoryTint px-4 py-3 text-xs text-bottle">
              <span>
                <strong>Playing live on the projector</strong> — admin preview paused so audio doesn’t echo twice.
              </span>
              <button
                type="button"
                onClick={() =>
                  window.open(buildYouTubeOpenUrl(ytInput), '_blank', 'noopener,noreferrer')
                }
                className="border-b border-bottle/40 pb-0.5 font-medium text-bottle hover:border-bottle"
              >
                Open in Chrome tab
              </button>
            </div>
          ) : (
            <div className="aspect-video w-full max-w-2xl overflow-hidden border border-bottle/25 bg-black">
              <iframe
                key={`admin-yt-${parsedYtId}-${parsedYtListId}`}
                src={`https://www.youtube-nocookie.com/embed/${parsedYtId}?rel=0&modestbranding=1${
                  parsedYtListId ? `&list=${encodeURIComponent(parsedYtListId)}` : ''
                }`}
                title={ytTitle || 'YouTube preview'}
                className="h-full w-full"
                allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                allowFullScreen
              />
            </div>
          )
        ) : (
          <p className="text-[11px] font-light text-bottle/65">
            Paste a YouTube link to load the player bar right here, then toggle{' '}
            <strong>Show on projector</strong> to push it to the big screen. If a video blocks embeds, click <strong>Chrome tab</strong>.
          </p>
        )}
      </section>

      {/* Live Guest Drink Requests Queue */}
      <section className="border-t border-white/20 pt-6">
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <p className="text-xs font-light text-white/70">Live from Enter party button</p>
            <h3 className="font-display text-2xl font-normal text-white">
              Drink requests ({drinkRequests.length})
            </h3>
          </div>
        </div>
        {drinkRequests.length === 0 ? (
          <p className="border-y border-white/15 py-5 text-center text-sm font-light text-white/60">
            No drink requests yet — guests tap “Ask for a drink” after entering code {partyCode}.
          </p>
        ) : (
          <div className="divide-y divide-white/15 border-y border-white/20">
            {drinkRequests.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div>
                  <span className="font-medium text-white">@{d.username}</span>{' '}
                  <span className="text-white/70">asked for a drink 🍻</span>
                  <div className="text-xs font-light text-white/55">{d.status}</div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateDrinkRequestStatus(d.id, 'served')}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Served
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateDrinkRequestStatus(d.id, 'dismissed')}
                    className="border border-crimson/50 px-3 py-1.5 text-xs text-white/80 hover:bg-crimson/20"
                    style={{ borderRadius: '2px' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* DJ Music Request Queue (submitted from Guest Home tab, 3/hour limit) */}
      <section className="border-t border-white/20 pt-6">
        <div className="mb-4 flex items-baseline justify-between">
          <div>
            <p className="text-xs font-light text-white/70">Live DJ queue (max 3/hr per guest)</p>
            <h3 className="font-display text-2xl font-normal text-white">
              Music requests ({musicRequests.length})
            </h3>
          </div>
        </div>
        {musicRequests.length === 0 ? (
          <p className="border-y border-white/15 py-6 text-center text-sm font-light text-white/60">
            No song requests yet — guests can request songs right from their Home screen.
          </p>
        ) : (
          <div className="divide-y divide-white/15 border-y border-white/20">
            {musicRequests.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium text-white">{m.song}</span>
                  {m.artist ? <span className="text-white/65"> · {m.artist}</span> : null}
                  <div className="text-xs font-light text-white/55">
                    @{m.username} · {m.status}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(
                      `${m.song} ${m.artist || ''}`.trim()
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="border border-white/35 px-3 py-1.5 text-xs text-white hover:border-white"
                    style={{ borderRadius: '2px' }}
                  >
                    YouTube
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateMusicStatus(m.id, 'playing', true)}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Show &amp; play
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateMusicStatus(m.id, 'played', false)}
                    className="btn-ghost px-3 py-1.5 text-xs"
                  >
                    Played
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => updateMusicStatus(m.id, 'dismissed', false)}
                    className="border border-crimson/50 px-3 py-1.5 text-xs text-white/80 hover:bg-crimson/20"
                    style={{ borderRadius: '2px' }}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
