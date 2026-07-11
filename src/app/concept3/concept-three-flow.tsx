'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CascadeParticles } from './cascade-particles';

/**
 * @file concept-three-flow.tsx
 *
 * Concept 3 — "The Particulate Cascade": a two-column scroll narrative. The
 * left column is ordinary DOM text (`sticky`, so it stays in view for the
 * whole 300vh scroll range); the right column is a `fixed` R3F canvas that
 * always fills the right half of the viewport. GSAP ScrollTrigger drives a
 * single scalar — `progressRef.current.value` — that {@link CascadeParticles}
 * reads every frame to blend its three particle layouts.
 *
 * @why-css-pin-not-gsap-pin
 * The layout brief calls for a *sticky* left column and a *fixed* right
 * column specifically (not a single GSAP-pinned flex row). CSS already pins
 * both columns for free across the 300vh scroll range, so ScrollTrigger's
 * only job here is scrubbing `progressRef` — no `pin: true` needed, which
 * avoids fighting a GSAP pin-spacer against the sticky/fixed positioning.
 *
 * @performance
 * `progressRef` is a plain mutable object, not React state — GSAP tweens its
 * `.value` property directly via the scrub, and {@link CascadeParticles}
 * polls it inside `useFrame`, so scrolling never triggers a React re-render.
 * The only React state here is `stage` (0 | 1 | 2), which changes at most
 * twice per scroll pass — an ordinary, infrequent update, not the
 * "continuous state" the workspace rule warns against.
 *
 * @accessibility
 * Under `prefers-reduced-motion`, the ScrollTrigger/GSAP setup is skipped
 * entirely; progress is pinned at 1 (the resolved "Assembly" layout) and the
 * final stage's copy is shown immediately.
 */

interface StageCopy {
  title: string;
  subtext: string;
}

const STAGE_COPY: StageCopy[] = [
  {
    title: '01 // Raw Particulate Ingest',
    subtext:
      'Messy, unorganized data points cascade into the workspace. Thousands of parallel documents and records float loosely without hierarchy.',
  },
  {
    title: '02 // Gravitational Funneling',
    subtext:
      'Semantic analysis is deployed. An invisible cognitive vortex pulls the scattered particles together, grouping concepts, identifying models, and compressing volume.',
  },
  {
    title: '03 // Structural Assembly',
    subtext:
      'Actionable analytics stabilize. The compressed coordinates rain down and self-assemble into rigid, structured visualization metrics, fully automated.',
  },
];

export function ConceptThreeFlow() {
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const containerRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef({ value: 0 });
  const [stage, setStage] = useState<0 | 1 | 2>(0);
  const displayStage = reducedMotion ? 2 : stage;

  useLayoutEffect(() => {
    if (reducedMotion) {
      // Skip GSAP entirely; pin the particle sim at its resolved end-state.
      // The displayed stage under reduced motion is derived directly from
      // `reducedMotion` at render time below — no state mirroring needed.
      progressRef.current.value = 1;
      return;
    }

    gsap.registerPlugin(ScrollTrigger);
    // TEMP DEBUG — remove before shipping.
    (window as unknown as { __ST3: typeof ScrollTrigger }).__ST3 = ScrollTrigger;

    const ctx = gsap.context(() => {
      gsap.to(progressRef.current, {
        value: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: containerRef.current,
          start: 'top top',
          end: 'bottom bottom',
          // A numeric scrub adds inertia/lag smoothing so fast scrolling
          // doesn't snap the particle sim's velocity discontinuously.
          scrub: 0.5,
          onUpdate: (self) => {
            const p = self.progress;
            const next = p < 0.335 ? 0 : p < 0.665 ? 1 : 2;
            setStage((prev) => (prev === next ? prev : next));
          },
        },
      });
    }, containerRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <div ref={containerRef} className="relative min-h-[300vh] bg-background text-foreground">
      {/* ── Left column — sticky text, pinned within the container's own scroll range. ── */}
      <div className="sticky top-0 z-10 flex h-screen w-full flex-col justify-center gap-6 border-r border-border bg-background px-8 md:w-1/2 md:px-16 lg:px-20">
        <AnimatePresence mode="wait">
          <motion.div
            key={displayStage}
            initial={reducedMotion ? undefined : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -16 }}
            transition={{ duration: 0.5, ease: 'easeInOut' }}
          >
            <p className="mb-4 font-mono text-xs tracking-[0.3em] text-accent uppercase">
              Stage {displayStage + 1} of 3
            </p>
            <h2 className="mb-4 font-display text-3xl font-bold text-foreground sm:text-4xl lg:text-5xl">
              {STAGE_COPY[displayStage].title}
            </h2>
            <p className="max-w-md text-base leading-relaxed text-muted">
              {STAGE_COPY[displayStage].subtext}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ── Right column — fixed, always fills the right half of the viewport. ── */}
      <div className="fixed inset-y-0 right-0 hidden w-1/2 md:block">
        <CascadeParticles progressRef={progressRef} />
      </div>
    </div>
  );
}
