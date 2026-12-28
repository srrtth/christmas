import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { apiCall } from '../api/client';
import LuxuryLoader from '../components/LuxuryLoader';
import FestiveEffects from '../components/FestiveEffects';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const DrinksScene3D = lazyWithRetry(() => import('../components/DrinksScene3D'));
const SNAKE_CLIPS = {
  s1: './audio/snake-s1.mp3',
  s23: './audio/snake-s23.mp3',
  s45: './audio/snake-s45.mp3',
  s6: './audio/snake-s6.mp3',
  s7: './audio/snake-s7.mp3',
  goat: './audio/snake-goat.mp3',
  max: './audio/snake-lvl10.mp3',
};
const MUTE_KEY = 'ny_party_game_muted';
const DRINKS_CACHE_KEY = 'ny_party_cached_drinks_v1';

function readDrinksCache() {
  try {
    const raw = window.localStorage.getItem(DRINKS_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeDrinksCache(data) {
  try {
    if (data) window.localStorage.setItem(DRINKS_CACHE_KEY, JSON.stringify(data));
    else window.localStorage.removeItem(DRINKS_CACHE_KEY);
  } catch {}
}

function snakeZoneForValue(val, maxVal) {
  if (val <= 0) return 'none';
  if (val >= maxVal) return 'max';
  if (val >= 8) return 'goat';
  if (val === 7) return 's7';
  if (val === 6) return 's6';
  if (val >= 4) return 's45';
  if (val >= 2) return 's23';
  return 's1';
}

function readMuted() {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function snakeMoodLabel(drinks, max, labels) {
  if (!labels) return '';
  if (drinks >= max) return labels.snore;
  if (drinks >= Math.round(max * 0.7)) return labels.droopy;
  if (drinks >= Math.round(max * 0.5)) return labels.yawn;
  return labels.calm;
}

export default function DrinksCheck({ state, onExitHome, onStateUpdate, onToast }) {
  const initialCache = useRef(readDrinksCache());
  const cached = initialCache.current;
  const [loading, setLoading] = useState(() => !cached?.config);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState(() => cached?.config || null);
  const [lockedByCutoff, setLockedByCutoff] = useState(() => Boolean(cached?.lockedByCutoff));
  const [existing, setExisting] = useState(() => cached?.response || null);

  // Flow steps: 'drinker' | 'age' | 'non_alc' | 'byob' | 'drinks' | 'slider' | 'summary' | 'saved'
  const [step, setStep] = useState('drinker');
  const stepRef = useRef('drinker');
  stepRef.current = step;

  // Form values
  const [isDrinker, setIsDrinker] = useState(null);
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [underageRedirect, setUnderageRedirect] = useState(false);
  const [byob, setByob] = useState(null);
  const [selectedDrinks, setSelectedDrinks] = useState({}); // { [typeId]: { brand, customBrand, quantity } }
  const [activeBottleType, setActiveBottleType] = useState('beer');
  const [mixer, setMixer] = useState('');
  const [nonAlc, setNonAlc] = useState('');
  const [plannedDrinks, setPlannedDrinks] = useState(3);
  const [muted, setMuted] = useState(readMuted);

  const audioCtxRef = useRef(null);
  const normalGainRef = useRef(null);
  const lvl10GainRef = useRef(null);
  const activeSourceRef = useRef(null);
  const fallbackAudioRef = useRef(null);
  const rawBytesRef = useRef({}); // { [zone]: ArrayBuffer }
  const buffersRef = useRef({}); // { [zone]: AudioBuffer }
  const fetchingRef = useRef({}); // { [zone]: Promise<ArrayBuffer|null> }
  const prefetchStartedRef = useRef(false);
  const lastZoneRef = useRef('none');
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const stopActiveSource = useCallback(() => {
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.stop();
        activeSourceRef.current.disconnect();
      } catch {}
      activeSourceRef.current = null;
    }
  }, []);

  const stopSnakeSounds = useCallback(() => {
    stopActiveSource();
    const fb = fallbackAudioRef.current;
    if (fb) {
      fb.pause();
      try {
        fb.currentTime = 0;
      } catch {}
    }
  }, [stopActiveSource]);

  const ensureAudioGraph = useCallback(() => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtxRef.current) {
      try {
        const ctx = new Ctx();
        const normalGain = ctx.createGain();
        normalGain.gain.value = 0.95;
        normalGain.connect(ctx.destination);

        // True 500% (5.0x) GainNode + speaker-safe limiter for level 10
        const lvl10Gain = ctx.createGain();
        lvl10Gain.gain.value = 5.0;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -0.5;
        limiter.knee.value = 3;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.1;
        lvl10Gain.connect(limiter);
        limiter.connect(ctx.destination);

        audioCtxRef.current = ctx;
        normalGainRef.current = normalGain;
        lvl10GainRef.current = lvl10Gain;
      } catch {
        return null;
      }
    }
    return audioCtxRef.current;
  }, []);

  const decodeZoneBuffer = useCallback(
    (zone) => {
      if (buffersRef.current[zone]) return Promise.resolve(buffersRef.current[zone]);
      const ctx = audioCtxRef.current;
      const raw = rawBytesRef.current[zone];
      if (!ctx || !raw) return Promise.resolve(null);
      try {
        return ctx
          .decodeAudioData(raw.slice(0))
          .then((buf) => {
            if (buf && mountedRef.current) buffersRef.current[zone] = buf;
            return buf || null;
          })
          .catch(() => null);
      } catch {
        return Promise.resolve(null);
      }
    },
    []
  );

  const fetchZoneBytes = useCallback(
    (zone) => {
      const url = SNAKE_CLIPS[zone];
      if (!url) return Promise.resolve(null);
      if (rawBytesRef.current[zone]) {
        return decodeZoneBuffer(zone).then(() => rawBytesRef.current[zone]);
      }
      if (fetchingRef.current[zone]) return fetchingRef.current[zone];
      const p = fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((arr) => {
          if (arr && mountedRef.current) {
            rawBytesRef.current[zone] = arr;
            decodeZoneBuffer(zone);
          }
          return arr || null;
        })
        .catch(() => {
          delete fetchingRef.current[zone];
          return null;
        });
      fetchingRef.current[zone] = p;
      return p;
    },
    [decodeZoneBuffer]
  );

  const ensureSnakeAudio = useCallback(() => {
    ensureAudioGraph();
    if (!fallbackAudioRef.current) {
      const a = new Audio();
      a.preload = 'none';
      a.setAttribute('playsinline', '');
      fallbackAudioRef.current = a;
    }
    // Load clips ONE BY ONE (level 10 first!) instead of opening 8 concurrent downloads
    if (!prefetchStartedRef.current) {
      prefetchStartedRef.current = true;
      const order = ['max', 's1', 's23', 's45', 's6', 's7', 'goat'];
      order.reduce(
        (chain, z) => chain.then(() => (mountedRef.current ? fetchZoneBytes(z) : null)),
        Promise.resolve()
      );
    } else if (audioCtxRef.current) {
      Object.keys(rawBytesRef.current).forEach((z) => {
        if (!buffersRef.current[z]) decodeZoneBuffer(z);
      });
    }
  }, [decodeZoneBuffer, ensureAudioGraph, fetchZoneBytes]);

  // Pre-fetch ONLY the small 91KB level-10 clip on mount; rest load sequentially on slider step
  useEffect(() => {
    fetchZoneBytes('max');
  }, [fetchZoneBytes]);

  const unlockSnakeAudio = useCallback(() => {
    const ctx = ensureAudioGraph();
    ensureSnakeAudio();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }, [ensureAudioGraph, ensureSnakeAudio]);

  const playSingleFallback = useCallback((zone) => {
    const url = SNAKE_CLIPS[zone];
    if (!url) return;
    if (!fallbackAudioRef.current) {
      const a = new Audio();
      a.preload = 'none';
      a.setAttribute('playsinline', '');
      fallbackAudioRef.current = a;
    }
    const el = fallbackAudioRef.current;
    try {
      const absUrl = new URL(url, window.location.href).href;
      if (el.src !== absUrl) el.src = url;
      el.muted = false;
      el.volume = zone === 'max' ? 1.0 : 0.95;
      el.currentTime = 0;
      const p = el.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {}
  }, []);

  const handlePlannedChange = useCallback(
    (nextVal) => {
      setPlannedDrinks(nextVal);
      const ctx = ensureAudioGraph();
      ensureSnakeAudio();
      const maxVal = config?.sliderMax || 10;
      const zone = snakeZoneForValue(nextVal, maxVal);
      // Do NOT restart playback when sliding between levels that share the same clip (e.g. 4 <-> 5)!
      if (zone === lastZoneRef.current) return;
      lastZoneRef.current = zone;
      stopSnakeSounds();
      if (muted || zone === 'none') return;

      const playDecoded = (buf) => {
        if (lastZoneRef.current !== zone || muted || !ctx || ctx.state !== 'running') {
          if (lastZoneRef.current === zone && !muted) playSingleFallback(zone);
          return;
        }
        try {
          stopActiveSource();
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(zone === 'max' ? lvl10GainRef.current : normalGainRef.current);
          src.start(0);
          activeSourceRef.current = src;
        } catch {
          playSingleFallback(zone);
        }
      };

      // If decoded buffer is ready, play through single Web Audio context (500% boost at level 10!)
      const existingBuf = buffersRef.current[zone];
      if (ctx && existingBuf) {
        if (ctx.state === 'running') {
          playDecoded(existingBuf);
          return;
        }
        ctx
          .resume()
          .then(() => playDecoded(existingBuf))
          .catch(() => {
            if (lastZoneRef.current === zone && !muted) playSingleFallback(zone);
          });
        return;
      }

      // Not decoded yet: stream immediately on the single fallback <audio> AND prioritize decoding
      playSingleFallback(zone);
      fetchZoneBytes(zone);
    },
    [
      config?.sliderMax,
      ensureAudioGraph,
      ensureSnakeAudio,
      fetchZoneBytes,
      muted,
      playSingleFallback,
      stopActiveSource,
      stopSnakeSounds,
    ]
  );

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    try {
      window.localStorage.setItem(MUTE_KEY, next ? '1' : '0');
    } catch {}
    if (next) stopSnakeSounds();
  }

  useEffect(() => {
    if (step !== 'slider') {
      stopSnakeSounds();
      lastZoneRef.current = 'none';
    } else {
      ensureSnakeAudio();
    }
  }, [step, ensureSnakeAudio, stopSnakeSounds]);

  useEffect(() => {
    return () => {
      stopSnakeSounds();
      if (audioCtxRef.current) {
        try {
          audioCtxRef.current.close();
        } catch {}
        audioCtxRef.current = null;
        normalGainRef.current = null;
        lvl10GainRef.current = null;
      }
    };
  }, [stopSnakeSounds]);

  const load = useCallback(async () => {
    if (!readDrinksCache()?.config) {
      setLoading(true);
    }
    try {
      const data = await apiCall('drinks.getState');
      writeDrinksCache(data);
      setConfig(data.config);
      setLockedByCutoff(Boolean(data.lockedByCutoff));
      if (data.response && stepRef.current === 'drinker') {
        const r = data.response;
        setExisting(r);
        setIsDrinker(Boolean(r.isDrinker));
        setAgeConfirmed(Boolean(r.ageConfirmed));
        setByob(r.byob);
        setMixer(r.mixer || '');
        setNonAlc(r.nonAlcoholicChoice || '');
        setPlannedDrinks(typeof r.plannedDrinks === 'number' ? r.plannedDrinks : 3);
        const map = {};
        (r.drinks || []).forEach((d) => {
          const brands = data.config.options.brandsByType[d.type] || [];
          const isCustom = d.brand && !brands.includes(d.brand);
          map[d.type] = {
            brand: isCustom ? 'Other' : d.brand || brands[0] || '',
            customBrand: isCustom ? d.brand : '',
            quantity: d.quantity || 1,
          };
        });
        setSelectedDrinks(map);
        const firstType = Object.keys(map)[0];
        if (firstType) setActiveBottleType(firstType);
      } else if (!data.response && data.config?.options?.drinkTypes?.[0] && stepRef.current === 'drinker') {
        setActiveBottleType(data.config.options.drinkTypes[0].id);
      }
    } catch (err) {
      if (!readDrinksCache()?.config) {
        onToast?.({ type: 'error', message: err.message });
      }
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !config) {
    return <LuxuryLoader fullScreen size="lg" label="Loading drinks check" />;
  }

  const { copy, options, toggles, sliderMax } = config;
  const drinkTypes = options.drinkTypes || [];
  const activeTypes = Object.keys(selectedDrinks);
  const typeLabel = (id) => drinkTypes.find((t) => t.id === id)?.label || id;

  function toggleDrinkType(id) {
    setActiveBottleType(id);
    setSelectedDrinks((prev) => {
      const next = { ...prev };
      if (next[id]) {
        delete next[id];
      } else {
        const defaultBrand = (options.brandsByType[id] || [])[0] || 'Any';
        next[id] = { brand: defaultBrand, customBrand: '', quantity: 1 };
      }
      return next;
    });
  }

  function updateDrink(id, patch) {
    setActiveBottleType(id);
    setSelectedDrinks((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { brand: 'Any', customBrand: '', quantity: 1 }), ...patch },
    }));
  }

  function buildPayload() {
    const drinksPayload = activeTypes.map((typeId) => {
      const row = selectedDrinks[typeId];
      const finalBrand =
        row.brand === 'Other' && row.customBrand?.trim() ? row.customBrand.trim() : row.brand;
      return {
        type: typeId,
        brand: finalBrand || 'Any',
        quantity: byob ? Math.max(1, Number(row.quantity) || 1) : 1,
      };
    });
    return {
      isDrinker: Boolean(isDrinker),
      ageConfirmed: Boolean(ageConfirmed),
      byob: isDrinker ? Boolean(byob) : null,
      drinks: isDrinker ? drinksPayload : [],
      mixer: isDrinker && !byob ? mixer : '',
      nonAlcoholicChoice: !isDrinker ? nonAlc : '',
      plannedDrinks: isDrinker ? Number(plannedDrinks) : 0,
    };
  }

  async function handleSave() {
    if (lockedByCutoff || !config.enabled) return;
    setSaving(true);
    try {
      const res = await apiCall('drinks.save', buildPayload());
      setExisting(res.response);
      writeDrinksCache({
        config,
        lockedByCutoff,
        response: res.response,
      });
      if (res.state) onStateUpdate?.(res.state);
      setStep('saved');
      onToast?.({ type: 'success', message: copy.savedMessage });
    } catch (err) {
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setSaving(false);
    }
  }

  const backMap = {
    age: 'drinker',
    non_alc: underageRedirect ? 'age' : 'drinker',
    byob: toggles.ageCheck ? 'age' : 'drinker',
    drinks: toggles.byob ? 'byob' : toggles.ageCheck ? 'age' : 'drinker',
    slider: 'drinks',
    summary: !isDrinker ? 'non_alc' : toggles.plannedDrinks ? 'slider' : 'drinks',
  };

  function handleBack() {
    if (step === 'drinker' || step === 'saved') {
      onExitHome();
      return;
    }
    setStep(backMap[step] || 'drinker');
  }

  const focusedEntry = selectedDrinks[activeBottleType];
  const focusedQty = byob && focusedEntry ? focusedEntry.quantity : 1;

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-snow safe-top safe-bottom">
      <FestiveEffects mode={step === 'saved' ? 'barrage' : 'subtle'} />

      {/* Header */}
      <header className="relative z-10 mx-auto flex max-w-lg items-center justify-between border-b border-white/20 px-5 py-4">
        <button
          type="button"
          onClick={handleBack}
          className="border-b border-white/40 pb-0.5 text-sm font-light text-snow hover:border-snow"
        >
          {step === 'drinker' || step === 'saved' ? 'Home' : 'Back'}
        </button>
        <span className="font-display text-base text-snow">{copy.title}</span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleMute}
            className="border-b border-white/35 pb-0.5 text-xs font-light text-snow/85 hover:border-snow"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? 'Muted' : 'Sound'}
          </button>
          <span className="text-xs font-light text-snow/70">
            {existing ? 'Saved' : '30 sec'}
          </span>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-lg px-5 pb-16 pt-8">
        {(!config.enabled || lockedByCutoff) && (
          <div className="mb-6 border-l-2 border-crimson bg-bottleDark px-4 py-3 text-sm font-light text-snow">
            {copy.cutoffClosedMessage}
          </div>
        )}

        {/* STEP 1: Drinker Yes / No */}
        {step === 'drinker' && (
          <section className="space-y-8">
            <div className="border-b border-white/20 pb-5">
              <p className="text-xs font-light text-snow/75">{copy.subtitle}</p>
              <h1 className="mt-2 font-display text-4xl font-normal leading-tight text-snow">
                {copy.drinkerQuestion}
              </h1>
            </div>

            <div className="grid gap-3">
              <button
                type="button"
                disabled={lockedByCutoff || !config.enabled}
                onClick={() => {
                  setIsDrinker(true);
                  setUnderageRedirect(false);
                  setStep(toggles.ageCheck ? 'age' : toggles.byob ? 'byob' : 'drinks');
                }}
                className="btn-primary w-full py-4"
              >
                {copy.drinkerYes}
              </button>
              <button
                type="button"
                disabled={lockedByCutoff || !config.enabled}
                onClick={() => {
                  setIsDrinker(false);
                  setAgeConfirmed(false);
                  setUnderageRedirect(false);
                  setStep(toggles.nonAlcoholic ? 'non_alc' : 'summary');
                }}
                className="btn-secondary w-full py-4"
              >
                {copy.drinkerNo}
              </button>
            </div>

            {existing && (
              <button
                type="button"
                onClick={() => setStep('summary')}
                className="border-b border-white/35 pb-0.5 text-xs font-light text-snow/80 hover:border-snow"
              >
                View saved summary
              </button>
            )}
          </section>
        )}

        {/* STEP 1b: Age check (21+ Karnataka) */}
        {step === 'age' && (
          <section className="space-y-8">
            <div>
              <p className="text-xs font-light text-snow/70">Legal age: {config.ageLimit}+</p>
              <h1 className="mt-2 font-display text-4xl font-normal leading-tight text-snow">
                {copy.ageQuestion}
              </h1>
            </div>

            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => {
                  setAgeConfirmed(true);
                  setIsDrinker(true);
                  setUnderageRedirect(false);
                  setStep(toggles.byob ? 'byob' : 'drinks');
                }}
                className="btn-secondary w-full py-4"
              >
                {copy.ageYes}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAgeConfirmed(false);
                  setIsDrinker(false);
                  setUnderageRedirect(true);
                  setStep(toggles.nonAlcoholic ? 'non_alc' : 'summary');
                }}
                className="btn-ghost w-full py-4"
              >
                {copy.ageNo}
              </button>
            </div>
          </section>
        )}

        {/* Non-alcoholic path */}
        {step === 'non_alc' && (
          <section className="space-y-6">
            {underageRedirect && (
              <div className="border-l-2 border-emeraldLux bg-bottleDark px-4 py-3 text-xs font-light text-snow">
                {copy.underageNote}
              </div>
            )}
            <h1 className="font-display text-3xl font-normal leading-tight text-snow">
              {copy.nonAlcoholicQuestion}
            </h1>

            <div className="grid grid-cols-2 gap-3">
              {options.nonAlcoholicDrinks.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setNonAlc(opt)}
                  className={`border px-3 py-4 text-sm transition-colors ${
                    nonAlc === opt
                      ? 'border-emeraldLux bg-emeraldLux font-medium text-snow'
                      : 'border-white/25 bg-bottleDark/70 text-snow/85 hover:border-snow'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {opt}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={!nonAlc}
              onClick={() => setStep('summary')}
              className="btn-primary w-full py-4"
            >
              Next
            </button>
          </section>
        )}

        {/* STEP 2: BYOB? */}
        {step === 'byob' && (
          <section className="space-y-8">
            <h1 className="font-display text-4xl font-normal leading-tight text-snow">
              {copy.byobQuestion}
            </h1>

            <div className="grid gap-3">
              <button
                type="button"
                onClick={() => {
                  setByob(true);
                  setStep('drinks');
                }}
                className="btn-secondary w-full py-4"
              >
                {copy.byobYes}
              </button>
              <button
                type="button"
                onClick={() => {
                  setByob(false);
                  setStep('drinks');
                }}
                className="btn-primary w-full py-4"
              >
                {copy.byobNo}
              </button>
            </div>
          </section>
        )}

        {/* STEP 3/4: Pick drinks + single shared 3D rotating bottles stage */}
        {step === 'drinks' && (
          <section className="space-y-6">
            <div>
              <p className="text-xs font-light text-snow/70">
                {byob ? 'Bringing your own' : 'Host-supplied'}
              </p>
              <h1 className="mt-1 font-display text-3xl font-normal leading-tight text-snow">
                {byob ? copy.byobDrinksQuestion : copy.hostDrinksQuestion}
              </h1>
            </div>

            {/* Single shared 3D canvas — pops more spinning bottles as quantity climbs! */}
            <Suspense
              fallback={
                <div className="flex h-44 items-center justify-center border-y border-white/20">
                  <LuxuryLoader fullScreen={false} size="sm" label="Loading 3D bottle" />
                </div>
              }
            >
              <DrinksScene3D
                mode="bottles"
                bottleType={activeBottleType}
                quantity={focusedQty}
                label={`${typeLabel(activeBottleType)}${byob && focusedEntry ? ` · ${focusedQty}` : ''}`}
              />
            </Suspense>

            {/* Drink type toggles */}
            <div className="grid grid-cols-3 gap-2.5">
              {drinkTypes.map((dt) => {
                const picked = Boolean(selectedDrinks[dt.id]);
                return (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => toggleDrinkType(dt.id)}
                    className={`border px-2 py-3 text-sm transition-colors ${
                      picked
                        ? 'border-crimson bg-crimson font-medium text-snow'
                        : 'border-white/25 bg-bottleDark/70 text-snow/85 hover:border-snow'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    {dt.label}
                  </button>
                );
              })}
            </div>

            {/* Per-drink brand + (BYOB only) +/− quantity counter */}
            {activeTypes.length > 0 && (
              <div className="lux-light space-y-5 p-5">
                {activeTypes.map((typeId) => {
                  const row = selectedDrinks[typeId];
                  const brands = options.brandsByType[typeId] || ['Other'];
                  return (
                    <div
                      key={typeId}
                      onClick={() => setActiveBottleType(typeId)}
                      className="space-y-3 border-b border-bottle/15 pb-4 last:border-b-0 last:pb-0"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-normal text-bottle">
                          {typeLabel(typeId)}
                        </span>
                        {byob && (
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateDrink(typeId, { quantity: Math.max(1, row.quantity - 1) });
                              }}
                              className="h-8 w-8 border border-bottle/35 text-base font-medium text-bottle hover:border-bottle"
                              style={{ borderRadius: '2px' }}
                              aria-label={`Remove one ${typeLabel(typeId)}`}
                            >
                              −
                            </button>
                            <span className="w-7 text-center font-display text-xl tabular-nums text-bottle">
                              {row.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateDrink(typeId, { quantity: Math.min(50, row.quantity + 1) });
                              }}
                              className="h-8 w-8 border border-bottle/35 bg-bottle text-base font-medium text-snow hover:opacity-90"
                              style={{ borderRadius: '2px' }}
                              aria-label={`Add one ${typeLabel(typeId)}`}
                            >
                              +
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {brands.map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateDrink(typeId, { brand: b });
                            }}
                            className={`border px-2.5 py-1 text-xs transition-colors ${
                              row.brand === b
                                ? 'border-emeraldLux bg-emeraldLux text-snow'
                                : 'border-bottle/25 bg-ivoryTint text-bottle hover:border-bottle'
                            }`}
                            style={{ borderRadius: '2px' }}
                          >
                            {b}
                          </button>
                        ))}
                      </div>

                      {row.brand === 'Other' && (
                        <input
                          type="text"
                          maxLength={60}
                          placeholder={`Type your ${typeLabel(typeId).toLowerCase()} brand`}
                          value={row.customBrand || ''}
                          onChange={(e) => updateDrink(typeId, { customBrand: e.target.value })}
                          className="input-light text-xs"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Mixer selector (host-supplied only) */}
            {!byob && toggles.mixer && (
              <div className="space-y-2.5 pt-1">
                <p className="text-xs font-light text-snow/75">{copy.mixerQuestion}</p>
                <div className="flex flex-wrap gap-2">
                  {options.mixers.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMixer(m)}
                      className={`border px-3 py-1.5 text-xs transition-colors ${
                        mixer === m
                          ? 'border-emeraldLux bg-emeraldLux text-snow'
                          : 'border-white/25 bg-bottleDark/70 text-snow/85 hover:border-snow'
                      }`}
                      style={{ borderRadius: '2px' }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={activeTypes.length === 0}
              onClick={() => setStep(toggles.plannedDrinks ? 'slider' : 'summary')}
              className="btn-primary w-full py-4"
            >
              Next
            </button>
          </section>
        )}

        {/* STEP 5: Planned drinks slider + sleepy rotating 3D snake */}
        {step === 'slider' && (
          <section className="space-y-6">
            <div>
              <h1 className="font-display text-3xl font-normal leading-tight text-snow">
                {copy.plannedQuestion}
              </h1>
            </div>

            <Suspense
              fallback={
                <div className="flex h-44 items-center justify-center border-y border-white/20">
                  <LuxuryLoader fullScreen={false} size="sm" label="Loading snake" />
                </div>
              }
            >
              <DrinksScene3D
                mode="snake"
                plannedDrinks={plannedDrinks}
                sliderMax={sliderMax}
                label={snakeMoodLabel(plannedDrinks, sliderMax, copy.snakeLabels)}
              />
            </Suspense>

            <div className="lux-light space-y-4 p-6">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-bottle/70">Planned drinks</span>
                <span className="font-display text-5xl font-normal tabular-nums text-bottle">
                  {plannedDrinks}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={sliderMax}
                step={1}
                value={plannedDrinks}
                onPointerDown={unlockSnakeAudio}
                onTouchStart={unlockSnakeAudio}
                onChange={(e) => handlePlannedChange(Number(e.target.value))}
                className="w-full accent-[#B1182B]"
                aria-label="Planned drinks slider"
              />

              <div className="flex justify-between text-[11px] font-light text-bottle/60">
                <span>0</span>
                <span>{Math.round(sliderMax / 2)}</span>
                <span>{sliderMax}</span>
              </div>

              {plannedDrinks >= (copy.heavyDrinkerThreshold || 8) && (
                <p className="border-l-2 border-crimson pl-3 text-sm font-medium text-crimson">
                  {copy.heavyDrinkerLine}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setStep('summary')}
              className="btn-primary w-full py-4"
            >
              Review summary
            </button>
          </section>
        )}

        {/* STEP 6: Summary & Save */}
        {step === 'summary' && (
          <section className="space-y-6">
            <h1 className="font-display text-3xl font-normal text-snow">{copy.summaryTitle}</h1>

            <div className="lux-light divide-y divide-bottle/15 p-6 text-sm text-bottle">
              <div className="flex justify-between py-2.5">
                <span className="font-light text-bottle/70">Party drinker</span>
                <span className="font-medium">{isDrinker ? 'Yes' : 'No'}</span>
              </div>

              {!isDrinker ? (
                <div className="flex justify-between py-2.5">
                  <span className="font-light text-bottle/70">Non-alcoholic pick</span>
                  <span className="font-medium">{nonAlc || '—'}</span>
                </div>
              ) : (
                <>
                  <div className="flex justify-between py-2.5">
                    <span className="font-light text-bottle/70">BYOB</span>
                    <span className="font-medium">{byob ? 'Bringing my own' : 'Host-supplied'}</span>
                  </div>
                  <div className="py-2.5">
                    <span className="block font-light text-bottle/70">Drinks</span>
                    <div className="mt-1.5 space-y-1">
                      {activeTypes.map((id) => {
                        const row = selectedDrinks[id];
                        const b =
                          row.brand === 'Other' && row.customBrand?.trim()
                            ? row.customBrand.trim()
                            : row.brand;
                        return (
                          <div key={id} className="flex justify-between font-medium">
                            <span>
                              {typeLabel(id)} · {b}
                            </span>
                            {byob && <span>×{row.quantity}</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {!byob && mixer && (
                    <div className="flex justify-between py-2.5">
                      <span className="font-light text-bottle/70">Mixer</span>
                      <span className="font-medium">{mixer}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-2.5">
                    <span className="font-light text-bottle/70">Planned drinks</span>
                    <span className="font-display text-xl tabular-nums">{plannedDrinks}</span>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={saving || lockedByCutoff || !config.enabled}
                onClick={handleSave}
                className="btn-primary w-full py-4"
              >
                {saving ? 'Saving…' : copy.saveButton}
              </button>
              <button
                type="button"
                onClick={() => setStep('drinker')}
                className="btn-ghost w-full"
              >
                Change answers
              </button>
            </div>
          </section>
        )}

        {/* Saved celebration */}
        {step === 'saved' && (
          <section className="space-y-6 border-y border-white/25 py-10 text-center">
            <p className="text-xs font-light text-snow/75">All steps completed</p>
            <h1 className="font-display text-4xl font-normal text-snow">
              See you at the party
            </h1>
            <p className="mx-auto max-w-sm text-sm font-light leading-relaxed text-snow/85">
              You’ve completed all the steps! See you at the party — wear something nice.
            </p>
            <div className="flex flex-col gap-3 pt-2">
              <button type="button" onClick={onExitHome} className="btn-primary w-full py-3.5">
                Back home
              </button>
              {!lockedByCutoff && config.enabled && (
                <button
                  type="button"
                  onClick={() => setStep('drinker')}
                  className="btn-ghost w-full"
                >
                  Edit my drinks
                </button>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
