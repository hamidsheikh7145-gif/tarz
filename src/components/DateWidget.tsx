import { motion } from 'framer-motion'
import { getWeekProgress } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

interface DateWidgetProps {
  noteCount: number
  openTaskCount: number
  onClick?: () => void
}

/**
 * Compact porcelain hero date widget inspired by soft tactile planner widgets:
 * crisp day number, muted month, thin coral week-progress bar, tiny live counts.
 */
export function DateWidget({ noteCount, openTaskCount, onClick }: DateWidgetProps) {
  const now = new Date()
  const dayNum = now.getDate()
  const monthShort = now.toLocaleDateString(undefined, { month: 'short' })
  const weekday = now.toLocaleDateString(undefined, { weekday: 'short' })
  const weekProgress = getWeekProgress(now)

  return (
    <motion.button
      type="button"
      whileTap={{ scale: TAP_SCALE.card }}
      transition={SPRINGS.tap}
      onClick={onClick}
      className="tarz-hero-card flex items-center gap-3.5 px-4 py-3 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] flex-1 min-w-0"
    >
      {/* Crisp date badge */}
      <div className="flex flex-col items-center justify-center shrink-0 min-w-[40px]">
        <span
          className="text-[23px] font-semibold leading-none tracking-[-0.03em] tabular-nums"
          style={{ color: 'var(--ink-primary)' }}
        >
          {dayNum}
        </span>
        <span
          className="mt-1 text-[11px] font-medium uppercase tracking-[0.04em] leading-none"
          style={{ color: 'var(--ink-secondary)' }}
        >
          {monthShort}
        </span>
      </div>

      {/* Subtle hairline divider */}
      <div
        className="h-8 w-px shrink-0"
        style={{ backgroundColor: 'var(--border-strong)' }}
      />

      {/* Live summary & coral week bar */}
      <div className="flex flex-col gap-1.5 min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-[12px] font-semibold truncate"
            style={{ color: 'var(--ink-primary)' }}
          >
            {weekday}
          </span>
          <span
            className="text-[11px] font-medium tabular-nums shrink-0"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {noteCount} {noteCount === 1 ? 'note' : 'notes'} · {openTaskCount}{' '}
            {openTaskCount === 1 ? 'task' : 'tasks'}
          </span>
        </div>

        {/* Thin coral week-progress track */}
        <div
          className="h-[4px] w-full overflow-hidden rounded-full"
          style={{ backgroundColor: 'var(--bg-recessed)' }}
        >
          <motion.div
            className="h-full rounded-full"
            style={{ backgroundColor: 'var(--accent-coral)' }}
            initial={{ scaleX: 0, originX: 0 }}
            animate={{ scaleX: weekProgress }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </motion.button>
  )
}
