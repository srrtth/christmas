import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { isIOS, prefersReducedMotion, supportsWebGL } from '../utils/browser';

function detectLowTier() {
  if (isIOS()) return true;
  return (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 4) <= 3;
}

/**
 * Crafts detailed, cohesive 3D vehicle meshes using Three.js primitives.
 * All geometries & materials are tracked in arrays so cleanup disposes everything cleanly.
 */
function buildVehicle(kind, trackGeo, trackMat) {
  const group = new THREE.Group();

  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0d1213, roughness: 0.9, metalness: 0.1 }));
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd4d4ce, roughness: 0.3, metalness: 0.78 }));
  const chromeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.22, metalness: 0.85 }));
  const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0e2a23, roughness: 0.15, metalness: 0.65, transparent: true, opacity: 0.88 }));
  const headLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff8df }));
  const tailLightMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6324a }));
  const plateMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf3f0e9, roughness: 0.5 }));

  const addWheel = (x, y, z, radius, width) => {
    const wg = new THREE.Group();
    const tire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius, radius, width, 20)), tireMat);
    tire.rotation.z = Math.PI / 2;
    wg.add(tire);
    const rim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 16)), rimMat);
    rim.rotation.z = Math.PI / 2;
    wg.add(rim);
    wg.position.set(x, y, z);
    group.add(wg);
    return wg;
  };

  if (kind === 'cab') {
    const bodyYellow = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.35, metalness: 0.28 }));
    const bodyTrim = trackMat(new THREE.MeshStandardMaterial({ color: 0x06281f, roughness: 0.6, metalness: 0.2 }));
    const taxiSignMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xfff6d6 }));

    // Lower sedan chassis
    const lower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.52, 0.5, 3.05)), bodyYellow);
    lower.position.y = 0.52;
    group.add(lower);

    // Slight hood bevel
    const hood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.44, 0.14, 0.92)), bodyYellow);
    hood.position.set(0, 0.78, 0.92);
    hood.rotation.x = 0.08;
    group.add(hood);

    // Cabin greenhouse
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.36, 0.54, 1.56)), bodyYellow);
    cabin.position.set(0, 1.0, -0.14);
    group.add(cabin);

    // Roof cap
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.28, 0.08, 1.44)), bodyYellow);
    roof.position.set(0, 1.29, -0.14);
    group.add(roof);

    // Dark side waist stripe
    const stripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.54, 0.07, 3.07)), bodyTrim);
    stripe.position.y = 0.52;
    group.add(stripe);

    // Front & rear windshields + side glass
    const fGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 0.38, 0.06)), glassMat);
    fGlass.position.set(0, 1.01, 0.64);
    fGlass.rotation.x = -0.18;
    group.add(fGlass);
    const rGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 0.36, 0.06)), glassMat);
    rGlass.position.set(0, 1.01, -0.92);
    rGlass.rotation.x = 0.18;
    group.add(rGlass);
    const sGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.34, 1.28)), glassMat);
    sGlass.position.set(0, 1.02, -0.14);
    group.add(sGlass);

    // Glowing TAXI roof sign
    const signBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.06, 0.24)), bodyTrim);
    signBase.position.set(0, 1.35, -0.05);
    group.add(signBase);
    const sign = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.48, 0.18, 0.2)), taxiSignMat);
    sign.position.set(0, 1.46, -0.05);
    group.add(sign);

    // Bumpers & grille
    const fBumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.13, 0.16)), chromeMat);
    fBumper.position.set(0, 0.34, 1.54);
    group.add(fBumper);
    const rBumper = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.56, 0.13, 0.16)), chromeMat);
    rBumper.position.set(0, 0.34, -1.54);
    group.add(rBumper);
    const grille = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.2, 0.05)), bodyTrim);
    grille.position.set(0, 0.54, 1.52);
    group.add(grille);

    // Headlights & taillights
    for (const sx of [-0.52, 0.52]) {
      const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.16, 0.06)), headLightMat);
      hl.position.set(sx, 0.58, 1.52);
      group.add(hl);
      const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.14, 0.06)), tailLightMat);
      tl.position.set(sx, 0.58, -1.52);
      group.add(tl);
    }

    // Plates
    const fPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.12, 0.04)), plateMat);
    fPlate.position.set(0, 0.41, 1.56);
    group.add(fPlate);
    const rPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.12, 0.04)), plateMat);
    rPlate.position.set(0, 0.47, -1.54);
    group.add(rPlate);

    // 4 wheels
    addWheel(-0.74, 0.34, 0.94, 0.34, 0.24);
    addWheel(0.74, 0.34, 0.94, 0.34, 0.24);
    addWheel(-0.74, 0.34, -0.94, 0.34, 0.24);
    addWheel(0.74, 0.34, -0.94, 0.34, 0.24);
  } else if (kind === 'bike') {
    const paintRed = trackMat(new THREE.MeshStandardMaterial({ color: 0xb1182b, roughness: 0.3, metalness: 0.38 }));
    const frameDark = trackMat(new THREE.MeshStandardMaterial({ color: 0x162420, roughness: 0.55, metalness: 0.55 }));
    const seatMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x101415, roughness: 0.85 }));

    // Front & rear tires
    addWheel(0, 0.44, 1.05, 0.44, 0.22);
    addWheel(0, 0.44, -1.0, 0.44, 0.28);

    // Engine & lower chassis core
    const engine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.46, 0.92)), frameDark);
    engine.position.set(0, 0.62, 0.02);
    group.add(engine);

    // Sculpted crimson fuel tank
    const tank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.38, 0.92)), paintRed);
    tank.position.set(0, 1.02, 0.26);
    tank.rotation.x = 0.14;
    group.add(tank);

    // Side accent ivory strips on tank
    for (const sx of [-0.29, 0.29]) {
      const accent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.08, 0.7)), plateMat);
      accent.position.set(sx, 1.04, 0.26);
      accent.rotation.x = 0.14;
      group.add(accent);
    }

    // Seat & tail cowl
    const seat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.14, 0.82)), seatMat);
    seat.position.set(0, 0.92, -0.46);
    seat.rotation.x = -0.06;
    group.add(seat);

    const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.18, 0.66)), paintRed);
    tail.position.set(0, 1.0, -0.96);
    tail.rotation.x = -0.22;
    group.add(tail);

    const ledTail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.08, 0.05)), tailLightMat);
    ledTail.position.set(0, 1.07, -1.28);
    group.add(ledTail);

    // Twin front forks
    for (const sx of [-0.17, 0.17]) {
      const fork = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.04, 1.08, 12)), chromeMat);
      fork.position.set(sx, 0.88, 0.82);
      fork.rotation.x = -0.34;
      group.add(fork);
    }

    // Front mudguard
    const fender = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.08, 0.56)), paintRed);
    fender.position.set(0, 0.92, 1.08);
    fender.rotation.x = 0.15;
    group.add(fender);

    // Sport fairing cowl + round headlight + small dark windscreen
    const cowl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.42, 0.44)), paintRed);
    cowl.position.set(0, 1.18, 0.78);
    cowl.rotation.x = -0.24;
    group.add(cowl);

    const lamp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18)), headLightMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 1.16, 1.0);
    group.add(lamp);

    const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.34, 0.04)), glassMat);
    visor.position.set(0, 1.44, 0.68);
    visor.rotation.x = -0.58;
    group.add(visor);

    // Handlebars & grips
    const bar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.12, 10)), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 1.32, 0.56);
    group.add(bar);

    for (const sx of [-0.56, 0.56]) {
      const grip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 10)), seatMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(sx, 1.32, 0.56);
      group.add(grip);
    }

    // Twin chrome exhaust pipes
    for (const sx of [-0.26, 0.26]) {
      const pipe = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.055, 1.12, 12)), chromeMat);
      pipe.rotation.x = Math.PI / 2 - 0.18;
      pipe.position.set(sx, 0.48, -0.64);
      group.add(pipe);
    }
  } else {
    // Classic green & yellow Autorickshaw (3-wheeler)
    const autoGreen = trackMat(new THREE.MeshStandardMaterial({ color: 0x1f7a55, roughness: 0.38, metalness: 0.22 }));
    const autoYellow = trackMat(new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.42, metalness: 0.18 }));
    const darkMetal = trackMat(new THREE.MeshStandardMaterial({ color: 0x0b1f19, roughness: 0.65, metalness: 0.4 }));

    // 1 front wheel + 2 rear wheels
    addWheel(0, 0.31, 1.05, 0.31, 0.22);
    addWheel(-0.74, 0.31, -0.78, 0.31, 0.22);
    addWheel(0.74, 0.31, -0.78, 0.31, 0.22);

    // Front mudguard
    const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.12, 0.52)), autoYellow);
    guard.position.set(0, 0.62, 1.08);
    group.add(guard);

    // Lower rear passenger compartment (green)
    const rearBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.48, 0.62, 1.56)), autoGreen);
    rearBody.position.set(0, 0.64, -0.5);
    group.add(rearBody);

    // Yellow middle beltline band
    const belt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.22, 1.58)), autoYellow);
    belt.position.set(0, 1.02, -0.5);
    group.add(belt);

    // Tapered front nose cowl (green + yellow)
    const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.62, 0.88)), autoGreen);
    nose.position.set(0, 0.68, 0.68);
    group.add(nose);
    const noseBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.94, 0.2, 0.9)), autoYellow);
    noseBand.position.set(0, 1.02, 0.68);
    group.add(noseBand);

    // Central headlamp + front plate
    const lamp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18)), headLightMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(0, 0.82, 1.14);
    group.add(lamp);
    const fPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.04)), plateMat);
    fPlate.position.set(0, 0.54, 1.14);
    group.add(fPlate);

    // Windshield frame & glass
    const ws = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 0.58, 0.06)), glassMat);
    ws.position.set(0, 1.4, 0.72);
    ws.rotation.x = -0.14;
    group.add(ws);

    // Support pillars
    for (const [px, pz] of [[-0.56, 0.66], [0.56, 0.66], [-0.7, -1.24], [0.7, -1.24]]) {
      const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.74, 8)), darkMetal);
      pillar.position.set(px, 1.44, pz);
      group.add(pillar);
    }

    // Arched yellow canopy top (half-cylinder running front-to-back along Z, gently domed)
    const canopyShape = new THREE.Shape();
    canopyShape.moveTo(-0.74, 0);
    canopyShape.absarc(0, 0, 0.74, Math.PI, 0, true);
    canopyShape.closePath();
    const canopyGeo = trackGeo(
      new THREE.ExtrudeGeometry(canopyShape, { depth: 2.02, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 })
    );
    canopyGeo.center();
    const canopy = new THREE.Mesh(canopyGeo, autoYellow);
    canopy.scale.set(1, 0.42, 1);
    canopy.position.set(0, 1.9, -0.26);
    group.add(canopy);

    // Flat canopy lip for watertight silhouette
    const roofPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.08, 2.04)), autoYellow);
    roofPlate.position.set(0, 1.76, -0.26);
    group.add(roofPlate);

    // Rear back canvas panel & window
    const backPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.46, 0.68, 0.08)), autoYellow);
    backPanel.position.set(0, 1.42, -1.26);
    group.add(backPanel);
    const backWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.3, 0.04)), glassMat);
    backWin.position.set(0, 1.44, -1.22);
    group.add(backWin);
    const backWinOuter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.78, 0.3, 0.04)), glassMat);
    backWinOuter.position.set(0, 1.44, -1.30);
    group.add(backWinOuter);

    // Rear lamps & plate
    for (const sx of [-0.54, 0.54]) {
      const tl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 14)), tailLightMat);
      tl.rotation.x = Math.PI / 2;
      tl.position.set(sx, 0.6, -1.3);
      group.add(tl);
    }
    const rPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.12, 0.04)), plateMat);
    rPlate.position.set(0, 0.48, -1.3);
    group.add(rPlate);
  }

  // Slight elevation so wheels kiss the turntable surface cleanly
  group.position.y = 0.02;
  return group;
}

