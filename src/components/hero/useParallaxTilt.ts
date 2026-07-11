'use client';

import { useEffect, useRef } from 'react';

/** Normalized pointer coordinates, each axis in the range [-1, 1]. */
export interface Pointer {
  x: number;
  y: number;
}

/**
 * Tracks the cursor as normalized `[-1, 1]` coordinates for parallax/tilt.
 *
 * @architecture
 * The pointer is stored in a `ref`, not React state. Consumers sample
 * `pointer.current` inside their `useFrame` loop and lerp toward it, so the
 * continuous stream of `pointermove` events causes **zero React re-renders** —
 * all motion stays on the animation thread.
 *
 * @accessibility
 * Listeners are only attached when a fine pointer (mouse/trackpad) is present
 * (`matchMedia('(pointer: fine)')`). On touch / pointerless devices nothing is
 * attached and `pointer` stays `{0, 0}`, so the scene degrades gracefully to a
 * static, centered tilt — never 1:1 with a phantom cursor, and no errors.
 *
 * @ssr
 * All `window` / `matchMedia` access is deferred into `useEffect`, keeping the
 * hook safe to render on the server.
 *
 * @returns a stable ref holding the live normalized pointer position.
 */
export function useParallaxTilt(): React.MutableRefObject<Pointer> {
  const pointer = useRef<Pointer>({ x: 0, y: 0 });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    // Only run parallax where a precise pointing device exists.
    if (!window.matchMedia('(pointer: fine)').matches) {
      return;
    }

    const handleMove = (event: PointerEvent): void => {
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (event.clientY / window.innerHeight) * 2 - 1;
    };

    // When the cursor leaves the window, ease the target back to center.
    const handleLeave = (): void => {
      pointer.current.x = 0;
      pointer.current.y = 0;
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    window.addEventListener('pointerout', handleLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerout', handleLeave);
    };
  }, []);

  return pointer;
}
