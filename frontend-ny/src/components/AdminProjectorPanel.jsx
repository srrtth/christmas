import React, { useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';
import ProjectorStage from './ProjectorStage';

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

function buildYouTubeOpenUrl(input) {
  const s = String(input || '').trim();
  if (!s) return 'https://www.youtube.com';
  if (/^https?:\/\//i.test(s)) return s;
  const id = extractYouTubeId(s);
  if (id) return `https://www.youtube.com/watch?v=${id}`;
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(s)}`;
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
  const [selectedAnnId, setSelectedAnnId] = useState('');
  const [ytInput, setYtInput] = useState('');
  const [ytTitle, setYtTitle] = useState('');

  const snapshot = partyState?.snapshot || null;
  const proj = partyState?.partyNight?.projector || {
    toggles: { showPlayers: true, showLeaderboard: true, showCountdown: true, showFireworks: true },
    countdownPosition: 'top',
    fireworksIntensity: 'rich',
    textSize: 'md',
    centerMode: 'countdown',
    overlay: null,
    fakeNowIso: null,
  };
  const announcements = partyState?.announcements || [];
  const musicRequests = partyState?.partyNight?.musicRequests || [];

  async function patchProjector(patch, optimisticLabel = '') {
    // Optimistically push to the extended display IMMEDIATELY (<10 ms) before Apps Script responds!
    if (snapshot && !patch.resetToDefault) {
      const nextProj = {
        ...snapshot.projector,
        ...patch,
        toggles: patch.toggles
          ? { ...snapshot.projector.toggles, ...patch.toggles }
          : snapshot.projector.toggles,
      };
      if (patch.overlay === 'stop') {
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

  async function handleResetDefault() {
    if (!window.confirm('Reset the projector screen back to the default countdown view?')) return;
    await patchProjector({ resetToDefault: true }, 'Projector reset to default.');
  }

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
          <ProjectorStage snapshot={snapshot} preview scope="admin" />
          <p className="text-[11px] font-light text-white/60">
            Extended display syncs instantaneously (&lt;10 ms) via BroadcastChannel + saves to server for refreshes and second devices.
          </p>
        </div>

        {/* Big action buttons */}
        <div className="flex flex-col justify-between gap-4 lg:col-span-4">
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
          <input
            type="url"
            placeholder="Image URL (blank = default welcome)"
            value={welcomeImgUrl}
            onChange={(e) => setWelcomeImgUrl(e.target.value)}
            className="input-light text-sm"
          />
          <button
            type="button"
            onClick={() =>
              patchProjector(
                {
                  centerMode: 'welcome_image',
                  activeMessage: { title: '', body: '', imageUrl: welcomeImgUrl.trim() },
                },
                'Welcome image shown!'
              )
            }
            className="btn-primary w-full py-2.5 text-xs"
          >
            Show welcome image
          </button>
        </div>
      </section>

      {/* YouTube Viewer & Quick Chrome Tab Launcher */}
      <section className="lux-light space-y-4 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-crimson">Video &amp; music player</p>
            <h3 className="font-display text-2xl text-bottle">YouTube viewer</h3>
          </div>
          <a
            href="https://www.youtube.com"
            target="_blank"
            rel="noopener noreferrer"
            className="border-b border-bottle/40 pb-0.5 text-xs text-bottle hover:border-bottle"
          >
            Open YouTube in new Chrome tab
          </a>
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
              onClick={() => {
                const videoId = extractYouTubeId(ytInput);
                if (!videoId) {
                  // Search query -> open directly in a Chrome tab so you can pick & play!
                  window.open(buildYouTubeOpenUrl(ytInput), '_blank', 'noopener,noreferrer');
                  return;
                }
                patchProjector(
                  {
                    centerMode: 'youtube',
                    overlay: null,
                    activeYoutube: { videoId, url: ytInput.trim(), title: ytTitle.trim() },
                  },
                  'Playing YouTube on projector!'
                );
              }}
              disabled={!ytInput.trim()}
              className="btn-primary flex-1 px-3 py-2.5 text-xs"
            >
              {extractYouTubeId(ytInput) ? 'Play on projector' : 'Search YT tab'}
            </button>
            <button
              type="button"
              onClick={() =>
                window.open(buildYouTubeOpenUrl(ytInput), '_blank', 'noopener,noreferrer')
              }
              className="border border-bottle/35 px-3 py-2.5 text-xs text-bottle hover:border-bottle"
              style={{ borderRadius: '2px' }}
              title="Open directly in a Chrome tab (works even for embed-blocked music videos)"
            >
              Chrome tab
            </button>
          </div>
        </div>
        <p className="text-[11px] font-light text-bottle/65">
          Tip: if a music video blocks embedded playback, click <strong>Chrome tab</strong> and drag that tab onto the projector screen.
        </p>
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
