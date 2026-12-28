const MUTE_KEY = 'ny_party_game_muted';
const INTRO_URL = './audio/game-intro.mp3';
const TRACK_URL = './audio/game-track.mp3';
const LOSE_URL = './audio/game-lose.mp3';
const INTRO_VOLUME = 0.75;
const INTRO_FADE_SEC = 1.0;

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
 * - `playIntro()`: loops the 0:00-0:18 clip (`game-intro.mp3`) on ride/bottle selection.
 * - `playMain(startAtSec)`: plays the full track (`game-track.mp3`) from 0:20 right through
 *   the loading screen until crash. Must be called synchronously inside the Start tap handler.
 * - `playLose()`: stops BGM immediately on crash and plays `game-lose.mp3` (3:16-end) ONCE.
 */
class GameAudioController {
  constructor() {
    this.intro = null;
    this.main = null;
    this.lose = null;
    this.audioCtx = null;
    this.introBuffer = null;
    this.introBufferLoading = null;
    this.introGain = null;
    this.introSource = null;
    this.introUsingWebAudio = false;
    this.muted = readMuted();
    this.loseUnlocked = false;
    this.activeMode = 'none'; // 'none' | 'intro' | 'main' | 'lose'
    this.visBound = false;
    this.onVisChange = () => {
      if (document.hidden) {
        this.pauseIntroPlayback();
        this.main?.pause();
        this.lose?.pause();
      } else if (!this.muted) {
        if (this.activeMode === 'intro') this.playIntro();
        else if (this.activeMode === 'main') this.safePlay(this.main);
        else if (this.activeMode === 'lose' && this.lose && !this.lose.ended) {
          this.safePlay(this.lose);
        }
      }
    };
  }

  ensureAudioContext() {
    if (this.audioCtx) return this.audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      this.audioCtx = new Ctx();
      this.introGain = this.audioCtx.createGain();
      this.introGain.gain.value = INTRO_VOLUME;
      this.introGain.connect(this.audioCtx.destination);
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /**
   * Fetches & decodes `game-intro.mp3` once, baking a silky 1s cosine fade-in and
   * 1s fade-out directly into the PCM samples for gapless, iOS-safe looping.
   */
  loadIntroBuffer() {
    if (this.introBuffer) return Promise.resolve(this.introBuffer);
    if (this.introBufferLoading) return this.introBufferLoading;
    const ctx = this.ensureAudioContext();
    if (!ctx) return Promise.resolve(null);

    this.introBufferLoading = fetch(INTRO_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (!buf) return null;
        const fadeSamples = Math.min(
          Math.floor(buf.sampleRate * INTRO_FADE_SEC),
          Math.floor(buf.length / 2)
        );
        for (let ch = 0; ch < buf.numberOfChannels; ch++) {
          const data = buf.getChannelData(ch);
          for (let i = 0; i < fadeSamples; i++) {
            const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeSamples);
            data[i] *= g; // smooth 1s fade-in at start of loop
            data[buf.length - 1 - i] *= g; // smooth 1s fade-out at end of loop
          }
        }
        this.introBuffer = buf;
        return buf;
      })
      .catch(() => null);

