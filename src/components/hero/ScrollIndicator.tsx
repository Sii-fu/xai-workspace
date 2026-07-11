'use client';

import { motion, useScroll, useTransform } from 'framer-motion';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface ScrollIndicatorProps {
  reducedMotion: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * ScrollIndicator — the bottom-center "SCROLL" cue: spaced mono label over a
 * hand-drawn downward arrow, floating and opacity-pulsing forever until the
 * user actually scrolls.
 *
 * @optimization
 * The fade-out on scroll is driven entirely by `useScroll`/`useTransform`
 * motion values wired straight into the `style` prop. Framer Motion writes
 * the resulting opacity to the DOM node directly on every scroll tick — no
 * `useState`, so scrolling never triggers a React re-render here, per the
 * "no re-renders on continuous state" rule.
 *
 * @accessibility
 * `reducedMotion` freezes the float/pulse loop to a static frame; the
 * scroll-linked fade-out still applies since it is a one-time cue, not a
 * continuous animation.
 */
export function ScrollIndicator({ reducedMotion }: ScrollIndicatorProps) {
  const { scrollY } = useScroll();
  const opacity = useTransform(scrollY, [0, 120], [1, 0]);

  return (
    <motion.div
      style={{ opacity }}
      className="pointer-events-none fixed inset-x-0 bottom-8 z-40 flex justify-center"
    >
      <motion.div
        animate={reducedMotion ? undefined : { y: [0, 8, 0], opacity: [0.45, 1, 0.45] }}
        transition={
          reducedMotion ? undefined : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }
        }
        className="flex flex-col items-center gap-3"
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.4em] text-white/50">
          Scroll
        </span>
        <svg width="14" height="20" viewBox="0 0 14 20" fill="none" aria-hidden>
          <path
            d="M7 1v16M1 11l6 6 6-6"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-white/50"
          />
        </svg>
      </motion.div>
    </motion.div>
  );
}
