import { motion } from 'framer-motion'
import { triggerHaptic } from '../../lib/haptics'

export interface SegmentedOption<T extends string | number> {
  id: T
  label: React.ReactNode
  ariaLabel?: string
  disabled?: boolean
}

interface SegmentedControlProps<T extends string | number> {
  groupId: string
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
  size?: 'sm' | 'md'
  tone?: 'surface' | 'ink'
  fullWidth?: boolean
  haptics?: boolean
  className?: string
}

const SEGMENT_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 28,
  mass: 0.9,
}

/**
 * Single-source-of-truth segmented control with smooth Framer Motion layoutId spring.
 * Never snaps abruptly between tabs.
 */
export function SegmentedControl<T extends string | number>({
  groupId,
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  tone = 'surface',
  fullWidth = true,
  haptics = true,
  className = '',
}: SegmentedControlProps<T>) {
  const heightClass = size === 'sm' ? 'h-[32px] text-[11.5px] px-2.5' : 'h-[36px] text-[12.5px] px-3'
  const activeBg = tone === 'ink' ? 'var(--ink-primary)' : 'var(--bg-surface)'
  const activeText = tone === 'ink' ? 'var(--ink-inverse)' : 'var(--ink-primary)'

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`relative items-center gap-0.5 rounded-full p-1 ${fullWidth ? 'flex w-full' : 'inline-flex'} ${className}`}
      style={{
        backgroundColor: 'var(--bg-recessed)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      {options.map((opt) => {
        const active = value === opt.id
        return (
          <button
            key={String(opt.id)}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={opt.ariaLabel}
            disabled={opt.disabled}
            onClick={() => {
              if (opt.disabled || active) return
              triggerHaptic(5, haptics)
              onChange(opt.id)
            }}
            className={`relative inline-flex ${heightClass} ${fullWidth ? 'flex-1 min-w-0' : 'shrink-0'} items-center justify-center rounded-full font-semibold whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] disabled:opacity-35`}
            style={{ color: active ? activeText : 'var(--ink-secondary)' }}
          >
            {active && (
              <motion.span
                layoutId={groupId}
                transition={SEGMENT_SPRING}
                className="absolute inset-0 rounded-full"
                style={{
                  backgroundColor: activeBg,
                  boxShadow: tone === 'ink' ? 'none' : 'var(--shadow-thumb)',
                }}
              />
            )}
            <span className="relative z-10 inline-flex items-center justify-center gap-1.5 truncate">
              {opt.label}
            </span>
          </button>
        )
      })}
    </div>
  )
}
