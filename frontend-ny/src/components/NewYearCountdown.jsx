import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import { PARTY_CONTENT } from '../config/partyContent';

function pad(n) {
  return String(Math.max(0, n)).padStart(2, '0');
}

function splitRemaining(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { totalSec, days, hours, minutes, seconds };
}

/**
 * Live countdown to 1 January 2027, 00:00 IST synchronized with server time.
 * Emits `onZero()` once when reaching zero so parent can trigger the big fireworks show.
 */
export default function NewYearCountdown({
  serverNowIso,
  targetIso,
  variant = 'compact', // 'compact' | 'projector'
  onZero,
}) {
  const resolvedTargetMs = useMemo(() => {
    const parsed = Date.parse(targetIso || APP_CONFIG.countdownTargetIso);
    return isNaN(parsed) ? Date.parse('2027-01-01T00:00:00+05:30') : parsed;
  }, [targetIso]);

  const offsetRef = useRef(0);
  const firedZeroRef = useRef(false);

  useEffect(() => {
    if (!serverNowIso) return;
    const serverMs = Date.parse(serverNowIso);
    if (!isNaN(serverMs)) {
      offsetRef.current = serverMs - Date.now();
    }
  }, [serverNowIso]);

  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, resolvedTargetMs - (Date.now() + offsetRef.current))
  );

  useEffect(() => {
    function update() {
      const serverNow = Date.now() + offsetRef.current;
      const diff = Math.max(0, resolvedTargetMs - serverNow);
      setRemainingMs(diff);
      if (diff === 0 && !firedZeroRef.current) {
        firedZeroRef.current = true;
        onZero?.();
      }
    }
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [resolvedTargetMs, onZero]);

  const parts = splitRemaining(remainingMs);
  const isZero = parts.totalSec === 0;
  const isProjector = variant === 'projector';

  if (isZero) {
    return (
      <div
        className={`rounded-3xl border border-white/30 bg-gradient-to-r from-festiveRed/30 via-pine/90 to-festiveGreen/30 text-center ${
          isProjector ? 'p-10' : 'p-5'
        }`}
      >
        <div className="inline-flex items-center gap-2 text-mint">
          <Sparkles className={isProjector ? 'h-8 w-8' : 'h-5 w-5'} />
          <span
            className={`font-display font-extrabold text-white ${
              isProjector ? 'text-5xl md:text-7xl' : 'text-2xl'
            }`}
          >
            {PARTY_CONTENT.countdown.newYearMessage}
          </span>
          <Sparkles className={isProjector ? 'h-8 w-8' : 'h-5 w-5'} />
        </div>
      </div>
    );
  }

  const units = [
    { label: 'Days', value: pad(parts.days) },
    { label: 'Hrs', value: pad(parts.hours) },
    { label: 'Min', value: pad(parts.minutes) },
    { label: 'Sec', value: pad(parts.seconds) },
  ];

  return (
    <div
      className={`glass rounded-3xl border border-white/20 text-center ${
        isProjector ? 'p-7 md:p-9' : 'p-4'
      }`}
    >
      <div
        className={`font-mono font-bold uppercase tracking-[0.2em] text-mint ${
          isProjector ? 'mb-4 text-sm md:text-base' : 'mb-2.5 text-[11px]'
        }`}
      >
        {PARTY_CONTENT.countdown.label} • IST
      </div>
      <div className="grid grid-cols-4 gap-2 md:gap-4">
        {units.map((u, idx) => (
          <div
            key={u.label}
            className={`rounded-2xl border ${
              idx % 2 === 0
                ? 'border-festiveRed/40 bg-festiveRed/15'
                : 'border-festiveGreen/40 bg-festiveGreen/15'
            } ${isProjector ? 'py-5 md:py-7' : 'py-2.5'}`}
          >
            <div
              className={`font-mono font-extrabold text-white ${
                isProjector ? 'text-4xl md:text-7xl' : 'text-2xl'
              }`}
            >
              {u.value}
            </div>
            <div
              className={`mt-0.5 uppercase tracking-wider text-white/75 ${
                isProjector ? 'text-xs md:text-sm' : 'text-[10px]'
              }`}
            >
              {u.label}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
