import { useEffect } from 'react'
import { AnimatePresence, motion, type PanInfo } from 'framer-motion'
import { SPRINGS } from '../lib/motion'

interface SpringSheetProps {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  maxHeightClass?: string
  ariaLabel?: string
}

/**
 * Velocity-aware vertical drag-to-dismiss spring bottom sheet.
 * Animates only transform & opacity for locked 60fps on Android.
 */
export function SpringSheet({
  open,
  onClose,
  children,
  maxHeightClass = 'max-h-[86dvh]',
  ariaLabel = 'Bottom sheet',
}: SpringSheetProps) {
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const handleNativeBack = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('tarz:back', handleNativeBack)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('tarz:back', handleNativeBack)
    }
  }, [open, onClose])

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 95 || info.velocity.y > 460) {
      onClose()
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          {/* Scrim backdrop */}
          <motion.button
            type="button"
            aria-label="Close sheet"
            onClick={onClose}
            className="absolute inset-0 cursor-default border-0"
            style={{ backgroundColor: 'var(--bg-backdrop)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          />

          {/* Sheet container constrained to mobile shell */}
          <motion.div
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.6 }}
            onDragEnd={handleDragEnd}
            initial={{ y: '100%', opacity: 0.96 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0.96 }}
            transition={SPRINGS.sheet}
            className={`relative z-10 w-full max-w-[440px] ${maxHeightClass} flex flex-col rounded-t-[30px] overflow-hidden`}
            style={{
              backgroundColor: 'var(--bg-sheet)',
              boxShadow: 'var(--shadow-sheet)',
              borderTop: '1px solid var(--border-hairline)',
              paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
            }}
          >
            {/* Pill drag handle */}
            <div className="flex w-full shrink-0 justify-center pt-3 pb-2 cursor-grab active:cursor-grabbing">
              <div
                className="h-[4.5px] w-10 rounded-full opacity-25"
                style={{ backgroundColor: 'var(--ink-primary)' }}
              />
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar px-4 pb-2">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
