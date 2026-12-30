interface TagChipProps {
  children: React.ReactNode
  dotColor?: string
  active?: boolean
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void
  className?: string
  maxWidthClass?: string
}

/**
 * Unified calm monochrome pill chip (11.5px medium) with optional muted semantic dot.
 * Replaces rainbow hashtags and inconsistent badge heights across the entire app.
 */
export function TagChip({
  children,
  dotColor,
  active = false,
  onClick,
  className = '',
  maxWidthClass = 'max-w-[132px]',
}: TagChipProps) {
  const baseClass = `inline-flex h-[24px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium leading-none ${maxWidthClass} ${className}`
  const style: React.CSSProperties = {
    backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-recessed)',
    color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)',
    border: '1px solid var(--border-hairline)',
  }

  const content = (
    <>
      {dotColor && (
        <span
          className="h-[6px] w-[6px] shrink-0 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
      )}
      <span className="truncate">{children}</span>
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} cursor-pointer active:scale-95 transition-transform`}
        style={style}
      >
        {content}
      </button>
    )
  }

  return (
    <span className={baseClass} style={style}>
      {content}
    </span>
  )
}
