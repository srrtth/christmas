import React, { useEffect, useRef, useState } from 'react';
import { bottleMeta, rideMeta } from '../config/gameContent';

function isLowTier() {
  return (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
}

/**
 * Lightweight portrait HTML5 Canvas 2D 3-lane endless runner ("Road to the Party").
 * - Swipe left/right to change lanes, swipe up to jump (plus Arrow keys & Space).
 * - Identical speed/hitbox/difficulty across Cab, Bike, and Autorickshaw.
 * - Obstacles: police (dodge left/right) and potholes (jumpable).
 * - Score = distance + bottles (both bottle types equal value).
 */
export default function RoadToPartyGame({
  ride = 'cab',
  bottle = 'water',
  isPractice = false,
  onFinish,
}) {
  const canvasRef = useRef(null);
  const finishedRef = useRef(false);
  const [hud, setHud] = useState({ distance: 0, bottles: 0, score: 0 });
  const touchStartRef = useRef(null);
  const inputQueueRef = useRef([]);

  useEffect(() => {
    finishedRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const low = isLowTier();
    const dpr = Math.min(window.devicePixelRatio || 1, low ? 1 : 1.5);
    const parent = canvas.parentElement;
    const W = Math.min(440, parent?.clientWidth || window.innerWidth);
    const H = Math.min(720, Math.max(500, (window.innerHeight || 700) - 110));

    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const roadX = W * 0.1;
    const roadW = W * 0.8;
    const laneW = roadW / 3;
    const playerY = H * 0.78;
    const laneCenter = (lane) => roadX + laneW * lane + laneW * 0.5;

    let lane = 1;
    let playerX = laneCenter(1);
    let jumpZ = 0; // height above road
    let jumpV = 0;
    const GRAVITY = 2150;
    const JUMP_SPEED = 760;

    let speed = 290; // px/sec — ramps smoothly
    let scrollY = 0;
    let distance = 0;
    let bottles = 0;
    let spawnTimer = 0.9;
    let bottleTimer = 0.65;
    let elapsedSec = 0;
    let lastHudUpdate = 0;

    const entities = []; // { kind: 'police'|'pothole'|'bottle', lane, y, collected }

    function handleMove(action) {
      if (finishedRef.current) return;
      if (action === 'left' && lane > 0) lane -= 1;
      else if (action === 'right' && lane < 2) lane += 1;
      else if (action === 'jump' && jumpZ <= 2) {
        jumpV = JUMP_SPEED;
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

    // Expose button taps from parent touch controls
    inputQueueRef.current = handleMove;

    function drawRide(x, y, z) {
      const shadowScale = Math.max(0.55, 1 - z / 180);
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(x, y + 26, 22 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const drawY = y - z;
      ctx.save();
      ctx.translate(x, drawY);

      if (ride === 'cab') {
        // Festive yellow-white cab
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(-20, -28, 40, 56, 10);
        ctx.fill();
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-15, -14, 30, 14);
        ctx.fillRect(-15, 8, 30, 10);
        // Roof taxi sign
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-9, -2, 18, 7);
        // Headlights
        ctx.fillStyle = '#FEF9C3';
        ctx.fillRect(-15, -30, 8, 4);
        ctx.fillRect(7, -30, 8, 4);
      } else if (ride === 'bike') {
        // Sleek red/white motorcycle + rider
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.roundRect(-8, -28, 16, 56, 8);
        ctx.fill();
        // Handlebars
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-16, -16, 32, 4);
        // Rider helmet
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, -2, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#16A34A';
        ctx.fillRect(-7, -8, 14, 5);
      } else {
        // Classic green/yellow autorickshaw
        ctx.fillStyle = '#16A34A';
        ctx.beginPath();
        ctx.roundRect(-21, -24, 42, 50, 12);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.roundRect(-18, -22, 36, 20, 8);
        ctx.fill();
        // Windshield
        ctx.fillStyle = '#BAE6FD';
        ctx.fillRect(-13, -16, 26, 9);
        // Front headlight
        ctx.fillStyle = '#FEF9C3';
        ctx.beginPath();
        ctx.arc(0, -25, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    function drawEntity(ent, t) {
      const x = laneCenter(ent.lane);
      const y = ent.y;

      if (ent.kind === 'pothole') {
        ctx.fillStyle = '#020617';
        ctx.beginPath();
        ctx.ellipse(x, y, laneW * 0.34, 15, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('JUMP', x, y + 3);
      } else if (ent.kind === 'police') {
        // Red/white barricade + flashing beacon
        const flashRed = Math.floor(t * 9) % 2 === 0;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.roundRect(x - laneW * 0.36, y - 16, laneW * 0.72, 24, 6);
        ctx.fill();
        ctx.fillStyle = '#DC2626';
        ctx.fillRect(x - laneW * 0.32, y - 12, laneW * 0.2, 16);
        ctx.fillRect(x + laneW * 0.12, y - 12, laneW * 0.2, 16);
        // Beacon light
        ctx.fillStyle = flashRed ? '#EF4444' : '#3B82F6';
        ctx.beginPath();
        ctx.arc(x, y - 22, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('POLICE', x, y - 1);
      } else if (ent.kind === 'bottle') {
        const bob = Math.sin(t * 6 + ent.lane) * 3;
        ctx.save();
        ctx.translate(x, y + bob);
        // Subtle glow halo
        ctx.fillStyle = bottle === 'alcohol' ? 'rgba(74,222,128,0.28)' : 'rgba(56,189,248,0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        // Bottle shape
        ctx.fillStyle = bottle === 'alcohol' ? '#22C55E' : '#38BDF8';
        ctx.beginPath();
        ctx.roundRect(-7, -8, 14, 22, 4);
        ctx.fill();
        ctx.fillRect(-3.5, -16, 7, 9);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-4, -18, 8, 3);
        ctx.fillRect(-6, -1, 12, 6);
        ctx.restore();
      }
    }

    function finish(hitObstacle) {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const finalDist = Math.floor(distance);
      const finalBottles = bottles;
      onFinish?.({
        distance: finalDist,
        bottles: finalBottles,
        score: finalDist + finalBottles,
        hitObstacle,
        durationMs: Math.round(elapsedSec * 1000),
      });
    }

    let rafId = 0;
    let lastTime = performance.now();

    function frame(now) {
      if (finishedRef.current) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      elapsedSec += dt;

      // Gradually faster speed
      speed = Math.min(620, 290 + elapsedSec * 9.5);
      scrollY = (scrollY + speed * dt) % 64;
      distance += speed * dt * 0.045;

      // Smooth lane lerp
      const targetX = laneCenter(lane);
      playerX += (targetX - playerX) * Math.min(1, dt * 16);

      // Jump physics
      if (jumpZ > 0 || jumpV !== 0) {
        jumpZ += jumpV * dt;
        jumpV -= GRAVITY * dt;
        if (jumpZ <= 0) {
          jumpZ = 0;
          jumpV = 0;
        }
      }

      // Spawn obstacles fairly (max 2 lanes blocked at once, leaving guaranteed path!)
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        const obsLane = Math.floor(Math.random() * 3);
        const isPothole = Math.random() < 0.48;
        entities.push({
          kind: isPothole ? 'pothole' : 'police',
          lane: obsLane,
          y: -40,
        });
        spawnTimer = Math.max(0.55, 1.35 - elapsedSec * 0.015) + Math.random() * 0.25;
      }

      // Spawn bottle supply pickup
      bottleTimer -= dt;
      if (bottleTimer <= 0) {
        const bLane = Math.floor(Math.random() * 3);
        entities.push({ kind: 'bottle', lane: bLane, y: -40 });
        bottleTimer = 0.72 + Math.random() * 0.55;
      }

      // Background (evergreen night + festive side curbs)
      ctx.fillStyle = '#06130E';
      ctx.fillRect(0, 0, W, H);

      // Red/white/green alternating curbs
      const curbSeg = 32;
      for (let y = -curbSeg * 2 + (scrollY % (curbSeg * 2)); y < H + curbSeg; y += curbSeg) {
        const idx = Math.floor((y - scrollY) / curbSeg);
        ctx.fillStyle = Math.abs(idx) % 2 === 0 ? '#DC2626' : '#FFFFFF';
        ctx.fillRect(roadX - 10, y, 10, curbSeg);
        ctx.fillStyle = Math.abs(idx) % 2 === 0 ? '#16A34A' : '#FFFFFF';
        ctx.fillRect(roadX + roadW, y, 10, curbSeg);
      }

      // Road surface
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(roadX, 0, roadW, H);

      // Dashed lane dividers
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 3;
      ctx.setLineDash([28, 36]);
      ctx.lineDashOffset = -scrollY;
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(roadX + laneW * i, 0);
        ctx.lineTo(roadX + laneW * i, H);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      const t = now * 0.001;

      // Update & draw entities + collisions
      for (let i = entities.length - 1; i >= 0; i--) {
        const ent = entities[i];
        ent.y += speed * dt;
        drawEntity(ent, t);

        if (ent.y > H + 60) {
          entities.splice(i, 1);
          continue;
        }

        const dx = Math.abs(laneCenter(ent.lane) - playerX);
        const dy = Math.abs(ent.y - playerY);

        if (ent.kind === 'bottle' && dx < laneW * 0.38 && dy < 38) {
          bottles += 1;
          entities.splice(i, 1);
          continue;
        }
        if (ent.kind === 'pothole' && dx < laneW * 0.3 && dy < 22 && jumpZ < 22) {
          finish('pothole');
          return;
        }
        if (ent.kind === 'police' && dx < laneW * 0.34 && dy < 30) {
          finish('police');
          return;
        }
      }

      drawRide(playerX, playerY, jumpZ);

      // Throttle React HUD updates for smooth 60fps
      if (now - lastHudUpdate > 120) {
        lastHudUpdate = now;
        const d = Math.floor(distance);
        setHud({ distance: d, bottles, score: d + bottles });
      }

      rafId = window.requestAnimationFrame(frame);
    }

    rafId = window.requestAnimationFrame(frame);

    return () => {
      finishedRef.current = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [ride, bottle, onFinish]);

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
      className="flex flex-col items-center gap-2 select-none"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      style={{ touchAction: 'none' }}
    >
      {/* Minimal top HUD */}
      <div className="flex w-full max-w-[440px] items-center justify-between rounded-2xl border border-white/20 bg-pine/90 px-4 py-2 font-mono text-xs">
        <span className="font-bold text-white">
          {rideInfo.emoji} {bottleInfo.emoji} {isPractice ? 'PRACTICE' : 'LIVE'}
        </span>
        <span className="text-white/80">Dist {hud.distance}</span>
        <span className="text-mint">
          {bottleInfo.emoji} {hud.bottles}
        </span>
        <span className="font-extrabold text-white">Score {hud.score}</span>
      </div>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="overflow-hidden rounded-3xl border-2 border-white/20 shadow-2xl"
      />

      {/* Quick thumb controls backup for phones / accessibility */}
      <div className="grid w-full max-w-[440px] grid-cols-3 gap-2">
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('left')}
          className="btn-ghost py-2.5 text-sm font-bold"
        >
          ← Left
        </button>
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('jump')}
          className="btn-green py-2.5 text-sm font-bold"
        >
          ↑ Jump
        </button>
        <button
          type="button"
          onPointerDown={() => inputQueueRef.current?.('right')}
          className="btn-ghost py-2.5 text-sm font-bold"
        >
          Right →
        </button>
      </div>
    </div>
  );
}
