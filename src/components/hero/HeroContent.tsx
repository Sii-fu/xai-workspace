'use client';

import type { RefObject } from 'react';
import { motion, type Variants } from 'framer-motion';
import { Fraunces, JetBrains_Mono } from 'next/font/google';

// ─── Fonts ────────────────────────────────────────────────────────────────────

const fraunces = Fraunces({ subsets: ['latin'], display: 'swap', axes: ['opsz'] });
const jetbrainsMono = JetBrains_Mono({ subsets: ['latin'], weight: ['500'], display: 'swap' });

// ─── Animation variants ───────────────────────────────────────────────────────

const COPY_VARIANTS: Variants = {
  hidden: { opacity: 0, y: 24 },
  visible: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay, duration: 1, ease: [0.16, 1, 0.3, 1] },
  }),
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface HeroContentProps {
  reducedMotion: boolean;
  /** Handed to the GSAP scroll transition — the element that scales past the viewport. */
  wordmarkRef?: RefObject<HTMLSpanElement | null>;
  /** Handed to the GSAP scroll transition — dissolves early in the scroll handoff. */
  eyebrowRef?: RefObject<HTMLParagraphElement | null>;
  /** Handed to the GSAP scroll transition — dissolves early in the scroll handoff. */
  subtitleRef?: RefObject<HTMLSpanElement | null>;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * HeroContent — the entire centered hero stack: eyebrow → glowing "Xai" wordmark →
 * "PIPELINE" → headline → supporting line → CTAs, all centered in the middle of
 * the viewport over the fiber-optic scene.
 *
 * @typography
 * Three roles only: eyebrow in JetBrains Mono, headline in Fraunces (serif), and
 * the wordmark/body in the project's existing sans. The "Xai" wordmark glow is a
 * layered `text-shadow` bloom (DOM text isn't touched by the canvas Bloom pass).
 *
 * @animation
 * A staggered entrance via framer-motion; the CTAs use `whileHover` scale +
 * brightness/glow (compositor-only, no layout shift). `reducedMotion` renders the
 * final state with no entrance.
 */
export function HeroContent({ reducedMotion, wordmarkRef, eyebrowRef, subtitleRef }: HeroContentProps) {
  const initial = reducedMotion ? false : 'hidden';

  return (
    /*
     * The parent overlay in Hero.tsx is:
     *   <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6">
     *
     * That already handles centering. This div just stacks children top-to-bottom.
     * `flex flex-col items-center` is what makes the XAI wordmark and everything
     * below it sit dead-center horizontally and vertically on screen.
     */
    <div className="flex w-full max-w-4xl flex-col items-center text-center">

      {/* Eyebrow */}
      <motion.p
        ref={eyebrowRef}
        variants={COPY_VARIANTS}
        initial={initial}
        animate="visible"
        custom={0.1}
        className={`${jetbrainsMono.className} mb-4 text-[11px] uppercase tracking-[0.32em] text-accent sm:text-xs`}
      >
        Xai Intelligence Workspace
      </motion.p>

      {/* XAI glowing wordmark — dead-center on screen; scaled past the viewport
          by the GSAP scroll transition (see usePipelineScrollTransition). */}
      <motion.span
        ref={wordmarkRef}
        variants={COPY_VARIANTS}
        initial={initial}
        animate="visible"
        custom={0.5}
        className="font-sans font-bold leading-[0.9] tracking-tight text-white"
        style={{
          fontSize: 'clamp(5rem, 13vw, 10rem)',
          textShadow:
            '0 0 22px rgba(255,255,255,0.5), 0 0 60px #3B82F6, 0 0 120px #3B82F6',
          willChange: 'transform',
        }}
      >
        Xai
      </motion.span>

      <motion.span
        ref={subtitleRef}
        variants={COPY_VARIANTS}
        initial={initial}
        animate="visible"
        custom={0.26}
        className="mt-3 text-sm font-medium uppercase tracking-[0.5em] text-white/50 sm:text-base"
      >
        Pipeline
      </motion.span>



    </div >
  );
}
