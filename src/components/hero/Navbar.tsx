'use client';

import { useEffect, useState } from 'react';
import { motion, type Variants } from 'framer-motion';
import { useLenis } from 'lenis/react';

// ─── Data ─────────────────────────────────────────────────────────────────────

/**
 * Each link resolves to a scroll `target` the click handler knows how to reach:
 *   • `{ type: 'top' }`     — the very top of the page (the Hero).
 *   • `{ type: 'section' }` — a point *inside* a section, expressed as a
 *     `progress` fraction of that section's scrollable length:
 *        0   → the section's very first frame (its top hits the viewport top),
 *        1   → its very last frame,
 *        0.5 → exactly halfway through.
 *     For the pinned Insight Flow (a tall 460vh scroll), `progress` maps 1:1
 *     onto the GSAP scrub `progress` that drives the 3D story, so it is the
 *     single knob for landing on an exact beat:
 *        ~0.00–0.30 → "Ingest" (particle storm → tornado),
 *        ~0.30–0.76 → "Analyze" (stream enters the core),
 *        ~0.76–1.00 → "Generate" (dashboard reveal / live-demo).
 *     For short (≈one-viewport) sections like Automation Layer the scrollable
 *     length is ~0, so any `progress` simply lands at the section top.
 *
 * ⇢ To retune where a link drops the user, edit only its `progress` number.
 */
type NavTarget = { type: 'top' } | { type: 'section'; id: string; progress: number };

interface NavLink {
  label: string;
  target: NavTarget;
}

const NAV_LINKS: NavLink[] = [
  { label: 'Product', target: { type: 'top' } },
  // Land a little way into the Ingest beat so the tornado is forming, not the
  // bare first frame. Nudge this up/down to taste (0 = very start of Ingest).
  { label: 'How It Works', target: { type: 'section', id: 'insight-flow', progress: 0.12 } },
  // End of the scrub — the generated dashboard / live-demo is fully revealed.
  { label: 'View Demo', target: { type: 'section', id: 'insight-flow', progress: 1 } },
  { label: 'Automation Layer', target: { type: 'section', id: 'automation-layer', progress: 0.5 } },
  { label: 'About', target: { type: 'section', id: 'automation-layer', progress: 1 } },
];

// ─── Animation variants ───────────────────────────────────────────────────────

const NAV_VARIANTS: Variants = {
  hidden: { opacity: 0, y: -16 },
  visible: { opacity: 1, y: 0, transition: { duration: 5, ease: [0.16, 1, 0.3, 1] } },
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
 *
 * @navigation
 * Links are anchors driving a smooth, JS-computed scroll rather than native
 * hash jumps. Section targets are measured live from the DOM (`getBoundingClientRect`
 * + `scrollY`) at click time, so they stay correct regardless of the pinned
 * Insight Flow's tall scroll length or the current scroll position. A
 * `section-end` target lands scroll at the section's *last* frame — for the
 * pinned Insight Flow that is exactly where its generated dashboard demo has
 * finished revealing.
 */
export function Navbar({ reducedMotion }: NavbarProps) {
  const [visible, setVisible] = useState(reducedMotion);
  const lenis = useLenis();

  /**
   * Smooth-scroll to an absolute Y. Routes through Lenis when available so the
   * jump inherits the same cushioned inertia as wheel scrolling (rather than a
   * native `scrollTo` that would fight Lenis's virtualised position); falls back
   * to the native API before Lenis mounts. Reduced motion jumps instantly.
   */
  const scrollToY = (y: number) => {
    const top = Math.max(0, Math.round(y));
    if (lenis) {
      // `duration` (seconds) sets how long the glide to the target takes —
      // bump this for a slower, more deliberate travel. Skipped under reduced
      // motion, where `immediate` jumps straight there.
      lenis.scrollTo(top, { immediate: reducedMotion, duration: 1.5 });
    } else {
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  };

  const handleNav = (target: NavTarget) => {
    if (target.type === 'top') {
      scrollToY(0);
      return;
    }

    const el = document.getElementById(target.id);
    if (!el) return;

    // A section's scrollable length is its full height minus one viewport (the
    // range over which a pinned scrub runs from progress 0 → 1). Landing Y is
    // the section top plus that fraction, so `progress` is the single dial for
    // hitting an exact beat. Clamp to [0, 1] so out-of-range values stay safe.
    const top = el.getBoundingClientRect().top + window.scrollY;
    const scrollable = Math.max(0, el.offsetHeight - window.innerHeight);
    const p = Math.min(1, Math.max(0, target.progress));
    scrollToY(top + p * scrollable);
  };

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
        {NAV_LINKS.map(({ label, target }) => (
          <li key={label} className="group relative">
            <a
              href="#"
              onClick={(e) => {
                e.preventDefault();
                handleNav(target);
              }}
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
