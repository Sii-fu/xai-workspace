'use client';

import { useEffect } from 'react';
import { useMotionValue, useSpring, type MotionValue } from 'framer-motion';

/** Return shape of {@link useMousePosition}. */
export interface MousePosition {
  /** Spring-smoothed X — lags naturally behind cursor, ideal for parallax. */
  x: MotionValue<number>;
  /** Spring-smoothed Y — lags naturally behind cursor, ideal for parallax. */
  y: MotionValue<number>;
  /** Raw, unsmoothed X updated on every mousemove. */
  rawX: MotionValue<number>;
  /** Raw, unsmoothed Y updated on every mousemove. */
  rawY: MotionValue<number>;
}

/**
 * Spring-damped damping: higher = less oscillation; stiffness: higher = snappier response.
 * These values produce a smooth, organic follow-through that feels intentional rather than laggy.
 */
const SPRING_CONFIG = { damping: 28, stiffness: 180, mass: 0.6 } as const;

/**
 * Tracks cursor coordinates with zero React re-renders.
 *
 * @architecture
 * All four values are Framer Motion `MotionValue` instances — they update
 * imperatively without touching React's reconciler. Components that consume
 * these values (via `useTransform`, `useMotionTemplate`, or direct `.get()` in
 * an animation loop) also stay off the re-render path.
 *
 * @optimization
 * A single passive `mousemove` listener is registered on `window`. Passive
 * listeners cannot call `preventDefault`, so the browser can parallelise
 * scroll and pointer handling on the compositor thread with no jank.
 *
 * @returns {@link MousePosition} — raw and spring-smoothed x/y MotionValues.
 */
export function useMousePosition(): MousePosition {
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, SPRING_CONFIG);
  const y = useSpring(rawY, SPRING_CONFIG);

  useEffect(() => {
    const onMove = (e: MouseEvent): void => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [rawX, rawY]);

  return { x, y, rawX, rawY };
}
