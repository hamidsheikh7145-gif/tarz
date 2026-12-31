import { memo } from 'react'
import { motion } from 'framer-motion'
import { Check, Lock, MoreHorizontal } from 'lucide-react'
import type { Folder, Note } from '../db/database'
import { formatRelativeTime } from '../lib/dates'
import { getChecklistProgress, stripMarkdownForPreview } from '../lib/markdown'
import { useLongPress } from '../hooks/useLongPress'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { IconButton, TagChip } from './ui'

interface NoteCardProps {
  note: Note
  folder?: Folder
  viewMode: 'list' | 'grid'
  compact?: boolean
  selectMode?: boolean
  selected?: boolean
  privacyUnlocked?: boolean
  haptics?: boolean
  onOpen: (id: string) => void
  onPinToggle?: (note: Note) => void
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
  privacyUnlocked = false,
  haptics = true,
  onOpen,
  onMore,
  onToggleSelect,
}: NoteCardProps) {
  const isPrivacyMasked = Boolean(note.privacyLocked && !privacyUnlocked)
  const preview = isPrivacyMasked ? '' : stripMarkdownForPreview(note.body)
  const progress = isPrivacyMasked ? { done: 0, total: 0 } : getChecklistProgress(note.body)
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

  // Max 2 unified TagChips on card (+N pill if more)
  const visibleTags = isPrivacyMasked ? [] : note.tags.slice(0, 2)
  const overflowTagCount = isPrivacyMasked ? 0 : Math.max(0, note.tags.length - visibleTags.length)

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 8, scale: 0.985 }}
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
      className={`tarz-card relative flex w-full flex-col justify-between cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-coral)] ${
        compact ? 'px-3.5 py-3' : isGrid ? 'p-3.5 min-h-[144px]' : 'px-4 py-3.5'
      }`}
      style={{
        boxShadow: selected ? '0 0 0 2px var(--ink-primary)' : undefined,
      }}
    >
      <div className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 pt-1">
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
                className="h-[6px] w-[6px] shrink-0 rounded-full"
                style={{ backgroundColor: 'var(--accent-coral)' }}
                aria-label="Pinned"
              />
            )}
            <h3
              className="selectable-text min-w-0 flex-1 truncate text-[15px] font-semibold leading-[1.32] tracking-[-0.012em]"
              style={{
                color: note.title.trim() ? 'var(--ink-primary)' : 'var(--ink-tertiary)',
              }}
            >
              {displayTitle}
            </h3>
            {(note.locked || isPrivacyMasked) && (
              <Lock
                className="h-3.5 w-3.5 shrink-0 opacity-65"
                style={{ color: isPrivacyMasked ? 'var(--accent-coral)' : 'var(--ink-secondary)' }}
                strokeWidth={2}
              />
            )}
          </div>

          {!isGrid && !selectMode && (
            <div className="-my-2 -mr-2 shrink-0">
              <IconButton
                ariaLabel="Note options"
                variant="ghost"
                onClick={(e) => {
                  e.stopPropagation()
                  onMore(note)
                }}
              >
                <MoreHorizontal className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </IconButton>
            </div>
          )}
        </div>

        {!compact && (isPrivacyMasked || preview) && (
          <p
            className={`selectable-text mt-1.5 text-[13.5px] leading-[1.48] break-words ${
              isGrid ? 'line-clamp-3' : 'line-clamp-2'
            }`}
            style={{ color: isPrivacyMasked ? 'var(--ink-tertiary)' : 'var(--ink-secondary)', fontStyle: isPrivacyMasked ? 'italic' : 'normal' }}
          >
            {isPrivacyMasked ? 'Locked content' : preview}
          </p>
        )}
      </div>

      {/* Unified calm footer: max 2 TagChips (+N) + subtle timestamp */}
      <div className={`flex w-full items-center justify-between gap-2 ${compact ? 'mt-2' : 'mt-3'}`}>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {!isGrid &&
            visibleTags.map((tag) => (
              <TagChip key={tag}>#{tag}</TagChip>
            ))}
          {!isGrid && overflowTagCount > 0 && (
            <TagChip>+{overflowTagCount}</TagChip>
          )}
          {progress.total > 0 && (
            <TagChip
              dotColor={progress.done === progress.total ? 'var(--success)' : 'var(--accent-coral)'}
            >
              {progress.done}/{progress.total}
            </TagChip>
          )}
          {folder && visibleTags.length === 0 && !isGrid && (
            <TagChip dotColor={folder.color} maxWidthClass="max-w-[116px]">
              {folder.name}
            </TagChip>
          )}
        </div>

        <span
          className="shrink-0 text-[11px] font-medium tabular-nums"
          style={{ color: 'var(--ink-tertiary)' }}
        >
          {formatRelativeTime(note.updatedAt)}
        </span>
      </div>
    </motion.article>
  )
})
