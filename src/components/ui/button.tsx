'use client';

import { motion, type HTMLMotionProps } from 'framer-motion';
import { cn } from '@/utils/cn';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ButtonVariant = 'primary' | 'secondary' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends HTMLMotionProps<'button'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

// ─── Style maps ───────────────────────────────────────────────────────────────

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  /**
   * Solid cyan fill — reserved for the single primary CTA per view.
   * Text is `text-background` (near-black) for WCAG contrast against the cyan surface.
   */
  primary:
    'bg-accent text-background font-semibold hover:bg-accent-light active:bg-accent-dark',

  /**
   * Glassmorphic dark surface with backdrop blur.
   * Works on both solid dark and translucent backgrounds (e.g. over the WebGL canvas).
   */
  secondary:
    'bg-white/5 text-foreground backdrop-blur-md border border-border hover:bg-white/10 hover:border-white/20',

  /**
   * Transparent with cyan border — ghost action variant.
   * The subtle `hover:bg-accent/10` fill communicates interactivity without weight.
   */
  outline:
    'border border-accent text-accent hover:bg-accent/10 active:bg-accent/20',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-4 text-sm',
  md: 'h-11 px-6 text-base',
  lg: 'h-13 px-8 text-lg',
};

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Atomic button component — the primary interactive primitive for the Xai workspace.
 *
 * @architecture
 * Built directly on `motion.button` (not a `<button>` wrapped in `<motion.div>`)
 * so Framer Motion controls the DOM node directly. This ensures gesture events
 * (`whileHover`, `whileTap`) fire on the correct element and the scale transform
 * does not create a stacking-context mismatch with its children.
 *
 * Extends `HTMLMotionProps<'button'>` so all standard button attributes
 * (`disabled`, `onClick`, `type`, `aria-*`) and motion props (`animate`,
 * `initial`, `exit`) pass through without a wrapper.
 *
 * @animation
 * - `whileHover`: subtle 3% scale up signals affordance without distraction.
 * - `whileTap`: 3% scale down gives tactile "press" feedback.
 * - Spring physics (`stiffness: 400, damping: 17`) make both transitions
 *   feel snappy and physical, not eased/tweened.
 *
 * @optimization
 * Scale transforms run on the compositor thread (no layout recalculation).
 * The `transition-colors` CSS transition handles color changes separately
 * from Framer Motion to avoid conflict with the motion engine.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { scale: 1.03 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 400, damping: 17 }}
      disabled={disabled}
      className={cn(
        // Layout
        'inline-flex items-center justify-center gap-2 rounded-full cursor-pointer',
        // Transitions (color only — scale handled by Framer Motion)
        'transition-colors duration-200',
        // Focus ring
        'outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        // Disabled state
        'disabled:opacity-40 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...rest}
    >
      {children}
    </motion.button>
  );
}
