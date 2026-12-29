import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { motion } from 'framer-motion'
import { triggerHaptic } from '../lib/haptics'
import { SPRINGS } from '../lib/motion'

interface VerticalSliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  formatValue: (v: number) => string
  onChange: (value: number) => void
  haptics?: boolean
  icon?: React.ReactNode
}

/**
 * Tactile vertical pill slider for the Aa Reader Settings sheet.
 * Supports smooth pointer & touch dragging with live fill and numeric badge.
 */
export function VerticalSlider({
  label,
  value,
  min,
  max,
  step = 1,
  formatValue,
  onChange,
  haptics = true,
  icon,
}: VerticalSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null)
  const lastStepRef = useRef<number>(value)
  const draggingRef = useRef(false)

  const percent = Math.max(0, Math.min(1, (value - min) / (max - min)))

  const updateFromClientY = (clientY: number) => {
    const el = trackRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const rawRatio = 1 - (clientY - rect.top) / rect.height
    const clamped = Math.max(0, Math.min(1, rawRatio))
    const rawValue = min + clamped * (max - min)
    const stepped = Math.round(rawValue / step) * step
    const finalValue = Number(Math.max(min, Math.min(max, stepped)).toFixed(2))
    if (finalValue !== lastStepRef.current) {
      lastStepRef.current = finalValue
      triggerHaptic(5, haptics)
      onChange(finalValue)
    }
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    updateFromClientY(e.clientY)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    updateFromClientY(e.clientY)
  }

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    draggingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore
    }
  }

  return (
    <div className="flex flex-col items-center gap-2.5 flex-1">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault()
            onChange(Number(Math.min(max, value + step).toFixed(2)))
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault()
            onChange(Number(Math.max(min, value - step).toFixed(2)))
          }
        }}
        className="relative h-[138px] w-full max-w-[110px] rounded-[20px] overflow-hidden cursor-ns-resize touch-none no-select flex items-end focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)]"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {/* Active vertical fill */}
        <motion.div
          className="w-full rounded-t-[16px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            boxShadow: '0 -4px 14px -4px rgba(23, 27, 42, 0.12)',
            borderTop: '1px solid var(--border-hairline)',
          }}
          initial={false}
          animate={{ height: `${Math.max(18, percent * 100)}%` }}
          transition={SPRINGS.pill}
        />

        {/* Value & icon pinned inside bottom of pill */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between py-3 px-2">
          <span
            className="text-[11px] font-semibold tracking-tight tabular-nums"
            style={{ color: percent > 0.78 ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
          >
            {formatValue(value)}
          </span>
          <div className="flex flex-col items-center gap-1" style={{ color: 'var(--ink-primary)' }}>
            <div
              className="h-[3px] w-5 rounded-full opacity-25"
              style={{ backgroundColor: 'var(--ink-primary)' }}
            />
            {icon}
          </div>
        </div>
      </div>

      <span className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
        {label}
      </span>
    </div>
  )
}
