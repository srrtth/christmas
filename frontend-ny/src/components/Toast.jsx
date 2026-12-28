import React from 'react';

const STYLES = {
  error: { border: 'border-crimson', bg: 'bg-bottleDark', dot: 'bg-crimson' },
  success: { border: 'border-emeraldLux', bg: 'bg-bottleDark', dot: 'bg-emeraldLux' },
  warning: { border: 'border-white/50', bg: 'bg-bottleDark', dot: 'bg-white' },
  info: { border: 'border-white/30', bg: 'bg-bottleDark', dot: 'bg-white/70' },
};

export default function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  const style = STYLES[toast.type] || STYLES.info;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4 safe-top">
      <div
        role="status"
        className={`pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[2px] border border-l-4 ${style.border} ${style.bg} px-4 py-3 text-white`}
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden="true" />
        <p className="flex-1 text-sm font-normal leading-snug text-white">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close"
          className="px-1.5 py-0.5 text-xs font-light text-white/70 hover:text-white"
        >
          Close
        </button>
      </div>
    </div>
  );
}
