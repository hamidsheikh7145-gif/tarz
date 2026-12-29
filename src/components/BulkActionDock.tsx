import { motion } from 'framer-motion'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export interface BulkDockAction {
  id: string
  label: string
  icon: React.ReactNode
  destructive?: boolean
  onClick: () => void
}

interface BulkActionDockProps {
  actions: BulkDockAction[]
}

/**
 * Compact morphing floating bulk action bar replacing FloatingDock during Multi-Select mode.
 */
export function BulkActionDock({ actions }: BulkActionDockProps) {
  return (
    <motion.div
      initial={{ y: 28, opacity: 0, scale: 0.96 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 28, opacity: 0, scale: 0.96 }}
      transition={SPRINGS.sheet}
      className="pointer-events-none fixed left-0 right-0 z-40 flex justify-center px-3.5"
      style={{ bottom: 'calc(14px + env(safe-area-inset-bottom))' }}
    >
      <div
        className="pointer-events-auto tarz-dock flex h-[62px] w-full max-w-[412px] items-center justify-around gap-1 rounded-[28px] px-2"
        style={{ border: '1px solid var(--border-hairline)' }}
      >
        {actions.map((action) => (
          <motion.button
            key={action.id}
            type="button"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            onClick={action.onClick}
            className="flex h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full cursor-pointer"
            style={{
              color: action.destructive ? 'var(--danger)' : 'var(--ink-primary)',
            }}
          >
            {action.icon}
            <span className="text-[10px] font-semibold leading-none">{action.label}</span>
          </motion.button>
        ))}
      </div>
    </motion.div>
  )
}
