/**
 * Reliable Web Audio API cue player for projector & admin test buttons.
 * - Admin DRINK! cue: `drink-admin.aac` (1:10 - 1:14) at 1.0x speed
 * - Guest drink request cue: `drink-guest.aac` (1:18 - 1:20) at 0.75x speed
 * Deduplicates optimistic + server-confirmed cues so audio never double-plays or cuts off.
 */

const ADMIN_CUE_URL = './audio/drink-admin.aac';
const GUEST_CUE_URL = './audio/drink-guest.aac';

class DrinkAudioEngine {
  constructor() {
    this.ctx = null;
    this.buffers = { admin: null, guest: null };
    this.loading = { admin: null, guest: null };
    this.activeSource = null;
    this.lastPlayedByKind = { admin: 0, guest: 0 };
    this.lastCueId = '';
    this.listeners = new Set();
  }

  onStateChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emitState() {
    const unlocked = this.isUnlocked();
    this.listeners.forEach((fn) => {
      try {
        fn(unlocked);
      } catch {}
    });
  }

  ensureContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new Ctx();
        this.ctx.onstatechange = () => this.emitState();
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  isUnlocked() {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  async preload(kind) {
    const url = kind === 'guest' ? GUEST_CUE_URL : ADMIN_CUE_URL;
    if (this.buffers[kind]) return this.buffers[kind];
    if (this.loading[kind]) return this.loading[kind];
    const ctx = this.ensureContext();
    if (!ctx) return null;
    this.loading[kind] = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (buf) this.buffers[kind] = buf;
        return buf || null;
      })
      .catch(() => {
        this.loading[kind] = null;
        return null;
      });
    return this.loading[kind];
  }

  preloadAll() {
    this.preload('admin');
    this.preload('guest');
  }

  async unlock() {
    const ctx = this.ensureContext();
    this.preloadAll();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      // Play a 1-sample silent tick to unlock iOS Safari / Chrome strictly
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {}
    this.emitState();
    return this.isUnlocked();
  }

  stop() {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {}
      this.activeSource = null;
    }
  }

  async play(kind, cue = null) {
    const safeKind = kind === 'guest' ? 'guest' : 'admin';
    const now = Date.now();

    if (cue?.id) {
      if (cue.id === this.lastCueId) return false;
      // Ignore stale cues older than 20 seconds (e.g. page refresh)
      if (cue.atMs && now - cue.atMs > 20000) {
        this.lastCueId = cue.id;
        return false;
      }
      // Dedupe optimistic `opt_...` and server-confirmed `cue_...` arriving within 4.5s
      if (now - (this.lastPlayedByKind[safeKind] || 0) < 4500) {
        this.lastCueId = cue.id;
        return false;
      }
      this.lastCueId = cue.id;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return this.playHtml5Fallback(safeKind);
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {}
    }
    this.emitState();

    const buf = this.buffers[safeKind] || (await this.preload(safeKind));
    if (!buf || ctx.state !== 'running') {
      return this.playHtml5Fallback(safeKind);
    }

    try {
      this.stop();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = safeKind === 'guest' ? 0.75 : 1.0;
      const gain = ctx.createGain();
      gain.gain.value = 1.0;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0);
      this.activeSource = src;
      this.lastPlayedByKind[safeKind] = Date.now();
      return true;
    } catch {
      return this.playHtml5Fallback(safeKind);
    }
  }

  playHtml5Fallback(kind) {
    const isGuest = kind === 'guest';
    const url = isGuest ? GUEST_CUE_URL : ADMIN_CUE_URL;
    try {
      const el = new Audio(url);
      el.volume = 1.0;
      el.playbackRate = isGuest ? 0.75 : 1.0;
      if ('preservesPitch' in el) el.preservesPitch = !isGuest;
      if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = !isGuest;
      this.lastPlayedByKind[kind] = Date.now();
      const p = el.play();
      if (p && typeof p.then === 'function') {
        return p.then(() => true).catch(() => false);
      }
      return Promise.resolve(true);
    } catch {
      return Promise.resolve(false);
    }
  }
}

export const drinkAudio = new DrinkAudioEngine();
