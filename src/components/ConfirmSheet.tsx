import { motion } from 'framer-motion'
import { SpringSheet } from './SpringSheet'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

interface ConfirmSheetProps {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  destructive?: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmSheet({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmSheetProps) {
  return (
    <SpringSheet open={open} onClose={onCancel} ariaLabel={title}>
      <div className="px-1 pt-2 pb-2">
        <h3
          className="text-[18px] font-semibold tracking-[-0.015em]"
          style={{ color: 'var(--ink-primary)' }}
        >
          {title}
        </h3>
        <p
          className="mt-1.5 text-[14px] leading-relaxed"
          style={{ color: 'var(--ink-secondary)' }}
        >
          {description}
        </p>

        <div className="mt-5 flex items-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            onClick={onCancel}
            className="flex-1 h-[48px] rounded-full text-[15px] font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              color: 'var(--ink-primary)',
            }}
          >
            {cancelLabel}
          </motion.button>
          <motion.button
            type="button"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            onClick={() => {
              onConfirm()
              onCancel()
            }}
            className="flex-1 h-[48px] rounded-full text-[15px] font-semibold cursor-pointer"
            style={{
              backgroundColor: destructive ? 'var(--danger)' : 'var(--ink-primary)',
              color: destructive ? '#FFFFFF' : 'var(--ink-inverse)',
            }}
          >
            {confirmLabel}
          </motion.button>
        </div>
      </div>
    </SpringSheet>
  )
}
