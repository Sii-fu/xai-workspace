'use client';

import { useLayoutEffect, useRef } from 'react';
import { useReducedMotion } from 'framer-motion';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Brain, Play, Settings, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * @file automation-layer.tsx
 *
 * **The Automation Layer** — a full-screen, scroll-pinned sequential reveal.
 * Where Insight Flow shows raw signals distilled into a workspace, this section
 * shows the *next* step: those insights driving autonomous pipeline executions,
 * staged as a five-beat timeline (Insight → Decision → Queue → Dispatch →
 * Verify) that assembles itself under the scrollbar.
 *
 * @architecture
 *   • The section pins to the viewport while a single GSAP `ScrollTrigger`
 *     scrubs one normalised `progress` value across the whole reveal. There is
 *     no React state and no per-frame re-render — GSAP writes transforms and the
 *     SVG pulse writes attributes straight to the DOM.
 *   • A single proxy object (`{ p }`) is the source of truth for the connector:
 *     its `onUpdate` both "draws" the wave (animating `stroke-dashoffset` from
 *     the measured path length down to 0) *and* rides the glowing data pulse at
 *     the drawing tip, so the light and the line advance as one.
 *   • The five cards are revealed by `fromTo` tweens positioned along the same
 *     timeline, each firing just as the pulse reaches that card's column.
 *
 * @why-gsap
 * ScrollTrigger owns the frame-perfect `pin` + `scrub` choreography (the
 * cushioned `scrub: 1.2` easing GSAP is uniquely good at); `gsap.context()`
 * scopes every tween/trigger to this component so a single `ctx.revert()` in the
 * effect cleanup tears the whole machine down with no leaks.
 *
 * @accessibility
 * Under `prefers-reduced-motion` the pin/scrub is skipped entirely: the cards
 * render statically, the wave is shown fully drawn, and the travelling pulse is
 * omitted, degrading to a calm, legible timeline.
 */

// ─── Step model & data ────────────────────────────────────────────────────────

interface Step {
  /** Zero-padded ordinal shown as the card's eyebrow, e.g. `"01"`. */
  index: string;
  title: string;
  description: string;
  icon: LucideIcon;
  /** Persistent soft colour glow seated on the icon tile. */
  softGlow: string;
  /** Stronger colour glow applied to the whole card on hover. */
  hoverGlow: string;
  /** Bright accent the icon shifts to on hover. */
  iconHover: string;
  /** `rgba(...)` used for the radial-gradient wash that fades in on hover. */
  gradient: string;
}

/**
 * The five pipeline stages. Every colour string is written out in full (rather
 * than composed at runtime) so Tailwind's JIT compiler can statically discover
 * the arbitrary-value utilities and emit them into the bundle.
 */
const STEPS: Step[] = [
  {
    index: '01',
    title: 'Insight Synthesized',
    description: "Xai's analysis engine surfaces an anomaly, opportunity, or drift worth acting on from the live data stream.",
    icon: TrendingUp,
    softGlow: 'shadow-[0_0_20px_rgba(56,189,248,0.15)]',
    hoverGlow: 'group-hover:shadow-[0_0_35px_rgba(56,189,248,0.3)]',
    iconHover: 'group-hover:text-sky-400',
    gradient: 'rgba(56,189,248,0.14)',
  },
  {
    index: '02',
    title: 'Cognitive Decision',
    description: 'Multi-agent reasoning weighs the insight against your policies and guardrails, then approves a course of action.',
    icon: Brain,
    softGlow: 'shadow-[0_0_20px_rgba(168,85,247,0.15)]',
    hoverGlow: 'group-hover:shadow-[0_0_35px_rgba(168,85,247,0.3)]',
    iconHover: 'group-hover:text-purple-400',
    gradient: 'rgba(168,85,247,0.14)',
  },
  {
    index: '03',
    title: 'Automation Queued',
    description: 'The approved action is compiled into concrete API calls, payloads, and webhook triggers, ready to fire.',
    icon: Settings,
    softGlow: 'shadow-[0_0_20px_rgba(99,102,241,0.15)]',
    hoverGlow: 'group-hover:shadow-[0_0_35px_rgba(99,102,241,0.3)]',
    iconHover: 'group-hover:text-indigo-400',
    gradient: 'rgba(99,102,241,0.14)',
  },
  {
    index: '04',
    title: 'Execution Dispatch',
    description: 'Xai fires the payload to your endpoints, databases, and cloud services in parallel, tracking every response.',
    icon: Play,
    softGlow: 'shadow-[0_0_20px_rgba(6,182,212,0.15)]',
    hoverGlow: 'group-hover:shadow-[0_0_35px_rgba(6,182,212,0.3)]',
    iconHover: 'group-hover:text-cyan-400',
    gradient: 'rgba(6,182,212,0.14)',
  },
  {
    index: '05',
    title: 'Outcome Verified',
    description: 'Results are measured against the original intent and fed back into the loop to sharpen the next decision.',
    icon: Trophy,
    softGlow: 'shadow-[0_0_20px_rgba(16,185,129,0.15)]',
    hoverGlow: 'group-hover:shadow-[0_0_35px_rgba(16,185,129,0.3)]',
    iconHover: 'group-hover:text-emerald-400',
    gradient: 'rgba(16,185,129,0.14)',
  },
];

