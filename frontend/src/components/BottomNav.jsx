import React from 'react';
import { Gift, Home, MessageSquareHeart, Sparkles } from 'lucide-react';

const TABS = [
  { id: 'lobby', label: 'Lobby', icon: Home },
  { id: 'wishlist', label: 'Wishlist', icon: Gift },
  { id: 'mission', label: 'Mission', icon: Sparkles },
  { id: 'vibe', label: 'Vibe', icon: MessageSquareHeart },
];

export default function BottomNav({ activeTab, onChange, pingBadge = 0 }) {
  return (
    <nav
      aria-label="Primary navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 safe-bottom"
    >
      <div className="glass-strong pointer-events-auto grid w-full max-w-md grid-cols-4 gap-1 rounded-[28px] p-1.5 shadow-2xl">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-[22px] py-2.5 text-[11px] font-semibold transition ${
                active
                  ? 'bg-white/15 text-white shadow-inner'
                  : 'text-white/55 hover:text-white/85'
              }`}
            >
              <span className="relative">
                <Icon className={`h-5 w-5 ${active ? 'text-gold' : ''}`} />
                {id === 'mission' && pingBadge > 0 && (
                  <span className="absolute -right-2 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-candy px-1 font-mono text-[10px] font-bold text-white">
                    {pingBadge}
                  </span>
                )}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
