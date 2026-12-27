import React from 'react';
import { Compass, X } from 'lucide-react';

export default function SafariBanner({ appName, onDismiss }) {
  return (
    <div className="safe-top sticky top-0 z-40 px-3 pt-2">
      <div className="glass-strong mx-auto flex max-w-md items-center gap-3 rounded-2xl border-gold/30 px-3.5 py-2.5 text-xs text-white/90 shadow-lg">
        <Compass className="h-5 w-5 shrink-0 text-gold" />
        <p className="flex-1 leading-snug">
          Opened inside <span className="font-bold text-white">{appName}</span>. Tap{' '}
          <span className="font-mono text-gold">⋯ → Open in Safari / Chrome</span> so your session
          stays saved.
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss browser reminder"
          className="rounded-lg p-1 text-white/50 hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
