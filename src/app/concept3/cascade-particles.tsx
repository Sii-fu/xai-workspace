'use client';

import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * @file cascade-particles.tsx
 *
 * The R3F Canvas + point-cloud physics for Concept 3. A single 1,500-particle
 * `THREE.Points` cloud blends between three named layouts as scroll progress
 * (read from a plain `{ value: number }` ref, never React state) moves 0→1:
 *
 *   1. **Raw Cascade**   — scattered x/z, continuously falling/looping y (rain).
 *   2. **Semantic Funnel** — pulled tight to the origin with a rotating helical
 *      offset (a vortex), colour shifting from grey toward cyan/violet.
 *   3. **Assembly**       — locked into 5 vertical bars (300 particles each),
 *      forming a 3D histogram.
 *
 * @architecture
 * All three target layouts are precomputed once (`useMemo`) as plain
 * `Float32Array`s. Every frame, `useFrame` blends them by three crossfading
 * weights derived from progress, then damps the geometry's *own* position/
 * colour buffers toward that blended target in place — matching this
 * project's established R3F convention (see `webgl/particles.tsx`,
 * `insight-flow/neural-map.tsx`): mutate the buffer attribute's array
 * directly and flag `needsUpdate`, never reallocate per frame, and never
 * route this through React state (which would re-render 60×/s).
 *
 * @rendering
 * Points are drawn with a small custom `ShaderMaterial` (additive blending +
 * a circular soft-edge falloff in the fragment shader) so they read as glowing
 * dust rather than raw squares — no texture asset required.
 */

// ─── Tunables ─────────────────────────────────────────────────────────────────

const PARTICLE_COUNT = 1500;
const BAR_CENTERS = [-4, -2, 0, 2, 4];
const BAR_HEIGHTS = [3.2, 4.8, 2.6, 5.5, 3.9];
const PARTICLES_PER_BAR = PARTICLE_COUNT / BAR_CENTERS.length; // 300

const GREY = new THREE.Color('#8a8f98');
const CYAN = new THREE.Color('#38BDF8');
const VIOLET = new THREE.Color('#A855F7');

// ─── Small helpers ────────────────────────────────────────────────────────────

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerpNum = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
};

// ─── Particle cloud ───────────────────────────────────────────────────────────

