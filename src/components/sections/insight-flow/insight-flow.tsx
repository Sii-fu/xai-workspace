'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion';
import { X } from 'lucide-react';
import { InsightFlowScene } from './insight-flow-scene';
import { ScrollAnnotationLabel } from './scroll-annotation-label';
import { Dashboard } from '../dashboard';

/**
 * @file insight-flow.tsx
 *
 * The Insight Flow section — a full-screen, scroll-pinned sequence that tells
 * one continuous story: **Ingest Data → Analyze with AI → Generate Insight**.
 * It is designed to land immediately after the Hero's pinned parallax handoff,
 * so it behaves as an ordinary in-flow section that establishes its *own* pin
 * once its top reaches the top of the viewport.
 *
 * @architecture
 *   • {@link InsightFlowScene} — an isolated vanilla Three.js engine renders the
 *     fragment-storm → tornado → machine. It exposes one scalar input,
 *     `setProgress(0..1)`, so the whole 3D transformation is a pure function of
 *     scroll.
 *   • GSAP ScrollTrigger pins the viewport-sized stage and scrubs a single
 *     `progress` value into the engine and into a Framer Motion `MotionValue`.
 *   • Framer Motion consumes that `MotionValue` (via `useTransform`) to fade the
 *     three phase captions in/out and to reveal the DOM {@link InsightDashboard}
 *     beneath the module — no React state, no per-frame re-render.
 *
 * @why-two-libraries
 * GSAP ScrollTrigger owns the *timeline* (frame-perfect `scrub` pin choreography
 * that Framer Motion's velocity-based scroll cannot match), while Framer Motion
 * owns *micro-interactions and layout* (hover, tab cross-fade, the dashboard
 * reveal) where its declarative `whileHover` / `layoutId` shine. Each is used
 * for exactly what it is best at.
 *
 * @accessibility
 * Under `prefers-reduced-motion` the pin, scrub and 3D dive are skipped: the
 * engine is parked at a representative frame and the dashboard is shown
 * statically, so the section degrades to a calm, legible product panel.
 */

// ─── Phase caption data ───────────────────────────────────────────────────────

interface Phase {
  index: string;
  title: string;
  body: string;
  /** Progress window [in, hold-start, hold-end, out] the caption is visible for. */
  window: [number, number, number, number];
}

const PHASES: Phase[] = [
  {
    index: '01',
    title: 'Ingest Data',
    // Present the whole time the scattered points are forming the tornado.
    body: 'Thousands of scattered signals, raw and unstructured, pulled into a single organized stream.',
    window: [0.0, 0.04, 0.26, 0.32],
  },
  {
    index: '02',
    title: 'Analyze with AI',
    // Appears the moment the data starts entering the module, and holds all the
    // way through the intake, the full 360° spin, and the module's ascent.
    body: 'The stream enters the Xai core, where every signal is parsed, weighed, and distilled into meaning.',
    window: [0.3, 0.36, 0.7, 0.76],
  },
  {
    index: '03',
    title: 'Generate Insight',
    // Appears only once the dashboard has flipped up to face the viewer.
    body: "What comes out isn't more data, it's a workspace of charts, signals, and automations, ready to act on.",
    window: [0.8, 0.87, 0.99, 1.02],
  },
];

// ─── Scroll annotation labels ─────────────────────────────────────────────────

/**
 * Each phase owns a slice of the single global `progress` timeline. Label
 * `triggerRange`s are authored in each section's *local* 0–1 scope and mapped
 * onto these slices, so the placement data reads independently of where the
 * phase sits in the pinned scroll. Slices mirror the scene's story sub-ranges
 * (see InsightFlowScene.setProgress): ingest 0–0.3, analyze 0.3–0.76, generate
 * 0.76–1.0 — so e.g. "Converging" fires exactly as the funnel draws the field in.
 */
const SECTION_RANGES: Record<'ingest' | 'analyze' | 'generate', [number, number]> = {
  ingest: [0.0, 0.3],
  analyze: [0.3, 0.76],
  generate: [0.76, 1.0],
};

