import { AnimatePresence, motion } from 'framer-motion'
import { RotateCcw } from 'lucide-react'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export interface ToastMessage {
  id: number
  text: string
  actionLabel?: string
  onAction?: () => void
  tone?: 'default' | 'coral' | 'success'
}

interface ToastProps {
  toast: ToastMessage | null
  onDismiss: () => void
  aboveDock?: boolean
}

export function Toast({ toast, onDismiss, aboveDock = true }: ToastProps) {
  return (
    <div
      className="pointer-events-none fixed left-0 right-0 z-40 flex justify-center px-4"
      style={{
        bottom: aboveDock
          ? 'calc(94px + env(safe-area-inset-bottom))'
          : 'calc(24px + env(safe-area-inset-bottom))',
      }}
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={SPRINGS.toast}
            className="pointer-events-auto flex max-w-[400px] items-center gap-3 rounded-full py-2.5 pl-4 pr-2.5"
            style={{
              backgroundColor: 'var(--ink-primary)',
              color: 'var(--ink-inverse)',
              boxShadow: '0 12px 28px -8px rgba(23, 27, 42, 0.28)',
            }}
            onClick={onDismiss}
          >
            <span className="text-[13px] font-medium leading-tight">{toast.text}</span>
            {toast.actionLabel && toast.onAction && (
              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.pill }}
                transition={SPRINGS.tap}
                onClick={(e) => {
                  e.stopPropagation()
                  toast.onAction?.()
                  onDismiss()
                }}
                className="inline-flex h-[32px] shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-lime-center)',
                  color: '#171B2A',
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.2} />
                {toast.actionLabel}
              </motion.button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
