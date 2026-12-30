import type { Transition } from 'framer-motion'

/**
 * Shared tactile motion presets for Tarz.
 * All springs animate ONLY GPU-composited properties (transform, opacity, clip-path).
 * Tuned to feel softly damped, playful, and physically responsive on 60–120Hz Android screens.
 */

export const SPRINGS = {
  /** Hero squishy toggle thumb slide — tiny satisfying overshoot, zero snap */
  toggleThumb: {
    type: 'spring',
    stiffness: 420,
    damping: 24,
    mass: 0.9,
  } satisfies Transition,

  /** Toggle thumb stretch/squash micro-response */
  toggleSquish: {
    type: 'spring',
    stiffness: 520,
    damping: 26,
    mass: 0.6,
  } satisfies Transition,

  /** Sliding active pills (layoutId) for tabs, segmented controls, dock */
  pill: {
    type: 'spring',
    stiffness: 380,
    damping: 28,
    mass: 0.85,
  } satisfies Transition,

  /** Card & button tap squish recovery */
  tap: {
    type: 'spring',
    stiffness: 500,
    damping: 22,
    mass: 0.7,
  } satisfies Transition,

  /** Bottom sheets (Aa reader settings, pickers, confirm dialogs) */
  sheet: {
    type: 'spring',
    stiffness: 330,
    damping: 30,
    mass: 0.95,
  } satisfies Transition,

  /** Smooth list reflow and note transitions */
  list: {
    type: 'spring',
    stiffness: 360,
    damping: 30,
    mass: 0.85,
  } satisfies Transition,

  /** Gentle toast snackbar entrance */
  toast: {
    type: 'spring',
    stiffness: 400,
    damping: 28,
    mass: 0.8,
  } satisfies Transition,

  /** Collapsible accordion height & fade */
  accordion: {
    duration: 0.28,
    ease: [0.22, 1, 0.36, 1] as const,
  } satisfies Transition,

  /** Fast cross-fade for screen content */
  fade: {
    duration: 0.2,
    ease: [0.22, 1, 0.36, 1] as const,
  } satisfies Transition,

  /** Unified tab & sub-page transition (220ms, GPU transform + opacity only) */
  view: {
    duration: 0.22,
    ease: [0.22, 1, 0.36, 1] as const,
  } satisfies Transition,
} as const

export const VIEW_TRANSITION = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -6 },
  transition: SPRINGS.view,
} as const

export const TAP_SCALE = {
  card: 0.968,
  button: 0.94,
  pill: 0.95,
  fab: 0.91,
} as const

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
