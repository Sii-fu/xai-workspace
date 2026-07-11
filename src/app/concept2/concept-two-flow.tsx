'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/utils/cn';

/**
 * @file concept-two-flow.tsx
 *
 * Concept 2 — "The Continuous Glowing Thread": a single SVG path is drawn
 * live as the user scrolls past three stacked stages (Ingest → Analyze →
 * Generate). Unlike the WebGL `InsightFlow` section, everything here is DOM +
 * SVG + CSS — no `three`/`@react-three/fiber` at all — so this is a genuinely
 * different technical approach to the same narrative, meant to be compared
 * side by side with the real section.
 *
 * @architecture
 * The thread lives in one `fixed inset-0` SVG layer (`z-10`) that never moves;
 * the three content sections scroll past it in normal document flow (`z-20`).
 * That combination — a fixed background reveal + ordinarily-flowing
 * foreground content — reads as "the thread draws itself forward while the
 * story scrolls past," without the complexity of pinning three separate
 * sections individually.
 *
 * @gsap
 * One `gsap.context()` scopes every tween/ScrollTrigger created here; its
 * `revert()` (returned from the effect) kills all of them and undoes any
 * inline styles GSAP applied — the standard guard against ghost
 * ScrollTriggers surviving a Fast-Refresh remount in development.
 *
 * @hydration-safety
 * The path's `strokeDasharray`/`strokeDashoffset` are only set inside
 * `useLayoutEffect` (after `getTotalLength()` can run), which fires before the
 * browser paints the client-rendered DOM — so there is no flash of a fully
 * drawn line before the "undraw" takes effect.
 *
 * @accessibility
 * Under `prefers-reduced-motion`, every scroll-driven tween is skipped and the
 * end state is shown immediately instead (thread fully drawn, nodes lit,
 * automation card already connected) — motion is skipped, not content.
 */

// ─── Thread geometry ──────────────────────────────────────────────────────────

/**
 * The master thread, authored in a fixed 0–1000 coordinate space (not actual
 * pixels) so it is fully independent of viewport size — a gentle S-curve that
 * enters top-centre, sweeps left/right twice, and settles bottom-centre.
 */
const THREAD_PATH_D =
  'M500,0 C200,140 800,220 500,360 C200,500 820,580 500,720 C300,820 680,900 500,1000';

// ─── Stage 1 — raw data nodes ─────────────────────────────────────────────────

type NodeIcon = 'mail' | 'file' | 'terminal';

interface RawDataNode {
  id: string;
  icon: NodeIcon;
  top: string;
  left: string;
}

const RAW_DATA_NODES: RawDataNode[] = [
  { id: 'email-1', icon: 'mail', top: '6%', left: '18%' },
  { id: 'pdf-1', icon: 'file', top: '26%', left: '64%' },
  { id: 'api-1', icon: 'terminal', top: '52%', left: '10%' },
  { id: 'pdf-2', icon: 'file', top: '66%', left: '58%' },
  { id: 'email-2', icon: 'mail', top: '40%', left: '38%' },
];

function MailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </svg>
  );
}

function FileIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6" />
    </svg>
  );
}

function TerminalIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M4 5h16v14H4z" />
      <path d="M7 9l3 3-3 3M13 15h4" />
    </svg>
  );
}

const NODE_ICONS: Record<NodeIcon, (props: { className?: string }) => React.JSX.Element> = {
  mail: MailIcon,
  file: FileIcon,
  terminal: TerminalIcon,
};

function RawDataNodeView({
  node,
  index,
  glowRef,
}: {
  node: RawDataNode;
  index: number;
  glowRef: (el: HTMLDivElement | null) => void;
}) {
  const Icon = NODE_ICONS[node.icon];
  return (
    <motion.div
      className="absolute flex h-14 w-14 items-center justify-center"
      style={{ top: node.top, left: node.left }}
      animate={{ y: [0, -8, 0] }}
      transition={{ duration: 3 + index * 0.4, repeat: Infinity, ease: 'easeInOut', delay: index * 0.25 }}
    >
      {/* Soft glow halo — opacity driven by GSAP as the thread scrolls past. */}
      <div ref={glowRef} aria-hidden className="pointer-events-none absolute inset-[-8px] rounded-full bg-accent/50 opacity-0 blur-md" />
      <div className="relative flex h-12 w-12 items-center justify-center rounded-full border border-border bg-white/[0.03] text-muted">
        <Icon className="h-5 w-5" />
      </div>
    </motion.div>
  );
}

// ─── Stage 2 — nested-hex spirograph ──────────────────────────────────────────

