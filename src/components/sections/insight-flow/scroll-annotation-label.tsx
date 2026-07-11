'use client';

import { cubicBezier, motion, useTransform, type MotionValue } from 'framer-motion';

/**
 * @file scroll-annotation-label.tsx
 *
 * A single scroll-driven narrative annotation — the small, monospace pointer
 * labels that fade in beside the 3D scene as the Insight Flow story advances
 * (e.g. "Unstructured signals", "Xai Core — Analysis Engine"). They make the
 * product's Ingest → Analyze → Generate process legible to a first-time viewer
 * without adding chrome: no box, no interactivity — just muted-cyan text that
 * floats on the scene and a faint dot marking the point it annotates.
 *
 * @architecture
 * The label is presentation-only and completely stateless. Visibility is a pure
 * function of the section's shared scroll `progress` {@link MotionValue}, read
 * through `useTransform` — so it animates with zero React re-renders, staying
 * frame-locked to the very same value that drives the particle-storm → tornado
 * → core engine.
 *
 * @authoring — the full motion of a label is data-driven from the spec:
 *   • `startPosition` — the section-relative `%` point it fades *in at*.
 *   • `endPosition`   — the section-relative `%` point it fades *out at*.
 *   • `position`      — a fallback anchor for either end when unspecified (a
 *                       label with neither start nor end simply sits here).
 *   • `enter` / `exit`— optional px micro-offsets layered on the fade-in / -out,
 *                       for a fine nudge on top of the `%` travel.
 *   • `size`          — animated font-size in px, `{ from → to }`, across the
 *                       whole visible window.
 * The label fades in at `startPosition` and drifts *continuously* toward
 * `endPosition` for the entire visible window, then fades out there — a single
 * steady traverse, not a settle-and-leave. Every field is optional with a sane
 * default.
 *
 * @why-two-layers
 * Percentage travel is animated on `left`/`top` of the *outer* node (centred on
 * the anchor via a static -50% translate), while the px `enter`/`exit` accent
 * and size live on an *inner* `motion` node's transform — so the two never
 * fight over the single CSS `transform` channel.
 *
 * @timing
 * `triggerRange` is expressed in a section's *local* 0–1 scroll scope; the
 * caller supplies that section's slice of global progress via `sectionRange`,
 * and the two are composed here into an absolute progress window.
 *
 * @accessibility
 * Under reduced motion the label renders statically at its rest position and
 * end-size, so the annotation copy is still delivered.
 */

/** A section-relative anchor point, both axes as CSS length/percent strings. */
interface PositionXY {
  x: string;
  y: string;
}

/** A 2-axis pixel translate; either axis may be omitted (defaults to 0). */
interface Offset {
  x?: number;
  y?: number;
}

/** Animated font-size in px, tweened `from → to` across the visible window. */
interface SizeRange {
  from?: number;
  to?: number;
}

interface ScrollAnnotationLabelProps {
  /** The annotation copy, rendered uppercase in the eyebrow's mono style. */
  text: string;
  /** Fallback anchor for either end of the travel when start/end is unspecified. */
  position: PositionXY;
  /** The `%` point the label fades *in at*, and drifts from. Defaults to {@link position}. */
  startPosition?: PositionXY;
  /** The `%` point the label drifts to, and fades *out at*. Defaults to {@link position}. */
  endPosition?: PositionXY;
  /**
   * Visibility window as a fraction of the *section's* local scroll progress,
   * `[fadeInAt, fadeOutAt]`. Composed with {@link sectionRange} internally.
   */
  triggerRange: [number, number];
  /** This section's slice of the global 0–1 `progress` timeline. */
  sectionRange: [number, number];
  /** The shared, scrubbed scroll progress for the whole Insight Flow section. */
  progress: MotionValue<number>;
  /**
   * Animated font-size, `{ from, to }` in px, tweened across the label's whole
   * visible window. Omit either end to hold a constant size. Default 14 → 14.
   */
  size?: SizeRange;
  /** Px micro-offset layered onto the fade-in, on top of the `%` travel. Default `{ y: 10 }`. */
  enter?: Offset;
  /** Px micro-offset layered onto the fade-out, on top of the `%` travel. Default `{ y: -10 }`. Ignored when `persistent`. */
  exit?: Offset;
  /**
   * When `true` the label fades in and then *stays* visible (at its rest
   * position) for the rest of the section instead of fading out — for labels
   * naming a persistent object (the Core) rather than a transient step.
   */
  persistent?: boolean;
  /** Skip the scrub and show the copy statically at rest. */
  reducedMotion?: boolean;
  /**
   * Hide on narrow viewports to honour the "max 1–2 labels at once, no overlap
   * when the scene stacks" rule — reserve mobile for the key labels per section.
   */
  hideOnMobile?: boolean;
}

