import { memo } from 'react'
import { motion } from 'framer-motion'
import { Check, CheckSquare, MoreHorizontal, Pin, Lock } from 'lucide-react'
import type { Folder, Note } from '../db/database'
import { formatRelativeTime } from '../lib/dates'
import { getChecklistProgress, stripMarkdownForPreview } from '../lib/markdown'
import { useLongPress } from '../hooks/useLongPress'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

interface NoteCardProps {
  note: Note
  folder?: Folder
  viewMode: 'list' | 'grid'
  compact?: boolean
  selectMode?: boolean
  selected?: boolean
  haptics?: boolean
  onOpen: (id: string) => void
  onPinToggle: (note: Note) => void
  onMore: (note: Note) => void
  onToggleSelect?: (id: string) => void
}

export const NoteCard = memo(function NoteCard({
  note,
  folder,
  viewMode,
  compact = false,
  selectMode = false,
  selected = false,
  haptics = true,
  onOpen,
  onPinToggle,
  onMore,
  onToggleSelect,
}: NoteCardProps) {
  const preview = stripMarkdownForPreview(note.body)
  const progress = getChecklistProgress(note.body)
  const displayTitle = note.title.trim() || 'Untitled note'
  const isGrid = viewMode === 'grid'

  const { handlers, consumeFired } = useLongPress({
    haptics,
    onLongPress: () => {
      if (selectMode) {
        onToggleSelect?.(note.id)
      } else {
        onMore(note)
      }
    },
  })

  const handleClick = () => {
    if (consumeFired()) return
    if (selectMode) {
      onToggleSelect?.(note.id)
      return
    }
    onOpen(note.id)
  }

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.16 } }}
      whileTap={{ scale: TAP_SCALE.card }}
      transition={SPRINGS.list}
      onClick={handleClick}
      {...handlers}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          handleClick()
        }
      }}
      className={`tarz-card relative flex flex-col justify-between cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] ${
        compact ? 'px-3.5 py-3' : isGrid ? 'p-3.5 min-h-[146px]' : 'px-4 py-3.5'
      }`}
      style={{
        boxShadow: selected ? '0 0 0 2px var(--ink-primary)' : undefined,
      }}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1 pt-0.5">
            {selectMode && (
              <span
                className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full transition-colors"
                style={{
                  backgroundColor: selected ? 'var(--ink-primary)' : 'var(--bg-recessed)',
                  color: 'var(--ink-inverse)',
                  border: selected ? 'none' : '1.5px solid var(--border-strong)',
                }}
              >
                {selected && <Check className="h-3 w-3" strokeWidth={2.8} />}
              </span>
            )}
            {!selectMode && note.pinned && (
              <span
                className="h-[7px] w-[7px] shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--accent-coral)' }}
                aria-label="Pinned"
              />
            )}
            <h3
              className="selectable-text text-[15px] font-semibold leading-[1.32] tracking-[-0.012em] truncate"
              style={{
                color: note.title.trim() ? 'var(--ink-primary)' : 'var(--ink-tertiary)',
              }}
            >
              {displayTitle}
            </h3>
            {note.locked && (
              <Lock className="h-3.5 w-3.5 shrink-0 opacity-60" style={{ color: 'var(--ink-secondary)' }} strokeWidth={2} />
            )}
          </div>

          {!isGrid && !selectMode && (
            <div className="flex items-center -my-2 -mr-2 shrink-0">
              <button
                type="button"
                aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                onClick={(e) => {
                  e.stopPropagation()
                  onPinToggle(note)
                }}
                className="flex h-[36px] w-[34px] items-center justify-center rounded-full cursor-pointer transition-opacity active:scale-90"
                style={{
                  color: note.pinned ? 'var(--accent-coral)' : 'var(--ink-tertiary)',
                  opacity: note.pinned ? 1 : 0.72,
                }}
              >
                <Pin className="h-[15px] w-[15px]" strokeWidth={1.85} fill={note.pinned ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                aria-label="Note options"
                onClick={(e) => {
                  e.stopPropagation()
                  onMore(note)
                }}
                className="flex h-[36px] w-[34px] items-center justify-center rounded-full cursor-pointer transition-opacity active:scale-90"
                style={{ color: 'var(--ink-tertiary)' }}
              >
                <MoreHorizontal className="h-[16px] w-[16px]" strokeWidth={1.9} />
              </button>
            </div>
          )}
        </div>

        {!compact && preview && (
          <p
            className={`selectable-text mt-1.5 text-[13.5px] leading-[1.48] ${
              isGrid ? 'line-clamp-3' : 'line-clamp-2'
            }`}
            style={{ color: 'var(--ink-secondary)' }}
          >
            {preview}
          </p>
        )}
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-2 ${compact ? 'mt-2' : 'mt-3'}`}>
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {folder && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2 py-[3px] text-[11px] font-medium max-w-[110px] truncate"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
            >
              <span className="h-[6px] w-[6px] shrink-0 rounded-full" style={{ backgroundColor: folder.color }} />
              <span className="truncate">{folder.name}</span>
            </span>
          )}

          {progress.total > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-[3px] text-[11px] font-semibold tabular-nums"
              style={{
                backgroundColor: progress.done === progress.total ? 'var(--success-soft)' : 'var(--accent-coral-soft)',
                color: progress.done === progress.total ? 'var(--success)' : 'var(--accent-coral)',
              }}
            >
              <CheckSquare className="h-3 w-3" strokeWidth={2.2} />
              {progress.done}/{progress.total}
            </span>
          )}

          {!isGrid &&
            note.tags.slice(0, 2).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center rounded-full px-2 py-[3px] text-[11px] font-medium"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
              >
                #{tag}
              </span>
            ))}
        </div>

        <span className="text-[11px] font-medium tabular-nums shrink-0" style={{ color: 'var(--ink-tertiary)' }}>
          {formatRelativeTime(note.updatedAt)}
        </span>
      </div>
    </motion.article>
  )
})
