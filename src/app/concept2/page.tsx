import type { Metadata } from 'next';
import { ConceptTwoFlow } from './concept-two-flow';

export const metadata: Metadata = {
  title: 'Concept 2 — Continuous Glowing Thread | Xai',
  description:
    'A scroll-driven SVG thread narrating Ingest → Analyze → Generate, drawn live via GSAP ScrollTrigger.',
};

/**
 * `/concept2` — standalone test route for "Concept 2: The Continuous Glowing
 * Thread", an alternative Insight Flow treatment built entirely from SVG +
 * GSAP ScrollTrigger + Framer Motion (no WebGL). Kept isolated from the real
 * `InsightFlow` section so the two approaches can be compared side by side.
 *
 * This file stays a Server Component — all interactivity lives inside
 * `ConceptTwoFlow`'s own `'use client'` boundary.
 */
export default function ConceptTwoPage() {
  return <ConceptTwoFlow />;
}
