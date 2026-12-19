import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Share2, Sparkles, Users } from 'lucide-react';
import { shareOrDownloadStoryCard } from '../utils/storyCard';

function getCountdownParts(targetIso) {
  const diff = Math.max(0, Date.parse(targetIso) - Date.now());
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  const seconds = Math.floor((diff % 60000) / 1000);
  return {
    diff,
    days: String(days).padStart(2, '0'),
    hours: String(hours).padStart(2, '0'),
    minutes: String(minutes).padStart(2, '0'),
    seconds: String(seconds).padStart(2, '0'),
  };
}

export default function Lobby({ state, onGoToTab, onToast, onTrackEvent }) {
  const { config, me, lobby } = state;
  const [countdown, setCountdown] = useState(() => getCountdownParts(config.spinUnlockIso));
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(getCountdownParts(config.spinUnlockIso));
    }, 1000);
    return () => window.clearInterval(id);
  }, [config.spinUnlockIso]);

  const phaseBadge =
    config.phase === 'SPIN_LIVE'
      ? { text: 'SPIN LIVE', cls: 'bg-candy/20 text-candy border-candy/40' }
      : config.phase === 'ENDED'
        ? { text: 'ARCHIVED', cls: 'bg-white/10 text-white/70 border-white/20' }
        : { text: 'REGISTRATION', cls: 'bg-emerald-neon/15 text-emerald-neon border-emerald-neon/35' };

  async function handleShareCard() {
    setSharing(true);
    try {
      const outcome = await shareOrDownloadStoryCard({
        name: me.name,
        elfNumber: me.elfNumber,
        vibeTag: me.vibeTag || 'Ready for Secret Santa Chaos',
        maxBudget: config.maxBudget,
        phase: config.phase,
      });
      onTrackEvent?.('story_card_shared');
      if (outcome === 'downloaded') {
        onToast({
          type: 'success',
          message: 'Story card downloaded! Post it to your IG or WhatsApp status.',
        });
      } else if (outcome === 'shared') {
        onToast({ type: 'success', message: 'Flex card ready to post ✨' });
      }
    } catch {
      onToast({ type: 'error', message: 'Could not render story card on this device.' });
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Header badge */}
      <div className="glass rounded-[28px] p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold tracking-wider text-gold">
            ELF #{me.elfNumber}
          </span>
          <span
            className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-widest ${phaseBadge.cls}`}
          >
            {phaseBadge.text}
          </span>
        </div>

        <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight text-white">
          Hey {me.name} 🎄
        </h1>
        <p className="mt-1 text-sm text-white/65">
          {me.vibeTag ? `"${me.vibeTag}"` : 'Add your Vibe Tag & 3 wishes so your Santa does not panic.'}
        </p>

        {/* Quick CTA */}
        <div className="mt-4 flex gap-2.5">
          {config.phase === 'SPIN_LIVE' && !me.hasSpun ? (
            <button
              type="button"
              onClick={() => onGoToTab('mission')}
              className="btn-candy flex-1 py-3 text-sm"
            >
              <Sparkles className="h-4 w-4" />
              Spin Now
            </button>
          ) : config.phase === 'REGISTRATION' && me.wishlist.length === 0 ? (
            <button
              type="button"
              onClick={() => onGoToTab('wishlist')}
              className="btn-emerald flex-1 py-3 text-sm"
            >
              Set Wishlist
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onGoToTab('mission')}
              className="btn-emerald flex-1 py-3 text-sm"
            >
              Open Mission HQ
            </button>
          )}
          <button
            type="button"
            onClick={handleShareCard}
            disabled={sharing}
            className="btn-ghost shrink-0 px-4 py-3 text-sm"
          >
            <Share2 className="h-4 w-4 text-gold" />
            {sharing ? 'Adarsh NRG is thinking…' : 'Flex Card'}
          </button>
        </div>
      </div>

      {/* Countdown card */}
      <div className="glass rounded-[28px] p-5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-white/55">
          <Clock className="h-4 w-4 text-gold" />
          {config.phase === 'SPIN_LIVE' && countdown.diff === 0
            ? 'Wheel Unlocked'
            : 'Spin Wheel Unlocks In'}
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          {[
            { label: 'Days', value: countdown.days },
            { label: 'Hrs', value: countdown.hours },
            { label: 'Min', value: countdown.minutes },
            { label: 'Sec', value: countdown.seconds },
          ].map((slot) => (
            <div
              key={slot.label}
              className="rounded-2xl border border-white/10 bg-black/35 py-3"
            >
              <div className="font-mono text-2xl font-bold text-gold">{slot.value}</div>
              <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-white/45">
                {slot.label}
              </div>
            </div>
          ))}
        </div>

        <p className="mt-3 text-center text-xs text-white/50">
          Budget Cap: <span className="font-mono font-bold text-white">₹{config.maxBudget}</span> •
          Dec 22, 2026 (00:00 IST)
        </p>
      </div>

      {/* Elf roster */}
      <div className="glass rounded-[28px] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-white/60">
            <Users className="h-4 w-4 text-gold" />
            Participants in the waiting list
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
            {lobby.length}
          </span>
        </div>

        <div className="space-y-2">
          {lobby.map((elf) => (
            <div
              key={elf.id}
              className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
                elf.id === me.id
                  ? 'border-gold/35 bg-gold/10'
                  : 'border-white/8 bg-black/25'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-white/40">#{elf.elfNumber}</span>
                  <span className="truncate font-display text-sm font-bold text-white">
                    {elf.name}
                    {elf.id === me.id ? ' (You)' : ''}
                  </span>
                </div>
                <p className="truncate text-xs text-white/55">
                  {elf.vibeTag || 'Waiting list participant'}
                </p>
              </div>
              {elf.hasSpun && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-neon/15 px-2 py-0.5 text-[10px] font-bold text-emerald-neon">
                  <CheckCircle2 className="h-3 w-3" />
                  Spun
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
