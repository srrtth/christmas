import React from 'react';

export default function SafariBanner({ appName, onDismiss }) {
  return (
    <div className="safe-top sticky top-0 z-40 border-b border-white/20 bg-bottleDark px-4 py-2.5">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 text-xs text-white/85">
        <p className="leading-snug">
          Opened inside <span className="font-medium text-white">{appName}</span>. Use{' '}
          <span className="border-b border-white/40 text-white">Open in Safari or Chrome</span> so
          your session stays saved.
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss browser reminder"
          className="shrink-0 border-b border-white/30 pb-0.5 text-xs text-white/75 hover:border-white hover:text-white"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
