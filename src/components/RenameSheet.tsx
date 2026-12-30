import { useEffect, useState } from 'react'
import { SpringSheet } from './SpringSheet'
import { ActionButton } from './ui'

interface RenameSheetProps {
  open: boolean
  title: string
  initialValue: string
  placeholder?: string
  onSave: (value: string) => void
  onClose: () => void
}

/**
 * Sleek auto-focused spring rename sheet (Enter to save, no full editor jump).
 */
export function RenameSheet({
  open,
  title,
  initialValue,
  placeholder = 'New name',
  onSave,
  onClose,
}: RenameSheetProps) {
  const [value, setValue] = useState(initialValue)

  useEffect(() => {
    if (open) setValue(initialValue)
  }, [open, initialValue])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = value.trim()
    if (!trimmed) return
    onSave(trimmed)
    onClose()
  }

  return (
    <SpringSheet open={open} onClose={onClose} ariaLabel={title}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2">
        <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
          {title}
        </h3>
        <input
          autoFocus
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="h-[46px] w-full rounded-[14px] px-4 text-[15px] font-medium outline-none placeholder:text-[var(--ink-tertiary)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
            border: '1px solid var(--border-strong)',
          }}
        />
        <div className="flex items-center gap-2">
          <ActionButton variant="recessed" fullWidth onClick={onClose}>
            Cancel
          </ActionButton>
          <ActionButton type="submit" variant="primary" fullWidth disabled={!value.trim()}>
            Rename
          </ActionButton>
        </div>
      </form>
    </SpringSheet>
  )
}
