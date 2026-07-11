import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merges Tailwind CSS v4 class strings safely.
 *
 * Combines `clsx` (conditional/array class logic) with `tailwind-merge`
 * so that conflicting utilities (e.g. `px-2` vs `px-4`) resolve correctly
 * to the last intended class, not the last in source order.
 *
 * @example
 * cn('px-2 text-foreground', isActive && 'px-4 text-accent')
 * // → 'px-4 text-accent'  (not 'px-2 px-4 text-foreground text-accent')
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