function hexPoints(radius: number, rotationDeg: number): string {
  const cx = 100;
  const cy = 100;
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = ((rotationDeg + i * 60) * Math.PI) / 180;
    pts.push(`${(cx + radius * Math.cos(angle)).toFixed(2)},${(cy + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

const HEX_OUTER = hexPoints(92, 0);
const HEX_MID = hexPoints(66, 20);
const HEX_INNER = hexPoints(40, 40);

// ─── Stage 3 — automation card icons ──────────────────────────────────────────

function BoltIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M13 2 3 14h7l-1 8 10-12h-7z" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

const CHECKLIST_ITEMS = ['Data structured', 'Model aligned', 'Workflow deployed'];

// ─── Component ────────────────────────────────────────────────────────────────

export function ConceptTwoFlow() {
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const containerRef = useRef<HTMLDivElement>(null);
  const section1Ref = useRef<HTMLElement>(null);
  const section2Ref = useRef<HTMLElement>(null);
  const section3Ref = useRef<HTMLElement>(null);

  const corePathRef = useRef<SVGPathElement>(null);
  const glowPathRef = useRef<SVGPathElement>(null);
  const pulsePathRef = useRef<SVGPathElement>(null);
  const spiroGroupRef = useRef<SVGGElement>(null);

  /**
   * Pre-allocated ref array — DO NOT replace with a ref callback that stores
   * into React state; that would trigger a re-render every mount.
   */
  const nodeGlowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [connected, setConnected] = useState(false);

  useLayoutEffect(() => {
    const core = corePathRef.current;
    const glow = glowPathRef.current;
    if (!core || !glow) return;

    if (reducedMotion) {
      // Skip motion, show the end state: thread fully drawn, nodes lit. (The
      // automation card's connected state is read directly off `reducedMotion`
      // at render time below — no state mirroring needed for that part.)
      core.style.strokeDasharray = 'none';
      glow.style.strokeDasharray = 'none';
      for (const el of nodeGlowRefs.current) {
        if (el) el.style.opacity = '1';
      }
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      // ── Master draw: the thread reveals across the whole 300vh container ──
      const length = core.getTotalLength();
      gsap.set([core, glow], { strokeDasharray: length, strokeDashoffset: length });

      gsap.to([core, glow], {
        strokeDashoffset: 0,
        ease: 'none',
        scrollTrigger: {
          trigger: containerRef.current,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.6,
        },
      });

      // ── Stage 01 — stagger a soft glow behind each raw-data node ──────────
      gsap.set(nodeGlowRefs.current, { opacity: 0 });
      gsap.to(nodeGlowRefs.current, {
        opacity: 1,
        stagger: 0.15,
        ease: 'none',
        scrollTrigger: {
          trigger: section1Ref.current,
          start: 'top center',
          end: 'bottom center',
          scrub: 0.6,
        },
      });

      // ── Stage 02 — the nested-hex vector rotates in lockstep with scroll ──
      gsap.to(spiroGroupRef.current, {
        rotate: 220,
        transformOrigin: '50% 50%',
        ease: 'none',
        scrollTrigger: {
          trigger: section2Ref.current,
          start: 'top bottom',
          end: 'bottom top',
          scrub: 0.6,
        },
      });

      // ── Stage 02 — a short glowing segment slides continuously along the
      // thread, but only while Stage 02 is actually on screen. ──────────────
      if (pulsePathRef.current) {
        const pulseTween = gsap.to(pulsePathRef.current, {
          strokeDashoffset: '-=1200',
          duration: 3,
          repeat: -1,
          ease: 'none',
          paused: true,
        });
        ScrollTrigger.create({
          trigger: section2Ref.current,
          start: 'top bottom',
          end: 'bottom top',
          onEnter: () => pulseTween.play(),
          onEnterBack: () => pulseTween.play(),
          onLeave: () => pulseTween.pause(),
          onLeaveBack: () => pulseTween.pause(),
        });
      }

      // ── Stage 03 — the thread "plugs in" partway through the final section ─
      // `top center` (not `center center`) is deliberate: since Stage 03 is the
      // last h-screen section in an exactly-300vh container, its true centre
      // only ever coincides with the viewport centre at the single maximum
      // scroll pixel — an edge case a browser may never actually reach.
      // `top center` fires safely partway through the section instead.
      ScrollTrigger.create({
        trigger: section3Ref.current,
        start: 'top center',
        onEnter: () => setConnected(true),
        onLeaveBack: () => setConnected(false),
      });
    }, containerRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  return (
    <div ref={containerRef} className="relative min-h-[300vh] overflow-hidden bg-background text-foreground">
      {/* ── The fixed thread canvas — never scrolls; only its dash-offset animates. ── */}
      <svg
        className="pointer-events-none fixed inset-0 z-10 h-screen w-full"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        aria-hidden
      >
        <defs>
          <linearGradient id="thread-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#A855F7" />
            <stop offset="100%" stopColor="#38BDF8" />
          </linearGradient>
          <filter id="thread-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
        </defs>

        {/* Soft blurred glow twin — revealed in lockstep with the core path. */}
        <path
          ref={glowPathRef}
          d={THREAD_PATH_D}
          fill="none"
          stroke="url(#thread-gradient)"
          strokeWidth={10}
          strokeLinecap="round"
          filter="url(#thread-blur)"
          opacity={0.45}
        />

        {/* Crisp core thread — its dash-offset is the scroll-scrubbed "draw". */}
        <path
          ref={corePathRef}
          d={THREAD_PATH_D}
          fill="none"
          stroke="url(#thread-gradient)"
          strokeWidth={3}
          strokeLinecap="round"
        />

        {/* Travelling light pulse — active only while Stage 02 is in view. */}
        <path
          ref={pulsePathRef}
          d={THREAD_PATH_D}
          fill="none"
          stroke="#F5FDFF"
          strokeWidth={5}
          strokeLinecap="round"
          strokeDasharray="50 320"
          opacity={0.9}
        />
      </svg>

      {/* ── Stage 01 — Ingest Data ── */}
      <section
        ref={section1Ref}
        className="relative z-20 flex h-screen w-full items-center justify-between px-6 md:px-24"
      >
        <div className="max-w-md">
          <p className="mb-3 font-mono text-xs tracking-[0.3em] text-accent uppercase">Stage 01</p>
          <h2 className="font-display text-4xl font-bold text-foreground sm:text-5xl">Ingest Raw Data</h2>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Emails, PDFs and API logs arrive scattered and unstructured — the thread reaches out and
            gathers each signal as it passes.
          </p>
        </div>
        <div className="relative hidden h-80 w-80 md:block">
          {RAW_DATA_NODES.map((node, i) => (
            <RawDataNodeView
              key={node.id}
              node={node}
              index={i}
              glowRef={(el) => {
                nodeGlowRefs.current[i] = el;
              }}
            />
          ))}
        </div>
      </section>

      {/* ── Stage 02 — Analyze with AI ── */}
      <section
        ref={section2Ref}
        className="relative z-20 flex h-screen w-full items-center justify-between px-6 md:px-24"
      >
        <div className="max-w-md">
          <p className="mb-3 font-mono text-xs tracking-[0.3em] text-accent uppercase">Stage 02</p>
          <h2 className="font-display text-4xl font-bold text-foreground sm:text-5xl">Semantic Structuring</h2>
          <p className="mt-4 text-base leading-relaxed text-muted">
            The thread enters the core: nested vector fields rotate and align, distilling raw signal
            into structured meaning.
          </p>
        </div>
        <div className="relative hidden h-80 w-80 md:block">
          <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden>
            <g ref={spiroGroupRef}>
              <polygon points={HEX_OUTER} fill="none" stroke="#A855F7" strokeOpacity={0.5} strokeWidth={1} strokeDasharray="4 6" />
              <polygon points={HEX_MID} fill="none" stroke="#38BDF8" strokeOpacity={0.6} strokeWidth={1.2} />
              <polygon points={HEX_INNER} fill="none" stroke="#F5FDFF" strokeOpacity={0.8} strokeWidth={1.4} strokeDasharray="2 4" />
              <circle cx={100} cy={100} r={6} fill="#38BDF8" opacity={0.8} />
            </g>
          </svg>
        </div>
      </section>

      {/* ── Stage 03 — Generate Insight ── */}
      <section
        ref={section3Ref}
        className="relative z-20 flex h-screen w-full items-center justify-between px-6 md:px-24"
      >
        <div className="max-w-md font-mono">
          <p className="mb-3 text-xs tracking-[0.3em] text-accent uppercase">Stage 03</p>
          <h2 className="font-display text-4xl font-bold text-foreground sm:text-5xl">Autonomous Action</h2>
          <p className="mt-4 text-base leading-relaxed text-muted">
            Structured intelligence plugs directly into the workspace, deploying an automation
            pipeline without a human in the loop.
          </p>
        </div>

        <div className="relative w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-white/[0.02] p-6 shadow-2xl shadow-accent/5">
          <div className="mb-5 flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
              <BoltIcon className="h-4 w-4" />
            </span>
            <div>
              <p className="font-mono text-[10px] tracking-[0.2em] text-muted uppercase">Automation</p>
              <p className="font-display text-sm font-semibold text-foreground">Lead Follow-up Pipeline</p>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Trigger</span>
              <span className="text-foreground/90">New lead detected</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Action</span>
              <span className="text-foreground/90">Send welcome email</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Status</span>
              <span className={cn(connected || reducedMotion ? 'text-emerald-400' : 'text-accent')}>
                {connected || reducedMotion ? 'Connected' : 'Awaiting connection…'}
              </span>
            </div>
          </div>

          {/* Success-state wipe, triggered once the thread "plugs in". */}
          <AnimatePresence>
            {(connected || reducedMotion) && (
              <motion.div
                initial={{ clipPath: 'inset(0 100% 0 0)' }}
                animate={{ clipPath: 'inset(0 0% 0 0)' }}
                exit={{ clipPath: 'inset(0 100% 0 0)' }}
                transition={{ duration: 0.8, ease: 'easeInOut' }}
                className="absolute inset-0 flex flex-col justify-center gap-3 bg-background/95 p-6 backdrop-blur-sm"
              >
                <div className="mb-2 flex w-fit items-center gap-2 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1.5 text-emerald-400">
                  <CheckIcon className="h-3.5 w-3.5" />
                  <span className="font-mono text-xs">Pipeline Connected</span>
                </div>
                {CHECKLIST_ITEMS.map((item) => (
                  <div key={item} className="flex items-center gap-2 text-sm text-foreground/90">
                    <CheckIcon className="h-4 w-4 text-emerald-400" />
                    {item}
                  </div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>
    </div>
  );
}
