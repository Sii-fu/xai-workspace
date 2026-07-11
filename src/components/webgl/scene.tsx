'use client';

import { useState, useEffect, Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { type MotionValue } from 'framer-motion';
import { Particles } from './particles';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SceneProps {
  /** Spring-smoothed cursor X forwarded from {@link useMousePosition}. */
  mouseX: MotionValue<number>;
  /** Spring-smoothed cursor Y forwarded from {@link useMousePosition}. */
  mouseY: MotionValue<number>;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Client-side safe WebGL scene wrapper.
 *
 * @architecture
 * This component is the **only** entry point into the R3F / Three.js universe.
 * All `@react-three/fiber` and `three` imports remain isolated here and in
 * `particles.tsx` — they are never imported by DOM layout components, keeping
 * the WebGL and React DOM reconcilers cleanly separated.
 *
 * @hydration-safety
 * `Canvas` from `@react-three/fiber` calls WebGL APIs when it mounts.
 * WebGL is unavailable during Next.js server-side rendering, so mounting
 * `Canvas` before the client hydrates would throw.
 *
 * The `mounted` guard defers the Canvas to the first client-side effect.
 * On the server render (and during React hydration) this component returns
 * `null`, preventing any WebGL calls. After `useEffect` fires, the Canvas
 * mounts on the live DOM — at which point `window.WebGLRenderingContext`
 * is guaranteed to exist.
 *
 * @layout
 * The canvas sits `absolute inset-0` inside a `relative` parent container,
 * filling it completely without contributing to document flow. DOM copy layers
 * in the parent stack above it via `z-index`.
 *
 * @performance
 * - `antialias: false` — avoids MSAA multisampling on a fine particle field
 *   where it provides no visible improvement.
 * - `alpha: true` — transparent background so the CSS `bg-background` shows
 *   through without a conflicting WebGL clear color.
 * - `dpr={[1, 1.5]}` — caps device pixel ratio to 1.5× on high-DPI screens,
 *   reducing fill rate by ~44% compared to native 2× retina.
 */
export function Scene({ mouseX, mouseY }: SceneProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  return (
    <Canvas
      className="absolute inset-0"
      camera={{ position: [0, 0, 10], fov: 60, near: 0.1, far: 100 }}
      gl={{ antialias: false, alpha: true }}
      dpr={[1, 1.5]}
    >
      <Suspense fallback={null}>
        <Particles mouseX={mouseX} mouseY={mouseY} />
      </Suspense>
    </Canvas>
  );
}