interface AnnotationSpec {
  text: string;
  /** Fallback anchor for either end of the travel when start/end is unspecified. */
  position: { x: string; y: string };
  /** The `%` point the label fades *in at*, and drifts from. Defaults to `position`. */
  startPosition?: { x: string; y: string };
  /** The `%` point the label drifts to, and fades *out at*. Defaults to `position`. */
  endPosition?: { x: string; y: string };
  /** Local `[fadeIn, fadeOut]` fraction of the section's scroll slice. */
  triggerRange: [number, number];
  section: keyof typeof SECTION_RANGES;
  /** Animated font-size in px, `{ from → to }` across the visible window. */
  size?: { from?: number; to?: number };
  /** Px micro-offset layered onto the fade-in, on top of the `%` travel (default `{ y: 10 }`). */
  enter?: { x?: number; y?: number };
  /** Px micro-offset layered onto the fade-out, on top of the `%` travel (default `{ y: -10 }`). */
  exit?: { x?: number; y?: number };
  persistent?: boolean;
  /** Dropped on narrow viewports to keep ≤2 labels legible over a stacked scene. */
  hideOnMobile?: boolean;
}

/**
 * Every field below is freely editable per label. The label fades in at
 * `startPosition` and drifts *continuously* to `endPosition` across its whole
 * visible window, then fades out there — one steady traverse:
 *   • startPosition — the `%` point it fades in at (and drifts from).
 *   • endPosition   — the `%` point it drifts to (and fades out at).
 *   • position      — fallback anchor for either end if start/end is omitted.
 *   • triggerRange  — [fadeIn, fadeOut] in the section's local 0–1 scroll.
 *   • size          — { from, to } px; the text tweens between these while shown.
 *   • enter / exit  — px micro-offsets layered on top of the `%` travel.
 */
const ANNOTATIONS: AnnotationSpec[] = [
  // ── 01 · Ingest — labels ring the particle field, then collapse to centre. ──
  { section: 'ingest', text: 'Unstructured signals', position: { x: '35%', y: '35%' }, startPosition: { x: '20%', y: '30%' }, endPosition: { x: '50%', y: '48%' }, triggerRange: [0.3, 0.8], size: { from: 35, to: 12 }, enter: { x: -50, y: 0 }, exit: { x: 50, y: 20 } },
  { section: 'ingest', text: 'Event logs', position: { x: '70%', y: '20%' }, startPosition: { x: '82%', y: '16%' }, endPosition: { x: '58%', y: '30%' }, triggerRange: [0.4, 0.9], size: { from: 38, to: 18 }, enter: { x: -50, y: 0 }, exit: { x: -50, y: 0 }, hideOnMobile: true },
  { section: 'ingest', text: 'Documents', position: { x: '35%', y: '65%' }, startPosition: { x: '22%', y: '72%' }, endPosition: { x: '50%', y: '52%' }, triggerRange: [0.5, 1], size: { from: 35, to: 15 }, enter: { x: 0, y: 20 }, exit: { x: 50, y: -50 }, hideOnMobile: true },
  { section: 'ingest', text: 'Metrics stream', position: { x: '65%', y: '60%' }, startPosition: { x: '78%', y: '76%' }, endPosition: { x: '52%', y: '52%' }, triggerRange: [0.4, 1], size: { from: 30, to: 15 }, enter: { x: 0, y: 20 }, exit: { x: -50, y: -70 }, hideOnMobile: true },
  { section: 'ingest', text: 'Converging', position: { x: '70%', y: '50%' }, startPosition: { x: '90%', y: '50%' }, endPosition: { x: '70%', y: '50%' }, triggerRange: [0.75, 1.9], size: { from: 15, to: 45 }, enter: { x: 0, y: 14 }, exit: { x: 0, y: 0 } },

  // ── 02 · Analyze — labels run down the funnel; the Core label is persistent. ──
  { section: 'analyze', text: 'Parsing structure', position: { x: '45%', y: '10%' }, startPosition: { x: '23%', y: '45%' }, endPosition: { x: '35%', y: '45%' }, triggerRange: [0.0, 0.9], size: { from: 14, to: 24 }, enter: { x: 20, y: 0 }, exit: { x: 0, y: -12 }, hideOnMobile: true },
  { section: 'analyze', text: 'Pattern detection', position: { x: '45%', y: '30%' }, startPosition: { x: '25%', y: '50%' }, endPosition: { x: '35%', y: '50%' }, triggerRange: [0.3, 0.9], size: { from: 14, to: 24 }, enter: { x: 20, y: 0 }, exit: { x: 0, y: -12 } },
  // Pinned to the *left edge* of the Xai core (Section 02). It must stay clear
  // of the Section 03 dashboard's Active Run-Times donut, which occupies the
  // right ~40% of the frame — previously this sat at 65–72% and, being
  // persistent, lingered on top of the donut's "168 active nodes" readout.
  // { section: 'analyze', text: 'Xai Core — Analysis Engine', position: { x: '33%', y: '55%' }, startPosition: { x: '26%', y: '55%' }, triggerRange: [0.35, 1.0], size: { from: 15, to: 20 }, enter: { x: -20, y: 0 }, persistent: true },
  // { section: 'analyze', text: 'Noise removed', position: { x: '50%', y: '65%' }, startPosition: { x: '50%', y: '58%' }, endPosition: { x: '50%', y: '72%' }, triggerRange: [0.5, 0.7], size: { from: 14, to: 17 }, enter: { x: 0, y: 12 }, exit: { x: 0, y: -12 }, hideOnMobile: true },
  // { section: 'analyze', text: 'Signal retained', position: { x: '50%', y: '75%' }, startPosition: { x: '50%', y: '68%' }, endPosition: { x: '50%', y: '84%' }, triggerRange: [0.75, 0.95], size: { from: 14, to: 18 }, enter: { x: 0, y: 12 }, exit: { x: 0, y: -12 }, hideOnMobile: true },

  // // ── 03 · Generate — sparse pointers onto real dashboard elements. ──
  // { section: 'generate', text: 'Live metrics', position: { x: '38%', y: '38%' }, startPosition: { x: '38%', y: '30%' }, endPosition: { x: '38%', y: '46%' }, triggerRange: [0.1, 0.3], size: { from: 13, to: 16 }, enter: { x: 0, y: 10 }, exit: { x: 0, y: -10 } },
  // { section: 'generate', text: 'Active agents', position: { x: '15%', y: '45%' }, startPosition: { x: '8%', y: '45%' }, endPosition: { x: '22%', y: '45%' }, triggerRange: [0.3, 0.5], size: { from: 13, to: 16 }, enter: { x: -20, y: 0 }, exit: { x: -12, y: 0 }, hideOnMobile: true },
  // { section: 'generate', text: 'Next action, automatically', position: { x: '50%', y: '90%' }, startPosition: { x: '50%', y: '96%' }, endPosition: { x: '50%', y: '82%' }, triggerRange: [0.7, 0.95], size: { from: 14, to: 18 }, enter: { x: 0, y: 12 }, exit: { x: 0, y: -12 } },
];

