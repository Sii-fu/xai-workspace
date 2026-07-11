'use client';

import { useLayoutEffect, type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PipelineTransitionRefs {
  /** The Hero `<section>` itself — becomes the pin trigger and the final dissolve target. */
  section: RefObject<HTMLElement | null>;
  /** The "Xai" wordmark — the element that scales past the viewport. */
  wordmark: RefObject<HTMLElement | null>;
  /** Everything that should dissolve early: eyebrow, "Pipeline" subtitle, WebGL backdrop, glow. */
  fadeTargets: RefObject<HTMLElement | null>[];
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

/**
 * usePipelineScrollTransition — the cinematic Hero → "How It Works" handoff.
 *
 * @architecture
 * One pinned, scrub-linked `ScrollTrigger` drives a single GSAP timeline over
 * ~850px of scroll. `pin: true` with `pinSpacing: false` is the load-bearing
 * detail: it pins the Hero in place *without* reserving extra scroll space,
 * so the next section is already sliding up directly behind the pinned Hero
 * for the entire scroll range — the closing opacity fade genuinely uncovers
 * it rather than cutting to it.
 *
 * Timeline shape (fractions of the pinned scroll distance):
 *   0.00 → 0.25  eyebrow / "Pipeline" subtitle / WebGL strand field / glow
 *                fade out, while the wordmark starts its scale-up.
 *   0.25 → 0.85  the wordmark accelerates (power2.in) past the viewport.
 *   0.85 → 1.00  the whole Hero section dissolves, revealing the section
 *                already in place behind it.
 *
 * @why-transform-and-opacity-only
 * A literal "letters as a cutout mask" reveal is possible via an animated
 * SVG `<mask>`, but a full-viewport mask whose content resizes forces the
 * browser to re-rasterize the mask layer every frame — a real risk to the
 * required steady 60fps. Scaling and fading the wordmark itself only ever
 * touches `transform` and `opacity`, both compositor-only, so the swipe stays
 * cheap regardless of viewport size while still reading as "the letters
 * swallow the screen."
 *
 * @accessibility
 * Under `reducedMotion` this hook is a no-op — no pin, no scale, no
 * ScrollTrigger — the section behaves as an ordinary static block.
 */
export function usePipelineScrollTransition(
  refs: PipelineTransitionRefs,
  reducedMotion: boolean,
): void {
  useLayoutEffect(() => {
    if (reducedMotion) return;

    const section = refs.section.current;
    const wordmark = refs.wordmark.current;
    if (!section || !wordmark) return;

    const fadeEls = refs.fadeTargets
      .map((ref) => ref.current)
      .filter((el): el is HTMLElement => el !== null);

    gsap.registerPlugin(ScrollTrigger);

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: section,
        start: 'top top',
        end: '+=850',
        scrub: 0.4,
        pin: true,
        pinSpacing: false,
        anticipatePin: 1,
      },
    });

    tl.to(fadeEls, { opacity: 0, y: -24, duration: 0.25, ease: 'power1.out' }, 0)
      .to(wordmark, { scale: 3, duration: 0.25, ease: 'power1.in' }, 0)
      .to(wordmark, { scale: 20, duration: 0.6, ease: 'power2.in' }, 0.25)
      .to(section, { opacity: 0, duration: 0.15, ease: 'power1.in' }, 0.85);

    return () => {
      tl.scrollTrigger?.kill();
      tl.kill();
    };
  }, [refs, reducedMotion]);
}