    return this.introBufferLoading;
  }

  stopIntroSource() {
    if (this.introSource) {
      try {
        this.introSource.stop();
        this.introSource.disconnect();
      } catch {}
      this.introSource = null;
    }
    this.introUsingWebAudio = false;
  }

  pauseIntroPlayback() {
    this.stopIntroSource();
    this.intro?.pause();
  }

  ensureElements() {
    if (!this.intro) {
      this.intro = new Audio(INTRO_URL);
      this.intro.loop = true;
      this.intro.preload = 'auto';
      this.intro.volume = INTRO_VOLUME;
      this.intro.setAttribute('playsinline', '');
    }
    if (!this.main) {
      this.main = new Audio(TRACK_URL);
      this.main.loop = true;
      this.main.preload = 'metadata';
      this.main.volume = 0.95;
      this.main.setAttribute('playsinline', '');
    }
    if (!this.lose) {
      this.lose = new Audio(LOSE_URL);
      this.lose.loop = false;
      this.lose.preload = 'auto';
      this.lose.volume = 0.95;
      this.lose.setAttribute('playsinline', '');
      this.lose.addEventListener('ended', () => {
        if (this.activeMode === 'lose') {
          this.activeMode = 'none';
        }
      });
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

  /**
   * Unlocks the one-shot lose clip inside a user gesture (Start tap) so iOS Safari
   * allows playing `game-lose.mp3` asynchronously when the player crashes.
   */
  unlockLoseElement() {
    this.ensureElements();
    if (this.loseUnlocked || this.muted) return;
    try {
      this.lose.muted = true;
      const p = this.lose.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.loseUnlocked = true;
          if (this.activeMode !== 'lose') {
            this.lose.pause();
            this.lose.currentTime = 0;
          }
          this.lose.muted = false;
        }).catch(() => {
          this.lose.muted = false;
        });
      } else {
        this.loseUnlocked = true;
        this.lose.pause();
        this.lose.currentTime = 0;
        this.lose.muted = false;
      }
    } catch {
      try {
        this.lose.muted = false;
      } catch {}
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
      this.pauseIntroPlayback();
      this.main.pause();
      this.lose.pause();
    } else if (this.activeMode === 'intro') {
      this.playIntro();
    } else if (this.activeMode === 'main') {
      this.safePlay(this.main);
    } else if (this.activeMode === 'lose' && !this.lose.ended) {
      this.safePlay(this.lose);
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
      this.lose.preload = 'auto';
    } catch {}
  }

  playIntro() {
    this.ensureElements();
    this.activeMode = 'intro';
    this.main.pause();
    this.lose.pause();
    try {
      this.lose.currentTime = 0;
    } catch {}
    if (this.muted) {
      this.pauseIntroPlayback();
      return Promise.resolve(false);
    }

    const ctx = this.ensureAudioContext();
    if (ctx) {
      const resumeP = ctx.state === 'suspended' ? ctx.resume().catch(() => {}) : Promise.resolve();
      if (this.introUsingWebAudio && this.introSource && ctx.state === 'running') {
        return Promise.resolve(true);
      }
      return Promise.all([resumeP, this.loadIntroBuffer()]).then(([, buf]) => {
        // Guard against mode changing (e.g. user tapped Start) while decoding
        if (this.activeMode !== 'intro' || this.muted) return false;
        if (buf && ctx.state === 'running') {
          this.intro.pause();
          this.stopIntroSource();
          try {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            src.connect(this.introGain);
            src.start(0);
            this.introSource = src;
            this.introUsingWebAudio = true;
            return true;
          } catch {}
        }
        // Fallback if Web Audio is blocked/suspended before first tap
        if (this.intro.paused) {
          return this.safePlay(this.intro);
        }
        return true;
      });
    }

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
    this.pauseIntroPlayback();
    this.lose.pause();
    try {
      this.intro.currentTime = 0;
      this.lose.currentTime = 0;
    } catch {}
    this.unlockLoseElement();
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

  /**
   * Plays `game-lose.mp3` (3:16 to end) once right when the player crashes.
   */
  playLose() {
    this.ensureElements();
    this.activeMode = 'lose';
    this.pauseIntroPlayback();
    this.main.pause();
    try {
      this.intro.currentTime = 0;
      this.main.currentTime = 0;
      this.lose.muted = false;
      this.lose.currentTime = 0;
    } catch {}
    if (this.muted) return Promise.resolve(false);
    return this.safePlay(this.lose);
  }

  stopBgm() {
    this.pauseIntroPlayback();
    if (this.intro) {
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
    if (this.activeMode !== 'lose') {
      this.activeMode = 'none';
    }
  }

  stop() {
    this.activeMode = 'none';
    this.pauseIntroPlayback();
    if (this.intro) {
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
    if (this.lose) {
      this.lose.pause();
      try {
        this.lose.currentTime = 0;
      } catch {}
    }
  }
}

export const gameAudio = new GameAudioController();