// ─── Caption (isolated so each gets its own useTransform hooks) ────────────────

function PhaseCaption({
  phase,
  progress,
}: {
  phase: Phase;
  progress: ReturnType<typeof useMotionValue<number>>;
}) {
  const [a, b, c, d] = phase.window;
  const opacity = useTransform(progress, [a, b, c, d], [0, 1, 1, 0]);
  const y = useTransform(progress, [a, b, c, d], [28, 0, 0, -28]);

  return (
    <motion.div
      style={{ opacity, y }}
      className="pointer-events-none absolute inset-x-0 top-[14vh] z-20 flex flex-col items-start px-6 text-center"
    >
      <span className="mb-3 font-mono text-xs tracking-[0.35em] text-accent uppercase">
        {phase.index} — Insight Flow
      </span>
      <h2 className="mb-3 font-display text-4xl font-bold text-foreground sm:text-5xl lg:text-6xl">
        {phase.title}
      </h2>
      <p className="text-start max-w-xl text-sm leading-relaxed text-muted sm:text-base">{phase.body}</p>
    </motion.div>
  );
}

// ─── Generated-dashboard showcase ─────────────────────────────────────────────

/**
 * The "Generate Insight" payoff: two real product screenshots
 * (`/public/image.png` + `/public/image2.png`) staged on the right of the frame
 * like a hardware/product shot — a primary dashboard in front and a second view
 * peeking out behind it, both tilted in a shared 3D perspective. This is what
 * the phase's copy points at: the Xai core *generating* a workspace the user can
 * act on.
 *
 * @motion
 * The whole cluster's reveal (fade + slide-up) is owned by the parent wrapper.
 * Here we drive two things: the *back* screen's "emergence" (as the Generate
 * phase completes it slides up-left out from behind the front screen and fades
 * in, so the second view reads as freshly authored rather than pre-placed), and
 * a cursor-reactive parallax tilt — while hovered, both screens lean together
 * toward the pointer on a shared 3D perspective and spring back on leave. All of
 * it is `useMotionValue` / `useSpring` / `useTransform` — no state, no per-frame
 * re-render.
 *
 * @accessibility
 * Under reduced motion both screens are shown statically at their resting
 * offsets, so the product payoff is still delivered without any scrub.
 */
