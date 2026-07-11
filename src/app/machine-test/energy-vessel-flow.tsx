'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { EnergyVesselScene } from './energy-vessel-scene';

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
 *   • {@link EnergyVesselScene} — an isolated vanilla Three.js engine renders the
 *     fragment-storm → tornado → machine. It exposes one scalar input,
 *     `setProgress(0..1)`, so the whole 3D transformation is a pure function of
 *     scroll.
 *   • GSAP ScrollTrigger pins the viewport-sized stage and scrubs a single
 *     `progress` value into the engine and into a Framer Motion `MotionValue`.
 *   • Framer Motion consumes that `MotionValue` (via `useTransform`) to fade the
 *     three phase captions in/out — no React state, no per-frame re-render.
 *
 * @machine-review-variant
 * This copy deliberately omits the `InsightDashboard` payload the production
 * sequence reveals at the end — the sole purpose of this route is inspecting
 * the new machine design without the dashboard panel competing for screen
 * space or covering it late in the scroll.
 *
 * @why-two-libraries
 * GSAP ScrollTrigger owns the *timeline* (frame-perfect `scrub` pin choreography
 * that Framer Motion's velocity-based scroll cannot match), while Framer Motion
 * owns *micro-interactions* (the phase captions' fade) where its declarative
 * API shines. Each is used for exactly what it is best at.
 *
 * @accessibility
 * Under `prefers-reduced-motion` the pin, scrub and 3D dive are skipped: the
 * engine is parked at a representative frame showing the machine statically.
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
    body: 'Thousands of scattered signals accelerate and spiral inward — raw, unstructured energy pulled into a single organised vortex.',
    window: [0.0, 0.04, 0.26, 0.32],
  },
  {
    index: '02',
    title: 'Analyze with AI',
    // Appears the moment the data starts entering the module, and holds all the
    // way through the intake, the full 360° spin, and the module's ascent.
    body: 'The tornado funnels into the sealed Xai core. The module locks, spins through a full analysis pass, and distils meaning from the noise held inside.',
    window: [0.3, 0.36, 0.7, 0.76],
  },
  {
    index: '03',
    title: 'Generate Insight',
    body: 'A luminous line prints from beneath the module, ready to unfold into a live workspace — charts, signals and automations, authored in real time.',
    window: [0.8, 0.87, 0.99, 1.02],
  },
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
      className="pointer-events-none absolute inset-x-0 top-[14vh] flex flex-col items-start px-6 text-center"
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

// ─── Component ────────────────────────────────────────────────────────────────

export function EnergyVesselFlow() {
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<EnergyVesselScene | null>(null);

  const progress = useMotionValue(0);

  const hintOpacity = useTransform(progress, [0, 0.06], [1, 0]);
  const railFill = useTransform(progress, [0, 1], ['0%', '100%']);
  // Lower the whole stage's opacity as it first enters so the Insight Flow
  // cross-dissolves out of the Hero's parallax instead of hard-cutting in.
  const stageOpacity = useTransform(progress, [0, 0.12], [0.3, 1]);
  // The machine stays fully visible throughout — it never dims or leaves
  // frame, even once scrolling completes (this route exists to inspect it).
  const canvasOpacity = useTransform(progress, [0, 1], [1, 1]);
  // "Xai Core" annotation: fades in once the module starts receiving data,
  // then holds at full opacity for the rest of the scroll — persistent once
  // triggered, never fading back out.
  const coreLabelOpacity = useTransform(progress, [0.26, 0.36, 1], [0, 1, 1]);

  // ── Engine lifecycle (independent of scroll wiring) ───────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new EnergyVesselScene(canvas);
    sceneRef.current = scene;
    scene.start();

    if (reducedMotion) {
      // Park at a frame that shows the machine fully risen and lit.
      scene.setProgress(0.5);
      progress.set(0.5);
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
      },
    });

    return () => {
      st.kill();
    };
  }, [reducedMotion, progress]);

  return (
    <section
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
            scene (see EnergyVesselScene.buildGrid) — a DOM layer here would be
            hidden behind the opaque bloom-composited canvas. */}

        {/* WebGL canvas — isolated 3D universe, sits behind all DOM. */}
        <motion.canvas
          ref={canvasRef}
          aria-hidden
          style={reducedMotion ? undefined : { opacity: canvasOpacity }}
          className="absolute inset-0 h-full w-full"
        />

        {/* Phase captions — fade in/out with scroll progress. */}
        {!reducedMotion &&
          PHASES.map((phase) => (
            <PhaseCaption key={phase.index} phase={phase} progress={progress} />
          ))}

        {/* "Xai Core" annotation — persists once triggered, positioned at the
            vessel's right edge (the vessel sits roughly screen-centre for
            most of the sequence, per the tuned camera path). */}
        {!reducedMotion && (
          <motion.div
            style={{ opacity: coreLabelOpacity }}
            className="pointer-events-none absolute top-1/2 left-[57%] hidden -translate-y-1/2 md:block"
          >
            <span
              className="font-mono text-[11px] tracking-[0.2em] text-accent/70 uppercase"
              style={{ fontVariantCaps: 'small-caps' }}
            >
              Xai Core — Analysis Engine
            </span>
          </motion.div>
        )}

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
    </section>
  );
}
