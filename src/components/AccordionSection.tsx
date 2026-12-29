import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { SPRINGS } from '../lib/motion'

interface AccordionSectionProps {
  title: string
  count: number
  open: boolean
  onToggle: () => void
  accentDot?: boolean
  children: React.ReactNode
}

/**
 * Collapsible section header with live count pill and rotating 180° chevron.
 */
export function AccordionSection({
  title,
  count,
  open,
  onToggle,
  accentDot = false,
  children,
}: AccordionSectionProps) {
  return (
    <section className="flex flex-col">
      <button
        type="button"
        onClick={onToggle}
        className="flex h-[44px] w-full items-center justify-between px-1 cursor-pointer focus:outline-none"
      >
        <div className="flex items-center gap-2">
          {accentDot && (
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: 'var(--accent-coral)' }}
            />
          )}
          <span
            className="text-[14px] font-semibold tracking-[-0.01em]"
            style={{ color: 'var(--ink-primary)' }}
          >
            {title}
          </span>
          <span
            className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums"
            style={{
              backgroundColor: 'var(--bg-recessed)',
              color: 'var(--ink-secondary)',
            }}
          >
            {count}
          </span>
        </div>

        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={SPRINGS.pill}
          style={{ color: 'var(--ink-tertiary)' }}
          className="inline-flex items-center justify-center"
        >
          <ChevronDown className="h-4 w-4" strokeWidth={2} />
        </motion.span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={SPRINGS.accordion}
            className="overflow-hidden"
          >
            <div className="pt-1 pb-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
