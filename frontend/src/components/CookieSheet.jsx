import React from 'react';
import { Cookie } from 'lucide-react';

export default function CookieSheet({ onAccept, onDecline }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-4 safe-bottom">
      <div className="glass-strong animate-pop-in w-full max-w-md rounded-3xl p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gold/15 text-gold">
            <Cookie className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-display text-lg font-bold text-white">
              Milk &amp; Cookies? 🍪
            </h3>
            <p className="mt-1 text-sm leading-relaxed text-white/70">
              We drop one tiny cookie (<code className="font-mono text-gold">srrtth_vid</code>)
              so your Santa login &amp; future Eshwara Nilayam apps remember your vibe. Zero ads,
              zero spam.
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2.5">
          <button
            type="button"
            onClick={onDecline}
            className="btn-ghost flex-1 py-2.5 text-sm"
          >
            Maybe later
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="btn-emerald flex-1 py-2.5 text-sm"
          >
            Cool, bake it
          </button>
        </div>
      </div>
    </div>
  );
}