// ─── Connector geometry & pulse tuning ────────────────────────────────────────

/**
 * A smooth cubic-bezier sine wave authored in a `0 0 1000 100` viewBox. It
 * threads the vertical centre of the five equally-spaced cards (centres at
 * x≈100/300/500/700/900), alternately cresting above and dipping below the
 * midline. The SVG is stretched with `preserveAspectRatio="none"`, so these
 * units map onto whatever pixel width the row occupies while `getTotalLength()`
 * (which reports user units, independent of render size) stays stable.
 */
const WAVE_PATH =
  'M0,50 C60,20 160,20 250,50 C340,80 440,80 500,50 C590,20 690,20 750,50 C840,80 940,80 1000,50';

/** Timeline positions (0–1) at which each card is revealed as the pulse arrives. */
const CARD_REVEAL_AT = [0.0, 0.18, 0.38, 0.58, 0.78];

/** Number of trailing dots that form the pulse's fading comet tail. */
const TRAIL_COUNT = 16;
/** Distance (in path units) between each successive trail dot. */
const TRAIL_GAP = 8;
/** Fraction of the journey spent fading the pulse in at the start / out at the end. */
const FADE_WINDOW = 0.04;

// ─── Section ──────────────────────────────────────────────────────────────────

/**
 * **AutomationLayer** — the pinned "Automation Layer" scroll sequence. Intended
 * to be mounted directly beneath {@link InsightFlow}; it owns its own
 * `'use client'` boundary and requires no props.
 */
