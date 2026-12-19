import React, { useRef, useState } from 'react';
import { Gift, KeyRound, Lock, Save, ShieldAlert } from 'lucide-react';
import { apiCall } from '../api/client';

const BUDGET_POLICE_REGEX = /iphone|ps5|airpods|macbook|gold|rolex|ipad|dyson/i;

function buildInitialWishes(wishlist) {
  const padded = [];
  for (let i = 0; i < 3; i++) {
    padded.push({
      item: wishlist?.[i]?.item || '',
      link: wishlist?.[i]?.link || '',
    });
  }
  return padded;
}

export default function Wishlist({ state, onStateUpdate, onToast, onTrackEvent }) {
  const { config, me } = state;
  const locked = config.phase !== 'REGISTRATION';
  const [vibeTag, setVibeTag] = useState(me.vibeTag || '');
  const [wishes, setWishes] = useState(() => buildInitialWishes(me.wishlist));
  const [ick, setIck] = useState(me.ick || '');
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);
  const warnedKeywordsRef = useRef(new Set());

  function checkBudgetPolice(text) {
    const match = BUDGET_POLICE_REGEX.exec(text || '');
    if (match) {
      const kw = match[0].toLowerCase();
      if (!warnedKeywordsRef.current.has(kw)) {
        warnedKeywordsRef.current.add(kw);
        onToast({
          type: 'warning',
          message: `Bro the budget is ₹${config.maxBudget}, not ₹80,000 💀`,
        });
      }
    }
  }

  function updateWish(index, field, value) {
    setWishes((prev) =>
      prev.map((w, idx) => (idx === index ? { ...w, [field]: value } : w))
    );
    if (field === 'item') {
      checkBudgetPolice(value);
    }
  }

  async function handleSave(e) {
    e.preventDefault();
    if (locked) {
      return;
    }
    setSaving(true);
    try {
      const cleanWishes = wishes
        .filter((w) => w.item.trim())
        .map((w) => {
          let link = w.link.trim();
          if (link && !/^https?:\/\//i.test(link)) {
            link = `https://${link}`;
          }
          return { item: w.item.trim(), link };
        });

      const payload = {
        vibeTag: vibeTag.trim(),
        wishlist: cleanWishes,
        ick: ick.trim(),
      };
      if (pin.trim()) {
        payload.pin = pin.trim();
      }

      const nextState = await apiCall('user.saveProfile', payload);
      onStateUpdate(nextState);
      setPin('');
      onTrackEvent?.('wishlist_saved');
      onToast({
        type: 'success',
        message: 'Wishlist saved! Your future Santa owes you zero excuses now.',
      });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="glass rounded-[28px] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-gold">
              <Gift className="h-4 w-4" />
              Wishlist • ₹{config.maxBudget} Cap
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-white">
              Help Your Santa Out
            </h1>
          </div>
          {locked && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-bold text-white/80">
              <Lock className="h-3.5 w-3.5" />
              Locked
            </span>
          )}
        </div>

        <form onSubmit={handleSave} className="mt-5 space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
              Vibe Tag (Shown in Lobby)
            </label>
            <input
              type="text"
              maxLength={48}
              disabled={locked}
              placeholder="e.g., Last-Minute Blinkit Warrior"
              value={vibeTag}
              onChange={(e) => setVibeTag(e.target.value)}
              className="input-velvet disabled:opacity-60"
            />
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold tracking-wide text-gold/90">
              Top 3 Wishes — if the price is under ₹{config.maxBudget}, then the price will be under ₹{config.maxBudget} - Adarsh NRG
            </div>
            {wishes.map((wish, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-2xl border border-white/10 bg-black/25 p-3"
              >
                <input
                  type="text"
                  maxLength={120}
                  disabled={locked}
                  placeholder={`Wish #${idx + 1} (e.g., Hot Wheels Porsche)`}
                  value={wish.item}
                  onChange={(e) => updateWish(idx, 'item', e.target.value)}
                  className="input-velvet py-2.5 disabled:opacity-60"
                />
                <input
                  type="url"
                  maxLength={500}
                  disabled={locked}
                  placeholder="Optional link (Amazon / Blinkit / Myntra)"
                  value={wish.link}
                  onChange={(e) => updateWish(idx, 'link', e.target.value)}
                  className="input-velvet py-2 text-white/80 disabled:opacity-60"
                />
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-candy">
              <ShieldAlert className="h-3.5 w-3.5" />
              Your Biggest Ick (Hard No)
            </label>
            <input
              type="text"
              maxLength={160}
              disabled={locked}
              placeholder="e.g., No coffee mugs pls"
              value={ick}
              onChange={(e) => setIck(e.target.value)}
              className="input-velvet disabled:opacity-60"
            />
          </div>

          {!locked && (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
              <label className="mb-1.5 flex items-start gap-1.5 text-xs font-semibold leading-snug text-white/75">
                <KeyRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
                <span>
                  If you are Rafi and forgot your PIN, save a 2323 PIN here (backup code)
                  {me.hasPin ? ' — already set, leave blank to keep' : ''}
                </span>
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                pattern="\d{4}"
                placeholder={me.hasPin ? '••••' : 'Beats Safari 7-day logout'}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                className="input-velvet font-mono tracking-[0.45em]"
              />
            </div>
          )}

          {!locked && (
            <button type="submit" disabled={saving} className="btn-emerald w-full">
              <Save className="h-4 w-4" />
              {saving ? 'Adarsh NRG is thinking…' : 'Save Wishlist'}
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
