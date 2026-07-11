'use client';

import { motion } from 'framer-motion';
import type { CSSProperties } from 'react';

// ─── Types ────────────────────────────────────────────────────────────────────

export type CalloutVariant = 'line' | 'bar' | 'donut' | 'kpi' | 'trend';

export interface AnalyticsCalloutProps {
  /** Chart flavour rendered inside the card. */
  variant: CalloutVariant;
  /** Compact uppercase label (e.g. "TOTAL REVENUE"). */
  label: string;
  /** Primary metric value (e.g. "$4.82M"). Omitted for the donut. */
  value?: string;
  /** Small delta chip (e.g. "18.6%"). */
  delta?: string;
  /** Accent color for the mini chart strokes/fills. */
  accent?: string;
  /** Absolute layout position over the Hero (fixed composition, not 3D-tracked). */
  position: Pick<CSSProperties, 'top' | 'left' | 'right' | 'bottom'>;
  /** Which edge the connector leaves from toward the ribbon anchor. */
  anchor: 'top' | 'bottom';
  /** Length in px of the connector line down/up to the ribbon anchor. */
  connectorLength: number;
  /** Vertical float amplitude in px (±). */
  floatAmplitude: number;
  /** Float period in seconds. */
  floatDuration: number;
  /** Staggered start so no two cards float in unison. */
  floatDelay: number;
  reducedMotion: boolean;
}

// ─── Mini charts (hand-drawn SVG — no charting library) ───────────────────────

/** A rising line graph. */
function LineChart({ accent }: { accent: string }) {
  return (
    <svg width="120" height="36" viewBox="0 0 120 36" fill="none" aria-hidden>
      <polyline
        points="0,30 20,22 38,26 58,12 78,18 98,5 120,9"
        stroke={accent}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A small bar chart. */
function BarChart({ accent }: { accent: string }) {
  const heights = [11, 18, 14, 24, 20, 30, 26];
  return (
    <svg width="120" height="36" viewBox="0 0 120 36" fill="none" aria-hidden>
      {heights.map((h, i) => (
        <rect key={i} x={i * 17} y={34 - h} width="9" height={h} rx="1.5" fill={accent} opacity={0.55 + i * 0.06} />
      ))}
    </svg>
  );
}

/** A donut chart with a centered percentage. */
function DonutChart({ accent, value }: { accent: string; value: string }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative flex items-center justify-center">
      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={r}
          fill="none"
          stroke={accent}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${c * 0.82} ${c}`}
          transform="rotate(-90 36 36)"
        />
      </svg>
      <span className="absolute text-xs font-semibold text-white">{value}</span>
    </div>
  );
}

/** A compact upward sparkline for the trend card. */
function Sparkline({ accent }: { accent: string }) {
  return (
    <svg width="120" height="30" viewBox="0 0 120 30" fill="none" aria-hidden>
      <polyline
        points="0,24 22,20 44,22 66,12 88,16 120,4"
        stroke={accent}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * AnalyticsCallout — a small glassmorphic metric card that appears "attached" to
 * the organized ribbon.
 *
 * @architecture
 * Composition-first: cards sit at **fixed layout coordinates** and connect to a
 * static ribbon anchor via a thin SVG connector — no per-frame camera-projection
 * math tracking the 3D ribbon. A static, well-balanced layout reads as attached
 * without that cost. The same glass treatment as the main panel, lighter.
 *
 * @animation
 * Each card idles with an independent vertical float (`±floatAmplitude`,
 * `floatDuration`, staggered `floatDelay`) — a small, deliberate loop, never a
 * one-time entrance and never in unison with its neighbours.
 *
 * @accessibility
 * `reducedMotion` collapses the float to a static frame. The card is
 * `pointer-events-none` and never intercepts canvas/page interaction.
 */
export function AnalyticsCallout({
  variant,
  label,
  value,
  delta,
  accent = '#22D3EE',
  position,
  anchor,
  connectorLength,
  floatAmplitude,
  floatDuration,
  floatDelay,
  reducedMotion,
}: AnalyticsCalloutProps) {
  const connector = (
    <svg
      width="8"
      height={connectorLength}
      className={
        anchor === 'bottom'
          ? 'absolute left-1/2 top-full -translate-x-1/2 overflow-visible'
          : 'absolute bottom-full left-1/2 -translate-x-1/2 overflow-visible'
      }
      aria-hidden
    >
      {anchor === 'bottom' ? (
        <>
          <line x1="4" y1="0" x2="4" y2={connectorLength - 3} stroke="#93C5FD" strokeWidth="1" opacity="0.35" />
          <circle cx="4" cy={connectorLength - 2} r="2" fill="#93C5FD" opacity="0.55" />
        </>
      ) : (
        <>
          <line x1="4" y1="3" x2="4" y2={connectorLength} stroke="#93C5FD" strokeWidth="1" opacity="0.35" />
          <circle cx="4" cy="2" r="2" fill="#93C5FD" opacity="0.55" />
        </>
      )}
    </svg>
  );

  return (
    <motion.div
      className="pointer-events-none absolute z-20"
      style={position}
      animate={reducedMotion ? { y: 0 } : { y: [0, -floatAmplitude, 0] }}
      transition={
        reducedMotion
          ? undefined
          : { duration: floatDuration, delay: floatDelay, repeat: Infinity, ease: 'easeInOut' }
      }
    >
      {/* NOTE: no `backdrop-filter` — it renders as an opaque black box over a WebGL
          canvas in many browsers. A translucent dark fill gives a clean glass read
          that works everywhere and keeps the mini-chart content legible. */}
      <div
        className="relative min-w-[150px] rounded-2xl p-3.5"
        style={{
          background: 'linear-gradient(180deg, rgba(20,28,46,0.62), rgba(11,17,32,0.62))',
          border: '1px solid rgba(255,255,255,0.10)',
          boxShadow: '0 8px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.07)',
        }}
      >
        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/45">{label}</p>

        {value && variant !== 'donut' && (
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-semibold text-white">{value}</span>
            {delta && (
              <span className="text-[11px] font-medium text-emerald-400">▲ {delta}</span>
            )}
          </div>
        )}

        <div className="mt-2">
          {variant === 'line' && <LineChart accent={accent} />}
          {variant === 'bar' && <BarChart accent={accent} />}
          {variant === 'donut' && <DonutChart accent={accent} value={value ?? delta ?? ''} />}
          {variant === 'trend' && <Sparkline accent={accent} />}
          {/* 'kpi' renders value only — no chart. */}
        </div>

        {connector}
      </div>
    </motion.div>
  );
}
