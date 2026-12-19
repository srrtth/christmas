import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { playRevealChime, playTick, unlockAudio } from '../utils/audio';

const SPIN_MESSAGES = [
  'Looking for a premium gift for Adarsh…',
  'Looking for the cheapest gift for Vivek…',
  'Assigning Fevicol gift to Dasappan to mouth shut…',
];

const SLICE_COLORS = [
  '#C81E45', // Deep Velvet Crimson
  '#13241D', // Midnight Pine
  '#D4A736', // Champagne Gold
  '#1B1720', // Deep Plum Slate
  '#1F4E3D', // Heritage Forest
  '#9E1938', // Dark Ruby
];

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(cx, cy, r, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

function easeOutQuint(t) {
  return 1 - Math.pow(1 - t, 5);
}

/**
 * Physics-eased SVG wheel that ALWAYS lands dead-center on the server-assigned target.
 */
export default function SpinWheel({ participants, onRequestSpin, onComplete, disabled }) {
  const [rotation, setRotation] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinMsgIdx, setSpinMsgIdx] = useState(0);
  const [hasRequested, setHasRequested] = useState(false);
  const rafRef = useRef(null);
  const lastTickIndexRef = useRef(-1);

  useEffect(() => {
    if (!isSpinning) {
      setSpinMsgIdx(0);
      return;
    }
    const timer = window.setInterval(() => {
      setSpinMsgIdx((prev) => (prev + 1) % SPIN_MESSAGES.length);
    }, 1650);
    return () => window.clearInterval(timer);
  }, [isSpinning]);

  const wheelItems = useMemo(() => {
    const safe = Array.isArray(participants) && participants.length >= 2
      ? participants
      : [
          { id: 'placeholder_1', name: 'Elf 01' },
          { id: 'placeholder_2', name: 'Elf 02' },
        ];
    return safe;
  }, [participants]);

  const segAngle = 360 / wheelItems.length;

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  function runSpinAnimation(targetId, onDonePayload) {
    const idx = wheelItems.findIndex((p) => p.id === targetId);
    const safeIdx = idx >= 0 ? idx : 0;
    const segCenter = (safeIdx + 0.5) * segAngle;
    const desiredMod = (360 - segCenter) % 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const deltaToAlign = (desiredMod - currentMod + 360) % 360;
    const jitter = (Math.random() - 0.5) * segAngle * 0.42;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const fullSpins = prefersReduced ? 1 : 6;
    const duration = prefersReduced ? 700 : 5200;

    const startRotation = rotation;
    const endRotation = startRotation + fullSpins * 360 + deltaToAlign + jitter;
    const startTime = performance.now();
    lastTickIndexRef.current = Math.floor(startRotation / segAngle);

    setIsSpinning(true);

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = easeOutQuint(t);
      const currentAngle = startRotation + (endRotation - startRotation) * eased;
      setRotation(currentAngle);

      const tickIndex = Math.floor(currentAngle / segAngle);
      if (tickIndex !== lastTickIndexRef.current) {
        lastTickIndexRef.current = tickIndex;
        playTick(1 - t);
        if (navigator.vibrate) {
          navigator.vibrate(8);
        }
      }

      if (t < 1) {
        rafRef.current = requestAnimationFrame(frame);
      } else {
        setIsSpinning(false);
        playRevealChime();
        if (navigator.vibrate) {
          navigator.vibrate([25, 45, 25]);
        }
        onComplete?.(onDonePayload);
      }
    }

    rafRef.current = requestAnimationFrame(frame);
  }

  async function handleSpinClick() {
    if (isSpinning || hasRequested || disabled) {
      return;
    }
    unlockAudio();
    setHasRequested(true);
    try {
      const result = await onRequestSpin();
      const targetId = result?.target?.id;
      if (!targetId) {
        throw new Error('Could not determine your assigned target.');
      }
      runSpinAnimation(targetId, result);
    } catch {
      setHasRequested(false);
      // Error toast is handled by caller.
    }
  }

  const labelFontSize = wheelItems.length > 16 ? 10 : wheelItems.length > 10 ? 11.5 : 13;

  return (
    <div className="flex flex-col items-center">
      <div className="relative mx-auto w-full max-w-[332px] select-none">
        {/* Top pointer */}
        <div
          aria-hidden="true"
          className="absolute left-1/2 top-[-6px] z-20 -translate-x-1/2 drop-shadow-[0_4px_12px_rgba(245,197,66,0.7)]"
        >
          <svg width="34" height="34" viewBox="0 0 34 34">
            <path
              d="M17 31 L4 7 Q17 2 30 7 Z"
              fill="#F5C542"
              stroke="#080C0A"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Outer halo */}
        <div className="rounded-full bg-gradient-to-b from-gold/40 via-white/10 to-candy/35 p-2 shadow-glowGold">
          <svg
            viewBox="0 0 320 320"
            className="block h-auto w-full rounded-full"
            style={{
              transform: `rotate(${rotation}deg)`,
              willChange: 'transform',
            }}
          >
            {wheelItems.map((person, index) => {
              const startAngle = index * segAngle;
              const endAngle = startAngle + segAngle;
              const midAngle = startAngle + segAngle / 2;
              const fill = SLICE_COLORS[index % SLICE_COLORS.length];
              const isLight = fill === '#D4A736';
              const shortName =
                String(person.name || 'Elf').length > 11
                  ? `${String(person.name).slice(0, 10)}…`
                  : String(person.name || 'Elf');

              return (
                <g key={person.id || index}>
                  <path
                    d={describeSlice(160, 160, 156, startAngle, endAngle)}
                    fill={fill}
                    stroke="#080C0A"
                    strokeWidth="2"
                  />
                  <text
                    x="160"
                    y="160"
                    fill={isLight ? '#080C0A' : '#FFFFFF'}
                    fontSize={labelFontSize}
                    fontWeight="700"
                    fontFamily="'Bricolage Grotesque', -apple-system, sans-serif"
                    textAnchor="end"
                    dominantBaseline="middle"
                    transform={`rotate(${midAngle - 90} 160 160) translate(140 0)`}
                  >
                    {shortName}
                  </text>
                </g>
              );
            })}
            {/* Center hub */}
            <circle cx="160" cy="160" r="28" fill="#080C0A" stroke="#F5C542" strokeWidth="4" />
            <text
              x="160"
              y="162"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="20"
            >
              🎅
            </text>
          </svg>
        </div>
      </div>

      {isSpinning && (
        <p className="mt-4 min-h-[20px] animate-pulse text-center font-mono text-xs font-semibold text-gold">
          {SPIN_MESSAGES[spinMsgIdx]}
        </p>
      )}

      <button
        type="button"
        onClick={handleSpinClick}
        disabled={isSpinning || hasRequested || disabled}
        className="btn-candy mt-4 w-full max-w-xs"
      >
        <Sparkles className="h-5 w-5" />
        {isSpinning
          ? 'Adarsh NRG is thinking…'
          : hasRequested
            ? 'Adarsh NRG is thinking…'
            : 'Spin the Wheel!'}
      </button>
    </div>
  );
}
