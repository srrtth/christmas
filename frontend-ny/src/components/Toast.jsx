import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const STYLES = {
  error: { border: 'border-red-400/60', icon: AlertTriangle, iconColor: 'text-red-300' },
  success: { border: 'border-green-400/60', icon: CheckCircle2, iconColor: 'text-mint' },
  warning: { border: 'border-white/40', icon: AlertTriangle, iconColor: 'text-white' },
  info: { border: 'border-white/25', icon: Info, iconColor: 'text-white/90' },
};

export default function Toast({ toast, onDismiss }) {
  if (!toast) return null;
  const style = STYLES[toast.type] || STYLES.info;
  const Icon = style.icon;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4 safe-top">
      <div
        role="status"
        className={`glass-strong animate-pop-in pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border ${style.border} px-4 py-3 shadow-2xl`}
      >
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`} />
        <p className="flex-1 text-sm font-medium leading-snug text-white">{toast.message}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Close"
          className="rounded-lg p-0.5 text-white/55 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
