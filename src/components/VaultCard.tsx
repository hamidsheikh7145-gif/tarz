import { memo } from 'react'
import { motion } from 'framer-motion'
import { Plus, Star } from 'lucide-react'
import type { VaultItem, VaultStatus } from '../db/database'
import { useMediaUrl } from '../lib/media'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export const STATUS_META: Record<VaultStatus, { label: string; activeLabel?: string; bg: string; color: string }> = {
  active: { label: 'In Progress', activeLabel: 'Reading', bg: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' },
  completed: { label: 'Completed', bg: 'var(--success-soft)', color: 'var(--success)' },
  planned: { label: 'Planned', bg: 'var(--bg-recessed)', color: 'var(--ink-secondary)' },
  'on-hold': { label: 'On Hold', bg: 'rgba(201, 138, 58, 0.14)', color: '#B57424' },
  dropped: { label: 'Dropped', bg: 'var(--danger-soft)', color: 'var(--danger)' },
}

export function getStatusLabel(status: VaultStatus, shelfName?: string): string {
  if (status === 'active') {
    const lower = (shelfName || '').toLowerCase()
    if (lower.includes('movie') || lower.includes('series') || lower.includes('anime') || lower.includes('show')) {
      return 'Watching'
    }
    return 'Reading'
  }
  return STATUS_META[status].label
}

function getFallbackTint(title: string): string {
  const palette = ['#5D6B82', '#5C8A6D', '#C96F58', '#B8843F', '#5587B5', '#8C7A6B']
  let hash = 0
  for (let i = 0; i < title.length; i++) hash = (hash * 31 + title.charCodeAt(i)) | 0
  return palette[Math.abs(hash) % palette.length]
}

interface VaultCardProps {
  item: VaultItem
  shelfName: string
  onOpen: (item: VaultItem) => void
  onIncrement: (item: VaultItem) => void
}

export const VaultCard = memo(function VaultCard({
  item,
  shelfName,
  onOpen,
  onIncrement,
}: VaultCardProps) {
  const coverSrc = item.coverMediaId ? `tarz-media://${item.coverMediaId}` : item.coverUrl
  const resolvedCover = useMediaUrl(coverSrc)
  const statusInfo = STATUS_META[item.status]
  const statusLabel = getStatusLabel(item.status, shelfName)
  const fallbackColor = getFallbackTint(item.title || shelfName)

  const progressText =
    item.progressTotal && item.progressTotal > 0
      ? `${item.progressUnit} ${item.progressCurrent}/${item.progressTotal}`
      : `${item.progressUnit} ${item.progressCurrent}`

  const canIncrement =
    !item.progressTotal || item.progressCurrent < item.progressTotal

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileTap={{ scale: TAP_SCALE.card }}
      transition={SPRINGS.list}
      onClick={() => onOpen(item)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen(item)
        }
      }}
      className="tarz-card flex flex-col overflow-hidden cursor-pointer text-left"
      style={{ borderRadius: '20px' }}
    >
      {/* 2:3 Poster Cover */}
      <div
        className="relative aspect-[2/3] w-full overflow-hidden"
        style={{ backgroundColor: 'var(--bg-recessed)' }}
      >
        {resolvedCover ? (
          <img
            src={resolvedCover}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div
            className="flex h-full w-full flex-col justify-between p-3.5"
            style={{
              background: `linear-gradient(155deg, ${fallbackColor}24 0%, ${fallbackColor}0E 100%)`,
            }}
          >
            <span
              className="text-[10.5px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: fallbackColor }}
            >
              {shelfName}
            </span>
            <div
              className="line-clamp-4 text-[16px] font-semibold leading-[1.22] tracking-[-0.02em]"
              style={{ color: 'var(--ink-primary)' }}
            >
              {item.title || 'Untitled'}
            </div>
            <span
              className="text-[11px] font-medium tabular-nums"
              style={{ color: 'var(--ink-tertiary)' }}
            >
              {item.year ?? 'Collection'}
            </span>
          </div>
        )}

        {/* Rating floating pill */}
        {item.rating !== null && item.rating > 0 && (
          <span
            className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-full px-2 py-[3px] text-[10.5px] font-bold tabular-nums"
            style={{
              backgroundColor: 'rgba(23, 27, 42, 0.72)',
              color: '#FFFFFF',
            }}
          >
            <Star className="h-2.5 w-2.5" fill="#F6C85F" stroke="#F6C85F" />
            {item.rating}
          </span>
        )}
      </div>

      {/* Info Footer */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
        <div className="min-w-0">
          <h3
            className="text-[13.5px] font-semibold leading-snug line-clamp-2"
            style={{ color: 'var(--ink-primary)' }}
          >
            {item.title || 'Untitled'}
          </h3>
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className="inline-flex items-center rounded-full px-2 py-[2px] text-[10.5px] font-semibold"
              style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        {/* Inline quick +1 progress pill */}
        <div className="flex items-center justify-between gap-1 pt-0.5">
          <span
            className="text-[11px] font-medium tabular-nums truncate"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {progressText}
          </span>
          {canIncrement && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.86 }}
              transition={SPRINGS.tap}
              aria-label={`Increment progress for ${item.title}`}
              onClick={(e) => {
                e.stopPropagation()
                onIncrement(item)
              }}
              className="inline-flex h-[24px] shrink-0 items-center gap-0.5 rounded-full px-2 text-[10.5px] font-bold cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--ink-primary)',
              }}
            >
              <Plus className="h-2.5 w-2.5" strokeWidth={2.8} />1
            </motion.button>
          )}
        </div>
      </div>
    </motion.article>
  )
})
