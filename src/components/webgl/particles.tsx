'use client';

import { useRef, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { type MotionValue } from 'framer-motion';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ParticlesProps {
  /** Total particle count. Keep ≤ 5 000 on mobile GPUs. */
  count?: number;
  /** Spring-smoothed cursor X from {@link useMousePosition}. */
  mouseX: MotionValue<number>;
  /** Spring-smoothed cursor Y from {@link useMousePosition}. */
  mouseY: MotionValue<number>;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * High-performance 3D particle field rendered via `THREE.Points`.
 *
 * @architecture
 * A single `BufferGeometry` is allocated once inside `useMemo`. Positions are
 * stored in two `Float32Array` buffers — `positions` (the live GPU buffer) and
 * `origins` (the rest positions). This avoids GC pressure: every frame we
 * write into the existing typed arrays rather than allocating new objects.
 *
 * Per-particle `phases` (random offsets in [0, 2π]) are also pre-computed so
 * that each particle traces a unique Lissajous-like path without branching.
 *
 * @animation
 * Each particle oscillates around its origin using:
 *   x(t) = ox + sin(t·0.3 + φ) · amplitude_x
 *   y(t) = oy + cos(t·0.2 + φ) · amplitude_y
 *
 * Different x/y frequencies (0.3 vs 0.2) create non-repeating, organic drift.
 * Because positions are derived from `origins + f(time)` rather than
 * accumulated delta, particles are bounded forever — they never drift off-screen.
 *
 * The entire point cloud tilts subtly toward the cursor using the spring-smoothed
 * `MotionValue.get()` sampled directly in `useFrame`, bypassing React state.
 *
 * @optimization
 * - Direct `Float32Array` index access (no `.getX()` / `.setX()`) removes
 *   per-iteration function-call overhead for the inner loop.
 * - `useFrame` runs outside React's render cycle — rotation and position updates
 *   never cause a component re-render.
 * - `dpr={[1, 1.5]}` on the parent Canvas caps pixel ratio, reducing fill rate.
 * - `depthWrite={false}` on the material skips z-buffer writes for transparent
 *   points, avoiding overdraw artifacts and a small GPU state change.
 */
export function Particles({ count = 3_000, mouseX, mouseY }: ParticlesProps) {
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, origins, phases } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const origins = new Float32Array(count * 3);
    const phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 22;
      const y = (Math.random() - 0.5) * 22;
      const z = (Math.random() - 0.5) * 16;

      origins[i * 3] = positions[i * 3] = x;
      origins[i * 3 + 1] = positions[i * 3 + 1] = y;
      origins[i * 3 + 2] = positions[i * 3 + 2] = z;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry: geo, origins, phases };
  }, [count]);

  useFrame(({ clock }) => {
    if (!pointsRef.current) return;

    const t = clock.getElapsedTime();
    const pos = (pointsRef.current.geometry.attributes.position as THREE.BufferAttribute)
      .array as Float32Array;

    for (let i = 0; i < count; i++) {
      const φ = phases[i];
      pos[i * 3] = origins[i * 3] + Math.sin(t * 0.0375 + φ) * 0.1;
      pos[i * 3 + 1] = origins[i * 3 + 1] + Math.cos(t * 0.025 + φ) * 0.075;
      // z is static — only xy drift to keep depth field readable
    }

    (pointsRef.current.geometry.attributes.position as THREE.BufferAttribute)
      .needsUpdate = true;

    // Tilt entire cloud toward cursor — sampled from MotionValue, no re-render
    const w = window.innerWidth;
    const h = window.innerHeight;
    pointsRef.current.rotation.y = ((mouseX.get() / w) - 0.5) * 0.45;
    pointsRef.current.rotation.x = ((mouseY.get() / h) - 0.5) * -0.25;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        color="#38BDF8"
        size={0.045}
        sizeAttenuation
        transparent
        opacity={0.65}
        depthWrite={false}
      />
    </points>
  );
}
