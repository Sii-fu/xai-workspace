'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Line2 } from 'three-stdlib';

// ─── Tunables ─────────────────────────────────────────────────────────────────

const STRAND_COUNT = 40; // 20–25 unique fibers
const SAMPLES = 500; // points sampled along each tensioned spline

/** Fixed palette, cycled across strands (cyan, magenta, orange, purple, yellow, blue). */
// const PALETTE = ['#22D3EE', '#E879F9', '#FB923C', '#A78BFA', '#FDE047', '#60A5FA'] as const;
const PALETTE = ['#38bdf8', '#a5f3ff'] as const;

/** The pinch: where every fiber converges, hidden behind the wordmark. */
const PINCH_X = 0;

const _white = new THREE.Color('#ffffff');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0.2, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Writes three floats (position xyz or color rgb) for point `m` of `n` into a
 * `LineGeometry` interleaved segment buffer **in place** — point `m` is the start
 * of segment `m` and the end of segment `m-1` (six floats per segment). Avoids
 * reallocating geometry every frame.
 */
function writeTriple(arr: Float32Array, m: number, n: number, a: number, b: number, c: number): void {
  if (m < n - 1) {
    const s = m * 6;
    arr[s] = a;
    arr[s + 1] = b;
    arr[s + 2] = c;
  }
  if (m > 0) {
    const e = (m - 1) * 6 + 3;
    arr[e] = a;
    arr[e + 1] = b;
    arr[e + 2] = c;
  }
}

const instanceArray = (line: Line2, attribute: string): Float32Array =>
  (line.geometry.getAttribute(attribute) as THREE.InterleavedBufferAttribute).data.array as Float32Array;

// ─── Per-strand model (built once) ────────────────────────────────────────────

interface WaveSeed {
  ampY: number;
  ampZ: number;
  freqY: number; // rad/sec
  freqZ: number;
  phaseY: number;
  phaseZ: number;
  travelY: number; // x-progress → phase coupling
  travelZ: number;
}

interface Strand {
  base: Float32Array; // SAMPLES * 3 — smooth baseline
  points: [number, number, number][]; // initial geometry (shared by core + glow)
  coreColors: [number, number, number][];
  glowColors: [number, number, number][];
  seed: WaveSeed;
  coreWidth: number;
  glowWidth: number;
}

/**
 * Builds one taut fiber. Strands are **evenly distributed across the full height**
 * (no lanes): each strand `index` enters at an even vertical slot on the far left
 * and smoothly converges to the pinch behind the wordmark.
 */
