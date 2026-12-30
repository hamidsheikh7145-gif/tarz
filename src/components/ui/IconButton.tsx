import { motion, type HTMLMotionProps } from 'framer-motion'
import { SPRINGS } from '../../lib/motion'

type IconButtonVariant = 'surface' | 'recessed' | 'ghost' | 'coral' | 'lime' | 'danger'

interface IconButtonProps extends Omit<HTMLMotionProps<'button'>, 'children' | 'style'> {
  children: React.ReactNode
  ariaLabel: string
  variant?: IconButtonVariant
  active?: boolean
  badgeDot?: boolean
  style?: React.CSSProperties
}

const VARIANT_STYLES: Record<IconButtonVariant, React.CSSProperties> = {
  surface: {
    backgroundColor: 'var(--bg-surface)',
    color: 'var(--ink-primary)',
    boxShadow: 'var(--shadow-card)',
    border: '1px solid var(--border-hairline)',
  },
  recessed: {
    backgroundColor: 'var(--bg-recessed)',
    color: 'var(--ink-primary)',
    border: '1px solid transparent',
  },
  ghost: {
    backgroundColor: 'transparent',
    color: 'var(--ink-secondary)',
    border: '1px solid transparent',
  },
  coral: {
    backgroundColor: 'var(--accent-coral-soft)',
    color: 'var(--accent-coral)',
    border: '1px solid transparent',
  },
  lime: {
    background:
      'radial-gradient(circle at 32% 28%, var(--accent-lime-center) 0%, var(--accent-lime-edge) 100%)',
    color: 'var(--accent-lime-ink)',
    boxShadow: '0 6px 16px -6px var(--accent-lime-shadow), 0 1px 2px rgba(23, 27, 42, 0.08)',
    border: '1px solid transparent',
  },
  danger: {
    backgroundColor: 'var(--danger-soft)',
    color: 'var(--danger)',
    border: '1px solid transparent',
  },
}

/**
 * Locked geometry circular icon button:
 * 40px × 40px visual circle with guaranteed 44px × 44px tap hit area across every screen.
 */
export function IconButton({
  children,
  ariaLabel,
  variant = 'surface',
  active = false,
  badgeDot = false,
  className = '',
  style,
  type = 'button',
  ...rest
}: IconButtonProps) {
  const visualStyle: React.CSSProperties = {
    ...VARIANT_STYLES[active && variant === 'ghost' ? 'recessed' : variant],
    ...(active && variant === 'ghost' ? { color: 'var(--ink-primary)' } : {}),
    ...style,
  }

  return (
    <motion.button
      type={type}
      aria-label={ariaLabel}
      whileTap={{ scale: 0.96 }}
      transition={SPRINGS.tap}
      className={`relative inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] disabled:opacity-35 -m-[2px] ${className}`}
      {...rest}
    >
      <span
        className="relative inline-flex h-[40px] w-[40px] items-center justify-center rounded-full"
        style={visualStyle}
      >
        {children}
        {badgeDot && (
          <span
            className="absolute top-[7px] right-[7px] h-[6px] w-[6px] rounded-full"
            style={{ backgroundColor: 'var(--accent-coral)' }}
          />
        )}
      </span>
    </motion.button>
  )
}