function DashboardShowcase({
  progress,
  reducedMotion,
  onDemo,
}: {
  progress: ReturnType<typeof useMotionValue<number>>;
  reducedMotion: boolean;
  onDemo: () => void;
}) {
  /** Shared perspective tilt (deg) — both screens face slightly to the left. */
  const TILT = -16;

  // Back screen emerges up-left from behind the front one as the phase lands.
  const backOpacity = useTransform(progress, [0.8, 0.92], [0, 0.92]);
  const backX = useTransform(progress, [0.8, 0.98], ['0%', '-26%']);
  const backY = useTransform(progress, [0.8, 0.98], ['0%', '-13%']);

  // ── Cursor-reactive parallax tilt ────────────────────────────────────────
  // The pointer's position over the cluster (normalised to −0.5..0.5 on each
  // axis) feeds two springs; the whole 3D group leans *toward* the cursor and
  // eases back to rest on leave. Everything below is `useMotionValue` /
  // `useSpring` — cursor movement drives the transform imperatively and never
  // triggers a React re-render, per the project's performance guidelines.
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springCfg = { stiffness: 150, damping: 18, mass: 0.6 };
  // Base left-facing tilt (TILT) plus a ±10° lean tracking the cursor's X; the
  // vertical lean is inverted so the top edge dips away as the cursor rises.
  const rotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [TILT - 10, TILT + 10]), springCfg);
  const rotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [10, -10]), springCfg);

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    pointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };
  const handlePointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center justify-end pr-[4vw] sm:pr-[6vw]">
      <div
        onPointerMove={reducedMotion ? undefined : handlePointerMove}
        onPointerLeave={reducedMotion ? undefined : handlePointerLeave}
        className={[
          'relative w-[82vw] max-w-[980px] min-w-[280px] sm:w-[64vw]',
          reducedMotion ? '' : 'pointer-events-auto',
        ].join(' ')}
        style={{ perspective: 1700 }}
      >
        {/* Ambient glow seating the product in the scene. */}
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-10 rounded-[40px] bg-accent/10 blur-3xl"
        />

        {/* 3D tilt group — both screens share one perspective and lean together
            toward the cursor. Static (base tilt only) under reduced motion. */}
        <motion.div
          style={
            reducedMotion
              ? { rotateY: TILT, transformStyle: 'preserve-3d' }
              : { rotateX, rotateY, transformStyle: 'preserve-3d' }
          }
          className="relative"
        >
          {/* Back screen — the second generated view; slides out from behind. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img
            src="/image2.png"
            alt=""
            aria-hidden
            draggable={false}
            style={
              reducedMotion
                ? { transform: 'translate(-24%, -13%) scale(0.9)', opacity: 0.9 }
                : { scale: 0.9, x: backX, y: backY, opacity: backOpacity }
            }
            className="absolute top-0 left-0 h-auto w-full rounded-xl ring-1 shadow-2xl ring-white/10"
          />

          {/* Front screen — the primary generated dashboard, on top. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <motion.img
            src="/image.png"
            alt="Xai intelligence workspace — generated dashboard"
            draggable={false}
            className="relative h-auto w-full rounded-xl ring-1 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.85)] ring-white/15"
          />
        </motion.div>

        {/* View Live Demo — flat (untilted), sits outside the tilt group and is
            pinned to the cluster corner so it stays readable at any lean. */}
        <button
          type="button"
          onClick={onDemo}
          className="pointer-events-auto absolute right-4 bottom-4 z-10 rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-[#0A0E14] shadow-lg transition-transform hover:scale-[1.03] active:scale-95"
        >
          View Live Demo
        </button>
      </div>
    </div>
  );
}

// ─── Floating live-demo modal ─────────────────────────────────────────────────

/**
 * A floating, in-page window that mounts the real {@link Dashboard} on top of
 * the Insight Flow stage — no route change. The user opens it from "View Live
 * Demo", inspects the interactive workspace, and dismisses it (corner ✕, the
 * backdrop, or Esc) to drop straight back onto the pinned scroll where they
 * left off.
 *
 * @architecture
 * Rendered as a `fixed inset-0` overlay so it escapes the pinned/transformed
 * stage's stacking context and always fills the viewport. The dashboard is
 * embedded with `h-full` (overriding its default `h-screen`) so it fits the
 * framed, inset window rather than bleeding past its rounded border.
 *
 * @motion
 * Backdrop fades; the window springs up + scales in via Framer Motion, mirroring
 * the dashboard's own modals for a consistent feel. `AnimatePresence` drives a
 * clean exit so closing doesn't hard-cut.
 */
function DashboardDemoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Close on Escape, and lock body scroll while the window is up so the wheel
  // drives the dashboard's own overflow rather than the pinned page beneath.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          // Opt this overlay out of the global Lenis scroll so the wheel drives
          // the embedded Dashboard's own overflow instead of the page beneath.
          data-lenis-prevent
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Live dashboard demo"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 18 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="relative h-[88vh] w-full max-w-[1400px] overflow-hidden rounded-2xl border border-white/10 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.85)]"
          >
            {/* Close affordance — floats over the dashboard's own top bar. */}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close demo"
              className="absolute top-3 right-3 z-10 rounded-lg border border-white/15 bg-black/50 p-2 text-white/80 backdrop-blur-md transition-colors hover:bg-black/70 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>

            <Dashboard className="h-full" />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function InsightFlow() {
  const [demoOpen, setDemoOpen] = useState(false);
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dashWrapRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<InsightFlowScene | null>(null);

  const progress = useMotionValue(0);

  // Dashboard emergence — a plain fade + slide-up, nothing else (no tilt, glass,
  // scale, or parallax). Driven off the shared `progress` rather than a raw
  // `whileInView` because this lives inside the pinned stage: the element is on
  // screen for the whole pin, so `whileInView` would fire during the tornado.
  // Keying opacity/`y` off progress keeps the reveal to the Generate phase.
  const dashOpacity = useTransform(progress, [0.74, 0.86], [0, 1]);
  const dashY = useTransform(progress, [0.74, 0.9], [40, 0]);
  const hintOpacity = useTransform(progress, [0, 0.06], [1, 0]);
  const railFill = useTransform(progress, [0, 1], ['0%', '100%']);
  // Lower the whole stage's opacity as it first enters so the Insight Flow
  // cross-dissolves out of the Hero's parallax instead of hard-cutting in.
  const stageOpacity = useTransform(progress, [0, 0.12], [0.3, 1]);
  // The machine stays fully visible as a permanent backdrop behind the
  // dashboard — it never dims or leaves frame, even once scrolling completes.
  const canvasOpacity = useTransform(progress, [0, 1], [1, 1]);

  // ── Engine lifecycle (independent of scroll wiring) ───────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new InsightFlowScene(canvas);
    sceneRef.current = scene;
    scene.start();

    if (reducedMotion) {
      // Park at a frame that shows the machine + a settled field.
      scene.setProgress(0.6);
      progress.set(0.9);
    }

    const onPointerMove = (e: PointerEvent) => {
      scene.setPointer(
        (e.clientX / window.innerWidth) * 2 - 1,
        -((e.clientY / window.innerHeight) * 2 - 1),
      );
    };
    const onResize = () => scene.resize();
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('resize', onResize);

    // Only render while the section is meaningfully on-screen. The negative
    // rootMargin keeps the scene paused while the Hero above is still showing,
    // so the two full-screen WebGL contexts never render simultaneously. (When
    // the whole tab is backgrounded the browser throttles rAF on its own, so no
    // explicit `document.hidden` gate is needed — and adding one wrongly froze
    // the scene under automated/off-screen rendering.)
    const section = sectionRef.current;
    let io: IntersectionObserver | null = null;
    if (section) {
      io = new IntersectionObserver(([entry]) => scene.setInView(entry.isIntersecting), {
        rootMargin: '-20% 0px -20% 0px',
      });
      io.observe(section);
    }

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      io?.disconnect();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [reducedMotion, progress]);

  // ── GSAP ScrollTrigger pin + scrub ────────────────────────────────────────
  useLayoutEffect(() => {
    if (reducedMotion) return;
    const section = sectionRef.current;
    const stage = stageRef.current;
    const dashWrap = dashWrapRef.current;
    if (!section || !stage) return;

    gsap.registerPlugin(ScrollTrigger);

    const st = ScrollTrigger.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      pin: stage,
      pinSpacing: false,
      scrub: true,
      onUpdate: (self) => {
        const p = self.progress;
        sceneRef.current?.setProgress(p);
        progress.set(p);
        // Enable pointer events on the dashboard only once it has emerged —
        // set imperatively to avoid a per-frame React state write.
        if (dashWrap) dashWrap.style.pointerEvents = p > 0.84 ? 'auto' : 'none';
      },
    });

    return () => {
      st.kill();
    };
  }, [reducedMotion, progress]);

  return (
    <section
      id="insight-flow"
      ref={sectionRef}
      className="relative bg-[#050913]"
      style={{ height: reducedMotion ? 'auto' : '460vh' }}
    >
      {/* ── Pinned viewport-sized stage ── */}
      <motion.div
        ref={stageRef}
        style={reducedMotion ? undefined : { opacity: stageOpacity }}
        className="relative flex h-screen w-full items-center justify-center overflow-hidden bg-[#050913]"
      >
        {/* The deep blue-black grid environment is rendered inside the WebGL
            scene (see InsightFlowScene.buildGrid) — a DOM layer here would be
            hidden behind the opaque bloom-composited canvas. */}

        {/* WebGL canvas — isolated 3D universe, sits behind all DOM. */}
        <motion.canvas
          ref={canvasRef}
          aria-hidden
          style={reducedMotion ? undefined : { opacity: canvasOpacity }}
          className="absolute inset-0 h-full w-full"
        />

        {/* Scroll annotation labels — narrative pointers onto the scene. They
            sit above the canvas (z-10) but below the phase captions (z-20), so
            a headline always wins any overlap. Each maps its section-local
            trigger window onto the shared global `progress`, keeping label
            timing frame-locked to the particle/tornado/core state. */}
        {!reducedMotion &&
          ANNOTATIONS.map((a, i) => (
            <ScrollAnnotationLabel
              key={`${a.section}-${i}`}
              text={a.text}
              position={a.position}
              startPosition={a.startPosition}
              endPosition={a.endPosition}
              triggerRange={a.triggerRange}
              sectionRange={SECTION_RANGES[a.section]}
              progress={progress}
              size={a.size}
              enter={a.enter}
              exit={a.exit}
              persistent={a.persistent}
              hideOnMobile={a.hideOnMobile}
            />
          ))}

        {/* Phase captions — fade in/out with scroll progress. */}
        {!reducedMotion &&
          PHASES.map((phase) => (
            <PhaseCaption key={phase.index} phase={phase} progress={progress} />
          ))}

        {/* Generated-dashboard showcase — two real product screenshots staged on
            the right as a tilted, stacked product shot (see DashboardShowcase),
            revealed with a plain fade + slide-up. The wrapper owns the reveal and
            the pointer-events gate (enabled only once the reveal completes, set
            imperatively via the ScrollTrigger onUpdate); DashboardShowcase owns
            the layout and the back screen's emergence. */}
        <motion.div
          ref={dashWrapRef}
          style={reducedMotion ? undefined : { opacity: dashOpacity, y: dashY }}
          className={[
            'absolute inset-0 z-20',
            reducedMotion ? 'pointer-events-auto' : 'pointer-events-none',
          ].join(' ')}
        >
          <DashboardShowcase
            progress={progress}
            reducedMotion={reducedMotion}
            onDemo={() => setDemoOpen(true)}
          />
        </motion.div>

        {/* Scroll hint (start of sequence). */}
        {!reducedMotion && (
          <motion.div
            style={{ opacity: hintOpacity }}
            className="pointer-events-none absolute bottom-8 left-1/2 -translate-x-1/2 font-mono text-[11px] tracking-[0.3em] text-foreground/40 uppercase"
          >
            scroll to ingest ↓
          </motion.div>
        )}

        {/* Vertical progress rail (right edge). */}
        {!reducedMotion && (
          <div className="pointer-events-none absolute top-1/2 right-6 hidden h-40 w-px -translate-y-1/2 bg-white/10 md:block">
            <motion.div
              style={{ height: railFill }}
              className="absolute top-0 left-0 w-full bg-gradient-to-b from-accent-light to-accent"
            />
          </div>
        )}
      </motion.div>

      {/* Floating live-demo window — rendered outside the pinned stage so its
          `fixed` positioning resolves against the viewport, not the stage's
          GSAP transform. Opens the real interactive Dashboard in place. */}
      <DashboardDemoModal open={demoOpen} onClose={() => setDemoOpen(false)} />
    </section>
  );
}
