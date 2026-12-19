/**
 * Lightweight Web Audio API synthesizer for spin-wheel ticks and reveal chimes.
 * Zero external MP3 files required.
 */

let sharedCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') {
    return null;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) {
    return null;
  }
  try {
    if (!sharedCtx) {
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  getAudioContext();
}

export function playTick(speedRatio = 0.5) {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const freq = 520 + Math.min(1, Math.max(0, speedRatio)) * 420;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.032);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.038);
  } catch {
    // Audio playback may be blocked by browser policy.
  }
}

export function playRevealChime() {
  const ctx = getAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const notes = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6 sparkle
    const base = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, base + idx * 0.09);

      gain.gain.setValueAtTime(0.001, base + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.11, base + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, base + idx * 0.09 + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(base + idx * 0.09);
      osc.stop(base + idx * 0.09 + 0.58);
    });
  } catch {
    // Ignore audio errors.
  }
}
