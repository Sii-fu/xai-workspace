'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { Canvas } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { HalfFloatType } from 'three';
import { useReducedMotion } from 'framer-motion';
import { StrandField } from './StrandField';
import { OrganizedRibbon } from './OrganizedRibbon';
import { HeroContent } from './HeroContent';
import { HeroSideCopy } from './HeroSideCopy';
import { Navbar } from './Navbar';
import { ScrollIndicator } from './ScrollIndicator';
import { useParallaxTilt } from './useParallaxTilt';
import { usePipelineScrollTransition } from '@/hooks/use-pipeline-scroll-transition';

// ─── Faint background grid (CSS only — no image asset) ────────────────────────

const GRID_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)',
  backgroundSize: '40px 40px',
  maskImage: 'radial-gradient(ellipse at center, black 35%, transparent 82%)',
  WebkitMaskImage: 'radial-gradient(ellipse at center, black 35%, transparent 82%)',
};

/** Soft centered glow behind the content — the pinch light in DOM (no backdrop-filter). */
const GLOW_STYLE: React.CSSProperties = {
  background:
    'radial-gradient(closest-side, rgba(255,255,255,0.16), rgba(34,211,238,0.12) 40%, rgba(96,165,250,0.05) 66%, transparent 78%)',
  filter: 'blur(14px)',
};

/** Subtle dark scrim keeping the centered copy legible over the fibers. */
const SCRIM_STYLE: React.CSSProperties = {
  background:
    'radial-gradient(closest-side, rgba(11,17,32,0.72), rgba(11,17,32,0.4) 52%, transparent 78%)',
  filter: 'blur(10px)',
};

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Hero — a full-viewport ambient scene narrating "chaos in → order out": colored
 * fiber-optic strands stream from the left, converge behind a centered glowing
 * "Xai / PIPELINE" wordmark, and re-emerge on the right as a single woven rainbow
 * cable wrapped in slow rotating rings.
 *
 * @architecture
 * Strict WebGL / DOM isolation. The 3D universe (`StrandField`, `OrganizedRibbon`)
 * lives inside a single `<Canvas>`; the wordmark, headline, and CTAs are plain DOM
 * (`HeroContent`) centered over it. The convergence is hidden by a soft DOM
 * glow/scrim plus the on-canvas Bloom flare (no `backdrop-filter`, which renders as
 * an opaque black box over a WebGL canvas). The `<Canvas>` and overlay are both
 * `pointer-events-none`; only the CTA buttons re-enable pointer events.
 *
 * @ambient
 * Every animation loops continuously from mount — nothing is scroll- or cursor-
 * driven except a subtle ring tilt on the output cable.
 *
 * @scroll-transition
 * On scroll, `usePipelineScrollTransition` pins this section and drives one
 * GSAP ScrollTrigger timeline: the wordmark (`wordmarkRef`) scales past the
 * viewport while the eyebrow, "Pipeline" subtitle, and the entire WebGL
 * backdrop (`backdropRef` — grid, strands, ribbon, glow; the "data strands")
 * dissolve, before the whole section fades to reveal `InsightFlow` already
 * sliding up behind it. See that hook for why this stays transform/opacity
 * only rather than a literal animated mask.
 *
 * @accessibility
 * `useReducedMotion` drives the R3F loop (`frameloop="demand"` → one static
 * frame), the DOM entrance, and disables the scroll transition entirely
 * (see `usePipelineScrollTransition`), so `prefers-reduced-motion: reduce`
 * freezes the scene to a composed static frame with no pin and no scale.
 */
