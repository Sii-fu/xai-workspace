import type { Metadata } from 'next';
import { FlowWaveBackground } from '@/components/webgl/flow-wave/flow-wave-background';

export const metadata: Metadata = {
  title: 'Flow Wave — Xai Intelligence Workspace',
  description:
    'A dark-emerald sea of glowing particle hills — a reusable WebGL background driven by scroll and cursor.',
};

/**
 * `/flow-wave` — demo route for the reusable {@link FlowWaveBackground}.
 *
 * @architecture
 * The background is a `position: fixed` full-window canvas that lives behind
 * the page (`-z-10`). This route supplies the **scroll surface** the scene
 * needs: a `620vh`-tall host makes the document scrollable, and the global
 * scroll fraction drives the camera dive from a high downward view to a low
 * skim. To reuse the effect elsewhere, drop `<FlowWaveBackground />` at the
 * top of any page that has comparable scroll height.
 */
export default function FlowWavePage() {
  return (
    <>
      <FlowWaveBackground />

      {/* Scroll host — 620vh drives the full camera dive (see scene spec). */}
      <div
        id="scroll-host"
        className="relative shrink-0"
        style={{ height: '620vh' }}
      >
        <section className="sticky top-0 flex h-screen flex-col items-center justify-center gap-6 px-6 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent-light/70">
            Xai · Intelligence Workspace
          </p>
          <h1 className="max-w-3xl font-display text-5xl leading-tight text-foreground md:text-7xl">
            Flow Wave
          </h1>
          <p className="max-w-xl text-balance text-sm text-muted md:text-base">
            A rolling sea of glowing particle hills under two octaves of Simplex
            noise. Scroll to dive into the field — move your cursor to part the
            surface.
          </p>
        </section>
      </div>

      {/* Faint scroll hint, fixed to the bottom-centre of the viewport. */}
      <div
        id="scroll-hint"
        className="pointer-events-none fixed bottom-6 left-1/2 -translate-x-1/2 font-mono text-[11px] uppercase tracking-[0.25em] text-foreground/40"
      >
        scroll ↓
      </div>
    </>
  );
}
