import { motion, type HTMLMotionProps } from 'framer-motion'
import { SPRINGS } from '../../lib/motion'

type ActionButtonVariant = 'primary' | 'surface' | 'recessed' | 'lime' | 'danger' | 'coral'

interface ActionButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children: React.ReactNode
  variant?: ActionButtonVariant
  size?: 'sm' | 'md'
  fullWidth?: boolean
}

const STYLES: Record<ActionButtonVariant, React.CSSProperties> = {
  primary: {
    backgroundColor: 'var(--ink-primary)',
    color: 'var(--ink-inverse)',
    border: '1px solid transparent',
  },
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
  lime: {
    background:
      'radial-gradient(circle at 32% 28%, var(--accent-lime-center) 0%, var(--accent-lime-edge) 100%)',
    color: 'var(--accent-lime-ink)',
    boxShadow: '0 8px 20px -6px var(--accent-lime-shadow), 0 1px 2px rgba(23, 27, 42, 0.08)',
    border: '1px solid transparent',
  },
  coral: {
    backgroundColor: 'var(--accent-coral-soft)',
    color: 'var(--accent-coral)',
    border: '1px solid transparent',
  },
  danger: {
    backgroundColor: 'var(--danger-soft)',
    color: 'var(--danger)',
    border: '1px solid transparent',
  },
}

/**
 * Unified rounded-[14px] action button with consistent height, padding, and whileTap spring.
 */
export function ActionButton({
  children,
  variant = 'recessed',
  size = 'md',
  fullWidth = false,
  className = '',
  style,
  type = 'button',
  ...rest
}: ActionButtonProps) {
  const sizeClass =
    size === 'sm'
      ? 'h-[36px] px-3 text-[12px] gap-1.5'
      : 'h-[44px] px-4 text-[13.5px] gap-2'

  return (
    <motion.button
      type={type}
      whileTap={{ scale: 0.96 }}
      transition={SPRINGS.tap}
      className={`inline-flex ${sizeClass} ${fullWidth ? 'w-full' : 'shrink-0'} items-center justify-center rounded-[14px] font-semibold whitespace-nowrap cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] disabled:opacity-40 ${className}`}
      style={{ ...STYLES[variant], ...style }}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
