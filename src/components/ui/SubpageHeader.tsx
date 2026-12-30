import { ChevronLeft } from 'lucide-react'
import { IconButton } from './IconButton'

interface SubpageHeaderProps {
  title: string
  onBack: () => void
  right?: React.ReactNode
}

/**
 * Sticky sub-page header with consistent safe-area top padding,
 * locked 40x40 back button geometry, and anti-overlap truncation.
 */
export function SubpageHeader({ title, onBack, right }: SubpageHeaderProps) {
  return (
    <header
      className="sticky top-0 z-20 -mx-4 mb-3 flex min-h-[56px] items-center justify-between gap-2 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-2"
      style={{
        backgroundColor: 'var(--bg-canvas)',
        borderBottom: '1px solid var(--border-hairline)',
      }}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <IconButton ariaLabel="Go back" variant="surface" onClick={onBack}>
          <ChevronLeft className="h-[19px] w-[19px]" strokeWidth={2.1} />
        </IconButton>
        <h1
          className="truncate text-[18px] font-semibold tracking-[-0.02em]"
          style={{ color: 'var(--ink-primary)' }}
        >
          {title}
        </h1>
      </div>
      {right && <div className="flex shrink-0 items-center gap-1.5">{right}</div>}
    </header>
  )
}
