'use client';

import { useEffect, useState } from 'react';
import { motion, type Variants } from 'framer-motion';

// ─── Data ─────────────────────────────────────────────────────────────────────

const NAV_LINKS = ['Product', 'Solutions', 'Resources', 'Pricing', 'Company'] as const;

// ─── Animation variants ───────────────────────────────────────────────────────

const NAV_VARIANTS: Variants = {
  hidden: { opacity: 0, y: -16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.8, ease: [0.16, 1, 0.3, 1] } },
};

// ─── Props ────────────────────────────────────────────────────────────────────

export interface NavbarProps {
  reducedMotion: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Navbar — a minimal fixed top bar: the "Xai" logotype on the left and five
 * text-only links centered, with no background fill or border so it reads as
 * floating directly over the hero scene (and, later, over any section beneath
 * it, since it lives outside the Hero's own pinned/fading `<section>`).
 *
 * @reveal
 * Invisible on mount so it never competes with the Hero's own copy entrance.
 * It waits for the window `load` event (fonts/WebGL settled), then a fixed
 * 700ms grace period, then flips one `useState` boolean to fade + lift into
 * place. That is the only re-render this component ever causes — the reveal
 * is a single one-shot transition, not a per-frame animation.
 *
 * @interaction
 * Per-link hover (lift, cyan color shift, glowing underline) is implemented
 * as plain CSS `group-hover` transitions rather than Framer Motion gestures —
 * a discrete `:hover` state needs no JS and never touches React at all.
 */
export function Navbar({ reducedMotion }: NavbarProps) {
  const [visible, setVisible] = useState(reducedMotion);

  useEffect(() => {
    if (reducedMotion) return;

    let timeoutId: ReturnType<typeof setTimeout>;
    const revealAfterDelay = () => {
      timeoutId = setTimeout(() => setVisible(true), 700);
    };

    if (document.readyState === 'complete') {
      revealAfterDelay();
    } else {
      window.addEventListener('load', revealAfterDelay, { once: true });
    }

    return () => {
      window.removeEventListener('load', revealAfterDelay);
      clearTimeout(timeoutId);
    };
  }, [reducedMotion]);

  return (
    <motion.nav
      variants={NAV_VARIANTS}
      initial="hidden"
      animate={visible ? 'visible' : 'hidden'}
      className="fixed inset-x-0 top-0 z-50 flex h-20 items-center px-6 sm:px-10"
    >
      <span className="font-sans text-lg font-bold tracking-tight text-white">
        Xai
      </span>

      <ul className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-10 sm:flex">
        {NAV_LINKS.map((label) => (
          <li key={label} className="group relative">
            <a
              href="#"
              className="block py-1 text-sm font-medium text-white/70 transition-all duration-300 ease-out group-hover:-translate-y-0.5 group-hover:text-accent"
            >
              {label}
              <span
                aria-hidden
                className="absolute -bottom-0.5 left-0 h-px w-full origin-left scale-x-0 bg-accent transition-transform duration-300 ease-out group-hover:scale-x-100"
                style={{ boxShadow: '0 0 8px 1px rgba(56,189,248,0.55)' }}
              />
            </a>
          </li>
        ))}
      </ul>
    </motion.nav>
  );
}
