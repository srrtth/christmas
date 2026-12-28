const MUTE_KEY = 'ny_party_game_muted';
const INTRO_URL = './audio/game-intro.mp3';
const TRACK_URL = './audio/game-track.mp3';

function readMuted() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeMuted(muted) {
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore private mode errors
  }
}

/**
 * Lightweight singleton game audio controller tuned for iOS Safari & Android Chrome:
 * - `playIntro()`: loops the trimmed 14s intro (`game-intro.mp3`, ~170 KB) on ride/bottle selection.
 * - `playMain(startAtSec)`: plays the full track (`game-track.mp3`) starting right after the intro.
 *   MUST be called synchronously inside a tap/click handler on iOS Safari for reliable playback.
 * - Preloads audio metadata gently, pauses when tab is hidden, and persists mute toggle.
 */
class GameAudioController {
  constructor() {
    this.intro = null;
    this.main = null;
    this.muted = readMuted();
    this.activeMode = 'none'; // 'none' | 'intro' | 'main'
    this.visBound = false;
    this.onVisChange = () => {
      if (document.hidden) {
        this.intro?.pause();
        this.main?.pause();
      } else if (!this.muted) {
        if (this.activeMode === 'intro') this.safePlay(this.intro);
        else if (this.activeMode === 'main') this.safePlay(this.main);
      }
    };
  }

  ensureElements() {
    if (!this.intro) {
      this.intro = new Audio(INTRO_URL);
      this.intro.loop = true;
      this.intro.preload = 'auto';
      this.intro.volume = 0.75;
      this.intro.setAttribute('playsinline', '');
    }
    if (!this.main) {
      this.main = new Audio(TRACK_URL);
      this.main.loop = true;
      this.main.preload = 'metadata';
      this.main.volume = 0.95;
      this.main.setAttribute('playsinline', '');
    }
    if (!this.visBound && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisChange);
      this.visBound = true;
    }
  }

  safePlay(el) {
    if (!el || this.muted) return Promise.resolve(false);
    try {
      const p = el.play();
      if (p && typeof p.then === 'function') {
        return p.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }

  isMuted() {
    return this.muted;
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    writeMuted(this.muted);
    this.ensureElements();
    if (this.muted) {
      this.intro.pause();
      this.main.pause();
    } else if (this.activeMode === 'intro') {
      this.safePlay(this.intro);
    } else if (this.activeMode === 'main') {
      this.safePlay(this.main);
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  preloadMain() {
    this.ensureElements();
    try {
      this.main.preload = 'auto';
    } catch {}
  }

  playIntro() {
    this.ensureElements();
    this.activeMode = 'intro';
    this.main.pause();
    if (this.muted) return Promise.resolve(false);
    if (this.intro.paused) {
      return this.safePlay(this.intro);
    }
    return Promise.resolve(true);
  }

  /**
   * Call synchronously inside the Start button tap handler for iOS Safari autoplay compliance!
   */
  playMain(startAtSec = 20) {
    this.ensureElements();
    this.activeMode = 'main';
    this.intro.pause();
    try {
      this.intro.currentTime = 0;
    } catch {}
    if (this.muted) return Promise.resolve(false);
    try {
      if (Number.isFinite(startAtSec) && startAtSec > 0 && this.main.readyState >= 1) {
        this.main.currentTime = startAtSec;
      } else if (Number.isFinite(startAtSec) && startAtSec > 0) {
        const seekOnMeta = () => {
          this.main.removeEventListener('loadedmetadata', seekOnMeta);
          try {
            if (this.activeMode === 'main' && this.main.currentTime < 1) {
              this.main.currentTime = startAtSec;
            }
          } catch {}
        };
        this.main.addEventListener('loadedmetadata', seekOnMeta);
      }
    } catch {}
    return this.safePlay(this.main);
  }

  stop() {
    this.activeMode = 'none';
    if (this.intro) {
      this.intro.pause();
      try {
        this.intro.currentTime = 0;
      } catch {}
    }
    if (this.main) {
      this.main.pause();
      try {
        this.main.currentTime = 0;
      } catch {}
    }
  }
}

export const gameAudio = new GameAudioController();
