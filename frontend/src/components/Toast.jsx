import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

const STYLES = {
  error: {
    border: 'border-candy/45',
    icon: AlertTriangle,
    iconColor: 'text-candy',
  },
  success: {
    border: 'border-emerald-neon/45',
    icon: CheckCircle2,
    iconColor: 'text-emerald-neon',
  },
  warning: {
    border: 'border-gold/55',
    icon: AlertTriangle,
    iconColor: 'text-gold',
  },
  info: {
    border: 'border-white/20',
    icon: Info,
    iconColor: 'text-white/80',
  },
};

export default function Toast({ toast, onDismiss }) {
  if (!toast) {
    return null;
  }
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
          aria-label="Close notification"
          className="rounded-lg p-0.5 text-white/45 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
