import { Hero } from '@/components/hero/Hero';
import { InsightFlow } from '@/components/sections/insight-flow';
import { AutomationLayer } from '@/components/sections/automation-layer';
import { Dashboard } from '@/components/sections/dashboard';
import { Footer } from '@/components/layout/footer';
import { FlowWaveBackground } from '@/components/webgl/flow-wave/flow-wave-background';

/**
 * Root page — single-page entry point for the Xai Intelligence Workspace.
 *
 * @architecture
 * This is a Next.js Server Component. No `'use client'` directive is present
 * here — all interactivity is encapsulated inside the section components below,
 * each of which declares its own `'use client'` boundary. This keeps the
 * server-render surface as large as possible and defers JavaScript to only
 * where it is genuinely needed.
 *
 * Section order:
 *   Hero            → above-the-fold WebGL + copy experience
 *   InsightFlow     → sticky-scroll framework narrative
 *   AutomationLayer → autonomous-pipeline timeline
 *   Dashboard       → mock workspace product surface
 *   Footer          → global closing band (brand, nav, developer credit)
 */
export default function Home() {
  return (
    <main>
      <Hero />
      <InsightFlow />
      <AutomationLayer />
      {/* <Dashboard /> */}
      <Footer />
    </main>
  );
}
