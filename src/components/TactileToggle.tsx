import { useState } from 'react'
import { motion } from 'framer-motion'
import { SPRINGS } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'

interface TactileToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: string
  accentColor?: string
  haptics?: boolean
  disabled?: boolean
  id?: string
}

/**
 * Hero micro-interaction: Squishy tactile toggle switch.
 * Track: 52px × 30px, 3px inner padding, 24px white thumb.
 * On press/hold, thumb elongates horizontally (24px -> 30px) anchored to its active edge
 * before springing playfully across with a subtle overshoot.
 */
export function TactileToggle({
  checked,
  onChange,
  label,
  accentColor,
  haptics = true,
  disabled = false,
  id,
}: TactileToggleProps) {
  const [pressed, setPressed] = useState(false)

  const handleToggle = () => {
    if (disabled) return
    triggerHaptic(8, haptics)
    onChange(!checked)
  }

  // Track inner width = 52 - 6 = 46px. Thumb base = 24px, pressed = 30px.
  // Anchored to left edge when off (x: 0), right edge when on (x: 22 idle, x: 16 pressed so it stays inside).
  const thumbWidth = pressed ? 30 : 24
  const thumbX = checked ? (pressed ? 16 : 22) : 0

  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={handleToggle}
      onPointerDown={() => !disabled && setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      className="relative inline-flex h-[44px] w-[52px] shrink-0 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] focus-visible:ring-offset-2 rounded-full disabled:opacity-45 cursor-pointer"
    >
      <motion.span
        className="relative flex h-[30px] w-[52px] items-center rounded-full p-[3px]"
        animate={{
          backgroundColor: checked
            ? accentColor || 'var(--ink-primary)'
            : 'var(--bg-recessed-strong)',
        }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.span
          className="relative flex h-[24px] items-center justify-center rounded-full"
          style={{
            backgroundColor: checked ? 'var(--ink-inverse)' : '#FFFFFF',
            boxShadow: 'var(--shadow-thumb)',
            transformOrigin: checked ? 'right center' : 'left center',
          }}
          initial={false}
          animate={{
            x: thumbX,
            width: thumbWidth,
            scaleY: pressed ? 0.92 : 1,
          }}
          transition={{
            x: SPRINGS.toggleThumb,
            width: SPRINGS.toggleSquish,
            scaleY: SPRINGS.toggleSquish,
          }}
        >
          {/* Subtle micro indicator inside thumb */}
          <motion.svg
            width="10"
            height="10"
            viewBox="0 0 12 12"
            fill="none"
            initial={false}
            animate={{
              scale: checked ? 1 : 0.4,
              opacity: checked ? 1 : 0,
            }}
            transition={SPRINGS.toggleSquish}
          >
            <path
              d="M2.5 6.2L5 8.7L9.5 3.6"
              stroke={accentColor || 'var(--ink-primary)'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </motion.svg>
          <motion.span
            className="absolute h-[5px] w-[5px] rounded-full"
            style={{ backgroundColor: 'var(--ink-tertiary)' }}
            initial={false}
            animate={{
              scale: checked ? 0.2 : 0.85,
              opacity: checked ? 0 : 0.55,
            }}
            transition={SPRINGS.toggleSquish}
          />
        </motion.span>
      </motion.span>
    </button>
  )
}
