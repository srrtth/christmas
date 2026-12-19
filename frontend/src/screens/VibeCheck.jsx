import React, { useState } from 'react';
import { LogOut, PlusSquare, Send, Share, Smartphone, Star } from 'lucide-react';
import { apiCall } from '../api/client';
import { isIosDevice, isPwaStandalone } from '../utils/metadata';

const BEST_FEATURES = [
  'Spin Wheel',
  'Budget Police',
  'Elf Pings',
  'Flex Story Card',
  'Gift Tracker',
];

export default function VibeCheck({ state, onStateUpdate, onToast, onLogout }) {
  const existing = state.feedback;
  const [rating, setRating] = useState(existing?.rating || 5);
  const [bestFeature, setBestFeature] = useState(existing?.bestFeature || BEST_FEATURES[0]);
  const [roast, setRoast] = useState(existing?.roast || '');
  const [nextAppIdea, setNextAppIdea] = useState(existing?.nextAppIdea || '');
  const [saving, setSaving] = useState(false);

  const showIosInstallGuide = isIosDevice() && !isPwaStandalone();

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiCall('feedback.submit', {
        rating,
        bestFeature,
        roast: roast.trim(),
        nextAppIdea: nextAppIdea.trim(),
      });
      if (data.state) {
        onStateUpdate(data.state);
      }
      onToast({
        type: 'success',
        message: 'Vibe Check logged! Appreciate the roast & ideas.',
      });
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {showIosInstallGuide && (
        <div className="glass rounded-[28px] border-gold/25 p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-gold">
            <Smartphone className="h-4 w-4" />
            Save Login Forever (iPhone)
          </div>
          <p className="mt-2 text-sm leading-relaxed text-white/75">
            Safari auto-clears web logins after 7 days. Install this as a Home Screen app:
          </p>
          <ol className="mt-3 space-y-2 text-xs text-white/80">
            <li className="flex items-center gap-2">
              <Share className="h-4 w-4 text-gold" />
              1. Tap the <strong>Share</strong> icon in Safari’s bottom bar.
            </li>
            <li className="flex items-center gap-2">
              <PlusSquare className="h-4 w-4 text-emerald-neon" />
              2. Scroll down &amp; tap <strong>Add to Home Screen</strong>.
            </li>
          </ol>
        </div>
      )}

      <div className="glass rounded-[28px] p-5">
        <h1 className="font-display text-2xl font-extrabold text-white">Vibe Check</h1>
        <p className="mt-1 text-sm text-white/60">
          Rate the app, roast the organizer, and pitch the next Eshwara Nilayam build.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-white/55">
              Rating
            </div>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRating(value)}
                  className={`flex h-12 flex-1 items-center justify-center rounded-2xl border transition ${
                    value <= rating
                      ? 'border-gold/55 bg-gold/15 text-gold'
                      : 'border-white/10 bg-black/25 text-white/30'
                  }`}
                >
                  <Star className={`h-5 w-5 ${value <= rating ? 'fill-gold' : ''}`} />
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
              Best Feature
            </label>
            <div className="flex flex-wrap gap-2">
              {BEST_FEATURES.map((feat) => (
                <button
                  key={feat}
                  type="button"
                  onClick={() => setBestFeature(feat)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                    bestFeature === feat
                      ? 'border-emerald-neon/50 bg-emerald-neon/15 text-emerald-neon'
                      : 'border-white/15 bg-white/5 text-white/65'
                  }`}
                >
                  {feat}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
              Roast the App / Event
            </label>
            <textarea
              rows={2}
              maxLength={400}
              placeholder="e.g., Budget police caught my PS5 attempt"
              value={roast}
              onChange={(e) => setRoast(e.target.value)}
              className="input-velvet resize-none"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-white/55">
              Next App Idea
            </label>
            <input
              type="text"
              maxLength={240}
              placeholder="e.g., New Year trip splitter"
              value={nextAppIdea}
              onChange={(e) => setNextAppIdea(e.target.value)}
              className="input-velvet"
            />
          </div>

          <button type="submit" disabled={saving} className="btn-candy w-full">
            <Send className="h-4 w-4" />
            {saving ? 'Adarsh NRG is thinking…' : existing ? 'Update Vibe Check' : 'Send Vibe Check'}
          </button>
        </form>
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="btn-ghost w-full text-sm text-white/70"
      >
        <LogOut className="h-4 w-4" />
        Sign out of this device
      </button>
    </div>
  );
}
