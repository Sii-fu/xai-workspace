'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { InsightDashboard } from '@/components/sections/insight-flow/insight-dashboard';

/**
 * @file demo-workspace.tsx
 *
 * The client shell for the `/demo` route — the "real product" moment the
 * scroll-narrative dashboard teaser expands into. It deliberately reuses the
 * exact {@link InsightDashboard} component (sidebar, KPI stack, donut, sortable
 * execution table), so the demo reads as a continuation of the same surface,
 * not a second design.
 *
 * @transition
 * Presented full-viewport (not embedded in the storytelling scroll). Rather than
 * a hard cut from the narrative page, a black overlay fades *out* on mount and
 * the panel eases up — a lightweight "fade-through-black" hand-off. (A true
 * cross-route shared-element transition would need the View Transitions API or a
 * shared `layoutId` across a persistent layout; the fade is the intentional,
 * low-risk fallback so this never becomes a scope trap.)
 *
 * @interactivity
 * `InsightDashboard` is mounted *without* `onOpen`, so here it is the inert,
 * fully-interactive workspace (not a click-to-demo link): its collapsible
 * sidebar groups, row-action menus, and sortable table columns all work —
 * genuine interactions that justify the "live workspace" framing.
 */
export function DemoWorkspace() {
  return (
    <main className="relative flex h-screen w-screen items-center justify-center overflow-hidden bg-[#050913] p-4 md:p-6">
      {/* Ambient grid backdrop — mirrors the /dashboard route for continuity. */}
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage: `
            radial-gradient(circle at 50% 40%, rgba(56, 189, 248, 0.08) 0%, transparent 70%),
            linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px)
          `,
          backgroundSize: '100% 100%, 24px 24px, 24px 24px',
        }}
      />

      {/* Back to the narrative. */}
      <Link
        href="/"
        className="absolute top-4 left-4 z-40 flex items-center gap-1.5 rounded-full border border-border bg-[#0a0e14]/70 px-3.5 py-1.5 font-mono text-[11px] text-muted backdrop-blur-md transition-colors hover:border-accent/30 hover:text-foreground"
      >
        <span aria-hidden>←</span> Back
      </Link>

      {/* Main product surface — reused verbatim from the scroll narrative. */}
      <motion.div
        initial={{ opacity: 0, scale: 0.98, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 h-full max-h-[900px] w-full max-w-[1440px]"
      >
        <InsightDashboard />
      </motion.div>

      {/* Fade-through-black hand-off from the narrative page. */}
      <motion.div
        initial={{ opacity: 1 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="pointer-events-none absolute inset-0 z-50 bg-black"
      />
    </main>
  );
}
