import { useCallback, useRef } from 'react'

interface UseLongPressOptions {
  delayMs?: number
  haptics?: boolean
  onLongPress: () => void
}

/**
 * Mobile-safe ~420ms long-press hook with optional haptic tick.
 * Automatically cancels on scroll / pointer movement (>10px) so scrolling never triggers sheets.
 */
export function useLongPress({
  delayMs = 420,
  haptics = true,
  onLongPress,
}: UseLongPressOptions) {
  const timerRef = useRef<number | null>(null)
  const firedRef = useRef(false)
  const startPosRef = useRef<{ x: number; y: number } | null>(null)

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    startPosRef.current = null
  }, [])

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      firedRef.current = false
      startPosRef.current = { x: e.clientX, y: e.clientY }
      timerRef.current = window.setTimeout(() => {
        firedRef.current = true
        try {
          if (haptics && typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(12)
          }
        } catch {
          // Ignore
        }
        onLongPress()
      }, delayMs)
    },
    [delayMs, haptics, onLongPress]
  )

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const start = startPosRef.current
      if (!start) return
      const dx = Math.abs(e.clientX - start.x)
      const dy = Math.abs(e.clientY - start.y)
      if (dx > 10 || dy > 10) {
        clear()
      }
    },
    [clear]
  )

  const consumeFired = useCallback((): boolean => {
    if (firedRef.current) {
      firedRef.current = false
      return true
    }
    return false
  }, [])

  return {
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: clear,
      onPointerCancel: clear,
      onPointerLeave: clear,
      onContextMenu: (e: React.MouseEvent) => {
        // Prevent native context menu when long-press handles it on touch
        if (timerRef.current !== null || firedRef.current) {
          e.preventDefault()
        }
      },
    },
    consumeFired,
  }
}
