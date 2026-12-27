import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '../utils/browser';

const COLORS = ['#EF4444', '#DC2626', '#22C55E', '#4ADE80', '#FFFFFF', '#FDE68A'];

function isLowEndDevice() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  return cores <= 4 || mem <= 3;
}

/**
 * Lightweight, non-blocking (`pointer-events: none`) stars & fireworks canvas.
 * - `mode="start"`: gentle twinkling stars + occasional soft bursts
 * - `mode="finale"`: big multi-burst festive fireworks show (red, green, white)
 * Respects `prefers-reduced-motion` automatically.
 */
export default function FestiveEffects({ mode = 'start' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const low = isLowEndDevice();
    const isFinale = mode === 'finale';
    const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5);

    let width = window.innerWidth;
    let height = window.innerHeight;
    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    const starCount = low ? 26 : isFinale ? 52 : 40;
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * width,
      y: Math.random() * height * 0.85,
      r: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 1.2 + Math.random() * 2.2,
    }));

    const particles = [];
    const maxParticles = low ? (isFinale ? 180 : 60) : isFinale ? 420 : 120;

    function spawnBurst(x, y, scale = 1) {
      if (particles.length >= maxParticles) return;
      const colorA = COLORS[Math.floor(Math.random() * COLORS.length)];
      const colorB = COLORS[Math.floor(Math.random() * COLORS.length)];
      const count = Math.min(
        maxParticles - particles.length,
        Math.round((low ? (isFinale ? 28 : 14) : isFinale ? 46 : 22) * scale)
      );
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
        const speed = (isFinale ? 2.1 : 1.3) + Math.random() * (isFinale ? 4.2 : 2.3) * scale;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 1,
          decay: (isFinale ? 0.011 : 0.016) + Math.random() * 0.008,
          r: (isFinale ? 1.8 : 1.4) + Math.random() * 1.4,
          color: i % 2 === 0 ? colorA : colorB,
        });
      }
    }

    // Immediate celebratory burst on finale mount
    if (isFinale) {
      spawnBurst(width * 0.3, height * 0.28, 1.1);
      spawnBurst(width * 0.72, height * 0.25, 1.15);
      spawnBurst(width * 0.5, height * 0.18, 1.2);
    }

    let rafId = 0;
    let lastTime = performance.now();
    let burstTimer = isFinale ? 0.5 : 1.4;

    function tick(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      ctx.clearRect(0, 0, width, height);

      // Twinkling stars
      const t = now * 0.001;
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Spawn fireworks
      burstTimer -= dt;
      if (burstTimer <= 0) {
        const x = width * (0.14 + Math.random() * 0.72);
        const y = height * (0.12 + Math.random() * (isFinale ? 0.48 : 0.34));
        spawnBurst(x, y, isFinale ? 0.95 + Math.random() * 0.45 : 0.8);
        if (isFinale && Math.random() > 0.45) {
          spawnBurst(
            width * (0.18 + Math.random() * 0.64),
            height * (0.14 + Math.random() * 0.4),
            0.9
          );
        }
        burstTimer = isFinale ? 0.45 + Math.random() * 0.55 : 1.9 + Math.random() * 2.2;
      }

      // Update & draw particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.05; // gentle gravity
        p.vx *= 0.985;
        p.life -= p.decay;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [mode]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
      aria-hidden="true"
    />
  );
}
