'use client';

import dynamic from 'next/dynamic';

/**
 * `/concept3` — standalone test route for "Concept 3: The Particulate
 * Cascade", an R3F point-cloud treatment of the same Ingest → Analyze →
 * Generate narrative used elsewhere in this workspace.
 *
 * @why-use-client
 * The brief asks for `next/dynamic(..., { ssr: false })` so the WebGL
 * component never runs on the server. The App Router only allows `ssr: false`
 * inside a Client Component boundary — passing it from a Server Component
 * throws at build time ("`ssr: false` is not allowed with `next/dynamic` in
 * Server Components"). This file has no server-only logic (no data fetching,
 * no metadata), so adding `'use client'` keeps it just as thin as a Server
 * Component page would have been, while staying valid.
 */
const ConceptThreeFlow = dynamic(
  () => import('./concept-three-flow').then((mod) => mod.ConceptThreeFlow),
  { ssr: false },
);

export default function ConceptThreePage() {
  return <ConceptThreeFlow />;
}