const PARTICLE_VERT = /* glsl */ `
  attribute vec3 color;
  varying vec3 vColor;
  uniform float uSize;
  void main() {
    vColor = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * (300.0 / -mv.z);
    gl_PointSize = clamp(gl_PointSize, 1.0, 40.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  void main() {
    // Soft circular falloff — reads as glowing dust, not a raw square.
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float a = smoothstep(0.5, 0.05, d);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

interface ParticleCloudProps {
  progressRef: RefObject<{ value: number }>;
}

function ParticleCloud({ progressRef }: ParticleCloudProps) {
  const pointsRef = useRef<THREE.Points>(null);
  const groupRef = useRef<THREE.Group>(null);
  const funnelAngleRef = useRef(0);
  // Phase 1's falling-rain simulation state: unlike the other target buffers
  // below (computed once and only ever read), this one is genuinely rewritten
  // every frame in useFrame — a ref is the correct, sanctioned container for
  // state that must both persist *and* mutate across frames, matching
  // `pointsRef`/`groupRef` above rather than the read-only `useMemo` values.
  const cascadeYRef = useRef<Float32Array>(new Float32Array(PARTICLE_COUNT));

  const {
    geometry,
    cascadeX,
    cascadeZ,
    fallSpeed,
    funnelSeed,
    funnelRadius,
    funnelY,
    assemblyX,
    assemblyY,
    assemblyZ,
    hueR,
    hueG,
    hueB,
  } = useMemo(() => {
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);

    // Layout 1 — raw cascade (falling rain, loops when it exits the bottom).
    // The *live*, continuously-falling y values are owned by `cascadeYRef`
    // (seeded separately in a `useEffect` below — refs must not be read/written
    // during render). This local `cascadeY` only seeds the initial display
    // position and is otherwise unrelated to the ref from here on.
    const cascadeX = new Float32Array(PARTICLE_COUNT);
    const cascadeY = new Float32Array(PARTICLE_COUNT);
    const cascadeZ = new Float32Array(PARTICLE_COUNT);
    const fallSpeed = new Float32Array(PARTICLE_COUNT);

    // Layout 2 — semantic funnel (tight vortex near the origin).
    const funnelSeed = new Float32Array(PARTICLE_COUNT);
    const funnelRadius = new Float32Array(PARTICLE_COUNT);
    const funnelY = new Float32Array(PARTICLE_COUNT);

    // Layout 3 — assembly (5 stacked vertical bars / a 3D histogram).
    const assemblyX = new Float32Array(PARTICLE_COUNT);
    const assemblyY = new Float32Array(PARTICLE_COUNT);
    const assemblyZ = new Float32Array(PARTICLE_COUNT);

    // Per-particle target hue (half cyan, half violet) for the grey→colour ramp.
    const hueR = new Float32Array(PARTICLE_COUNT);
    const hueG = new Float32Array(PARTICLE_COUNT);
    const hueB = new Float32Array(PARTICLE_COUNT);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      cascadeX[i] = (Math.random() * 2 - 1) * 6;
      cascadeZ[i] = (Math.random() * 2 - 1) * 3;
      cascadeY[i] = (Math.random() * 2 - 1) * 5;
      fallSpeed[i] = 1.4 + Math.random() * 2.2;

      funnelSeed[i] = Math.random() * Math.PI * 2;
      funnelRadius[i] = 0.15 + Math.random() * 1.6;
      funnelY[i] = (Math.random() * 2 - 1) * 0.8;

      const barIndex = Math.min(BAR_CENTERS.length - 1, Math.floor(i / PARTICLES_PER_BAR));
      assemblyX[i] = BAR_CENTERS[barIndex] + (Math.random() * 2 - 1) * 0.35;
      assemblyZ[i] = (Math.random() * 2 - 1) * 0.35;
      assemblyY[i] = Math.random() * BAR_HEIGHTS[barIndex] - 2;

      const hue = Math.random() < 0.5 ? CYAN : VIOLET;
      hueR[i] = hue.r;
      hueG[i] = hue.g;
      hueB[i] = hue.b;

      // Live buffers start at the cascade position (opens mid-rain) and grey.
      positions[i * 3] = cascadeX[i];
      positions[i * 3 + 1] = cascadeY[i];
      positions[i * 3 + 2] = cascadeZ[i];
      colors[i * 3] = GREY.r;
      colors[i * 3 + 1] = GREY.g;
      colors[i * 3 + 2] = GREY.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return {
      geometry: geo,
      cascadeX,
      cascadeZ,
      fallSpeed,
      funnelSeed,
      funnelRadius,
      funnelY,
      assemblyX,
      assemblyY,
      assemblyZ,
      hueR,
      hueG,
      hueB,
    };
  }, []);

  // The BufferGeometry is created imperatively (not via JSX), so it isn't
  // auto-disposed by R3F — dispose it explicitly on unmount.
  useEffect(() => () => geometry.dispose(), [geometry]);

  // Seed the live falling-rain buffer here (an effect, not render/useMemo —
  // refs must only be read/written outside of render).
  useEffect(() => {
    const cascadeY = cascadeYRef.current;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      cascadeY[i] = (Math.random() * 2 - 1) * 5;
    }
  }, []);

  useFrame((_state, rawDelta) => {
    if (!pointsRef.current) return;
    const delta = Math.min(0.05, rawDelta); // guard against tab-backgrounding spikes
    const cascadeY = cascadeYRef.current;

    const p = clamp01(progressRef.current.value);

    // Three crossfading phase weights across the named progress ranges.
    const wCascade = 1 - smoothstep(0.0, 0.34, p);
    const wAssembly = smoothstep(0.64, 1.0, p);
    const wFunnel = Math.max(0, 1 - wCascade - wAssembly);

    // The vortex keeps rotating continuously — a live helical spiral, not a
    // static shape — and the rain keeps falling/looping regardless of which
    // phase is currently dominant, so scrolling back never looks "frozen".
    funnelAngleRef.current += delta * 0.6;
    const angleOffset = funnelAngleRef.current;

    const colorMix = smoothstep(0.0, 0.4, p);
    const damp = 1 - Math.pow(0.001, delta); // frame-rate-independent lerp factor

    const posAttr = pointsRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = pointsRef.current.geometry.attributes.color as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const col = colAttr.array as Float32Array;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      // Continuous gravity — Phase 1's infinite rain, always simulated.
      cascadeY[i] -= fallSpeed[i] * delta;
      if (cascadeY[i] < -5) cascadeY[i] = 5;

      const ang = funnelSeed[i] + angleOffset;
      const r = funnelRadius[i];
      const fx = Math.cos(ang) * r;
      const fz = Math.sin(ang) * r;

      const ix = i * 3;
      const targetX = wCascade * cascadeX[i] + wFunnel * fx + wAssembly * assemblyX[i];
      const targetY = wCascade * cascadeY[i] + wFunnel * funnelY[i] + wAssembly * assemblyY[i];
      const targetZ = wCascade * cascadeZ[i] + wFunnel * fz + wAssembly * assemblyZ[i];

      pos[ix] += (targetX - pos[ix]) * damp;
      pos[ix + 1] += (targetY - pos[ix + 1]) * damp;
      pos[ix + 2] += (targetZ - pos[ix + 2]) * damp;

      col[ix] += (lerpNum(GREY.r, hueR[i], colorMix) - col[ix]) * damp;
      col[ix + 1] += (lerpNum(GREY.g, hueG[i], colorMix) - col[ix + 1]) * damp;
      col[ix + 2] += (lerpNum(GREY.b, hueB[i], colorMix) - col[ix + 2]) * damp;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // Gentle ambient rotation for cinematic depth — independent of scroll.
    if (groupRef.current) groupRef.current.rotation.y += delta * 0.05;
  });

  return (
    <group ref={groupRef}>
      <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          uniforms={{ uSize: { value: 7 } }}
          vertexShader={PARTICLE_VERT}
          fragmentShader={PARTICLE_FRAG}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export interface CascadeParticlesProps {
  /** Scroll progress [0..1], driven by GSAP ScrollTrigger in the parent —
   *  a plain ref (not state), read fresh every frame inside `useFrame`. */
  progressRef: RefObject<{ value: number }>;
}

/**
 * CascadeParticles — the isolated R3F Canvas. Per the workspace's WebGL-
 * isolation rule, every `three` / `@react-three/fiber` import lives in this
 * module; the parent flow component only ever passes the `progressRef`.
 */
export function CascadeParticles({ progressRef }: CascadeParticlesProps) {
  return (
    <Canvas
      camera={{ position: [0, 0, 12], fov: 50, near: 0.1, far: 100 }}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true }}
    >
      <ambientLight intensity={0.6} />
      <ParticleCloud progressRef={progressRef} />
    </Canvas>
  );
}
