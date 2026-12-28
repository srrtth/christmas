import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { isIOS } from '../utils/browser';

function detectPerfTier() {
  if (isIOS()) return 'low';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  return cores <= 4 || mem <= 3 ? 'low' : 'high';
}

/**
 * Lightweight, adaptive Three.js POV scene for the 3 steps (red, green, white festive accents).
 * Uses cheaper materials and lower DPR/particles automatically on weaker phones.
 */
export default function RsvpScene3D({ act, phase = 'idle', onWebGlFallback }) {
  const containerRef = useRef(null);
  const phaseRef = useRef(phase);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    const perf = detectPerfTier();
    const isLow = perf === 'low';

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isLow,
        alpha: false,
        powerPreference: 'default',
      });
    } catch {
      onWebGlFallback?.();
      return undefined;
    }

    const canvas = renderer.domElement;
    const handleContextLost = (e) => {
      e.preventDefault();
      onWebGlFallback?.();
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isLow ? 1.15 : 1.5));
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) /
        Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      140
    );

    const geos = [];
    const mats = [];
    const trackGeo = (g) => {
      geos.push(g);
      return g;
    };
    const trackMat = (m) => {
      mats.push(m);
      return m;
    };

    function addStars(count, radius, colorHex, size = 0.16) {
      const scaled = isLow ? Math.floor(count * 0.45) : count;
      const positions = new Float32Array(scaled * 3);
      for (let i = 0; i < scaled; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const r = radius * (0.45 + Math.random() * 0.55);
        positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        positions[i * 3 + 1] = r * Math.cos(phi);
        positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      const geo = trackGeo(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = trackMat(
        new THREE.PointsMaterial({ color: colorHex, size, transparent: true, opacity: 0.85 })
      );
      const pts = new THREE.Points(geo, mat);
      scene.add(pts);
      return pts;
    }

    let animUpdate = () => {};

    if (act === 1) {
      // Choose a pill: Green (Yes) & Red (No)
      scene.background = new THREE.Color(0x04120c);
      scene.fog = new THREE.FogExp2(0x04120c, 0.06);
      camera.position.set(0, 1.45, 7.2);

      const grid = new THREE.GridHelper(30, isLow ? 16 : 24, 0x22c55e, 0x123124);
      grid.position.y = -0.3;
      scene.add(grid);
      trackGeo(grid.geometry);
      if (Array.isArray(grid.material)) grid.material.forEach(trackMat);
      else trackMat(grid.material);

      scene.add(new THREE.AmbientLight(0xffffff, 0.55));
      const gLight = new THREE.PointLight(0x22c55e, 5, 12);
      gLight.position.set(-1.8, 1.6, 2.2);
      scene.add(gLight);
      const rLight = new THREE.PointLight(0xdc2626, 5, 12);
      rLight.position.set(1.8, 1.6, 2.2);
      scene.add(rLight);

      const bodyMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x0b1f17 }));
      const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.46, 16, 16)), bodyMat);
      head.position.set(0, 2.55, 0);
      scene.add(head);
      const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.78, 1.9, 14)), bodyMat);
      torso.position.set(0, 1.15, 0);
      scene.add(torso);

      const yesPill = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.18, 0.44, 6, 12)),
        trackMat(new THREE.MeshLambertMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.9 }))
      );
      yesPill.position.set(-1.35, 1.38, 2.1);
      yesPill.rotation.z = Math.PI * 0.36;
      scene.add(yesPill);

      const noPill = new THREE.Mesh(
        trackGeo(new THREE.CapsuleGeometry(0.18, 0.44, 6, 12)),
        trackMat(new THREE.MeshLambertMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.9 }))
      );
      noPill.position.set(1.35, 1.38, 2.1);
      noPill.rotation.z = -Math.PI * 0.36;
      scene.add(noPill);

      const stars = addStars(160, 26, 0xffffff, 0.14);

      let walk = 0;
      animUpdate = (t, dt) => {
        yesPill.position.y = 1.38 + Math.sin(t * 2.2) * 0.12;
        noPill.position.y = 1.38 + Math.cos(t * 2.2) * 0.12;
        stars.rotation.y = t * 0.03;
        if (phaseRef.current === 'advancing') {
          walk = Math.min(1, walk + dt * 3.0);
          camera.position.z = THREE.MathUtils.lerp(7.2, 3.2, walk);
        }
        camera.lookAt(0, 1.35, 0);
      };
    } else if (act === 2) {
      // A door has appeared
      scene.background = new THREE.Color(0x09130e);
      scene.fog = new THREE.FogExp2(0x09130e, 0.055);
      camera.position.set(0, 1.65, 10.6);

      scene.add(new THREE.AmbientLight(0xffffff, 0.5));
      const glow = new THREE.PointLight(0xffffff, 7, 16);
      glow.position.set(0, 2.1, -0.6);
      scene.add(glow);

      const wallMat = trackMat(new THREE.MeshLambertMaterial({ color: 0x10281d }));
      const left = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 6, 20)), wallMat);
      left.position.set(-3.2, 2.4, 4);
      scene.add(left);
      const right = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 6, 20)), wallMat);
      right.position.set(3.2, 2.4, 4);
      scene.add(right);

      const frameMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, emissiveIntensity: 0.45 }));
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, 4.4, 0.2)), frameMat);
      frame.position.set(0, 1.85, -1.5);
      scene.add(frame);

      const portal = new THREE.Mesh(
        trackGeo(new THREE.PlaneGeometry(2.25, 4.0)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }))
      );
      portal.position.set(0, 1.85, -1.38);
      scene.add(portal);

      const doorPivot = new THREE.Group();
      doorPivot.position.set(-1.12, 1.85, -1.25);
      const door = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.24, 4.0, 0.14)),
        trackMat(new THREE.MeshLambertMaterial({ color: 0x14532d }))
      );
      door.position.set(1.12, 0, 0);
      doorPivot.add(door);
      scene.add(doorPivot);

      const stars = addStars(140, 18, 0x86efac, 0.11);
      let walk = 0;
      animUpdate = (t, dt) => {
        stars.rotation.y = t * 0.025;
        if (phaseRef.current === 'advancing') {
          walk = Math.min(1, walk + dt * 2.8);
          camera.position.z = THREE.MathUtils.lerp(10.6, 1.2, walk);
          doorPivot.rotation.y = THREE.MathUtils.lerp(0, -1.2, walk);
        }
        camera.lookAt(0, 1.75, -1.4);
      };
    } else {
      // Take the escalator (radiant white/green/red cosmic halos + escalator steps)
      scene.background = new THREE.Color(0x06130e);
      scene.fog = new THREE.FogExp2(0x06130e, 0.028);
      camera.position.set(0, 1.4, 10.6);

      scene.add(new THREE.AmbientLight(0xffffff, 0.65));
      const core = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(3.2, isLow ? 16 : 24, isLow ? 16 : 24)),
        trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 }))
      );
      core.position.set(0, 8.6, -19);
      scene.add(core);

      const ringColors = [0x22c55e, 0xdc2626, 0xffffff];
      const rings = ringColors.map((c, idx) => {
        const mesh = new THREE.Mesh(
          trackGeo(new THREE.TorusGeometry(5.2 + idx * 2.3, 0.08, 8, isLow ? 36 : 54)),
          trackMat(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.72 }))
        );
        mesh.position.set(0, 8.6, -19 + idx * 0.5);
        mesh.userData.speed = idx % 2 === 0 ? 0.14 : -0.11;
        scene.add(mesh);
        return mesh;
      });

      const stepMat = trackMat(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x16a34a, emissiveIntensity: 0.45 }));
      const stepCount = isLow ? 14 : 20;
      const stepGeo = trackGeo(new THREE.BoxGeometry(3.5, 0.18, 0.7));
      const steps = [];
      for (let i = 0; i < stepCount; i++) {
        const step = new THREE.Mesh(stepGeo, stepMat);
        scene.add(step);
        steps.push(step);
      }

      const starsWhite = addStars(220, 46, 0xffffff, 0.16);
      const starsRed = addStars(110, 44, 0xef4444, 0.15);

      let climb = 0;
      animUpdate = (t, dt) => {
        rings.forEach((r) => {
          r.rotation.z = t * r.userData.speed;
        });
        starsWhite.rotation.y = t * 0.02;
        starsRed.rotation.y = -t * 0.015;

        const offset = (t * 0.9) % 1;
        for (let i = 0; i < steps.length; i++) {
          const pos = (i + offset) / stepCount;
          steps[i].position.set(0, -0.5 + pos * 10.2, 8 - pos * 22);
        }

        if (phaseRef.current === 'ascending') {
          climb = Math.min(1, climb + dt * 1.6);
          camera.position.y = THREE.MathUtils.lerp(1.4, 7.6, climb);
          camera.position.z = THREE.MathUtils.lerp(10.6, -5.0, climb);
        }
        camera.lookAt(0, 6.2, -16);
      };
    }

    let rafId = 0;
    const clock = new THREE.Clock();
    function loop() {
      const dt = Math.min(0.05, clock.getDelta());
      animUpdate(clock.elapsedTime, dt);
      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(loop);
    }
    rafId = window.requestAnimationFrame(loop);

    function handleResize() {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener('resize', handleResize);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [act, onWebGlFallback]);

  return <div ref={containerRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />;
}