/** Entrance/exit easing from the brief — expressive ease-out. */
const EASE_OUT = cubicBezier(0.16, 1, 0.3, 1);

/** Peak visible opacity (muted, so the label reads as an annotation not a title). */
const VISIBLE_OPACITY = 0.85;

/**
 * Map a label's local `triggerRange` onto the section's global progress slice.
 * Returns absolute `[start, end]` in 0–1 global-progress terms.
 */
function toAbsoluteWindow(
  [localIn, localOut]: [number, number],
  [sectionStart, sectionEnd]: [number, number],
): [number, number] {
  const span = sectionEnd - sectionStart;
  return [sectionStart + localIn * span, sectionStart + localOut * span];
}

export function ScrollAnnotationLabel({
  text,
  position,
  startPosition,
  endPosition,
  triggerRange,
  sectionRange,
  progress,
  size,
  enter,
  exit,
  persistent = false,
  reducedMotion = false,
  hideOnMobile = false,
}: ScrollAnnotationLabelProps) {
  const [start, end] = toAbsoluteWindow(triggerRange, sectionRange);

  // A short, span-relative fade so brief windows stay legible and long ones
  // don't crawl. Clamped so the four keyframes below never collide/invert.
  const fade = Math.max(0.006, Math.min(0.03, (end - start) * 0.35));
  const inEnd = start + fade;
  const outStart = end - fade;

  // ── Resolve the per-label params (with defaults) ──
  const from = startPosition ?? position; // fades in here …
  const to = endPosition ?? position; //     … drifts to & fades out here.
  const fromSize = size?.from ?? 14;
  const toSize = size?.to ?? 14;
  const enterX = enter?.x ?? 0;
  const enterY = enter?.y ?? 10;
  const exitX = exit?.x ?? 0;
  const exitY = exit?.y ?? -10;

  // Non-persistent: fade in → hold → fade out. Persistent: fade in and stay.
  // Framer requires strictly-increasing inputs, hence the two distinct shapes.
  const window = persistent ? [start, inEnd] : [start, inEnd, outStart, end];

  const opacity = useTransform(
    progress,
    window,
    persistent ? [0, VISIBLE_OPACITY] : [0, VISIBLE_OPACITY, VISIBLE_OPACITY, 0],
    { ease: EASE_OUT },
  );

  // ── Percentage travel (outer node · left/top) — one steady drift across the
  //    whole visible window: startPosition → endPosition, no mid-point settle. ──
  const left = useTransform(progress, [start, end], [from.x, to.x]);
  const top = useTransform(progress, [start, end], [from.y, to.y]);

  // ── Pixel accent (inner node · transform) — enter → 0 → exit. ──
  const x = useTransform(progress, window, persistent ? [enterX, 0] : [enterX, 0, 0, exitX], {
    ease: EASE_OUT,
  });
  const y = useTransform(progress, window, persistent ? [enterY, 0] : [enterY, 0, 0, exitY], {
    ease: EASE_OUT,
  });

  // Font-size tweens across the entire visible window, independent of fade.
  const fontSize = useTransform(progress, [start, end], [fromSize, toSize]);

  return (
    // Outer node: percentage travel on left/top, centred on the anchor via a
    // static -50% translate (its own transform channel, never animated).
    <motion.div
      aria-hidden
      style={
        reducedMotion
          ? { left: position.x, top: position.y }
          : { left, top }
      }
      className={[
        'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2',
        hideOnMobile ? 'hidden sm:block' : 'block',
      ].join(' ')}
    >
      {/* Inner node: opacity + px enter/exit accent on the transform channel. */}
      <motion.div
        style={reducedMotion ? { opacity: VISIBLE_OPACITY } : { opacity, x, y }}
        className="flex items-center gap-2"
      >
        {/* Faint dot marker — the "pointer" onto the annotated element. */}
        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#7DD8E8]" />
        <motion.span
          style={{ fontSize: reducedMotion ? toSize : fontSize }}
          className="font-mono leading-none tracking-[0.1em] whitespace-nowrap text-[#7DD8E8] uppercase"
        >
          {text}
        </motion.span>
      </motion.div>
    </motion.div>
  );
}
