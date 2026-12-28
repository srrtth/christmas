import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { isIOS, prefersReducedMotion, supportsWebGL } from '../utils/browser';

function detectLowTier() {
  if (isIOS()) return true;
  return (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
}

/* ==================== 2D SVG Fallbacks ==================== */

function BottlesFallback2D({ type = 'beer', quantity = 1 }) {
  const shown = Math.min(6, Math.max(1, Number(quantity) || 1));
  const fill = type === 'wine' ? '#7B1E2E' : type === 'liquor' ? '#B87B28' : '#8A5218';
  return (
    <div className="flex h-full w-full items-center justify-center gap-3 px-4">
      {Array.from({ length: shown }).map((_, idx) => (
        <svg key={idx} viewBox="0 0 36 86" className="h-24 w-auto" aria-hidden="true">
          {type === 'liquor' ? (
            <>
              <rect x="13" y="6" width="10" height="8" fill="#1F7A55" />
              <rect x="14" y="14" width="8" height="14" fill={fill} />
              <rect x="5" y="28" width="26" height="52" rx="3" fill={fill} stroke="#E6E3DA" strokeWidth="1" />
              <rect x="8" y="42" width="20" height="18" fill="#E6E3DA" />
            </>
          ) : (
            <>
              <rect x="14" y="6" width="8" height="6" fill={type === 'wine' ? '#B1182B' : '#D4AF37'} />
              <rect x="14" y="12" width="8" height="18" fill={fill} />
              <path d="M14 30 C14 38 7 40 7 48 L7 78 C7 81 9 82 12 82 L24 82 C27 82 29 81 29 78 L29 48 C29 40 22 38 22 30 Z" fill={fill} stroke="#E6E3DA" strokeOpacity="0.45" strokeWidth="1" />
              <rect x="9" y="50" width="18" height="16" fill="#E6E3DA" />
            </>
          )}
        </svg>
      ))}
    </div>
  );
}

function SnakeFallback2D({ drinks = 0, max = 10 }) {
  const ratio = Math.min(1, Math.max(0, drinks / Math.max(1, max)));
  const isSnore = drinks >= max;
  const isVomit = drinks >= Math.round(max * 0.9);
  const isDizzy = drinks >= Math.round(max * 0.7);
  const isYawn = drinks >= Math.round(max * 0.4) && !isDizzy;

  return (
    <div className="relative flex h-full w-full items-center justify-center">
      <svg viewBox="0 0 220 130" className="h-36 w-auto" aria-hidden="true">
        {isVomit && (
          <ellipse cx="145" cy="112" rx="28" ry="8" fill="#84CC16" fillOpacity="0.8" />
        )}
        {/* Coiled glossy body */}
        <ellipse cx="105" cy="100" rx="54" ry="16" fill="#1F7A55" stroke="#06281F" strokeWidth="2" />
        <ellipse cx="105" cy="88" rx="40" ry="13" fill="#279266" stroke="#06281F" strokeWidth="2" />
        {/* Head tilts down smoothly as ratio rises */}
        <g transform={`translate(${105 + ratio * 16}, ${48 + ratio * 34}) rotate(${ratio * 22})`}>
          <ellipse cx="0" cy="0" rx="24" ry="18" fill="#2ECF8A" stroke="#06281F" strokeWidth="2" />
          {/* Cute crimson satin bow */}
          <path d="M-8 -16 L-18 -24 L-16 -12 Z M-8 -16 L2 -23 L0 -12 Z" fill="#B1182B" />
          <circle cx="-8" cy="-16" r="3.5" fill="#E6324A" />
          {/* Rosy blush cheeks */}
          <ellipse cx="-14" cy="4" rx="5" ry="3" fill="#F472B6" fillOpacity={0.35 + ratio * 0.55} />
          <ellipse cx="14" cy="4" rx="5" ry="3" fill="#F472B6" fillOpacity={0.35 + ratio * 0.55} />
          {/* Eyes + lashes */}
          {isSnore ? (
            <>
              <path d="M-12 -3 Q-7 2 -2 -3" stroke="#06281F" strokeWidth="2.5" fill="none" />
              <path d="M2 -3 Q7 2 12 -3" stroke="#06281F" strokeWidth="2.5" fill="none" />
            </>
          ) : (
            <>
              <circle cx="-9" cy="-3" r="4.8" fill="#F3F0E9" />
              <circle cx="9" cy="-3" r="4.8" fill="#F3F0E9" />
              <circle cx="-9" cy="-3" r="2.3" fill="#06281F" />
              <circle cx="9" cy="-3" r="2.3" fill="#06281F" />
              <circle cx="-10" cy="-4.5" r="1" fill="#FFFFFF" />
              <circle cx="8" cy="-4.5" r="1" fill="#FFFFFF" />
              <path d="M-13 -7 L-17 -10 M-10 -8 L-12 -12 M13 -7 L17 -10 M10 -8 L12 -12" stroke="#06281F" strokeWidth="1.5" />
              {isDizzy && (
                <>
                  <rect x="-15" y="-8" width="12" height="5" fill="#2ECF8A" />
                  <rect x="3" y="-8" width="12" height="5" fill="#2ECF8A" />
                </>
              )}
            </>
          )}
          {isVomit ? (
            <path d="M6 10 Q18 20 26 30" stroke="#A3E635" strokeWidth="6" strokeLinecap="round" fill="none" />
          ) : isYawn ? (
            <ellipse cx="0" cy="9" rx="7" ry="6" fill="#B1182B" />
          ) : drinks < 4 ? (
            <path d="M18 4 L30 2 M30 2 L35 -2 M30 2 L35 6" stroke="#E6324A" strokeWidth="2" fill="none" />
          ) : null}
        </g>
        {/* Dizzy halo props */}
        {drinks < 6 && (
          <text x="54" y="28" fontSize="14">🦋</text>
        )}
        {isYawn || isDizzy ? (
          <>
            <text x="72" y="22" fontSize="13">✨</text>
            <text x="138" y="22" fontSize="13">⭐</text>
          </>
        ) : null}
        {isDizzy && (
          <>
            <text x="48" y="42" fontSize="14">🍺</text>
            <text x="152" y="40" fontSize="14">🍺</text>
          </>
        )}
      </svg>
      {isSnore && (
        <span className="absolute right-6 top-4 font-display text-lg italic text-snow/90">
          Zzz…
        </span>
      )}
    </div>
  );
}

/* ==================== Lightweight Procedural 3D Builders ==================== */

function buildBottleMesh(kind, trackGeo, trackMat) {
  const g = new THREE.Group();
  const labelMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.65 }));

  if (kind === 'liquor') {
    const glassMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd4a24e, roughness: 0.2, metalness: 0.25, transparent: true, opacity: 0.92 })
    );
    const coreMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9b5a14, roughness: 0.3 }));
    const capMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f7a55, roughness: 0.35, metalness: 0.4 }));

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 1.05, 0.48)), glassMat);
    body.position.y = 0.56;
    g.add(body);
    const liquid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.58, 0.78, 0.38)), coreMat);
    liquid.position.y = 0.48;
    g.add(liquid);
    const shoulder = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.32, 0.28, 12)), glassMat);
    shoulder.position.y = 1.22;
    g.add(shoulder);
    const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.12, 0.13, 0.36, 12)), glassMat);
    neck.position.y = 1.5;
    g.add(neck);
    const cap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 14)), capMat);
    cap.position.y = 1.72;
    g.add(cap);
    const label = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.44, 0.5)), labelMat);
    label.position.y = 0.56;
    g.add(label);
    return g;
  }

  const isWine = kind === 'wine';
  const glassColor = isWine ? 0x4d1420 : 0x7c4a12;
  const capColor = isWine ? 0xb1182b : 0xd4af37;

  const pts = isWine
    ? [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.28, 0),
        new THREE.Vector2(0.3, 0.06),
        new THREE.Vector2(0.3, 1.02),
        new THREE.Vector2(0.24, 1.24),
        new THREE.Vector2(0.11, 1.44),
        new THREE.Vector2(0.1, 1.88),
        new THREE.Vector2(0.12, 1.92),
        new THREE.Vector2(0.0, 1.92),
      ]
    : [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.26, 0),
        new THREE.Vector2(0.28, 0.06),
        new THREE.Vector2(0.28, 0.86),
        new THREE.Vector2(0.16, 1.14),
        new THREE.Vector2(0.1, 1.48),
        new THREE.Vector2(0.11, 1.66),
        new THREE.Vector2(0.0, 1.66),
      ];

  const bottleMat = trackMat(
    new THREE.MeshStandardMaterial({ color: glassColor, roughness: 0.18, metalness: 0.3 })
  );
  const body = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(pts, 18)), bottleMat);
  g.add(body);

  const label = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(isWine ? 0.318 : 0.298, isWine ? 0.318 : 0.298, 0.42, 18, 1, true)),
    labelMat
  );
  label.position.y = isWine ? 0.56 : 0.48;
  g.add(label);

  const capMat = trackMat(new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.3, metalness: 0.65 }));
  const cap = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.116, 0.118, isWine ? 0.24 : 0.1, 14)),
    capMat
  );
  cap.position.y = isWine ? 1.8 : 1.66;
  g.add(cap);

  return g;
}

