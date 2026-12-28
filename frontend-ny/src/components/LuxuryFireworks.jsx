import React, { useEffect, useRef } from 'react';
import { isIOS, prefersReducedMotion } from '../utils/browser';

/**
 * Palette strictly limited to the luxury NYE specification:
 * - Crimson (#B1182B) with bright core (#E03449 for legibility against #06281F)
 * - Emerald (#1F7A55) with bright core (#3CA376 for luminous trails)
 * - White (#FFFFFF) cores & highlights
 */
const PALETTES = [
  { name: 'crimson', core: '#FFFFFF', trail: '#E6324A', glow: '#B1182B' },
  { name: 'emerald', core: '#FFFFFF', trail: '#2ECF8A', glow: '#1F7A55' },
  { name: 'white', core: '#FFFFFF', trail: '#F4F6F3', glow: '#FFFFFF' },
  { name: 'tri', core: '#FFFFFF', trail: '#E6324A', alt: '#2ECF8A', glow: '#B1182B' },
];

const BURST_TYPES = ['peony', 'ring', 'willow', 'crackle'];

function detectTier() {
  if (isIOS()) return 'ios';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (cores <= 4 || mem <= 3) return 'low';
  return 'high';
}

/**
 * Single behind-content canvas for realistic fireworks & rockets.
 * - Rockets launch from the bottom with sparking trails and burst at varied heights.
 * - Four burst archetypes: peony, ring, willow, crackle, with foreground/background depth.
 * - Modes: 'rich' (start page), 'subtle' (forms/menus), 'barrage' (finale/top3/midnight), 'off' (gameplay).
 * - Scales particles to device, pauses in background tabs, respects prefers-reduced-motion.
 */
