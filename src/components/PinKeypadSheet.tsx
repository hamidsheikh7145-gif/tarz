import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Delete, Lock } from 'lucide-react'
import { hashPin, verifyPin } from '../lib/pin'
import { SPRINGS } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { SpringSheet } from './SpringSheet'

export type PinSheetMode = 'unlock' | 'setup' | 'disable'

interface PinKeypadSheetProps {
  open: boolean
  mode: PinSheetMode
  expectedHash?: string
  title?: string
  subtitle?: string
  haptics?: boolean
  onSuccess: (newHash?: string) => void
  onClose: () => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'] as const

export function PinKeypadSheet({
  open,
  mode,
  expectedHash,
  title,
  subtitle,
  haptics = true,
  onSuccess,
  onClose,
}: PinKeypadSheetProps) {
  const [digits, setDigits] = useState('')
  const [firstPin, setFirstPin] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)

  useEffect(() => {
    if (!open) return
    setDigits('')
    setFirstPin(null)
    setError(null)
  }, [open, mode])

  const heading =
    title ||
    (mode === 'setup'
      ? firstPin
        ? 'Confirm 4-digit PIN'
        : 'Set 4-digit PIN'
      : mode === 'disable'
      ? 'Enter PIN to remove lock'
      : 'Enter PIN to unlock')

  const sub =
    subtitle ||
    (mode === 'setup'
      ? firstPin
        ? 'Re-enter the same PIN to save'
        : 'Stored locally as a SHA-256 hash'
      : 'Protected with your local Privacy PIN')

  const triggerError = (msg: string) => {
    triggerHaptic(18, haptics)
    setError(msg)
    setDigits('')
    setShake((s) => s + 1)
  }

  const handleDigit = async (d: string) => {
    if (digits.length >= 4) return
    triggerHaptic(5, haptics)
    setError(null)
    const next = digits + d
    setDigits(next)

    if (next.length < 4) return

    if (mode === 'setup') {
      if (!firstPin) {
        setTimeout(() => {
          setFirstPin(next)
          setDigits('')
        }, 120)
        return
      }
      if (next !== firstPin) {
        setFirstPin(null)
        triggerError("PINs didn't match — try again")
        return
      }
      const hashed = await hashPin(next)
      triggerHaptic(10, haptics)
      onSuccess(hashed)
      onClose()
      return
    }

    const ok = await verifyPin(next, expectedHash || '')
    if (!ok) {
      triggerError('Incorrect PIN')
      return
    }
    triggerHaptic(10, haptics)
    onSuccess()
    onClose()
  }

  const handleDelete = () => {
    if (!digits.length) return
    triggerHaptic(4, haptics)
    setDigits((prev) => prev.slice(0, -1))
    setError(null)
  }

  return (
    <SpringSheet open={open} onClose={onClose} ariaLabel={heading}>
      <div className="flex flex-col items-center gap-4 pb-3">
        <span
          className="flex h-11 w-11 items-center justify-center rounded-full"
          style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
        >
          <Lock className="h-5 w-5" strokeWidth={2} />
        </span>

        <div className="text-center">
          <h3 className="text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {heading}
          </h3>
          <p
            className="mt-1 text-[12px]"
            style={{ color: error ? 'var(--danger)' : 'var(--ink-secondary)' }}
          >
            {error || sub}
          </p>
        </div>

        {/* 4 PIN dots */}
        <motion.div
          key={shake}
          initial={shake > 0 ? { x: -8 } : false}
          animate={shake > 0 ? { x: [8, -6, 4, 0] } : { x: 0 }}
          transition={{ duration: 0.28 }}
          className="flex items-center gap-4 py-1"
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < digits.length
            return (
              <motion.span
                key={idx}
                animate={{
                  scale: filled ? 1.15 : 1,
                  backgroundColor: filled
                    ? error
                      ? 'var(--danger)'
                      : 'var(--ink-primary)'
                    : 'var(--bg-recessed)',
                }}
                transition={SPRINGS.tap}
                className="h-3.5 w-3.5 rounded-full"
                style={{ border: '1px solid var(--border-strong)' }}
              />
            )
          })}
        </motion.div>

        {/* Tactile 3x4 Keypad */}
        <div className="grid w-full max-w-[260px] grid-cols-3 gap-2.5 pt-1">
          {KEYS.map((k, idx) => {
            if (k === '') {
              return <div key={`empty-${idx}`} />
            }
            if (k === 'del') {
              return (
                <motion.button
                  key="del"
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SPRINGS.tap}
                  aria-label="Backspace"
                  onClick={handleDelete}
                  className="flex h-[56px] items-center justify-center rounded-full cursor-pointer"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <Delete className="h-5 w-5" strokeWidth={1.9} />
                </motion.button>
              )
            }
            return (
              <motion.button
                key={k}
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={SPRINGS.tap}
                onClick={() => void handleDigit(k)}
                className="flex h-[56px] items-center justify-center rounded-full text-[22px] font-semibold tabular-nums cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--ink-primary)',
                }}
              >
                {k}
              </motion.button>
            )
          })}
        </div>
      </div>
    </SpringSheet>
  )
}
