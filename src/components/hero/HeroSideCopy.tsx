'use client';

import type { RefObject } from 'react';
import { motion, type Variants } from 'framer-motion';

// ─── Copy ─────────────────────────────────────────────────────────────────────

const HEADLINE = 'Turn raw DATA into DECISIONS.';
const SUBTEXT =
  'Xai ingests, analyzes, and acts - so your team spends less time digging and more time deciding.';

// ─── Animation variants ───────────────────────────────────────────────────────
// Independent of HeroContent's COPY_VARIANTS/timing — these fly in from the
// right on their own delayed schedule, after the central convergence settles.

const HEADLINE_VARIANTS: Variants = {
  hidden: { opacity: 0, x: 16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { delay: 0.6, duration: 0.6, ease: [0.16, 1, 0.3, 1] },
  },
};

const SUBTEXT_VARIANTS: Variants = {
  hidden: { opacity: 0, x: 16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: { delay: 0.75, duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

// Enters last, just after the subtext settles — the copy's call to action.
const BUTTON_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { delay: 0.95, duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

const BUTTON_CLASS =
  'pointer-events-auto inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3 ' +
  'text-sm font-semibold text-background shadow-lg shadow-accent/20 transition-colors ' +
  'duration-200 hover:bg-accent-light focus:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-accent/50';

// Glassmorphic secondary action — quieter than the accent-filled primary so the
// pair reads as one CTA and its lower-priority companion.
const SECONDARY_BUTTON_CLASS =
  'pointer-events-auto inline-flex items-center gap-2 rounded-full border border-border ' +
  'bg-foreground/5 px-6 py-3 text-sm font-semibold text-foreground backdrop-blur-sm ' +
  'transition-colors duration-200 hover:bg-foreground/10 focus:outline-none ' +
  'focus-visible:ring-2 focus-visible:ring-accent/50';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface HeroSideCopyProps {
  reducedMotion: boolean;
  /** Handed to the GSAP scroll transition — dissolves early in the scroll
   *  handoff alongside the eyebrow, "Pipeline" subtitle, and WebGL backdrop. */
  desktopGroupRef?: RefObject<HTMLDivElement | null>;
  /** Same early-dissolve treatment as {@link desktopGroupRef}, for the
   *  mobile/tablet stack (only one of the two is ever visible at a time). */
  mobileGroupRef?: RefObject<HTMLDivElement | null>;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * HeroSideCopy — the headline + subtext pair flanking the centered "Xai"
 * wordmark: a right-aligned headline near the eyebrow's height and a
 * right-aligned subtext near "PIPELINE", both offset into the right quadrant
 * so they read as pointing back at the convergence. Fully decorative
 * (`pointer-events-none`) and animated on its own schedule — it shares no
 * refs, variants, or timing with {@link '@/components/hero/HeroContent'},
 * so the existing centered stack's entrance is untouched.
 *
 * @responsive
 * Below `lg` there's no room beside the wordmark for a flanking box, so this
 * renders two distinct layouts rather than one reflowed element: the desktop
 * pair (`hidden lg:block`) is absolutely positioned in the right quadrant,
 * the mobile pair (`lg:hidden`) is a centered stack pinned above the fixed
 * "SCROLL" cue. Only one is ever in the DOM's live layout at a time.
 *
 * @scroll-transition
 * Both group wrappers are handed to `usePipelineScrollTransition` as
 * `fadeTargets` (see Hero.tsx), so this copy dissolves in the same
 * `0 → 0.25` scroll fraction as the eyebrow, "Pipeline" subtitle, and the
 * WebGL strand field/ribbon — one coordinated early exit, not a leftover.
 */
export function HeroSideCopy({ reducedMotion, desktopGroupRef, mobileGroupRef }: HeroSideCopyProps) {
  const initial = reducedMotion ? false : 'hidden';

  return (
    <>
      {/* Desktop: right-quadrant, flanking the wordmark. */}
      <div ref={desktopGroupRef} className="pointer-events-none absolute inset-0 z-10 hidden lg:block">
        <motion.p
          variants={HEADLINE_VARIANTS}
          initial={initial}
          animate="visible"
          className="absolute top-[38%] right-10 max-w-[420px] -translate-y-1/2 text-right font-sans text-[28px] leading-tight font-semibold text-foreground/90 xl:right-16 xl:text-[32px]"
        >
          {HEADLINE}
        </motion.p>
        <motion.p
          variants={SUBTEXT_VARIANTS}
          initial={initial}
          animate="visible"
          className="absolute top-[62%] right-10 max-w-[420px] -translate-y-1/2 text-right text-base leading-[1.6] text-muted xl:right-16 xl:text-lg"
        >
          {SUBTEXT}
        </motion.p>
        <motion.div
          variants={BUTTON_VARIANTS}
          initial={initial}
          animate="visible"
          className="absolute top-[75%] right-10 flex -translate-y-1/2 items-center gap-3 xl:right-16"
        >
          <motion.button
            type="button"
            whileHover={reducedMotion ? undefined : { scale: 1.04 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            className={BUTTON_CLASS}
          >
            View plans
          </motion.button>
          <motion.button
            type="button"
            whileHover={reducedMotion ? undefined : { scale: 1.04 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            className={SECONDARY_BUTTON_CLASS}
          >
            Watch demo
          </motion.button>
        </motion.div>
      </div>

      {/* Mobile/tablet: centered stack, clear of the fixed "SCROLL" cue below it. */}
      <div
        ref={mobileGroupRef}
        className="pointer-events-none absolute inset-x-0 bottom-28 z-10 flex flex-col items-center gap-3 px-6 text-center lg:hidden"
      >
        <motion.p
          variants={HEADLINE_VARIANTS}
          initial={initial}
          animate="visible"
          className="max-w-[90%] font-sans text-[22px] leading-tight font-semibold text-foreground/90 sm:text-2xl"
        >
          {HEADLINE}
        </motion.p>
        <motion.p
          variants={SUBTEXT_VARIANTS}
          initial={initial}
          animate="visible"
          className="max-w-[90%] text-sm leading-[1.6] text-muted sm:text-base"
        >
          {SUBTEXT}
        </motion.p>
        <motion.div
          variants={BUTTON_VARIANTS}
          initial={initial}
          animate="visible"
          className="mt-1 flex items-center justify-center gap-3"
        >
          <motion.button
            type="button"
            whileHover={reducedMotion ? undefined : { scale: 1.04 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            className={BUTTON_CLASS}
          >
            View plans
          </motion.button>
          <motion.button
            type="button"
            whileHover={reducedMotion ? undefined : { scale: 1.04 }}
            whileTap={reducedMotion ? undefined : { scale: 0.96 }}
            className={SECONDARY_BUTTON_CLASS}
          >
            Watch demo
          </motion.button>
        </motion.div>
      </div>
    </>
  );
}