export function AutomationLayer() {
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const sectionRef = useRef<HTMLElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const headRef = useRef<SVGCircleElement>(null);
  const trailRefs = useRef<Array<SVGCircleElement | null>>([]);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);

  // ── GSAP pin + scrub timeline ─────────────────────────────────────────────
  // useLayoutEffect so the initial hidden states are written before the browser
  // paints (no flash of fully-assembled content before the scroll takes over).
  useLayoutEffect(() => {
    if (reducedMotion) return;

    const section = sectionRef.current;
    const path = pathRef.current;
    if (!section || !path) return;

    gsap.registerPlugin(ScrollTrigger);

    // Scope every tween + trigger to this component; ctx.revert() cleans it all.
    const ctx = gsap.context(() => {
      // Measure the path in its own user-unit space (stable across resizes) and
      // prime it as a single hidden dash so it can be "drawn" in from the start.
      const length = path.getTotalLength();
      gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });

      const cards = cardRefs.current.filter((el): el is HTMLDivElement => el !== null);
      gsap.set(cards, { autoAlpha: 0, y: 44 });

      const head = headRef.current;
      const trail = trailRefs.current;

      /**
       * Advance the connector to normalised progress `p` (0..1): retract the
       * dash offset so the stroke draws in, then seat the glowing head + comet
       * trail at the leading tip. All writes are direct DOM `setAttribute`s —
       * no React involvement — so this is cheap to run every scrubbed frame.
       */
      const draw = (p: number) => {
        path.setAttribute('stroke-dashoffset', String(length * (1 - p)));

        // Triangular fade envelope: 0 at either extreme, 1 across the middle.
        const envelope = Math.max(0, Math.min(1, p / FADE_WINDOW, (1 - p) / FADE_WINDOW));
        const headDist = p * length;

        if (head) {
          const pt = path.getPointAtLength(headDist);
          head.setAttribute('cx', pt.x.toFixed(2));
          head.setAttribute('cy', pt.y.toFixed(2));
          head.setAttribute('opacity', envelope.toFixed(3));
        }

        for (let i = 0; i < trail.length; i += 1) {
          const dot = trail[i];
          if (!dot) continue;
          const dist = headDist - (i + 1) * TRAIL_GAP;
          if (dist < 0) {
            dot.setAttribute('opacity', '0');
            continue;
          }
          const pt = path.getPointAtLength(dist);
          const falloff = 1 - i / trail.length;
          dot.setAttribute('cx', pt.x.toFixed(2));
          dot.setAttribute('cy', pt.y.toFixed(2));
          dot.setAttribute('opacity', (falloff * 0.5 * envelope).toFixed(3));
        }
      };

      draw(0);

      const proxy = { p: 0 };
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: section,
          start: 'top top',
          end: '+=200%', // length of the scroll journey the pin lasts for
          pin: true,
          scrub: 1.2, // smooth, cushioned scrubbing
        },
      });

      // Draw the wave + ride the pulse across the entire timeline.
      tl.to(proxy, { p: 1, duration: 1, onUpdate: () => draw(proxy.p) }, 0);

      // Reveal each card as the pulse reaches its column.
      cards.forEach((card, i) => {
        tl.fromTo(
          card,
          { autoAlpha: 0, y: 44 },
          { autoAlpha: 1, y: 0, duration: 0.16 },
          CARD_REVEAL_AT[i],
        );
      });
    }, section);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <section
      id="automation-layer"
      ref={sectionRef}
      className="relative flex h-screen w-full flex-col justify-center overflow-hidden border-b border-border bg-background"
    >
      <div className="relative z-20 mx-auto w-full max-w-7xl px-6">
        {/* ── Header ── */}
        <header className="mx-auto max-w-3xl text-center">
          <p className="mb-3 font-mono text-xs tracking-widest text-accent uppercase">
            Autonomous Execution
          </p>
          <h2 className="font-display text-4xl font-semibold text-foreground md:text-5xl">
            The Automation Layer
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-muted">
            Xai closes the gap between knowing and doing, routing every verified insight straight
            into governed, autonomous execution, then learning from the result in a secure feedback
            loop.
          </p>
        </header>

        {/* ── Timeline ── */}
        <div className="relative mt-16">
          {/* Connector wave — decorative, sits behind the cards (desktop only). */}
          <svg
            viewBox="0 0 1000 100"
            preserveAspectRatio="none"
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-0 left-0 z-10 hidden h-24 w-full -translate-y-1/2 md:block"
          >
            <defs>
              <linearGradient id="automation-grad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="50%" stopColor="#818CF8" />
                <stop offset="100%" stopColor="#8B5CF6" />
              </linearGradient>
            </defs>

            <path
              ref={pathRef}
              d={WAVE_PATH}
              stroke="url(#automation-grad)"
              strokeWidth={2}
              strokeLinecap="round"
              fill="none"
              style={{ filter: 'drop-shadow(0 0 6px rgba(56,189,248,0.5))' }}
            />

            {/* Travelling data pulse — head + fading comet trail (motion only). */}
            {!reducedMotion && (
              <>
                {Array.from({ length: TRAIL_COUNT }).map((_, i) => (
                  <circle
                    key={i}
                    ref={(el) => {
                      trailRefs.current[i] = el;
                    }}
                    r={2.5 * (1 - i / TRAIL_COUNT) + 1}
                    fill="#67E8F9"
                    opacity={0}
                    style={{ filter: 'drop-shadow(0 0 4px rgba(56,189,248,0.9))' }}
                  />
                ))}
                <circle
                  ref={headRef}
                  r={5}
                  fill="#A5F3FC"
                  opacity={0}
                  style={{ filter: 'drop-shadow(0 0 9px rgba(56,189,248,1))' }}
                />
              </>
            )}
          </svg>

          {/* Cards */}
          <div className="relative z-20 grid grid-cols-1 gap-6 md:grid-cols-5">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.index}
                  ref={(el) => {
                    cardRefs.current[i] = el;
                  }}
                >
                  {/* Inner card owns all styling + CSS hover micro-interactions;
                      the outer wrapper is the GSAP transform target, so the
                      scrubbed translateY never collides with the hover scale. */}
                  <article
                    className={cn(
                      'group relative h-full overflow-hidden rounded-xl border border-border/80 bg-[#12131a]/40 p-6 backdrop-blur-sm',
                      'transition-[transform,box-shadow] duration-500 hover:scale-[1.02]',
                      step.hoverGlow,
                    )}
                  >
                    {/* Colour wash — fades in on hover, tinted per step. */}
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                      style={{
                        background: `radial-gradient(circle at 50% 0%, ${step.gradient} 0%, transparent 70%)`,
                      }}
                    />

                    {/* Content */}
                    <div className="relative">
                      <div className="mb-5 flex items-center justify-between">
                        <div
                          className={cn(
                            'flex h-11 w-11 items-center justify-center rounded-lg border border-border/80 bg-background/60',
                            step.softGlow,
                          )}
                        >
                          <Icon
                            className={cn(
                              'h-5 w-5 text-muted transition-colors duration-300',
                              step.iconHover,
                            )}
                            strokeWidth={1.75}
                          />
                        </div>
                        <span className="font-mono text-xs tracking-widest text-muted/60">
                          {step.index}
                        </span>
                      </div>

                      <h3 className="mb-2 font-display text-base font-semibold text-foreground">
                        {step.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-muted">{step.description}</p>
                    </div>
                  </article>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
