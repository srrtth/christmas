import React from 'react';

/**
 * Minimal architectural loader inspired by fine watchmaking:
 * Thin rotating dual-arc rings in crimson (#B1182B), emerald (#1F7A55), and alabaster (#F3F0E9).
 * Renders no text — accessible via `role="status"` and `aria-label`.
 */
export default function LuxuryLoader({ fullScreen = true, size = 'md', label = 'Loading', caption = '' }) {
  const px = size === 'sm' ? 28 : size === 'lg' ? 60 : 44;

  const spinner = (
    <div
      role="status"
      aria-label={label}
      className="relative flex items-center justify-center"
      style={{ width: px, height: px }}
    >
      {/* Subtle static hairline track */}
      <svg
        width={px}
        height={px}
        viewBox="0 0 48 48"
        fill="none"
        className="absolute inset-0"
        aria-hidden="true"
      >
        <circle
          cx="24"
          cy="24"
          r="21"
          stroke="#F3F0E9"
          strokeOpacity="0.18"
          strokeWidth="1.2"
        />
      </svg>

      {/* Outer crimson arc */}
      <svg
        width={px}
        height={px}
        viewBox="0 0 48 48"
        fill="none"
        className="absolute inset-0 animate-spin"
        style={{ animationDuration: '1.15s' }}
        aria-hidden="true"
      >
        <path
          d="M24 3 A21 21 0 0 1 45 24"
          stroke="#B1182B"
          strokeWidth="1.8"
          strokeLinecap="butt"
        />
      </svg>

      {/* Inner emerald counter-arc */}
      <svg
        width={px}
        height={px}
        viewBox="0 0 48 48"
        fill="none"
        className="absolute inset-0 animate-spin"
        style={{ animationDuration: '1.9s', animationDirection: 'reverse' }}
        aria-hidden="true"
      >
        <path
          d="M24 39 A15 15 0 0 1 9 24"
          stroke="#1F7A55"
          strokeWidth="1.4"
          strokeLinecap="butt"
        />
        <circle cx="24" cy="9" r="1.4" fill="#F3F0E9" fillOpacity="0.85" />
      </svg>

      {/* Quiet ivory center tick */}
      <span
        className="block rounded-full bg-snow/80"
        style={{ width: size === 'sm' ? 3 : 4, height: size === 'sm' ? 3 : 4 }}
        aria-hidden="true"
      />
    </div>
  );

  if (!fullScreen) {
    return <div className="flex items-center justify-center py-10">{spinner}</div>;
  }

  return (
    <div className="flex min-h-screen w-full flex-col items-center justify-center bg-bottle px-6 text-center">
      {spinner}
      {caption && (
        <p className="mt-6 max-w-xs font-display text-sm font-normal italic leading-relaxed text-snow/75">
          {caption}
        </p>
      )}
    </div>
  );
}
