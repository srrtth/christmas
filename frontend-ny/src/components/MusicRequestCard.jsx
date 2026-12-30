import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../api/client';

function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function MusicRequestCard({ onToast }) {
  const [song, setSong] = useState('');
  const [artist, setArtist] = useState('');
  const [busy, setBusy] = useState(false);
  const [quota, setQuota] = useState({ maxPerHour: 3, remaining: 3, nextSlotAtMs: null });
  const [queue, setQueue] = useState([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiCall('music.getRequests');
      if (res?.quota) setQuota(res.quota);
      if (Array.isArray(res?.queue)) setQueue(res.queue);
    } catch {
      // Quiet fail so home screen stays uncluttered
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Live 1-second timer whenever user has hit 0 remaining requests this hour
  useEffect(() => {
    if (quota.remaining > 0 || !quota.nextSlotAtMs) return undefined;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= quota.nextSlotAtMs) {
        load();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [quota.remaining, quota.nextSlotAtMs, load]);

  const waitMs = quota.nextSlotAtMs ? Math.max(0, quota.nextSlotAtMs - nowMs) : 0;
  const locked = quota.remaining <= 0 && waitMs > 0;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!song.trim() || busy || locked) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiCall('music.submitRequest', {
        song: song.trim(),
        artist: artist.trim(),
      });
      setSong('');
      setArtist('');
      if (res?.quota) setQuota(res.quota);
      if (Array.isArray(res?.queue)) setQueue(res.queue);
      onToast?.({ type: 'success', message: 'Song sent to the DJ queue!' });
    } catch (err) {
      setError(err.message);
      if (err?.code === 'MUSIC_RATE_LIMIT') {
        load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 border-t border-white/20 pt-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-emeraldLux">DJ booth</p>
          <h2 className="mt-0.5 font-display text-2xl font-normal text-white md:text-3xl">
            Request a song
          </h2>
        </div>
        <span className="border-b border-white/30 pb-0.5 text-xs font-light tabular-nums text-white/80">
          {locked
            ? `Next slot in ${formatCountdown(waitMs)}`
            : `${quota.remaining}/${quota.maxPerHour || 3} left this hour`}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-12">
        <input
          type="text"
          required
          maxLength={100}
          disabled={locked || busy}
          placeholder="Song name"
          value={song}
          onChange={(e) => setSong(e.target.value)}
          className="input-festive sm:col-span-5"
        />
        <input
          type="text"
          maxLength={80}
          disabled={locked || busy}
          placeholder="Artist or vibe (optional)"
          value={artist}
          onChange={(e) => setArtist(e.target.value)}
          className="input-festive sm:col-span-4"
        />
        <button
          type="submit"
          disabled={locked || busy || song.trim().length < 2}
          className="btn-secondary w-full py-2.5 text-sm sm:col-span-3"
        >
          {locked ? `Wait ${formatCountdown(waitMs)}` : busy ? 'Sending…' : 'Send request'}
        </button>
      </form>

      {error && (
        <p className="mt-2 text-xs text-crimson">{error}</p>
      )}

      {queue.length > 0 && (
        <div className="mt-5 divide-y divide-white/10 border-t border-white/15">
          {queue.slice(0, 6).map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3 py-2 text-xs">
              <div className="min-w-0 truncate text-white/90">
                <span className="font-medium text-white">{item.song}</span>
                {item.artist ? <span className="text-white/60"> · {item.artist}</span> : null}
                <span className="ml-2 text-white/50">@{item.username}</span>
              </div>
              <span
                className={`shrink-0 text-[11px] font-medium ${
                  item.status === 'playing'
                    ? 'text-emeraldLux'
                    : item.status === 'played'
                      ? 'text-white/45'
                      : 'text-white/70'
                }`}
              >
                {item.status === 'playing'
                  ? 'Playing'
                  : item.status === 'played'
                    ? 'Played'
                    : item.status === 'dismissed'
                      ? 'Skipped'
                      : 'Queued'}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
