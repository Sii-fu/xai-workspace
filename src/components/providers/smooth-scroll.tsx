'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ReactLenis, type LenisRef } from 'lenis/react';
import 'lenis/dist/lenis.css';

/**
 * @file smooth-scroll.tsx
 *
 * **SmoothScrollProvider** — wraps the whole app in a single Lenis instance to
 * deliver premium, cushioned inertia scrolling (Apple / Stripe-style glide)
 * across every section: Hero, Insight Flow, Automation Layer, and the Dashboard.
 *
 * @architecture
 * `<ReactLenis root>` installs Lenis on the document scroller, so all existing
 * `position: fixed` overlays, `100vh` sections, and the GSAP-pinned scenes keep
 * working unchanged — Lenis virtualises the native scroll position rather than
 * relocating content into a transformed wrapper.
 *
 * @gsap-sync
 * The single hardest requirement is that Lenis and GSAP ScrollTrigger advance on
 * the *same* clock; two independent RAF loops produce visible jitter on the
 * pinned Insight Flow / Automation Layer scrubs. So we:
 *   1. Disable Lenis's own RAF (`autoRaf: false`) — GSAP's ticker becomes the
 *      sole driver, calling `lenis.raf(time)` once per frame.
 *   2. Turn off GSAP's lag smoothing so a stutter never desyncs the two.
 *   3. Forward every Lenis `scroll` event into `ScrollTrigger.update`, keeping
 *      all pinned triggers frame-locked to the smoothed scroll position.
 *
 * @accessibility
 * Individual scenes already honour `prefers-reduced-motion` for their own
 * animations; Lenis's easing here only softens the scroll itself and leaves the
 * document's scroll semantics (anchors, focus, scrollbar) intact.
 */
export interface SmoothScrollProviderProps {
  children: ReactNode;
}

export function SmoothScrollProvider({ children }: SmoothScrollProviderProps) {
  const lenisRef = useRef<LenisRef>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    /** Advance Lenis from GSAP's ticker. GSAP passes seconds; Lenis wants ms. */
    const update = (time: number) => {
      lenisRef.current?.lenis?.raf(time * 1000);
    };

    gsap.ticker.add(update);
    // Never "catch up" after a frame drop — that would jump Lenis out of sync.
    gsap.ticker.lagSmoothing(0);

    // Keep every pinned ScrollTrigger locked to the smoothed scroll position.
    const lenis = lenisRef.current?.lenis;
    lenis?.on('scroll', ScrollTrigger.update);

    return () => {
      gsap.ticker.remove(update);
      lenis?.off('scroll', ScrollTrigger.update);
    };
  }, []);

  return (
    <ReactLenis
      root
      ref={lenisRef}
      options={{
        duration: 1.2, // The duration of the glide transition (in seconds)
        lerp: 0.08, // Linear interpolation factor (lower = smoother, higher = more immediate)
        infinite: false,
        syncTouch: true, // Smooth scrolling on trackpads / touch screens
        autoRaf: false, // GSAP's ticker drives the RAF loop instead (see @gsap-sync)
      }}
    >
      {children}
    </ReactLenis>
  );
}