function buildSnakeRig(trackGeo, trackMat) {
  const root = new THREE.Group();
  const bodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1b7350, roughness: 0.28, metalness: 0.26 }));
  const bellyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x34d993, roughness: 0.26, metalness: 0.22 }));
  const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6c36e, roughness: 0.28, metalness: 0.72 }));
  const bowMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb1182b, roughness: 0.35, metalness: 0.2 }));
  const eyeWhiteMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf7f5f0 }));
  const pupilMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x06281f }));
  const shineMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lashMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x041812 }));
  const blushMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.52 }));
  const tongueMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6324a }));
  const mouthMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xb1182b }));
  const starMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfde047 }));
  const wingPinkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf9a8d4, side: THREE.DoubleSide }));
  const wingGoldMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide }));
  const pukeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.2, metalness: 0.12, transparent: true, opacity: 0.88 }));

  // Sleek triple-coiled glossy body with subtle gold collar ring
  const coil1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.8, 0.21, 14, 30)), bodyMat);
  coil1.rotation.x = Math.PI / 2;
  coil1.position.y = 0.2;
  root.add(coil1);

  const coil2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.55, 0.175, 14, 26)), bellyMat);
  coil2.rotation.x = Math.PI / 2;
  coil2.position.y = 0.44;
  root.add(coil2);

  // Cute tapered tail tip peeking out the side
  const tail = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.11, 0.48, 10)), goldMat);
  tail.position.set(-0.92, 0.24, 0.2);
  tail.rotation.z = Math.PI * 0.42;
  root.add(tail);

  // Articulated neck + head pivot
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.5, 0.22);
  root.add(neckPivot);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.135, 0.19, 0.66, 14)), bodyMat);
  neck.position.set(0, 0.31, 0.06);
  neck.rotation.x = 0.18;
  neckPivot.add(neck);

  // Gold choker necklace accent
  const choker = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.155, 0.028, 8, 20)), goldMat);
  choker.rotation.x = Math.PI / 2 + 0.16;
  choker.position.set(0, 0.46, 0.11);
  neckPivot.add(choker);

  const head = new THREE.Group();
  head.position.set(0, 0.69, 0.18);
  neckPivot.add(head);

  // Smooth cute sculpted snout
  const skull = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.33, 18, 14)), bellyMat);
  skull.scale.set(1.08, 0.8, 1.24);
  head.add(skull);

  // Stylish crimson satin bow perched on top-right
  const bowGroup = new THREE.Group();
  bowGroup.position.set(0.18, 0.26, 0.05);
  bowGroup.rotation.z = -0.34;
  const bowL = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.12, 0.2, 6)), bowMat);
  bowL.rotation.z = Math.PI / 2;
  bowL.position.x = -0.1;
  bowGroup.add(bowL);
  const bowR = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.12, 0.2, 6)), bowMat);
  bowR.rotation.z = -Math.PI / 2;
  bowR.position.x = 0.1;
  bowGroup.add(bowR);
  const bowKnot = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.06, 10, 10)), goldMat);
  bowGroup.add(bowKnot);
  head.add(bowGroup);

  // Rosy blush cheeks (intensify as she gets drunk!)
  for (const sx of [-0.26, 0.26]) {
    const blush = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.085, 10, 8)), blushMat);
    blush.scale.set(1.0, 0.55, 0.65);
    blush.position.set(sx, -0.04, 0.27);
    head.add(blush);
  }

  // Jaw (visible when yawning or snoring)
  const jaw = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.14, 0.34)), mouthMat);
  jaw.position.set(0, -0.13, 0.24);
  jaw.scale.y = 0.05;
  jaw.visible = false;
  head.add(jaw);

  // Big expressive eyes + white catchlight sparkle + curved eyelashes + eyelids
  const lids = [];
  for (const sx of [-0.18, 0.18]) {
    const ew = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.095, 12, 10)), eyeWhiteMat);
    ew.position.set(sx, 0.095, 0.27);
    head.add(ew);

    const pupil = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.05, 10, 8)), pupilMat);
    pupil.position.set(sx, 0.095, 0.345);
    head.add(pupil);

    // Cute sparkle dot in each eye
    const shine = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.02, 6, 6)), shineMat);
    shine.position.set(sx + 0.018, 0.125, 0.382);
    head.add(shine);

    // Flirty upper eyelashes
    const sign = sx < 0 ? -1 : 1;
    const lash = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.09, 0.018, 0.018)), lashMat);
    lash.position.set(sx + sign * 0.075, 0.17, 0.32);
    lash.rotation.z = sign * 0.52;
    head.add(lash);

    const lid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.2, 0.115, 0.12)), bodyMat);
    lid.position.set(sx, 0.195, 0.295);
    lid.scale.y = 0.05;
    head.add(lid);
    lids.push(lid);
  }

  // Cute forked tongue
  const tongue = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 0.018, 0.34)), tongueMat);
  tongue.position.set(0, -0.02, 0.46);
  head.add(tongue);

  // Orbiting dizzy halo ring above head: stars, tiny spinning beer bottles & butterflies!
  const haloGroup = new THREE.Group();
  haloGroup.position.set(0, 1.56, 0.14);
  root.add(haloGroup);

  const stars = [];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.11, 0)), starMat);
    const a = (Math.PI * 2 * i) / 4;
    s.position.set(Math.cos(a) * 0.85, Math.sin(i * 1.4) * 0.12, Math.sin(a) * 0.85);
    s.visible = false;
    haloGroup.add(s);
    stars.push(s);
  }

  const miniBeers = [];
  for (let i = 0; i < 3; i++) {
    const b = buildBottleMesh('beer', trackGeo, trackMat);
    b.scale.set(0.28, 0.28, 0.28);
    const a = (Math.PI * 2 * i) / 3 + 0.4;
    b.position.set(Math.cos(a) * 1.05, 0.08, Math.sin(a) * 1.05);
    b.rotation.z = 0.35;
    b.visible = false;
    haloGroup.add(b);
    miniBeers.push(b);
  }

  const butterflies = [];
  for (let i = 0; i < 3; i++) {
    const bf = new THREE.Group();
    const wingGeo = trackGeo(new THREE.CircleGeometry(0.13, 8));
    const wMat = i % 2 === 0 ? wingPinkMat : wingGoldMat;
    const wL = new THREE.Mesh(wingGeo, wMat);
    wL.position.x = -0.09;
    bf.add(wL);
    const wR = new THREE.Mesh(wingGeo, wMat);
    wR.position.x = 0.09;
    bf.add(wR);
    bf.userData = { wL, wR, phase: i * 2.1, radius: 1.08 + i * 0.14, speed: 0.9 + i * 0.25 };
    root.add(bf);
    butterflies.push(bf);
  }

  // Playful cartoon puke/spill puddle & animated droplet stream (only at 9-10!)
  const pukeGroup = new THREE.Group();
  const puddle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.46, 0.5, 0.04, 18)), pukeMat);
  puddle.position.set(0, 0.02, 1.05);
  pukeGroup.add(puddle);

  const puddle2 = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.04, 14)), pukeMat);
  puddle2.position.set(0.36, 0.02, 1.24);
  pukeGroup.add(puddle2);

  const drops = [];
  for (let i = 0; i < 6; i++) {
    const drop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065 - i * 0.005, 8, 8)), pukeMat);
    pukeGroup.add(drop);
    drops.push(drop);
  }
  pukeGroup.visible = false;
  root.add(pukeGroup);

  return {
    root,
    neckPivot,
    head,
    jaw,
    lids,
    tongue,
    blushMat,
    haloGroup,
    stars,
    miniBeers,
    butterflies,
    pukeGroup,
    drops,
  };
}

