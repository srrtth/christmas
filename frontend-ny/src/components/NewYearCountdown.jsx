import React, { useEffect, useMemo, useRef, useState } from 'react';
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
 * Emits `onZero()` once when reaching zero so parent can trigger the barrage fireworks.
 */
export default function NewYearCountdown({
  serverNowIso,
  targetIso,
  variant = 'compact', // 'compact' | 'light' | 'minimal' | 'projector'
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
  const isLight = variant === 'light';
  const isMinimal = variant === 'minimal';

  if (isZero) {
    return (
      <div
        className={`border-y py-5 text-center ${
          isLight
            ? 'border-bottle/20 text-bottle'
            : 'border-white/25 text-white'
        } ${isProjector ? 'py-12' : ''}`}
      >
        <p
          className={`font-display font-normal italic leading-tight ${
            isProjector ? 'text-6xl md:text-8xl' : 'text-3xl md:text-4xl'
          }`}
        >
          {PARTY_CONTENT.countdown.newYearMessage}
        </p>
      </div>
    );
  }

  const units = [
    { label: 'Days', value: pad(parts.days) },
    { label: 'Hours', value: pad(parts.hours) },
    { label: 'Minutes', value: pad(parts.minutes) },
    { label: 'Seconds', value: pad(parts.seconds) },
  ];

  if (isLight) {
    return (
      <div className="grid grid-cols-4 gap-4 md:gap-6">
        {units.map((u) => (
          <div key={u.label}>
            <div className="font-display text-2xl font-medium tabular-nums text-bottle md:text-3xl">
              {u.value}
            </div>
            <div className="mt-0.5 text-xs font-light text-bottle/65">{u.label}</div>
          </div>
        ))}
      </div>
    );
  }

  if (isMinimal) {
    return (
      <div className="flex items-baseline gap-6 border-t border-white/25 pt-5 md:max-w-md md:gap-10">
        {units.map((u) => (
          <div key={u.label}>
            <div className="font-display text-2xl font-normal tabular-nums text-white md:text-3xl">
              {u.value}
            </div>
            <div className="mt-0.5 text-xs font-light text-white/70">{u.label}</div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`border-y border-white/20 ${
        isProjector ? 'py-10 md:py-12' : 'py-5'
      }`}
    >
      <div
        className={`font-sans font-light text-white/70 ${
          isProjector ? 'mb-6 text-center text-base md:text-lg' : 'mb-3 text-xs'
        }`}
      >
        {PARTY_CONTENT.countdown.label} · IST
      </div>
      <div className={`grid grid-cols-4 ${isProjector ? 'gap-6 md:gap-12 text-center' : 'gap-4'}`}>
        {units.map((u) => (
          <div
            key={u.label}
            className={isProjector ? 'border-l border-white/15 pl-4 first:border-l-0 first:pl-0' : ''}
          >
            <div
              className={`font-display font-normal tabular-nums text-white ${
                isProjector ? 'text-5xl md:text-8xl' : 'text-3xl'
              }`}
            >
              {u.value}
            </div>
            <div
              className={`mt-1 font-light text-white/70 ${
                isProjector ? 'text-sm md:text-base' : 'text-xs'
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
