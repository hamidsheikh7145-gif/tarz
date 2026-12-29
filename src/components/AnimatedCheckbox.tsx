import { motion } from 'framer-motion'
import { triggerHaptic } from '../lib/haptics'
import { SPRINGS } from '../lib/motion'

interface AnimatedCheckboxProps {
  checked: boolean
  onChange: () => void
  label?: string
  haptics?: boolean
  size?: 'sm' | 'md'
}

/**
 * Circular tactile checkbox with animated SVG pathLength tick draw and pop spring.
 */
export function AnimatedCheckbox({
  checked,
  onChange,
  label,
  haptics = true,
  size = 'md',
}: AnimatedCheckboxProps) {
  const dim = size === 'sm' ? 20 : 22

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation()
        triggerHaptic(10, haptics)
        onChange()
      }}
      className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)]"
    >
      <motion.span
        className="relative flex items-center justify-center rounded-full"
        style={{
          width: dim,
          height: dim,
          border: checked ? '1.5px solid var(--ink-primary)' : '1.5px solid var(--border-strong)',
          backgroundColor: checked ? 'var(--ink-primary)' : 'var(--bg-surface)',
        }}
        initial={false}
        animate={
          checked
            ? { scale: [0.82, 1.12, 1] }
            : { scale: 1 }
        }
        whileTap={{ scale: 0.86 }}
        transition={{
          scale: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
          backgroundColor: { duration: 0.18 },
        }}
      >
        <svg
          width={size === 'sm' ? 11 : 12}
          height={size === 'sm' ? 11 : 12}
          viewBox="0 0 12 12"
          fill="none"
        >
          <motion.path
            d="M2.4 6.2L4.9 8.7L9.6 3.5"
            stroke="var(--ink-inverse)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{
              pathLength: checked ? 1 : 0,
              opacity: checked ? 1 : 0,
            }}
            transition={{
              pathLength: { duration: 0.22, ease: [0.22, 1, 0.36, 1] },
              opacity: SPRINGS.fade,
            }}
          />
        </svg>
      </motion.span>
    </button>
  )
}