export default function LuxuryFireworks({ mode = 'rich' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (mode === 'off' || prefersReducedMotion()) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const tier = detectTier();
    const isIos = tier === 'ios';
    const isLow = tier === 'low' || isIos;
    // WebKit (iOS Safari) stalls under high DPR + additive blending; keep crisp at 1x on iOS
    const dpr = isIos ? 1 : Math.min(window.devicePixelRatio || 1, isLow ? 1 : 1.5);
    const minFrameMs = isIos ? 30 : 0; // ~33fps cap on iOS keeps scroll/taps locked 60fps

    const cfg = {
      rich: {
        launchEvery: isIos ? [1.1, 1.8] : isLow ? [0.85, 1.4] : [0.38, 0.72],
        maxParticles: isIos ? 220 : isLow ? 420 : 1050,
        maxRockets: isIos ? 3 : isLow ? 4 : 8,
        starCount: isIos ? 28 : isLow ? 40 : 88,
        openingSalvo: isIos ? 2 : isLow ? 3 : 5,
      },
      subtle: {
        launchEvery: isIos ? [3.4, 5.2] : isLow ? [2.8, 4.2] : [1.8, 3.0],
        maxParticles: isIos ? 90 : isLow ? 150 : 320,
        maxRockets: isIos ? 1 : isLow ? 1 : 3,
        starCount: isIos ? 18 : isLow ? 22 : 44,
        openingSalvo: 1,
      },
      barrage: {
        launchEvery: isIos ? [0.75, 1.25] : isLow ? [0.55, 0.95] : [0.22, 0.48],
        maxParticles: isIos ? 280 : isLow ? 480 : 1250,
        maxRockets: isIos ? 4 : isLow ? 4 : 10,
        starCount: isIos ? 30 : isLow ? 42 : 90,
        openingSalvo: isIos ? 3 : isLow ? 4 : 7,
      },
    }[mode] || {
      launchEvery: [0.8, 1.4],
      maxParticles: 650,
      maxRockets: 5,
      starCount: 55,
      openingSalvo: 3,
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    function applyCanvasSize(w, h) {
      width = w;
      height = h;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#06281F';
      ctx.fillRect(0, 0, width, height);
    }
    function handleResize() {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      // Ignore iOS Safari toolbar collapse/expand height jitter while scrolling (prevents GPU texture realloc!)
      if (isIos && Math.abs(nextW - width) < 4 && Math.abs(nextH - height) < 140) {
        return;
      }
      applyCanvasSize(nextW, nextH);
    }
    applyCanvasSize(width, height);
    window.addEventListener('resize', handleResize);

    const stars = Array.from({ length: cfg.starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.82,
      r: 0.45 + Math.random() * 1.1,
      phase: Math.random() * Math.PI * 2,
      speed: 0.5 + Math.random() * 1.4,
      baseAlpha: 0.16 + Math.random() * 0.45,
    }));

    const rockets = [];
    const particles = [];

    function rand(min, max) {
      return min + Math.random() * (max - min);
    }

    function launchRocket(optX, optTargetY, optType) {
      if (rockets.length >= cfg.maxRockets) return;
      const depth = rand(0.55, 1.15); // < 0.8 = distant smaller burst; > 0.95 = close grand burst
      const x = optX !== undefined ? optX : rand(width * 0.1, width * 0.9);
      const targetY =
        optTargetY !== undefined
          ? optTargetY
          : rand(height * 0.12, height * (depth < 0.78 ? 0.38 : 0.52));
      const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
      const type = optType || BURST_TYPES[Math.floor(Math.random() * BURST_TYPES.length)];
      const travelTime = rand(0.68, 1.05);
      const gravity = 220;
      const vy = -((height - targetY) / travelTime + 0.5 * gravity * travelTime);
      const vx = rand(-42, 42) * depth;

      rockets.push({
        x,
        y: height + 8,
        vx,
        vy,
        gravity,
        targetY,
        depth,
        palette,
        type,
        trail: [],
      });
    }

    function addParticle(p) {
      if (particles.length >= cfg.maxParticles) return;
      particles.push(p);
    }

    function detonate(x, y, palette, type, depth) {
      const baseScale = depth * (width < 520 ? 0.76 : 1.05);
      // Soft radial burst core flash (never a hard flat dot!)
      addParticle({
        kind: 'flash',
        x,
        y,
        r: 34 * baseScale,
        life: 1,
        decay: 5.5,
      });

      if (type === 'peony') {
        const count = Math.round((isLow ? 34 : 68) * Math.min(1.15, depth));
        for (let i = 0; i < count; i++) {
          const angle = rand(0, Math.PI * 2);
          const speed = rand(65, 220) * baseScale;
          const color =
            palette.alt && i % 3 === 0
              ? palette.alt
              : i % 5 === 0
                ? palette.core
                : palette.trail;
          addParticle({
            kind: 'spark',
            x,
            y,
            px: x,
            py: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.962,
            gravity: 72,
            life: 1,
            decay: rand(0.45, 0.72),
            size: rand(1.9, 3.0) * depth,
            color,
            core: palette.core,
            twinkle: Math.random() > 0.72,
          });
        }
      } else if (type === 'ring') {
        const count = Math.round((isLow ? 32 : 58) * Math.min(1.1, depth));
        const speed = rand(145, 195) * baseScale;
        const tilt = rand(0.58, 0.95);
        const rot = rand(-0.4, 0.4);
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        for (let i = 0; i < count; i++) {
          const a = (Math.PI * 2 * i) / count;
          const lx = Math.cos(a) * speed;
          const ly = Math.sin(a) * speed * tilt;
          addParticle({
            kind: 'spark',
            x,
            y,
            px: x,
            py: y,
            vx: lx * cosR - ly * sinR,
            vy: lx * sinR + ly * cosR,
            drag: 0.968,
            gravity: 38,
            life: 1,
            decay: rand(0.48, 0.68),
            size: rand(2.0, 2.9) * depth,
            color: i % 2 === 0 ? palette.trail : '#FFFFFF',
            core: '#FFFFFF',
            twinkle: false,
          });
        }
        // Small inner core ring
        const inner = Math.round(count * 0.35);
        for (let i = 0; i < inner; i++) {
          const a = (Math.PI * 2 * i) / inner;
          addParticle({
            kind: 'spark',
            x,
            y,
            px: x,
            py: y,
            vx: Math.cos(a) * speed * 0.42,
            vy: Math.sin(a) * speed * 0.42,
            drag: 0.96,
            gravity: 40,
            life: 1,
            decay: 1.25,
            size: 1.2 * depth,
            color: palette.alt || '#FFFFFF',
            core: '#FFFFFF',
            twinkle: true,
          });
        }
      } else if (type === 'willow') {
        const count = Math.round((isLow ? 28 : 54) * Math.min(1.1, depth));
        for (let i = 0; i < count; i++) {
          const angle = rand(0, Math.PI * 2);
          const speed = rand(55, 165) * baseScale;
          addParticle({
            kind: 'willow',
            x,
            y,
            px: x,
            py: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 22,
            drag: 0.955,
            gravity: 112,
            life: 1,
            decay: rand(0.32, 0.48),
            size: rand(1.8, 2.7) * depth,
            color: i % 4 === 0 ? '#FFFFFF' : palette.trail,
            core: '#FFFFFF',
            twinkle: Math.random() > 0.5,
          });
        }
      } else {
        // Crackle: initial burst + crisp secondary micro-pops
        const count = Math.round((isLow ? 20 : 38) * Math.min(1.1, depth));
        for (let i = 0; i < count; i++) {
          const angle = rand(0, Math.PI * 2);
          const speed = rand(80, 210) * baseScale;
          addParticle({
            kind: 'crackle_parent',
            x,
            y,
            px: x,
            py: y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.96,
            gravity: 65,
            life: 1,
            decay: rand(1.05, 1.45),
            size: rand(1.4, 2.2) * depth,
            color: palette.alt && i % 2 === 0 ? palette.alt : palette.trail,
            core: '#FFFFFF',
            depth,
            popped: false,
          });
        }
      }
    }

    // Immediate opening salvo so sky feels alive right away (great for first impression & screenshots!)
    for (let i = 0; i < cfg.openingSalvo; i++) {
      const frac = (i + 0.5) / cfg.openingSalvo;
      const bx = width * Math.min(0.88, Math.max(0.12, frac + rand(-0.06, 0.06)));
      const by = rand(height * 0.14, height * 0.42);
      const pal = PALETTES[i % PALETTES.length];
      const typ = BURST_TYPES[i % BURST_TYPES.length];
      detonate(bx, by, pal, typ, rand(0.75, 1.1));
    }
    launchRocket(width * 0.25, height * 0.24, 'peony');
    if (!isLow) launchRocket(width * 0.78, height * 0.3, 'willow');

    let rafId = 0;
    let lastTime = performance.now();
    let launchTimer = rand(cfg.launchEvery[0], cfg.launchEvery[1]);
    let paused = document.hidden;

    function handleVisibility() {
      paused = document.hidden;
      if (!paused) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
    document.addEventListener('visibilitychange', handleVisibility);

    function tick(now) {
      if (paused) return;
      if (minFrameMs > 0 && now - lastTime < minFrameMs) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Luminous slow trail fade over exact bottle green #06281F
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = isIos ? 'rgba(6, 40, 31, 0.22)' : 'rgba(6, 40, 31, 0.13)';
      ctx.fillRect(0, 0, width, height);

      // Subtle steady stars
      const t = now * 0.001;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const a = s.baseAlpha * (0.72 + 0.28 * Math.sin(t * s.speed + s.phase));
        ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`;
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }

      // Rocket launcher cadence
      launchTimer -= dt;
      if (launchTimer <= 0) {
        launchRocket();
        if (mode === 'barrage' && Math.random() > 0.35) {
          launchRocket();
        }
        launchTimer = rand(cfg.launchEvery[0], cfg.launchEvery[1]);
      }

      // Avoid additive blending GPU readbacks on WebKit (iOS Safari)
      ctx.globalCompositeOperation = isIos ? 'source-over' : 'lighter';

      // Rockets ascending from bottom with sparking trails
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rk = rockets[i];
        rk.vy += rk.gravity * dt;
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.trail.push({ x: rk.x, y: rk.y });
        if (rk.trail.length > (isLow ? 8 : 13)) rk.trail.shift();

        // Sparking tail line
        if (rk.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(rk.trail[0].x, rk.trail[0].y);
          for (let j = 1; j < rk.trail.length; j++) {
            ctx.lineTo(rk.trail[j].x, rk.trail[j].y);
          }
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 1.6 * rk.depth;
          ctx.stroke();
        }

        // Rocket head spark
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.2 * rk.depth, 0, Math.PI * 2);
        ctx.fill();

        // Occasional trailing ember spark
        if (Math.random() > 0.35) {
          addParticle({
            kind: 'ember',
            x: rk.x + rand(-1.5, 1.5),
            y: rk.y + 3,
            vx: rand(-18, 18),
            vy: rand(15, 55),
            life: 1,
            decay: rand(2.6, 4.0),
            size: 1.0 * rk.depth,
            color: Math.random() > 0.45 ? '#FFFFFF' : rk.palette.trail,
          });
        }

        if (rk.y <= rk.targetY || rk.vy >= -12) {
          detonate(rk.x, rk.y, rk.palette, rk.type, rk.depth);
          rockets.splice(i, 1);
        }
      }

      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life -= p.decay * dt;
        if (p.life <= 0) {
          if (p.kind === 'crackle_parent' && !p.popped) {
            p.popped = true;
            const subCount = isLow ? 4 : 7;
            for (let k = 0; k < subCount; k++) {
              const a = rand(0, Math.PI * 2);
              const sp = rand(28, 72) * p.depth;
              addParticle({
                kind: 'ember',
                x: p.x,
                y: p.y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp,
                life: 1,
                decay: rand(2.2, 3.6),
                size: 1.2 * p.depth,
                color: k % 2 === 0 ? '#FFFFFF' : p.color,
              });
            }
          }
          particles.splice(i, 1);
          continue;
        }

        if (p.kind === 'flash') {
          const rad = p.r * (1.2 - p.life * 0.25);
          if (isIos) {
            ctx.globalAlpha = p.life * 0.24;
            ctx.fillStyle = '#FFFFFF';
            ctx.beginPath();
            ctx.arc(p.x, p.y, rad * 0.65, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rad);
          grad.addColorStop(0, `rgba(255,255,255,${(p.life * 0.55).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        if (p.kind === 'ember') {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          ctx.globalAlpha = p.life * 0.85;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size);
          continue;
        }

        p.px = p.x;
        p.py = p.y;
        const dragStep = Math.pow(p.drag, dt * 60);
        p.vx *= dragStep;
        p.vy *= dragStep;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        // Longer photographic streak behind each spark
        const streakX = p.x - p.vx * 0.048;
        const streakY = p.y - p.vy * 0.048;
        const twinkleGate = p.twinkle ? (Math.random() > 0.2 ? 1 : 0.35) : 1;
        ctx.globalAlpha = Math.max(0, p.life) * twinkleGate;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size;
        ctx.lineCap = isIos ? 'butt' : 'round';
        ctx.beginPath();
        ctx.moveTo(streakX, streakY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        // Crisp white hot core tip (skip extra arc() per particle on iOS WebKit)
        if (!isIos) {
          ctx.fillStyle = p.core || '#FFFFFF';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.42, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = p.core || '#FFFFFF';
          ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
        }
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      rafId = window.requestAnimationFrame(tick);
    }

    // Paint initial bottle-green base immediately
    ctx.fillStyle = '#06281F';
    ctx.fillRect(0, 0, width, height);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleResize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [mode]);

  if (mode === 'off') return null;

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      style={{ transform: 'translate3d(0, 0, 0)', willChange: 'transform' }}
      aria-hidden="true"
    />
  );
}