/**
 * Interactive 3D rotating vehicle preview stage for the game setup screen.
 * Keeps a single WebGLRenderer alive and cleanly swaps models when `ride` changes.
 */
export default function RidePreview3D({ ride = 'cab' }) {
  const containerRef = useRef(null);
  const swapRef = useRef(() => {});
  const [webglOk, setWebglOk] = useState(() => supportsWebGL());

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglOk) return undefined;

    const low = detectLowTier();
    const reduced = prefersReducedMotion();

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !low,
        alpha: true,
        powerPreference: 'default',
      });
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

    const w = container.clientWidth || 360;
    const h = container.clientHeight || 220;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.2 : 1.75));
    renderer.setSize(w, h);
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, w / Math.max(1, h), 0.1, 40);
    camera.position.set(0, 2.38, 6.1);
    camera.lookAt(0, 0.68, 0);

    // Showroom studio lighting: warm ivory key + emerald rim + crimson rear kick
    scene.add(new THREE.AmbientLight(0xf3f0e9, 0.78));
    const keyLight = new THREE.DirectionalLight(0xfff5dc, 1.85);
    keyLight.position.set(4, 6.5, 5);
    scene.add(keyLight);

    const emeraldRim = new THREE.DirectionalLight(0x2ecf8a, 1.1);
    emeraldRim.position.set(-5, 3, -3);
    scene.add(emeraldRim);

    const crimsonKick = new THREE.DirectionalLight(0xe6324a, 0.65);
    crimsonKick.position.set(3, 1.4, -5);
    scene.add(crimsonKick);

    // Minimalist showroom turntable disc
    const baseGeos = [];
    const baseMats = [];
    const discGeo = new THREE.CylinderGeometry(1.95, 2.08, 0.1, 44);
    const discMat = new THREE.MeshStandardMaterial({ color: 0x0a352a, roughness: 0.75, metalness: 0.25 });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.y = -0.05;
    scene.add(disc);
    baseGeos.push(discGeo);
    baseMats.push(discMat);

    const ringGeo = new THREE.RingGeometry(1.92, 1.98, 56);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x1f7a55, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.006;
    scene.add(ring);
    baseGeos.push(ringGeo);
    baseMats.push(ringMat);

    const outerRingGeo = new THREE.RingGeometry(2.14, 2.17, 64);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0xf3f0e9,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.004;
    scene.add(outerRing);
    baseGeos.push(outerRingGeo);
    baseMats.push(outerRingMat);

    // Rotating stage root holding the active vehicle
    const stage = new THREE.Group();
    stage.rotation.y = 0.62;
    scene.add(stage);

    let activeModel = null;
    let modelGeos = [];
    let modelMats = [];
    let spawnPop = 0;

    function clearModel() {
      if (activeModel) {
        stage.remove(activeModel);
        activeModel = null;
      }
      modelGeos.forEach((g) => g.dispose());
      modelMats.forEach((m) => m.dispose());
      modelGeos = [];
      modelMats = [];
    }

    function setVehicle(nextRide) {
      clearModel();
      const trackGeo = (g) => {
        modelGeos.push(g);
        return g;
      };
      const trackMat = (m) => {
        modelMats.push(m);
        return m;
      };
      activeModel = buildVehicle(nextRide, trackGeo, trackMat);
      stage.add(activeModel);
      spawnPop = 0.86;
    }

    swapRef.current = setVehicle;
    setVehicle(ride);

    // Pointer drag rotation with smooth inertia
    let dragging = false;
    let lastX = 0;
    let velY = 0;
    let idleSpinTimer = 0;

    function onPointerDown(e) {
      dragging = true;
      lastX = e.clientX;
      velY = 0;
      idleSpinTimer = 2.0;
    }
    function onPointerMove(e) {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      stage.rotation.y += dx * 0.012;
      velY = dx * 0.012;
      idleSpinTimer = 2.0;
    }
    function onPointerUp() {
      dragging = false;
    }

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    let lastTime = performance.now();
    let hidden = document.hidden;

    function onVis() {
      hidden = document.hidden;
      lastTime = performance.now();
    }
    document.addEventListener('visibilitychange', onVis);

    function loop(now) {
      rafId = window.requestAnimationFrame(loop);
      if (hidden) return;
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;

      if (!dragging) {
        if (Math.abs(velY) > 0.0005) {
          stage.rotation.y += velY;
          velY *= 0.92;
        } else if (!reduced) {
          if (idleSpinTimer > 0) idleSpinTimer -= dt;
          else stage.rotation.y += dt * 0.62;
        }
      }

      if (activeModel && spawnPop < 1) {
        spawnPop = Math.min(1, spawnPop + dt * 2.8);
        const eased = 1 - Math.pow(1 - spawnPop, 3);
        const s = 0.86 + eased * 0.14;
        activeModel.scale.set(s, s, s);
      }

      renderer.render(scene, camera);
    }
    rafId = window.requestAnimationFrame(loop);

    function onResize() {
      const nw = container.clientWidth || 360;
      const nh = container.clientHeight || 220;
      camera.aspect = nw / Math.max(1, nh);
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    }
    window.addEventListener('resize', onResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onLost);
      clearModel();
      baseGeos.forEach((g) => g.dispose());
      baseMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (canvas.parentNode === container) container.removeChild(canvas);
    };
    // Mount once; vehicle swaps happen smoothly via `swapRef` below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webglOk]);

  useEffect(() => {
    swapRef.current?.(ride);
  }, [ride]);

  const label = ride === 'bike' ? 'Bike' : ride === 'auto' ? 'Autorickshaw' : 'Cab';

  if (!webglOk) {
    return (
      <div className="flex h-40 w-full items-center justify-center border-y border-white/20 text-center text-white/80">
        <div>
          <p className="font-display text-2xl font-normal text-snow">{label}</p>
          <p className="mt-1 text-xs font-light text-snow/60">Ready to roll</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full border-y border-white/20 bg-bottleDark/45">
      <div
        ref={containerRef}
        className="h-52 w-full cursor-grab active:cursor-grabbing sm:h-56"
        aria-label={`3D preview of ${label}`}
      />
      <div className="pointer-events-none flex items-baseline justify-between px-1 pb-2.5">
        <span className="font-display text-base italic text-snow/90">{label}</span>
        <span className="text-[11px] font-light text-snow/55">Drag to rotate</span>
      </div>
    </div>
  );
}
