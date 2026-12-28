import React, { useEffect, useRef, useState } from 'react';
import { bottleMeta, rideMeta } from '../config/gameContent';
import { isIOS } from '../utils/browser';

function isLowTier() {
  if (isIOS()) return true;
  return (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Rich 2.5D perspective New Year's Eve night-drive endless runner ("Road to the Party").
 * - Multi-layer parallax night sky, crescent moon, distant fireworks, twin city skylines,
 *   festoon streetlamps, swaying palm/pine silhouettes, textured perspective asphalt road.
 * - Detailed rear-3/4 vehicles (Cab, Bike, Autorickshaw) with headlight beams, steering lean,
 *   suspension bob, jump shadow scaling, and landing squash.
 * - Juicy particle bursts, floating +1 popups, edge speed lines, screen shake + brief crash beat.
 * - Fair lane/depth hitboxes identical across all 3 rides; server-compatible speed/distance math.
 */
export default function RoadToPartyGame({
  ride = 'cab',
  bottle = 'water',
  isPractice = false,
  onCrash,
  onFinish,
}) {
  const canvasRef = useRef(null);
  const finishedRef = useRef(false);
  const onCrashRef = useRef(onCrash);
  const onFinishRef = useRef(onFinish);
  onCrashRef.current = onCrash;
  onFinishRef.current = onFinish;
  const [hud, setHud] = useState({ distance: 0, bottles: 0, score: 0, speedTier: 1 });
  const touchStartRef = useRef(null);
  const inputQueueRef = useRef(() => {});

  useEffect(() => {
    finishedRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const low = isLowTier();
    const ios = isIOS();
    // WebKit (iOS Safari) runs Canvas 2D dramatically faster at 1x DPR with zero per-frame gradient allocations
    const dpr = ios ? 1 : Math.min(window.devicePixelRatio || 1, low ? 1.15 : 1.75);
    const parent = canvas.parentElement;
    const W = Math.min(440, Math.max(280, parent?.clientWidth || window.innerWidth));
    const H = Math.min(720, Math.max(500, (window.innerHeight || 700) - 128));

    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Perspective geometry
    const horizonY = H * 0.30;
    const roadBottomY = H;
    const roadBottomW = W * 0.90;
    const roadTopW = W * 0.14;
    const playerDist = 0.87; // normalized z (0 = horizon, 1 = bottom edge)
    const centerX = W * 0.5;

    function project(dist, lanePos) {
      // Non-linear perspective curve makes far objects approach realistically
      const p = Math.pow(Math.max(0, dist), 1.9);
      const y = horizonY + (roadBottomY - horizonY) * p;
      const roadW = roadTopW + (roadBottomW - roadTopW) * p;
      const laneW = roadW / 3;
      const x = centerX + (lanePos - 1) * laneW;
      const scale = 0.24 + p * 0.96;
      return { x, y, roadW, laneW, scale, p };
    }

    // Pre-generate static stars & twin parallax city skylines
    const starCount = low ? 34 : 64;
    const stars = Array.from({ length: starCount }, () => ({
      x: Math.random() * W,
      y: Math.random() * (horizonY - 12),
      r: 0.6 + Math.random() * 1.4,
      tw: Math.random() * Math.PI * 2,
      sp: 1.2 + Math.random() * 2.4,
    }));

    function makeSkyline(count, minH, maxH, winDensity) {
      const arr = [];
      let cursor = -30;
      for (let i = 0; i < count; i++) {
        const bw = 24 + Math.random() * 34;
        const bh = minH + Math.random() * (maxH - minH);
        const wins = [];
        for (let wy = 8; wy < bh - 10; wy += 9) {
          for (let wx = 5; wx < bw - 6; wx += 8) {
            if (Math.random() < winDensity) {
              wins.push({
                x: wx,
                y: wy,
                c:
                  Math.random() < 0.16
                    ? '#E85C6E'
                    : Math.random() < 0.25
                      ? '#43C78F'
                      : '#F2E7CA',
              });
            }
          }
        }
        arr.push({ x: cursor, w: bw, h: bh, wins });
        cursor += bw + (Math.random() * 6 - 1);
      }
      return { buildings: arr, span: cursor + 30 };
    }

    const farSky = makeSkyline(16, 26, 76, 0.34);
    const nearSky = makeSkyline(13, 18, 52, 0.45);

    // Distant ambient sky fireworks (very subtle — never interferes with road clarity)
    const skyBursts = [];
    let fwTimer = 0.25;
    // Start with one subtle burst already blooming on the horizon
    function spawnSkyBurst(initial) {
      const bx = W * (0.14 + Math.random() * 0.72);
      const by = H * (0.07 + Math.random() * 0.13);
      const palette = ['#F3F0E9', '#E6324A', '#2ECF8A'];
      const color = palette[Math.floor(Math.random() * palette.length)];
      const count = low ? 12 : 20;
      const parts = [];
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.18;
        const spd = 22 + Math.random() * 44;
        parts.push({
          x: bx + (initial ? Math.cos(a) * spd * 0.35 : 0),
          y: by + (initial ? Math.sin(a) * spd * 0.35 : 0),
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: initial ? 0.78 : 1,
        });
      }
      skyBursts.push({ color, parts });
    }
    spawnSkyBurst(true);

    // Gameplay state
    let lane = 1;
    let lanePos = 1;
    let lean = 0;
    let jumpZ = 0; // height in normalized units (px scaled at player)
    let jumpV = 0;
    let landingSquash = 0;
    const GRAVITY = 2150;
    const JUMP_SPEED = 780;

    let speedPx = 290; // ramps smoothly like before (distance math stays consistent with games.gs!)
    let roadScroll = 0;
    let distance = 0;
    let bottles = 0;
    let spawnTimer = 0.55;
    let bottleTimer = 0.32;
    let elapsedSec = 0;
    let lastHudUpdate = 0;
    let cityOffsetFar = 0;
    let cityOffsetNear = 0;
    let crashTimer = 0;
    let crashHit = null;
    let shakeMag = 0;
    let flashAlpha = 0;
    let dustTimer = 0;

    const entities = []; // { kind: 'police'|'pothole'|'bottle', lane, dist }
    const particles = []; // { x, y, vx, vy, r, color, life, decay, gravity }
    const popups = []; // { x, y, text, color, life }
    const speedLines = Array.from({ length: low ? 8 : 16 }, () => ({
      side: Math.random() < 0.5 ? -1 : 1,
      y: Math.random() * H,
      len: 28 + Math.random() * 46,
      spd: 0.9 + Math.random() * 0.6,
    }));

    function spawnParticles(x, y, count, color, spread = 140, upBias = 80, grav = 280) {
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const mag = 25 + Math.random() * spread;
        particles.push({
          x,
          y,
          vx: Math.cos(angle) * mag,
          vy: Math.sin(angle) * mag - upBias,
          r: 1.8 + Math.random() * 2.8,
          color,
          life: 1,
          decay: 1.6 + Math.random() * 1.4,
          gravity: grav,
        });
      }
    }

    function handleMove(action) {
      if (finishedRef.current || crashTimer > 0) return;
      if (action === 'left' && lane > 0) {
        lane -= 1;
        lean = -1;
      } else if (action === 'right' && lane < 2) {
        lane += 1;
        lean = 1;
      } else if (action === 'jump' && jumpZ <= 2) {
        jumpV = JUMP_SPEED;
        const pp = project(playerDist, lanePos);
        spawnParticles(pp.x, pp.y + 18, low ? 5 : 9, '#E6E3DA', 65, 20, 120);
      }
    }

    function onKeyDown(e) {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleMove('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleMove('right');
      } else if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleMove('jump');
      }
    }
    window.addEventListener('keydown', onKeyDown, { passive: false });
    inputQueueRef.current = handleMove;

    /* ==================== Drawing Routines ==================== */

    // Pre-cache static gradients once so iOS Safari never reallocates GPU gradients 60x/sec
    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
    skyGrad.addColorStop(0, '#041812');
    skyGrad.addColorStop(0.58, '#082E24');
    skyGrad.addColorStop(1, '#124938');

    const hGlowGrad = ctx.createLinearGradient(0, horizonY - 18, 0, horizonY + 8);
    hGlowGrad.addColorStop(0, 'rgba(31,122,85,0)');
    hGlowGrad.addColorStop(0.7, 'rgba(31,122,85,0.45)');
    hGlowGrad.addColorStop(1, 'rgba(6,40,31,0)');

    const vergeGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    vergeGrad.addColorStop(0, '#07271E');
    vergeGrad.addColorStop(1, '#041712');

    const roadGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    roadGrad.addColorStop(0, '#101B19');
    roadGrad.addColorStop(0.35, '#192425');
    roadGrad.addColorStop(1, '#0F171A');

    const fogGrad = ctx.createLinearGradient(0, horizonY, 0, horizonY + 54);
    fogGrad.addColorStop(0, 'rgba(13,60,46,0.78)');
    fogGrad.addColorStop(1, 'rgba(13,60,46,0)');

    const cabBodyGrad = ctx.createLinearGradient(-24, -46, 24, 10);
    cabBodyGrad.addColorStop(0, '#F6D365');
    cabBodyGrad.addColorStop(0.5, '#EAB308');
    cabBodyGrad.addColorStop(1, '#B45309');

    const autoBodyGrad = ctx.createLinearGradient(-25, -24, 25, 10);
    autoBodyGrad.addColorStop(0, '#248A60');
    autoBodyGrad.addColorStop(1, '#145339');

    const mx = W * 0.78;
    const my = horizonY * 0.36;
    const moonHaloGrad = ctx.createRadialGradient(mx, my, 4, mx, my, 44);
    moonHaloGrad.addColorStop(0, 'rgba(243,240,233,0.34)');
    moonHaloGrad.addColorStop(1, 'rgba(243,240,233,0)');

    const vigGrad = ctx.createRadialGradient(
      W * 0.5,
      H * 0.55,
      W * 0.28,
      W * 0.5,
      H * 0.5,
      H * 0.72
    );
    vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vigGrad.addColorStop(1, 'rgba(3,16,12,0.42)');

    function drawSky(t) {
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, horizonY + 2);

      // Twinkling stars (fillRect is ~4x faster than arc() on iOS WebKit)
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const a = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.sp + s.tw));
        ctx.fillStyle = `rgba(243,240,233,${a.toFixed(2)})`;
        ctx.fillRect(s.x, s.y, s.r * 1.4, s.r * 1.4);
      }

      // Clean crescent moon (no dark disc eclipse artifact over the halo!)
      ctx.fillStyle = moonHaloGrad;
      ctx.beginPath();
      ctx.arc(mx, my, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-0.42);
      ctx.fillStyle = '#F3F0E9';
      ctx.beginPath();
      ctx.arc(0, 0, 14, Math.PI * 0.32, Math.PI * 1.68, false);
      ctx.quadraticCurveTo(1, 0, 14 * Math.cos(Math.PI * 0.32), 14 * Math.sin(Math.PI * 0.32));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Distant festive fireworks behind skyline
      for (let b = skyBursts.length - 1; b >= 0; b--) {
        const burst = skyBursts[b];
        let alive = false;
        for (let i = 0; i < burst.parts.length; i++) {
          const p = burst.parts[i];
          if (p.life > 0) {
            alive = true;
            ctx.globalAlpha = Math.max(0, p.life * 0.75);
            ctx.fillStyle = burst.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, 1.5 + p.life * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
        if (!alive) skyBursts.splice(b, 1);
      }

      // Far parallax city silhouette
      function drawLayer(skyData, offset, baseColor, winAlpha) {
        for (let rep = -1; rep <= 1; rep++) {
          const startX = -((offset % skyData.span) + skyData.span) % skyData.span + rep * skyData.span;
          for (let i = 0; i < skyData.buildings.length; i++) {
            const b = skyData.buildings[i];
            const bx = startX + b.x;
            if (bx + b.w < -10 || bx > W + 10) continue;
            ctx.fillStyle = baseColor;
            ctx.fillRect(bx, horizonY - b.h, b.w, b.h + 2);
            if (!low) {
              ctx.globalAlpha = winAlpha;
              for (let j = 0; j < b.wins.length; j++) {
                const w = b.wins[j];
                ctx.fillStyle = w.c;
                ctx.fillRect(bx + w.x, horizonY - b.h + w.y, 3, 4);
              }
              ctx.globalAlpha = 1;
            }
          }
        }
      }
      drawLayer(farSky, cityOffsetFar, '#051E17', 0.42);
      drawLayer(nearSky, cityOffsetNear, '#031510', 0.72);

      // Subtle horizon glow seam (cached gradient)
      ctx.fillStyle = hGlowGrad;
      ctx.fillRect(0, horizonY - 18, W, 26);
    }

    function drawRoad() {
      // Rich night verge grass on both sides (cached gradient)
      ctx.fillStyle = vergeGrad;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Asphalt surface trapezoid (cached gradient)
      ctx.fillStyle = roadGrad;
      ctx.beginPath();
      ctx.moveTo(centerX - roadTopW * 0.5, horizonY);
      ctx.lineTo(centerX + roadTopW * 0.5, horizonY);
      ctx.lineTo(centerX + roadBottomW * 0.5, roadBottomY);
      ctx.lineTo(centerX - roadBottomW * 0.5, roadBottomY);
      ctx.closePath();
      ctx.fill();

      // Perspective striped kerbs (crimson / ivory on left, emerald / ivory on right) & lane dashes
      const segs = low ? 16 : 22;
      const scrollPhase = (roadScroll % 1);

      for (let i = 0; i < segs; i++) {
        const d0 = (i + scrollPhase) / segs;
        const d1 = Math.min(1.06, (i + 1 + scrollPhase) / segs);
        if (d1 <= 0) continue;
        const p0 = project(d0, 0);
        const p1 = project(d1, 0);
        const alt = (Math.floor(i - Math.floor(roadScroll)) % 2 + 2) % 2 === 0;

        // Subtle asphalt tonal bands for real sense of forward velocity
        if (alt) {
          ctx.fillStyle = 'rgba(255,255,255,0.025)';
          ctx.beginPath();
          ctx.moveTo(centerX - p0.roadW * 0.5, p0.y);
          ctx.lineTo(centerX + p0.roadW * 0.5, p0.y);
          ctx.lineTo(centerX + p1.roadW * 0.5, p1.y);
          ctx.lineTo(centerX - p1.roadW * 0.5, p1.y);
          ctx.closePath();
          ctx.fill();
        }

        // Left kerb: crimson / ivory
        const kw0 = Math.max(2, p0.roadW * 0.042);
        const kw1 = Math.max(2, p1.roadW * 0.042);
        ctx.fillStyle = alt ? '#B1182B' : '#E6E3DA';
        ctx.beginPath();
        ctx.moveTo(centerX - p0.roadW * 0.5 - kw0, p0.y);
        ctx.lineTo(centerX - p0.roadW * 0.5, p0.y);
        ctx.lineTo(centerX - p1.roadW * 0.5, p1.y);
        ctx.lineTo(centerX - p1.roadW * 0.5 - kw1, p1.y);
        ctx.closePath();
        ctx.fill();

        // Right kerb: emerald / ivory
        ctx.fillStyle = alt ? '#1F7A55' : '#E6E3DA';
        ctx.beginPath();
        ctx.moveTo(centerX + p0.roadW * 0.5, p0.y);
        ctx.lineTo(centerX + p0.roadW * 0.5 + kw0, p0.y);
        ctx.lineTo(centerX + p1.roadW * 0.5 + kw1, p1.y);
        ctx.lineTo(centerX + p1.roadW * 0.5, p1.y);
        ctx.closePath();
        ctx.fill();

        // Dashed lane dividers (2 inner dividers)
        if (alt) {
          const dm0 = d0 + (d1 - d0) * 0.18;
          const dm1 = d0 + (d1 - d0) * 0.72;
          const pm0 = project(dm0, 0);
          const pm1 = project(dm1, 0);
          ctx.strokeStyle = 'rgba(243,240,233,0.45)';
          ctx.lineWidth = Math.max(1, 2.8 * pm1.scale);
          for (const div of [-0.5, 0.5]) {
            ctx.beginPath();
            ctx.moveTo(centerX + div * pm0.laneW, pm0.y);
            ctx.lineTo(centerX + div * pm1.laneW, pm1.y);
            ctx.stroke();
          }
        }
      }

      // Roadside palm silhouettes & warm festive streetlamps zooming past
      const props = low ? 5 : 7;
      for (let i = 0; i < props; i++) {
        const d = ((i / props) + (roadScroll * 0.22) % 1) % 1;
        if (d < 0.04) continue;
        const pp = project(d, 0);
        const s = pp.scale;
        const sideOffset = pp.roadW * 0.5 + 16 * s;

        for (const side of [-1, 1]) {
          const lx = centerX + side * sideOffset;
          const poleH = 82 * s;
          // Lamp pole
          ctx.strokeStyle = '#0D2620';
          ctx.lineWidth = Math.max(1.5, 3.2 * s);
          ctx.beginPath();
          ctx.moveTo(lx, pp.y + 4 * s);
          ctx.lineTo(lx, pp.y - poleH);
          ctx.lineTo(lx - side * 14 * s, pp.y - poleH + 2 * s);
          ctx.stroke();

          // Warm hanging bulb & light pool
          const bx = lx - side * 14 * s;
          const by = pp.y - poleH + 3 * s;
          const bulbColor =
            (i + (side > 0 ? 1 : 0)) % 3 === 0
              ? 'rgba(230,50,74,0.45)'
              : (i + (side > 0 ? 1 : 0)) % 3 === 1
                ? 'rgba(46,207,138,0.42)'
                : 'rgba(243,234,205,0.5)';
          if (ios || low) {
            // Fast translucent disc avoids allocating 10-14 radial gradients per frame
            ctx.fillStyle = bulbColor;
            ctx.globalAlpha = 0.45;
            ctx.beginPath();
            ctx.arc(bx, by, 14 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          } else {
            const halo = ctx.createRadialGradient(bx, by, 1, bx, by, 22 * s);
            halo.addColorStop(0, bulbColor);
            halo.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = halo;
            ctx.beginPath();
            ctx.arc(bx, by, 22 * s, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.fillStyle = '#FFFDF5';
          ctx.beginPath();
          ctx.arc(bx, by, Math.max(1.5, 2.8 * s), 0, Math.PI * 2);
          ctx.fill();
          // Lush dark palm/tree silhouette alternating behind lamp posts for depth
          if (i % 2 === 0 || !low) {
            const tx = centerX + side * (pp.roadW * 0.5 + 34 * s);
            const th = 96 * s;
            ctx.strokeStyle = '#031510';
            ctx.lineWidth = Math.max(2, 5.5 * s);
            ctx.beginPath();
            ctx.moveTo(tx, pp.y + 4 * s);
            ctx.quadraticCurveTo(tx + side * 6 * s, pp.y - th * 0.5, tx - side * 4 * s, pp.y - th);
            ctx.stroke();

            const fx = tx - side * 4 * s;
            const fy = pp.y - th;
            ctx.fillStyle = '#041C15';
            for (let f = 0; f < 5; f++) {
              const ang = -Math.PI + (Math.PI * 2 * f) / 5 + 0.3;
              ctx.beginPath();
              ctx.ellipse(
                fx + Math.cos(ang) * 14 * s,
                fy + Math.sin(ang) * 7 * s,
                16 * s,
                5 * s,
                ang * 0.5,
                0,
                Math.PI * 2
              );
              ctx.fill();
            }
          }
        }
      }

      // Soft horizon distance haze (cached gradient)
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, horizonY, W, 54);
    }

    function drawHeadlights(px, py, s) {
      ctx.save();
      ctx.fillStyle = 'rgba(243,240,210,0.11)';
      ctx.beginPath();
      ctx.moveTo(px - 18 * s, py - 22 * s);
      ctx.lineTo(px - 58 * s, py - 145 * s);
      ctx.lineTo(px + 58 * s, py - 145 * s);
      ctx.lineTo(px + 18 * s, py - 22 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawRide(px, py, scale, zPx, bank) {
      const shadowScale = clamp(1 - zPx / 160, 0.45, 1);
      // Ground contact shadow
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.beginPath();
      ctx.ellipse(px, py + 12 * scale, 28 * scale * shadowScale, 10 * scale * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      drawHeadlights(px, py - zPx * 0.4, scale);

      const bob = Math.sin(elapsedSec * 14) * (jumpZ > 2 ? 0.5 : 1.8) * scale;
      const sy = 1 - landingSquash * 0.16;
      const sx = 1 + landingSquash * 0.12;

      ctx.save();
      ctx.translate(px, py - zPx + bob);
      ctx.rotate(bank * 0.16);
      ctx.scale(scale * sx, scale * sy);

      if (ride === 'cab') {
        // Wheels
        ctx.fillStyle = '#0B0F11';
        ctx.fillRect(-26, -6, 9, 17);
        ctx.fillRect(17, -6, 9, 17);
        // Body chassis (cached gradient)
        ctx.fillStyle = cabBodyGrad;
        ctx.beginPath();
        ctx.roundRect(-24, -28, 48, 36, 8);
        ctx.fill();
        // Upper cabin
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(-19, -52, 38, 28, 10);
        ctx.fill();
        // Rear tinted windshield with subtle sky reflection
        ctx.fillStyle = '#132A24';
        ctx.beginPath();
        ctx.roundRect(-15, -47, 30, 16, 4);
        ctx.fill();
        ctx.fillStyle = 'rgba(243,240,233,0.18)';
        ctx.fillRect(-13, -45, 26, 4);
        // Roof TAXI sign
        ctx.fillStyle = '#FFF9E6';
        ctx.beginPath();
        ctx.roundRect(-11, -62, 22, 11, 2);
        ctx.fill();
        ctx.fillStyle = '#06281F';
        ctx.font = 'bold 6.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('TAXI', 0, -56.5);
        ctx.textBaseline = 'alphabetic';
        // Bumper & chrome trim
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(-24, 2, 48, 4);
        // Plate
        ctx.fillStyle = '#F3F0E9';
        ctx.fillRect(-9, -9, 18, 7);
        // Glowing taillights
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-21, -21, 9, 6);
        ctx.fillRect(12, -21, 9, 6);
        ctx.fillStyle = '#FCA5A5';
        ctx.fillRect(-19, -19, 5, 2);
        ctx.fillRect(14, -19, 5, 2);
      } else if (ride === 'bike') {
        // Rear tire
        ctx.fillStyle = '#0A0D0E';
        ctx.beginPath();
        ctx.roundRect(-6, -12, 12, 24, 5);
        ctx.fill();
        // Exhaust twin pipes
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(-13, -6, 5, 13);
        ctx.fillRect(8, -6, 5, 13);
        // Tail fairing
        ctx.fillStyle = '#B1182B';
        ctx.beginPath();
        ctx.moveTo(-13, -24);
        ctx.lineTo(13, -24);
        ctx.lineTo(8, -6);
        ctx.lineTo(-8, -6);
        ctx.closePath();
        ctx.fill();
        // LED tail strip
        ctx.fillStyle = '#FF4D63';
        ctx.fillRect(-9, -20, 18, 3.5);
        // Handlebars
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(-24, -44, 48, 3.5);
        // Rider torso/jacket
        ctx.fillStyle = '#0F2E24';
        ctx.beginPath();
        ctx.roundRect(-14, -50, 28, 28, 9);
        ctx.fill();
        // Crimson shoulder stripe
        ctx.fillStyle = '#B1182B';
        ctx.fillRect(-12, -45, 24, 5);
        // Rider helmet + glossy highlight
        ctx.fillStyle = '#F3F0E9';
        ctx.beginPath();
        ctx.arc(0, -58, 12.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1F7A55';
        ctx.fillRect(-8, -61, 16, 4.5);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.beginPath();
        ctx.ellipse(-4, -64, 4, 2, -0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Classic emerald-green & golden-yellow Autorickshaw rear-3/4
        // 3 wheels (2 rear, hint of front shadow)
        ctx.fillStyle = '#0A0D0E';
        ctx.fillRect(-27, -4, 8, 16);
        ctx.fillRect(19, -4, 8, 16);
        // Lower green steel body (cached gradient)
        ctx.fillStyle = autoBodyGrad;
        ctx.beginPath();
        ctx.roundRect(-25, -24, 50, 32, 7);
        ctx.fill();
        // Classic yellow band
        ctx.fillStyle = '#FACC15';
        ctx.fillRect(-25, -24, 50, 7);
        // Arched canopy roof (Safari-safe quadratic curve)
        ctx.fillStyle = '#EAB308';
        ctx.beginPath();
        ctx.moveTo(-22, -20);
        ctx.lineTo(-22, -40);
        ctx.quadraticCurveTo(-22, -58, 0, -58);
        ctx.quadraticCurveTo(22, -58, 22, -40);
        ctx.lineTo(22, -20);
        ctx.closePath();
        ctx.fill();
        // Canopy ribs / cloth seam
        ctx.strokeStyle = 'rgba(6,40,31,0.32)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-20, -42);
        ctx.lineTo(20, -42);
        ctx.moveTo(-21, -31);
        ctx.lineTo(21, -31);
        ctx.stroke();
        // Rear rolled plastic window
        ctx.fillStyle = '#122C25';
        ctx.beginPath();
        ctx.roundRect(-14, -49, 28, 14, 3);
        ctx.fill();
        ctx.fillStyle = 'rgba(243,240,233,0.16)';
        ctx.fillRect(-12, -47, 24, 3);
        // Brass rear trim bar & plate
        ctx.fillStyle = '#F3F0E9';
        ctx.fillRect(-10, -8, 20, 7);
        // Tail lamps
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(-18, -11, 4, 0, Math.PI * 2);
        ctx.arc(18, -11, 4, 0, Math.PI * 2);
        ctx.fill();
        // Mudflap
        ctx.fillStyle = '#090D0E';
        ctx.fillRect(-24, 6, 48, 4);
      }

      ctx.restore();
    }

    function drawEntity(ent, t) {
      const pp = project(ent.dist, ent.lane);
      const s = pp.scale;
      const x = pp.x;
      const y = pp.y;

      if (ent.kind === 'pothole') {
        // Deep crater with cracked rim and puddle glint
        const rx = pp.laneW * 0.36;
        const ry = 13 * s;
        // Cracked outer asphalt ring
        ctx.fillStyle = '#334145';
        ctx.beginPath();
        ctx.ellipse(x, y, rx * 1.12, ry * 1.16, 0, 0, Math.PI * 2);
        ctx.fill();
        // Deep pit
        ctx.fillStyle = '#030607';
        ctx.beginPath();
        ctx.ellipse(x, y + 1 * s, rx * 0.9, ry * 0.88, 0, 0, Math.PI * 2);
        ctx.fill();
        // Water puddle sky reflection
        ctx.fillStyle = 'rgba(46,207,138,0.22)';
        ctx.beginPath();
        ctx.ellipse(x - rx * 0.15, y - ry * 0.08, rx * 0.45, ry * 0.36, -0.2, 0, Math.PI * 2);
        ctx.fill();
        // Subtle crisp jump cue chevron above pothole
        if (ent.dist > 0.28) {
          const hop = Math.sin(t * 9) * 3 * s;
          ctx.strokeStyle = 'rgba(243,240,233,0.72)';
          ctx.lineWidth = Math.max(1.2, 2.2 * s);
          ctx.beginPath();
          ctx.moveTo(x - 10 * s, y - 14 * s + hop);
          ctx.lineTo(x, y - 22 * s + hop);
          ctx.lineTo(x + 10 * s, y - 14 * s + hop);
          ctx.stroke();
        }
      } else if (ent.kind === 'police') {
        const bw = pp.laneW * 0.78;
        const bh = 28 * s;
        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(x, y + 3 * s, bw * 0.56, 8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        // Sawhorse legs
        ctx.fillStyle = '#475569';
        ctx.fillRect(x - bw * 0.42, y - 10 * s, 5 * s, 14 * s);
        ctx.fillRect(x + bw * 0.42 - 5 * s, y - 10 * s, 5 * s, 14 * s);
        // Main barricade board
        ctx.fillStyle = '#F3F0E9';
        ctx.beginPath();
        ctx.roundRect(x - bw * 0.5, y - bh - 4 * s, bw, bh, 3 * s);
        ctx.fill();
        // Diagonal crimson warning stripes
        ctx.fillStyle = '#B1182B';
        ctx.fillRect(x - bw * 0.46, y - bh + 2 * s, bw * 0.22, bh - 12 * s);
        ctx.fillRect(x + bw * 0.24, y - bh + 2 * s, bw * 0.22, bh - 12 * s);
        // Label plate
        if (s > 0.42) {
          ctx.fillStyle = '#06281F';
          ctx.font = `bold ${Math.max(7, Math.round(11 * s))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('POLICE', x, y - bh * 0.5);
        }
        // Flashing dual red/blue beacon lights casting asphalt glow
        const redOn = Math.floor(t * 10) % 2 === 0;
        const lx = x - bw * 0.2;
        const rx = x + bw * 0.2;
        const by = y - bh - 9 * s;
        const gCol = redOn ? 'rgba(239,68,68,0.36)' : 'rgba(59,130,246,0.36)';
        if (ios || low) {
          ctx.fillStyle = gCol;
          ctx.beginPath();
          ctx.arc(redOn ? lx : rx, by, 19 * s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const glow = ctx.createRadialGradient(redOn ? lx : rx, by, 1, redOn ? lx : rx, by, 26 * s);
          glow.addColorStop(0, redOn ? 'rgba(239,68,68,0.5)' : 'rgba(59,130,246,0.5)');
          glow.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(redOn ? lx : rx, by, 26 * s, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = redOn ? '#EF4444' : '#7F1D1D';
        ctx.beginPath();
        ctx.arc(lx, by, 5.5 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = !redOn ? '#3B82F6' : '#1E3A8A';
        ctx.beginPath();
        ctx.arc(rx, by, 5.5 * s, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'bottle') {
        const bob = Math.sin(t * 6.5 + ent.lane * 1.4) * 5 * s;
        const isAlc = bottle === 'alcohol';
        const mainColor = isAlc ? '#2ECF8A' : '#38BDF8';
        const darkColor = isAlc ? '#145339' : '#0369A1';
        const haloColor = isAlc ? 'rgba(46,207,138,0.34)' : 'rgba(56,189,248,0.34)';

        // Ground shadow ring
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(x, y + 2 * s, 14 * s, 5 * s, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(x, y - 20 * s + bob);
        // Radiant halo (flat translucent disc on iOS/low avoids per-frame gradient allocs)
        if (ios || low) {
          ctx.fillStyle = haloColor;
          ctx.beginPath();
          ctx.arc(0, 0, 18 * s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const halo = ctx.createRadialGradient(0, 0, 2 * s, 0, 0, 24 * s);
          halo.addColorStop(0, haloColor);
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 24 * s, 0, Math.PI * 2);
          ctx.fill();
        }

        // Bottle silhouette
        ctx.fillStyle = mainColor;
        ctx.beginPath();
        ctx.roundRect(-8 * s, -9 * s, 16 * s, 26 * s, 5 * s);
        ctx.fill();
        ctx.fillStyle = darkColor;
        ctx.fillRect(-3.8 * s, -19 * s, 7.6 * s, 12 * s);
        // Metallic cap
        ctx.fillStyle = '#E6E3DA';
        ctx.fillRect(-4.6 * s, -22 * s, 9.2 * s, 4 * s);
        // Label wrap
        ctx.fillStyle = '#F3F0E9';
        ctx.fillRect(-7.2 * s, -2 * s, 14.4 * s, 8 * s);
        // Specular highlight
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(-5.5 * s, -7 * s, 2.5 * s, 18 * s);
        ctx.restore();
      }
    }

    function finish(hitObstacle) {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const finalDist = Math.max(0, Math.floor(distance));
      onFinishRef.current?.({
        distance: finalDist,
        bottles,
        score: finalDist + bottles,
        hitObstacle,
        durationMs: Math.round(elapsedSec * 1000),
      });
    }

    let rafId = 0;
    let lastTime = performance.now();

    function frame(now) {
      if (finishedRef.current) return;
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      if (crashTimer > 0) {
        crashTimer -= dt;
        shakeMag *= 0.88;
        flashAlpha = Math.max(0, flashAlpha - dt * 2.8);
      } else {
        elapsedSec += dt;
        speedPx = Math.min(620, 290 + elapsedSec * 9.5);
        const normSpeed = speedPx / 460; // dist units per sec
        roadScroll += normSpeed * 3.4 * dt;
        distance += speedPx * dt * 0.045;
        cityOffsetFar += speedPx * dt * 0.04;
        cityOffsetNear += speedPx * dt * 0.11;

        // Smooth lane lerp + banking recovery
        lanePos += (lane - lanePos) * Math.min(1, dt * 15);
        lean *= Math.pow(0.0015, dt);

        // Jump physics + landing squash
        const wasAir = jumpZ > 0;
        if (jumpZ > 0 || jumpV !== 0) {
          jumpZ += jumpV * dt;
          jumpV -= GRAVITY * dt;
          if (jumpZ <= 0) {
            jumpZ = 0;
            jumpV = 0;
            if (wasAir) {
              landingSquash = 1;
              const pp = project(playerDist, lanePos);
              spawnParticles(pp.x, pp.y + 14, low ? 6 : 11, '#E6E3DA', 90, 25, 160);
            }
          }
        }
        landingSquash = Math.max(0, landingSquash - dt * 6);

        // Ambient exhaust/road dust puffs
        dustTimer -= dt;
        if (dustTimer <= 0 && jumpZ <= 2) {
          dustTimer = low ? 0.16 : 0.09;
          const pp = project(playerDist, lanePos);
          particles.push({
            x: pp.x + (Math.random() - 0.5) * 14,
            y: pp.y + 12,
            vx: (Math.random() - 0.5) * 16,
            vy: 30 + Math.random() * 25,
            r: 2 + Math.random() * 2.5,
            color: 'rgba(230,227,218,0.45)',
            life: 0.7,
            decay: 2.2,
            gravity: -10,
          });
        }

        // Ambient sky fireworks
        fwTimer -= dt;
        if (fwTimer <= 0) {
          spawnSkyBurst();
          fwTimer = low ? 2.6 + Math.random() * 2 : 1.4 + Math.random() * 1.4;
        }

        // Spawn obstacles & bottles fairly on horizon
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const obsLane = Math.floor(Math.random() * 3);
          entities.push({
            kind: Math.random() < 0.48 ? 'pothole' : 'police',
            lane: obsLane,
            dist: 0.01,
          });
          spawnTimer = Math.max(0.55, 1.32 - elapsedSec * 0.014) + Math.random() * 0.25;
        }

        bottleTimer -= dt;
        if (bottleTimer <= 0) {
          entities.push({
            kind: 'bottle',
            lane: Math.floor(Math.random() * 3),
            dist: 0.01,
          });
          bottleTimer = 0.72 + Math.random() * 0.5;
        }

        // Advance entities & fair lane/depth collision checks
        for (let i = entities.length - 1; i >= 0; i--) {
          const ent = entities[i];
          ent.dist += normSpeed * dt;

          if (ent.dist > 1.18) {
            entities.splice(i, 1);
            continue;
          }

          const laneDiff = Math.abs(ent.lane - lanePos);
          const distDiff = Math.abs(ent.dist - playerDist);

          if (ent.kind === 'bottle' && laneDiff < 0.48 && distDiff < 0.085) {
            bottles += 1;
            const pp = project(ent.dist, ent.lane);
            spawnParticles(
              pp.x,
              pp.y - 16 * pp.scale,
              low ? 8 : 14,
              bottle === 'alcohol' ? '#2ECF8A' : '#38BDF8',
              120,
              65,
              180
            );
            popups.push({
              x: pp.x,
              y: pp.y - 26 * pp.scale,
              text: '+1',
              color: '#F3F0E9',
              life: 1,
            });
            entities.splice(i, 1);
            continue;
          }

          if (ent.kind === 'pothole' && laneDiff < 0.36 && distDiff < 0.055 && jumpZ < 24) {
            crashHit = 'pothole';
            crashTimer = 0.38;
            shakeMag = 10;
            flashAlpha = 0.55;
            onCrashRef.current?.('pothole');
            const pp = project(playerDist, lanePos);
            spawnParticles(pp.x, pp.y, low ? 14 : 24, '#B1182B', 190, 95, 280);
            break;
          }

          if (ent.kind === 'police' && laneDiff < 0.4 && distDiff < 0.062) {
            crashHit = 'police';
            crashTimer = 0.38;
            shakeMag = 12;
            flashAlpha = 0.6;
            onCrashRef.current?.('police');
            const pp = project(playerDist, lanePos);
            spawnParticles(pp.x, pp.y - 10, low ? 16 : 26, '#EF4444', 210, 100, 300);
            break;
          }
        }
      }

      // Advance sky bursts, particles, popups
      for (let b = 0; b < skyBursts.length; b++) {
        for (const p of skyBursts[b].parts) {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vy += 26 * dt;
          p.life -= dt * 1.05;
        }
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) particles.splice(i, 1);
      }
      for (let i = popups.length - 1; i >= 0; i--) {
        const p = popups[i];
        p.y -= 54 * dt;
        p.life -= dt * 1.35;
        if (p.life <= 0) popups.splice(i, 1);
      }

      // Render frame with optional crash shake
      ctx.save();
      if (shakeMag > 0.3) {
        ctx.translate((Math.random() - 0.5) * shakeMag * 2, (Math.random() - 0.5) * shakeMag * 2);
      }

      drawSky(t);
      drawRoad();

      // Draw entities sorted back-to-front by distance for clean depth overlap
      entities.sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < entities.length; i++) {
        if (entities[i].dist <= playerDist + 0.01) {
          drawEntity(entities[i], t);
        }
      }

      const playerProj = project(playerDist, lanePos);
      drawRide(playerProj.x, playerProj.y, playerProj.scale, jumpZ * 0.62, lean);

      // Draw entities that passed slightly in front of player for true 3D occlusion
      for (let i = 0; i < entities.length; i++) {
        if (entities[i].dist > playerDist + 0.01) {
          drawEntity(entities[i], t);
        }
      }

      // Speed lines at screen edges as pace intensifies
      const speedRatio = clamp((speedPx - 360) / 260, 0, 1);
      if (speedRatio > 0.05) {
        ctx.strokeStyle = `rgba(243,240,233,${(speedRatio * 0.24).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        for (let i = 0; i < speedLines.length; i++) {
          const sl = speedLines[i];
          sl.y += (520 + speedRatio * 480) * sl.spd * dt;
          if (sl.y > H + sl.len) sl.y = horizonY - Math.random() * 40;
          const sx = sl.side < 0 ? 10 + (i % 3) * 9 : W - 10 - (i % 3) * 9;
          ctx.beginPath();
          ctx.moveTo(sx, sl.y);
          ctx.lineTo(sx, sl.y - sl.len);
          ctx.stroke();
        }
      }

      // Particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.globalAlpha = clamp(p.life, 0, 1);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * clamp(p.life, 0.35, 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating score popups
      ctx.font = 'bold 16px "Jost", sans-serif';
      ctx.textAlign = 'center';
      for (let i = 0; i < popups.length; i++) {
        const p = popups[i];
        ctx.globalAlpha = clamp(p.life, 0, 1);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y);
      }
      ctx.globalAlpha = 1;

      // Subtle vignette framing for cinematic App Store finish
      ctx.fillStyle = vigGrad;
      ctx.fillRect(0, 0, W, H);

      if (flashAlpha > 0.01) {
        ctx.fillStyle = `rgba(177,24,43,${flashAlpha.toFixed(2)})`;
        ctx.fillRect(0, 0, W, H);
      }

      ctx.restore();

      if (crashHit && crashTimer <= 0) {
        finish(crashHit);
        return;
      }

      if (now - lastHudUpdate > 120) {
        lastHudUpdate = now;
        const d = Math.max(0, Math.floor(distance));
        const speedTier = Math.min(5, 1 + Math.floor((speedPx - 290) / 70));
        setHud({ distance: d, bottles, score: d + bottles, speedTier });
      }

      rafId = window.requestAnimationFrame(frame);
    }

    rafId = window.requestAnimationFrame(frame);

    return () => {
      finishedRef.current = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [ride, bottle]);

  function onTouchStart(e) {
    const t = e.touches?.[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }

  function onTouchEnd(e) {
    const start = touchStartRef.current;
    const t = e.changedTouches?.[0];
    touchStartRef.current = null;
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 22 && Math.abs(dy) < 22) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      inputQueueRef.current?.(dx < 0 ? 'left' : 'right');
    } else if (dy < 0) {
      inputQueueRef.current?.('jump');
    }
  }

  const rideInfo = rideMeta(ride);
  const bottleInfo = bottleMeta(bottle);

  return (
    <div
      className="mx-auto flex w-full max-w-[440px] flex-col items-center gap-2.5 select-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{ touchAction: 'none' }}
    >
      {/* Minimal editorial top HUD */}
      <div className="flex w-full max-w-[440px] items-center justify-between border-y border-white/25 bg-bottleDark px-3.5 py-2 text-xs">
        <span className="font-medium text-snow">
          {rideInfo.short} · {bottleInfo.short} · {isPractice ? 'Practice' : 'Live'}
        </span>
        <span className="font-light tabular-nums text-snow/75">Dist {hud.distance}</span>
        <span className="font-light tabular-nums text-snow/85">Items {hud.bottles}</span>
        <span className="font-display text-lg tabular-nums text-snow">{hud.score}</span>
      </div>

      {/* Rich 2.5D Canvas (promoted GPU layer for smooth iOS Safari compositing) */}
      <canvas
        ref={canvasRef}
        className="overflow-hidden border border-white/25"
        style={{ borderRadius: '2px', transform: 'translate3d(0, 0, 0)', willChange: 'transform' }}
      />

      {/* Thumb controls backup */}
      <div className="grid w-full max-w-[440px] grid-cols-3 gap-2">
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('left')}
          className="btn-ghost py-2.5 text-sm"
        >
          Left
        </button>
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('jump')}
          className="btn-secondary py-2.5 text-sm"
        >
          Jump
        </button>
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('right')}
          className="btn-ghost py-2.5 text-sm"
        >
          Right
        </button>
      </div>
    </div>
  );
}