export function Hero() {
  const pointer = useParallaxTilt();
  const prefersReduced = useReducedMotion();
  const reducedMotion = prefersReduced ?? false;

  const sectionRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  /**
   * Pause the WebGL render loop once the Hero scrolls out of view. The section
   * below (`InsightFlow`) runs its own full-screen WebGL context; letting both
   * render at once saturates integrated GPUs. An `IntersectionObserver` flips
   * the R3F `frameloop` to `never` when the Hero is off-screen, so only the
   * visible scene ever draws.
   */
  const [heroVisible, setHeroVisible] = useState(true);
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setHeroVisible(entry.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const wordmarkRef = useRef<HTMLSpanElement>(null);
  const eyebrowRef = useRef<HTMLParagraphElement>(null);
  const subtitleRef = useRef<HTMLSpanElement>(null);
  const sideCopyDesktopRef = useRef<HTMLDivElement>(null);
  const sideCopyMobileRef = useRef<HTMLDivElement>(null);

  usePipelineScrollTransition(
    {
      section: sectionRef,
      wordmark: wordmarkRef as RefObject<HTMLElement | null>,
      fadeTargets: [
        eyebrowRef as RefObject<HTMLElement | null>,
        subtitleRef as RefObject<HTMLElement | null>,
        backdropRef as RefObject<HTMLElement | null>,
        sideCopyDesktopRef as RefObject<HTMLElement | null>,
        sideCopyMobileRef as RefObject<HTMLElement | null>,
      ],
    },
    reducedMotion,
  );

  return (
    <>
      {/* Rendered outside the pinned/fading <section> so both persist through the scroll transition. */}
      <Navbar reducedMotion={reducedMotion} />
      <ScrollIndicator reducedMotion={reducedMotion} />

      <section ref={sectionRef} className="relative h-screen w-full overflow-hidden bg-[#0B1120]">
        {/* ── WebGL backdrop + grid + glow — the "data strands"; dissolves early in the scroll handoff ── */}
        <div ref={backdropRef} className="absolute inset-0">
          {/* Faint grid texture (behind everything) */}
          <div aria-hidden className="absolute inset-0" style={GRID_STYLE} />

          {/* WebGL layer (isolated; never blocks scroll/pointer) */}
          <Canvas
            className="absolute inset-0"
            style={{ pointerEvents: 'none' }}
            camera={{ fov: 40, position: [0, 0, 8], near: 0.1, far: 50 }}
            dpr={[1, 1.75]}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            frameloop={reducedMotion ? 'demand' : heroVisible ? 'always' : 'never'}
          >
            <color attach="background" args={['#0B1120']} />

            {/* Restrained lighting — only the rings (physical material) read it. */}
            <ambientLight intensity={0.6} />
            <pointLight position={[3, 1.5, 3]} intensity={1.1} color="#bcd8ff" distance={14} />

            <StrandField reducedMotion={reducedMotion} />
            <OrganizedRibbon pointer={pointer} reducedMotion={reducedMotion} />

            {/* Real bloom — HDR buffer so bright additive fibers/core bloom cleanly. */}
            <EffectComposer frameBufferType={HalfFloatType}>
              <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.12} luminanceSmoothing={1} radius={0.72} />
            </EffectComposer>
          </Canvas>

          <div aria-hidden className="absolute inset-0 flex items-center justify-center px-6">
            <div aria-hidden className=" absolute h-[420px] w-[560px] -translate-y-16" style={GLOW_STYLE} />
          </div>
        </div>

        {/* ── Centered DOM content (decorative; inert except CTAs) ── */}
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6" style={GRID_STYLE}>
          <HeroContent
            reducedMotion={reducedMotion}
            wordmarkRef={wordmarkRef}
            eyebrowRef={eyebrowRef}
            subtitleRef={subtitleRef}
          />
        </div>

        {/* ── Flanking headline + subtext — own entrance timing, own layout; see
            HeroSideCopy. Dissolves in the scroll handoff via the two group refs
            above, alongside the eyebrow/"Pipeline"/WebGL backdrop. ── */}
        <HeroSideCopy
          reducedMotion={reducedMotion}
          desktopGroupRef={sideCopyDesktopRef}
          mobileGroupRef={sideCopyMobileRef}
        />
      </section>
    </>
  );
}
