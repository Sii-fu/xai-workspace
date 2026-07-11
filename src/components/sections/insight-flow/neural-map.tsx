'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NeuralMapProps {
  /** Whether the cluster is locked into its structured ring/cylinder form. */
  realigned: boolean;
}

// ─── Tunables ─────────────────────────────────────────────────────────────────

const POINT_COUNT = 150;
const RING_COUNT = 5;
const RING_RADIUS = 1.55;
const CLOUD_RADIUS = 2.1;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

// ─── Point cluster ────────────────────────────────────────────────────────────

/**
 * The dashboard's signature "WOW" interaction: 150 points that either drift as
 * a loose, noise-driven cloud or lock into a structured, rotating ring/cylinder.
 *
 * @architecture
 * Two immutable target sets (`chaosBase`, `ringTarget`) and one live buffer
 * (`current`) are allocated once via `useMemo` — matching the convention in
 * {@link "../../webgl/particles.tsx"}: mutate the existing `Float32Array` inside
 * `useFrame` and flag `needsUpdate`, never reallocate per frame. Nothing here
 * touches React state, so `realigned` toggling is the only re-render; the
 * 60fps motion itself is entirely off the React render cycle.
 *
 * @math
 * Chaos mode adds a per-point sinusoidal wander (distinct frequency per axis,
 * phase-offset by a per-point seed) on top of a fixed spherical anchor — a
 * cheap, branch-free stand-in for 3D noise. Realigned mode targets a position
 * on one of `RING_COUNT` stacked rings, evenly spaced around the ring's
 * circumference — i.e. a cylinder built from rings. Every point eases toward
 * its current target via a frame-rate-independent exponential lerp
 * (`1 - 0.0025^dt`), so the "lock-in" reads as elite, physically damped motion
 * regardless of scroll/frame jitter, not a linear snap.
 */
function NeuralPoints({ realigned }: NeuralMapProps) {
  const groupRef = useRef<THREE.Group>(null);
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, chaosBase, ringTarget, seeds } = useMemo(() => {
    const chaosBase = new Float32Array(POINT_COUNT * 3);
    const ringTarget = new Float32Array(POINT_COUNT * 3);
    const seeds = new Float32Array(POINT_COUNT);
    const positions = new Float32Array(POINT_COUNT * 3);
    const perRing = Math.ceil(POINT_COUNT / RING_COUNT);

    for (let i = 0; i < POINT_COUNT; i++) {
      // Chaotic cloud anchor — roughly uniform distribution inside a sphere.
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = CLOUD_RADIUS * Math.cbrt(Math.random());
      chaosBase[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      chaosBase[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      chaosBase[i * 3 + 2] = r * Math.cos(phi);

      // Structured target — stacked rings forming a cylinder.
      const ring = i % RING_COUNT;
      const posInRing = Math.floor(i / RING_COUNT);
      const angle = (posInRing / perRing) * Math.PI * 2;
      ringTarget[i * 3] = Math.cos(angle) * RING_RADIUS;
      ringTarget[i * 3 + 1] = lerp(-1.3, 1.3, ring / (RING_COUNT - 1));
      ringTarget[i * 3 + 2] = Math.sin(angle) * RING_RADIUS;

      seeds[i] = Math.random() * Math.PI * 2;
      positions[i * 3] = chaosBase[i * 3];
      positions[i * 3 + 1] = chaosBase[i * 3 + 1];
      positions[i * 3 + 2] = chaosBase[i * 3 + 2];
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geo, chaosBase, ringTarget, seeds };
  }, []);

  useFrame(({ clock }, delta) => {
    if (!pointsRef.current) return;
    const t = clock.getElapsedTime();
    // Read the geometry's own live buffer (not a render-scoped variable) so
    // this callback only ever mutates data that persists across frames on
    // its own — the same pattern `particles.tsx` uses for its position array.
    const pos = (pointsRef.current.geometry.attributes.position as THREE.BufferAttribute)
      .array as Float32Array;

    // Frame-rate-independent smoothing: a critically-damped approach to the
    // target rather than a fixed per-frame constant.
    const smoothing = 1 - Math.pow(0.0025, delta);

    for (let i = 0; i < POINT_COUNT; i++) {
      const ix = i * 3;
      let targetX: number;
      let targetY: number;
      let targetZ: number;

      if (realigned) {
        targetX = ringTarget[ix];
        targetY = ringTarget[ix + 1];
        targetZ = ringTarget[ix + 2];
      } else {
        const seed = seeds[i];
        targetX = chaosBase[ix] + Math.sin(t * 0.6 + seed) * 0.4;
        targetY = chaosBase[ix + 1] + Math.cos(t * 0.5 + seed * 1.7) * 0.4;
        targetZ = chaosBase[ix + 2] + Math.sin(t * 0.45 + seed * 2.3) * 0.4;
      }

      // Ease the buffer's existing value toward the target in place — the
      // buffer itself is the "previous frame" state, so no separate
      // current-position array is needed.
      pos[ix] = lerp(pos[ix], targetX, smoothing);
      pos[ix + 1] = lerp(pos[ix + 1], targetY, smoothing);
      pos[ix + 2] = lerp(pos[ix + 2], targetZ, smoothing);
    }

    (pointsRef.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Ambient rotation — faster and more purposeful once aligned.
    if (groupRef.current) {
      groupRef.current.rotation.y += delta * (realigned ? 0.35 : 0.12);
    }
  });

  return (
    <group ref={groupRef}>
      <points ref={pointsRef} geometry={geometry}>
        <pointsMaterial
          color="#38bdf8"
          size={0.065}
          sizeAttenuation
          transparent
          opacity={0.85}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * NeuralMap — a small, self-contained R3F canvas isolated from the DOM
 * dashboard around it per the workspace's WebGL-isolation rule. Consumers
 * only ever touch this component's `realigned` prop; every `three` /
 * `@react-three/fiber` import lives in this module.
 *
 * @performance
 * The Insight Flow sequence above this dashboard already runs a full-screen
 * WebGL context (and this dashboard only appears once that context is
 * dimmed/near-frozen, but still technically live). Rather than add a third
 * permanently-running context, this canvas pauses itself (`frameloop: 'never'`)
 * via its own `IntersectionObserver` whenever it scrolls out of view.
 */
export function NeuralMap({ realigned }: NeuralMapProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setActive(entry.isIntersecting), {
      threshold: 0.1,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="h-full w-full">
      <Canvas
        camera={{ position: [0, 0, 5.2], fov: 42 }}
        dpr={[1, 1.25]}
        gl={{ antialias: true, alpha: true }}
        frameloop={active ? 'always' : 'never'}
      >
        <NeuralPoints realigned={realigned} />
      </Canvas>
    </div>
  );
}
