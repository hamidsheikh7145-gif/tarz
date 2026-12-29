/**
 * Safe Android haptic feedback helper.
 * Respects user preference and gracefully no-ops when unsupported.
 */
export function triggerHaptic(durationMs = 8, enabled = true): void {
  if (!enabled) return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs)
    }
  } catch {
    // Ignore silently in restricted browser contexts
  }
}

export function triggerHapticPattern(pattern: number[], enabled = true): void {
  if (!enabled) return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern)
    }
  } catch {
    // Ignore silently
  }
}