/**
 * Single shared lightweight Three.js canvas for Drinks Check.
 * - `mode="bottles"`: shows 1..6 spinning 3D bottles (caps at 6 + crisp `×N` badge above 6).
 * - `mode="snake"`: rotating 3D snake that gets progressively sleepier as `plannedDrinks` rises.
 * Falls back cleanly to 2D SVG if WebGL is unavailable and respects `prefers-reduced-motion`.
 */
export default function DrinksScene3D({
  mode = 'bottles', // 'bottles' | 'snake'
  bottleType = 'beer',
  quantity = 1,
  plannedDrinks = 0,
  sliderMax = 10,
  label = '',
}) {
  const containerRef = useRef(null);
  const stateRef = useRef({ mode, bottleType, quantity, plannedDrinks, sliderMax });
  const rebuildRef = useRef(() => {});
  const [webglOk, setWebglOk] = useState(() => supportsWebGL());

  useEffect(() => {
    stateRef.current = { mode, bottleType, quantity, plannedDrinks, sliderMax };
    rebuildRef.current?.();
  }, [mode, bottleType, quantity, plannedDrinks, sliderMax]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglOk) return undefined;

    const low = detectLowTier();
    const reduced = prefersReducedMotion();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !low, alpha: true, powerPreference: 'default' });
    } catch {
      setWebglOk(false);
      return undefined;
    }

    const canvas = renderer.domElement;
    const onLost = (e) => {
      e.preventDefault();
      setWebglOk(false);
    };
    canvas.addEventListener('webglcontextlost', onLost, false);

    const w = container.clientWidth || 320;
    const h = container.clientHeight || 190;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.15 : 1.65));
    renderer.setSize(w, h);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, w / Math.max(1, h), 0.1, 30);
    camera.position.set(0, 1.85, 5.2);
    camera.lookAt(0, 0.85, 0);

    // Showroom studio lighting
    scene.add(new THREE.AmbientLight(0xf3f0e9, 0.82));
    const key = new THREE.DirectionalLight(0xfff4d6, 1.75);
    key.position.set(4, 6, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x2ecf8a, 1.0);
    rim.position.set(-4, 3, -3);
    scene.add(rim);
    const kick = new THREE.DirectionalLight(0xe6324a, 0.6);
    kick.position.set(2, 1, -4);
    scene.add(kick);

    const contentRoot = new THREE.Group();
    scene.add(contentRoot);

    let geos = [];
    let mats = [];
    let bottles = [];
    let snakeRig = null;
    let builtKey = '';

    function disposeActive() {
      while (contentRoot.children.length) contentRoot.remove(contentRoot.children[0]);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      geos = [];
      mats = [];
      bottles = [];
      snakeRig = null;
    }

    function rebuild() {
      const s = stateRef.current;
      const shown = Math.min(6, Math.max(1, Number(s.quantity) || 1));
      const keyStr = s.mode === 'snake' ? 'snake' : `bottles:${s.bottleType}:${shown}`;
      if (keyStr === builtKey) return;
      builtKey = keyStr;
      disposeActive();

      const trackGeo = (g) => {
        geos.push(g);
        return g;
      };
      const trackMat = (m) => {
        mats.push(m);
        return m;
      };

      if (s.mode === 'snake') {
        camera.position.set(0, 1.55, 4.35);
        camera.lookAt(0, 0.78, 0.08);
        snakeRig = buildSnakeRig(trackGeo, trackMat);
        contentRoot.add(snakeRig.root);
      } else {
        const spread = shown === 1 ? 0 : shown <= 3 ? 0.92 : 0.74;
        const camZ = shown <= 2 ? 4.4 : shown <= 4 ? 5.2 : 6.1;
        camera.position.set(0, 1.6, camZ);
        camera.lookAt(0, 0.85, 0);

        for (let i = 0; i < shown; i++) {
          const b = buildBottleMesh(s.bottleType, trackGeo, trackMat);
          const offset = (i - (shown - 1) / 2) * spread;
          b.position.x = offset;
          b.position.z = shown > 3 ? (i % 2 === 0 ? 0.16 : -0.18) : 0;
          b.rotation.y = i * 0.8;
          contentRoot.add(b);
          bottles.push(b);
        }
      }
    }

    rebuildRef.current = rebuild;
    rebuild();

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let hidden = document.hidden;

    const onVis = () => {
      hidden = document.hidden;
      lastTime = performance.now();
    };
    document.addEventListener('visibilitychange', onVis);

    function loop(now) {
      rafId = window.requestAnimationFrame(loop);
      if (hidden) return;
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      if (!reduced) elapsed += dt;

      const s = stateRef.current;
      if (s.mode === 'bottles') {
        for (let i = 0; i < bottles.length; i++) {
          if (!reduced) {
            bottles[i].rotation.y += dt * (1.15 + (i % 2) * 0.15);
            bottles[i].position.y = Math.sin(elapsed * 2.4 + i) * 0.05;
          }
        }
      } else if (snakeRig) {
        const pd = s.plannedDrinks || 0;
        const max = Math.max(1, s.sliderMax || 10);
        const ratio = Math.min(1, Math.max(0, pd / max));
        const isSnore = pd >= max;
        const isVomit = pd >= Math.round(max * 0.9);
        const isDizzy = pd >= Math.round(max * 0.7);
        const isYawn = pd >= Math.round(max * 0.4) && !isDizzy && !isSnore;

        if (!reduced) {
          const swaySpeed = isDizzy ? 1.8 : 0.85;
          snakeRig.root.rotation.y = Math.sin(elapsed * swaySpeed) * (isDizzy ? 0.42 : 0.55);
        }

        // Cute rosy blush deepens with every drink!
        snakeRig.blushMat.opacity = 0.35 + ratio * 0.6;

        // Head slumps gradually as drinks increase -> flat out at max (keeps neck cleanly attached!)
        const wobble = isDizzy && !isSnore && !reduced ? Math.sin(elapsed * 3.8) * 0.16 : 0;
        const targetPitch = ratio * 0.66 + (isSnore ? 0.28 : 0);
        snakeRig.neckPivot.rotation.x += (targetPitch - snakeRig.neckPivot.rotation.x) * 0.12;
        snakeRig.neckPivot.rotation.z = wobble;
        snakeRig.head.position.y = 0.69 + (isSnore ? Math.sin(elapsed * 2.2) * 0.025 : 0);
        snakeRig.head.rotation.x = isSnore ? 0.2 : ratio * 0.1;

        // Eyelids droop at 7+, fully shut at max
        const lidScale = isSnore ? 1.55 : isDizzy ? 0.92 : 0.05;
        const lidY = isSnore ? 0.105 : isDizzy ? 0.145 : 0.195;
        for (const lid of snakeRig.lids) {
          lid.scale.y += (lidScale - lid.scale.y) * 0.15;
          lid.position.y += (lidY - lid.position.y) * 0.15;
        }

        // Yawn opens jaw around 4-6; snoring/vomit opens mouth at 9-10
        const showMouth = isYawn || isVomit || isSnore;
        snakeRig.jaw.visible = showMouth;
        if (showMouth) {
          const jawScale = isYawn
            ? 0.72 + 0.52 * (0.5 + 0.5 * Math.sin(elapsed * 3.0))
            : isVomit
              ? 0.95
              : 0.45 + 0.25 * (0.5 + 0.5 * Math.sin(elapsed * 2.2));
          snakeRig.jaw.scale.y += (jawScale - snakeRig.jaw.scale.y) * 0.15;
        }

        // Flickering tongue while sober & flirty
        if (pd < Math.round(max * 0.4) && !reduced) {
          snakeRig.tongue.visible = Math.sin(elapsed * 6.5) > 0.35;
        } else {
          snakeRig.tongue.visible = false;
        }

        // Fluttering butterflies (sober & tipsy, plus party comeback at max!)
        const showButterflies = pd <= 5 || isSnore;
        for (let i = 0; i < snakeRig.butterflies.length; i++) {
          const bf = snakeRig.butterflies[i];
          bf.visible = showButterflies;
          if (!showButterflies) continue;
          const u = bf.userData;
          const ang = elapsed * u.speed + u.phase;
          bf.position.set(
            Math.cos(ang) * u.radius,
            1.35 + Math.sin(elapsed * 2.2 + u.phase) * 0.22,
            Math.sin(ang) * u.radius * 0.75
          );
          bf.rotation.y = -ang;
          const flap = Math.sin(elapsed * 14 + u.phase) * 0.75;
          u.wL.rotation.y = flap;
          u.wR.rotation.y = -flap;
        }

        // Dizzy orbiting halo: stars from 4+, mini spinning beer bottles from 7+
        const showStars = pd >= Math.round(max * 0.4);
        const showBeers = isDizzy;
        snakeRig.haloGroup.rotation.y += dt * (isSnore ? 2.6 : 1.7);
        snakeRig.haloGroup.position.y = 1.56 - ratio * 0.38;
        for (const sMesh of snakeRig.stars) {
          sMesh.visible = showStars;
          if (showStars && !reduced) sMesh.rotation.y += dt * 3.0;
        }
        for (const bMesh of snakeRig.miniBeers) {
          bMesh.visible = showBeers;
          if (showBeers && !reduced) bMesh.rotation.y += dt * 4.2;
        }

        // Cartoon emerald spill / puke stream at 9-10!
        snakeRig.pukeGroup.visible = isVomit;
        if (isVomit) {
          for (let i = 0; i < snakeRig.drops.length; i++) {
            const prog = ((elapsed * 1.6 + i / snakeRig.drops.length) % 1);
            snakeRig.drops[i].position.set(
              Math.sin(prog * Math.PI) * 0.04,
              0.72 * (1 - prog * prog),
              0.42 + prog * 0.68
            );
          }
        }
      }

      renderer.render(scene, camera);
    }
    rafId = window.requestAnimationFrame(loop);

    const onResize = () => {
      const nw = container.clientWidth || 320;
      const nh = container.clientHeight || 190;
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onLost);
      disposeActive();
      renderer.dispose();
      if (canvas.parentNode === container) container.removeChild(canvas);
    };
  }, [webglOk]);

  const showSnoreBadge = mode === 'snake' && plannedDrinks >= sliderMax;
  const showOverflowBadge = mode === 'bottles' && quantity > 6;

  return (
    <div className="relative h-44 w-full overflow-hidden border-y border-white/20 bg-bottleDark/55 sm:h-48">
      {webglOk ? (
        <div ref={containerRef} className="h-full w-full" aria-label={label || mode} />
      ) : mode === 'snake' ? (
        <SnakeFallback2D drinks={plannedDrinks} max={sliderMax} />
      ) : (
        <BottlesFallback2D type={bottleType} quantity={quantity} />
      )}

      {showOverflowBadge && (
        <span
          className="absolute right-3 top-3 bg-crimson px-2.5 py-1 font-display text-sm text-snow"
          style={{ borderRadius: '2px' }}
        >
          ×{quantity}
        </span>
      )}

      {showSnoreBadge && (
        <span className="pointer-events-none absolute right-5 top-4 font-display text-xl italic text-snow/90">
          Zzz…
        </span>
      )}

      {label && (
        <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-baseline justify-between text-[11px] font-light text-snow/75">
          <span>{label}</span>
        </div>
      )}
    </div>
  );
}