function buildStrand(index: number, total: number): Strand {
  // Even vertical slot across the whole screen, with a little jitter for life.
  const slot = total > 1 ? index / (total - 1) : 0.5;
  const startY = -3.3 + slot * 6.5 + rand(-0.25, 0.25);

  // Monotonic-in-x control points marching from the even start toward the pinch,
  // the vertical offset easing to ~0 so every fiber converges gracefully.
  const control = [
    new THREE.Vector3(rand(-9.6, -7.6), startY, rand(-1.6, 1.6)),
    new THREE.Vector3(rand(-6.2, -5), startY * 0.82 + rand(-0.4, 0.4), rand(-1.3, 1.3)),
    new THREE.Vector3(rand(-3.4, -2.4), startY * 0.5 + rand(-0.5, 0.5), rand(-1, 1)),
    new THREE.Vector3(rand(-1.5, -1.0), startY * 0.18 + rand(-0.22, 0.22), rand(-0.45, 0.45)),
    new THREE.Vector3(PINCH_X + rand(-0.12, 0.12), rand(-0.18, 0.18), rand(-0.18, 0.18)),
  ];

  const curve = new THREE.CatmullRomCurve3(control, false, 'catmullrom', 0.5);
  const sampled = curve.getPoints(SAMPLES - 1);

  const base = new Float32Array(SAMPLES * 3);
  const points: [number, number, number][] = [];
  const coreColors: [number, number, number][] = [];
  const glowColors: [number, number, number][] = [];

  const hue = new THREE.Color(PALETTE[index % PALETTE.length]);
  const core = hue.clone().lerp(_white, 0.55); // hot near-white core

  for (let i = 0; i < SAMPLES; i++) {
    const p = sampled[i];
    base[i * 3] = p.x;
    base[i * 3 + 1] = p.y;
    base[i * 3 + 2] = p.z;
    points.push([p.x, p.y, p.z]);

    const progress = i / (SAMPLES - 1);
    const fade = smoothstep(0, 0.5, progress) * (1 - smoothstep(0.5, 1, progress));
    coreColors.push([core.r * fade, core.g * fade, core.b * fade]);
    const g = fade * 0.42;
    glowColors.push([hue.r * g, hue.g * g, hue.b * g]);
  }

  const seed: WaveSeed = {
    ampY: rand(0.06, 0.16),
    ampZ: rand(0.05, 0.12),
    freqY: (Math.PI * 2) / rand(5, 9), // slow, natural — period 5–9s
    freqZ: (Math.PI * 2) / rand(6, 9),
    phaseY: rand(0, Math.PI * 2),
    phaseZ: rand(0, Math.PI * 2),
    travelY: rand(2.5, 5),
    travelZ: rand(2, 4),
  };

  return { base, points, coreColors, glowColors, seed, coreWidth: rand(1.1, 1.7), glowWidth: rand(4, 6.5) };
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface StrandFieldProps {
  reducedMotion: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * StrandField — the input rendered as calm, taut fiber-optic cables: 22 smooth
 * tensioned splines, evenly spread across the full height, drifting in from
 * off-screen left and converging gracefully into the pinch behind the wordmark.
 *
 * @filament
 * Each fiber is drawn as **two overlaid `<Line>`s** — a thin near-white bright core
 * over a wider dim colored glow (both additive) — so it reads as a physical string
 * with a hot core and soft halo. The on-canvas Bloom pass lifts the cores.
 *
 * @motion
 * A gentle, low-frequency per-strand sine adds natural undulation. Positions are
 * written into each geometry's existing interleaved buffer in place. There is **no
 * cursor-driven motion** — the field is a pure ambient loop.
 *
 * @accessibility
 * `reducedMotion` early-returns the loop, freezing the fibers on their smooth baseline.
 */
export function StrandField({ reducedMotion }: StrandFieldProps) {
  const coreRefs = useRef<(Line2 | null)[]>([]);
  const glowRefs = useRef<(Line2 | null)[]>([]);

  const strands = useMemo(
    () => Array.from({ length: STRAND_COUNT }, (_, i) => buildStrand(i, STRAND_COUNT)),
    [],
  );

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.getElapsedTime();

    for (let s = 0; s < strands.length; s++) {
      const core = coreRefs.current[s];
      const glow = glowRefs.current[s];
      if (!core || !glow) continue;

      const coreArr = instanceArray(core, 'instanceStart');
      const glowArr = instanceArray(glow, 'instanceStart');
      const { base, seed } = strands[s];

      for (let i = 0; i < SAMPLES; i++) {
        const progress = i / (SAMPLES - 1);
        const env = 1 - smoothstep(0.7, 1, progress); // calm convergence at the pinch
        const x = base[i * 3];
        const y = base[i * 3 + 1] + seed.ampY * env * Math.sin(t * seed.freqY + seed.phaseY + progress * seed.travelY);
        const z = base[i * 3 + 2] + seed.ampZ * env * Math.sin(t * seed.freqZ + seed.phaseZ + progress * seed.travelZ);

        writeTriple(coreArr, i, SAMPLES, x, y, z);
        writeTriple(glowArr, i, SAMPLES, x, y, z);
      }
      (core.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
      (glow.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
    }
  });

  return (
    <group>
      {strands.map((strand, i) => (
        <group key={i}>
          {/* Soft outer glow (wide, dim) */}
          <Line
            ref={(el: Line2 | null) => {
              glowRefs.current[i] = el;
            }}
            points={strand.points}
            vertexColors={strand.glowColors}
            lineWidth={strand.glowWidth}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
            frustumCulled={false}
          />
          {/* Bright core (thin, hot) */}
          <Line
            ref={(el: Line2 | null) => {
              coreRefs.current[i] = el;
            }}
            points={strand.points}
            vertexColors={strand.coreColors}
            lineWidth={strand.coreWidth}
            transparent
            depthWrite={false}
            toneMapped={false}
            blending={THREE.AdditiveBlending}
            frustumCulled={false}
          />
        </group>
      ))}
    </group>
  );
}
