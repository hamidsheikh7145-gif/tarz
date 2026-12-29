import { memo } from 'react'
import { motion } from 'framer-motion'
import { Check, Minus, Plus, Star } from 'lucide-react'
import type { VaultItem, VaultStatus } from '../db/database'
import { useMediaUrl } from '../lib/media'
import { useLongPress } from '../hooks/useLongPress'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

export const STATUS_META: Record<
  VaultStatus,
  { label: string; bg: string; color: string }
> = {
  active: { label: 'In Progress', bg: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' },
  completed: { label: 'Completed', bg: 'var(--success-soft)', color: 'var(--success)' },
  planned: { label: 'Planned', bg: 'var(--bg-recessed)', color: 'var(--ink-secondary)' },
  'on-hold': { label: 'On Hold', bg: 'rgba(201, 138, 58, 0.14)', color: '#B57424' },
  dropped: { label: 'Dropped', bg: 'var(--danger-soft)', color: 'var(--danger)' },
}

export function getStatusLabel(status: VaultStatus, shelfName?: string): string {
  if (status === 'active') {
    const lower = (shelfName || '').toLowerCase()
    if (
      lower.includes('movie') ||
      lower.includes('series') ||
      lower.includes('show') ||
      lower.includes('anime')
    ) {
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
  viewMode: 'grid' | 'list'
  selectMode?: boolean
  selected?: boolean
  haptics?: boolean
  onOpen: (item: VaultItem) => void
  onStepProgress: (item: VaultItem, delta: number) => void
  onToggleSelect?: (id: string) => void
  onLongPress?: (item: VaultItem) => void
}

export const VaultCard = memo(function VaultCard({
  item,
  shelfName,
  viewMode,
  selectMode = false,
  selected = false,
  haptics = true,
  onOpen,
  onStepProgress,
  onToggleSelect,
  onLongPress,
}: VaultCardProps) {
  const coverSrc = item.coverMediaId ? `tarz-media://${item.coverMediaId}` : item.coverUrl
  const resolvedCover = useMediaUrl(coverSrc)
  const statusInfo = STATUS_META[item.status]
  const statusLabel = getStatusLabel(item.status, shelfName)
  const fallbackColor = getFallbackTint(item.title || shelfName)

  const pct =
    item.progressTotal && item.progressTotal > 0
      ? Math.min(100, Math.round((item.progressCurrent / item.progressTotal) * 100))
      : null

  const progressText =
    item.progressTotal && item.progressTotal > 0
      ? `${item.progressUnit} ${item.progressCurrent}/${item.progressTotal}`
      : `${item.progressUnit} ${item.progressCurrent}`

  const canDec = item.progressCurrent > 0
  const canInc = !item.progressTotal || item.progressCurrent < item.progressTotal

  const { handlers, consumeFired } = useLongPress({
    haptics,
    onLongPress: () => {
      if (onLongPress) onLongPress(item)
    },
  })

  const handleClick = () => {
    if (consumeFired()) return
    if (selectMode) {
      onToggleSelect?.(item.id)
      return
    }
    onOpen(item)
  }

  if (viewMode === 'list') {
    return (
      <motion.article
        layout="position"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96 }}
        whileTap={{ scale: TAP_SCALE.card }}
        transition={SPRINGS.list}
        onClick={handleClick}
        {...handlers}
        role="button"
        tabIndex={0}
        className="tarz-card relative flex items-center gap-3 p-2.5 cursor-pointer text-left"
        style={{
          borderRadius: '18px',
          boxShadow: selected ? '0 0 0 2px var(--ink-primary)' : undefined,
        }}
      >
        <div
          className="relative h-[68px] w-[46px] shrink-0 overflow-hidden rounded-[10px] flex items-center justify-center"
          style={{ backgroundColor: `${fallbackColor}20` }}
        >
          {resolvedCover ? (
            <img src={resolvedCover} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
          ) : (
            <span className="text-[11px] font-bold" style={{ color: fallbackColor }}>
              {(item.title || '?').slice(0, 2).toUpperCase()}
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[14px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
              {item.title || 'Untitled'}
            </h3>
            {item.rating !== null && item.rating > 0 && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-bold tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
                <Star className="h-2.5 w-2.5" fill="#F6C85F" stroke="#F6C85F" />
                {item.rating.toFixed(1)}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className="rounded-full px-2 py-[1px] text-[10px] font-semibold"
              style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}
            >
              {statusLabel}
            </span>
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
              {progressText}
            </span>
          </div>
          {pct !== null && (
            <div className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-recessed)' }}>
              <div
                className="h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: pct >= 100 ? 'var(--success)' : 'var(--accent-coral)',
                }}
              />
            </div>
          )}
        </div>

        {selectMode ? (
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full mr-1"
            style={{
              backgroundColor: selected ? 'var(--ink-primary)' : 'var(--bg-recessed)',
              color: 'var(--ink-inverse)',
              border: selected ? 'none' : '1.5px solid var(--border-strong)',
            }}
          >
            {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
          </span>
        ) : (
          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={!canDec}
              aria-label="Decrease progress"
              onClick={() => onStepProgress(item, -1)}
              className="flex h-[28px] w-[26px] items-center justify-center rounded-full cursor-pointer disabled:opacity-30"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              <Minus className="h-3 w-3" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              disabled={!canInc}
              aria-label="Increase progress"
              onClick={() => onStepProgress(item, 1)}
              className="flex h-[28px] w-[28px] items-center justify-center rounded-full cursor-pointer disabled:opacity-30"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              <Plus className="h-3 w-3" strokeWidth={2.5} />
            </button>
          </div>
        )}
      </motion.article>
    )
  }

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      whileTap={{ scale: TAP_SCALE.card }}
      transition={SPRINGS.list}
      onClick={handleClick}
      {...handlers}
      role="button"
      tabIndex={0}
      className="tarz-card relative flex flex-col overflow-hidden cursor-pointer text-left"
      style={{
        borderRadius: '20px',
        boxShadow: selected ? '0 0 0 2.5px var(--ink-primary)' : undefined,
      }}
    >
      {/* 2:3 Poster Cover */}
      <div
        className="relative aspect-[2/3] w-full overflow-hidden"
        style={{ backgroundColor: 'var(--bg-recessed)' }}
      >
        {resolvedCover ? (
          <img src={resolvedCover} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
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
            <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
              {item.year ?? 'Collection'}
            </span>
          </div>
        )}

        {/* Selection badge */}
        {selectMode && (
          <span
            className="absolute top-2 left-2 flex h-6 w-6 items-center justify-center rounded-full"
            style={{
              backgroundColor: selected ? 'var(--ink-primary)' : 'rgba(255,255,255,0.88)',
              color: 'var(--ink-inverse)',
              border: selected ? 'none' : '1.5px solid rgba(23,27,42,0.28)',
            }}
          >
            {selected && <Check className="h-3.5 w-3.5" strokeWidth={2.8} />}
          </span>
        )}

        {/* Rating badge */}
        {item.rating !== null && item.rating > 0 && (
          <span
            className="absolute top-2 right-2 inline-flex items-center gap-0.5 rounded-full px-2 py-[3px] text-[10.5px] font-bold tabular-nums"
            style={{ backgroundColor: 'rgba(23, 27, 42, 0.72)', color: '#FFFFFF' }}
          >
            <Star className="h-2.5 w-2.5" fill="#F6C85F" stroke="#F6C85F" />
            {item.rating.toFixed(1).replace(/\.0$/, '')}
          </span>
        )}
      </div>

      {/* Info Footer */}
      <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold leading-snug line-clamp-2" style={{ color: 'var(--ink-primary)' }}>
            {item.title || 'Untitled'}
          </h3>
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className="inline-flex items-center rounded-full px-2 py-[2px] text-[10px] font-semibold"
              style={{ backgroundColor: statusInfo.bg, color: statusInfo.color }}
            >
              {statusLabel}
            </span>
          </div>
          {pct !== null && (
            <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-recessed)' }}>
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{
                  width: `${pct}%`,
                  backgroundColor: pct >= 100 ? 'var(--success)' : 'var(--accent-coral)',
                }}
              />
            </div>
          )}
        </div>

        {/* Direct - / +1 progress stepper pill */}
        {!selectMode && (
          <div className="flex items-center justify-between gap-1 pt-0.5" onClick={(e) => e.stopPropagation()}>
            <span className="text-[10.5px] font-medium tabular-nums truncate" style={{ color: 'var(--ink-secondary)' }}>
              {progressText}
            </span>
            <div
              className="inline-flex shrink-0 items-center rounded-full p-0.5"
              style={{ backgroundColor: 'var(--bg-recessed)' }}
            >
              <button
                type="button"
                disabled={!canDec}
                aria-label={`Decrement progress for ${item.title}`}
                onClick={() => onStepProgress(item, -1)}
                className="flex h-[22px] w-[20px] items-center justify-center rounded-full cursor-pointer disabled:opacity-30"
                style={{ color: 'var(--ink-secondary)' }}
              >
                <Minus className="h-2.5 w-2.5" strokeWidth={2.6} />
              </button>
              <button
                type="button"
                disabled={!canInc}
                aria-label={`Increment progress for ${item.title}`}
                onClick={() => onStepProgress(item, 1)}
                className="inline-flex h-[22px] items-center rounded-full px-1.5 text-[10px] font-bold cursor-pointer disabled:opacity-30"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)' }}
              >
                +1
              </button>
            </div>
          </div>
        )}
      </div>
    </motion.article>
  )
})
