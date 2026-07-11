'use client';

import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Line2 } from 'three-stdlib';
import type { Pointer } from './useParallaxTilt';

// ─── Tunables ─────────────────────────────────────────────────────────────────

const BUNDLE_COUNT = 15; // filaments woven around the cable
const SAMPLES = 6;
const RADIUS = 0.15; // cross-section radius of the bundle
const X_START = 0; // emerges behind the wordmark (fade-in hides the seam)
const X_END = 6.5; // fades out before the viewport edge
const LINE_WIDTH = 2;
const CORE_WIDTH = 2.6;

const TWIST = 1.4; // radians of helical twist per world-unit of length
const ROT_SPEED = (Math.PI * 2) / 52; // whole-bundle rotation — one turn / 52s
const GAIN = 1.1;

const HALF_PI = Math.PI / 2;

/** Three rings wrapping the cable, each with an independent (non-syncing) period. */
const RING_PERIODS = [47, 61, 68] as const; // seconds per revolution
const RING_X = [1.2, 2.6, 3.9] as const;
const RING_RADIUS = 0.34;

const PALETTE = ['#a5f3ff', '#38bdf8'] as const;
const _palA = new THREE.Color(PALETTE[0]);
const _palB = new THREE.Color(PALETTE[1]);

const _warm = new THREE.Color('#fff4e0');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Emerge-from-pinch fade-in, fade-out before the viewport edge. */
const fade = (p: number): number => smoothstep(0, 0.12, p) * (1 - smoothstep(0.78, 1, p));

/** Writes three floats (position xyz / color rgb) for point `m` of `n` in place. */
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

interface BundleStrand {
  angle0: number; // fixed angular slot → stable rainbow order
  rgb: THREE.Color;
  points: [number, number, number][];
  colors: [number, number, number][];
}

const xAt = (i: number): number => X_START + (X_END - X_START) * (i / (SAMPLES - 1));

/** Position of strand `s` at sample `i` for time `t` — a helix around the axis. */
function helix(angle0: number, x: number, t: number): [number, number] {
  const angle = angle0 + TWIST * (x - X_START) + t * ROT_SPEED;
  return [RADIUS * Math.cos(angle), RADIUS * Math.sin(angle)];
}

function buildBundle(): BundleStrand[] {
  return Array.from({ length: BUNDLE_COUNT }, (_, s) => {
    const angle0 = (s / BUNDLE_COUNT) * Math.PI * 2;
    // Two-tone weave: strands blend between the palette's cyan and near-white
    // by angular slot (cos so the gradient wraps seamlessly, no hard seam where
    // the last strand meets the first).
    const mixT = 0.5 + 0.5 * Math.cos(angle0);
    const rgb = _palA.clone().lerp(_palB, mixT);

    const points: [number, number, number][] = [];
    const colors: [number, number, number][] = [];
    for (let i = 0; i < SAMPLES; i++) {
      const x = xAt(i);
      const [y, z] = helix(angle0, x, 0);
      points.push([x, y, z]);
      const front = 0.5 + 0.5 * (z / RADIUS);
      const b = fade(i / (SAMPLES - 1)) * (0.35 + 0.65 * front) * GAIN;
      colors.push([rgb.r * b, rgb.g * b, rgb.b * b]);
    }
    return { angle0, rgb, points, colors };
  });
}

/** The hot axial core highlight running down the centerline of the bundle. */
function buildCore(): { points: [number, number, number][]; colors: [number, number, number][] } {
  const points: [number, number, number][] = [];
  const colors: [number, number, number][] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const p = i / (SAMPLES - 1);
    points.push([xAt(i), 0, 0]);
    const b = fade(p) * 1.4;
    colors.push([_warm.r * b, _warm.g * b, _warm.b * b]);
  }
  return { points, colors };
}

// ─── Props ────────────────────────────────────────────────────────────────────

export interface OrganizedRibbonProps {
  pointer: React.MutableRefObject<Pointer>;
  reducedMotion: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * OrganizedRibbon — the resolved output rendered as a single woven cable: 24
 * rainbow filaments spiral helically around a shared axis (a stable, unchanging
 * hue order), wrapped by three slowly rotating translucent rings.
 *
 * @cable
 * Per frame each filament's position is recomputed as a helix (`TWIST` per unit +
 * a slow whole-bundle rotation) and written into its geometry's interleaved buffer
 * in place, so the strands visibly twist around one another — a woven bundle, not
 * parallel lines. Brightness is modulated by each point's current depth (front
 * strands brighter) and a hot near-white axial core runs down the centerline,
 * giving cylindrical volume and highlight. The Hero's Bloom pass supplies the glow.
 *
 * @rings
 * Three thin `MeshPhysicalMaterial` toruses rotate on distinct axes at distinct
 * periods (47/61/68s) — deliberately never synchronized — reading as structure.
 *
 * @accessibility
 * Under `reducedMotion` the loop early-returns; the cable holds its baked static
 * frame (twist + depth at t=0) and the rings hold their initial orientation.
 */
export function OrganizedRibbon({ pointer, reducedMotion }: OrganizedRibbonProps) {
  const groupRef = useRef<THREE.Group>(null);
  const lineRefs = useRef<(Line2 | null)[]>([]);
  const ringRefs = useRef<(THREE.Mesh | null)[]>([]);

  const strands = useMemo(() => buildBundle(), []);
  const core = useMemo(() => buildCore(), []);

  useFrame((state) => {
    if (reducedMotion) return;
    const t = state.clock.getElapsedTime();

    for (let s = 0; s < strands.length; s++) {
      const line = lineRefs.current[s];
      if (!line) continue;

      const posArr = instanceArray(line, 'instanceStart');
      const colArr = instanceArray(line, 'instanceColorStart');
      const { angle0, rgb } = strands[s];

      for (let i = 0; i < SAMPLES; i++) {
        const x = xAt(i);
        const [y, z] = helix(angle0, x, t);
        writeTriple(posArr, i, SAMPLES, x, y, z);
        const front = 0.5 + 0.5 * (z / RADIUS);
        const b = fade(i / (SAMPLES - 1)) * (0.35 + 0.65 * front) * GAIN;
        writeTriple(colArr, i, SAMPLES, rgb.r * b, rgb.g * b, rgb.b * b);
      }
      (line.geometry.getAttribute('instanceStart') as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
      (line.geometry.getAttribute('instanceColorStart') as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
    }

    // Rings: independent, non-syncing rotation on distinct axes.
    const r0 = ringRefs.current[0];
    const r1 = ringRefs.current[1];
    const r2 = ringRefs.current[2];
    if (r0) r0.rotation.set(0, HALF_PI, ((Math.PI * 2) / RING_PERIODS[0]) * t);
    if (r1) r1.rotation.set(0, HALF_PI + ((Math.PI * 2) / RING_PERIODS[1]) * t, 0);
    if (r2) {
      const w = ((Math.PI * 2) / RING_PERIODS[2]) * t;
      r2.rotation.set(0, HALF_PI + w * 0.6, w);
    }


  });

  return (
    <group ref={groupRef}>
      {strands.map((strand, i) => (
        <Line
          key={i}
          ref={(el: Line2 | null) => {
            lineRefs.current[i] = el;
          }}
          points={strand.points}
          vertexColors={strand.colors}
          lineWidth={LINE_WIDTH}
          transparent
          depthWrite={false}
          toneMapped={false}
          blending={THREE.AdditiveBlending}
          frustumCulled={false}
        />
      ))}

    </group>
  );
}
