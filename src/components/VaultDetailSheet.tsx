import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ClipboardPaste,
  ExternalLink,
  ImagePlus,
  Link2,
  Trash2,
  X,
} from 'lucide-react'
import {
  createId,
  type Shelf,
  type VaultItem,
  type VaultProgressUnit,
  type VaultStatus,
} from '../db/database'
import {
  compressAndSaveImage,
  fetchAndSaveImageUrl,
  readClipboardImageBlob,
  useMediaUrl,
} from '../lib/media'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { SpringSheet } from './SpringSheet'
import { ConfirmSheet } from './ConfirmSheet'
import { getStatusLabel } from './VaultCard'

const STATUSES: VaultStatus[] = ['active', 'completed', 'planned', 'on-hold', 'dropped']
const UNITS: VaultProgressUnit[] = ['Ch', 'Ep', 'Page', 'Vol']

interface VaultDetailSheetProps {
  open: boolean
  item: VaultItem | null
  shelves: Shelf[]
  defaultShelfId: string
  haptics?: boolean
  onClose: () => void
  onSave: (item: VaultItem) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onOpenLinkedNote: (title: string, linkedNoteId: string | null, itemId: string) => void
  onToast: (msg: string) => void
}

export function VaultDetailSheet({
  open,
  item,
  shelves,
  defaultShelfId,
  haptics = true,
  onClose,
  onSave,
  onDelete,
  onOpenLinkedNote,
  onToast,
}: VaultDetailSheetProps) {
  const [title, setTitle] = useState('')
  const [shelfId, setShelfId] = useState(defaultShelfId)
  const [status, setStatus] = useState<VaultStatus>('active')
  const [rating, setRating] = useState('')
  const [progressCurrent, setProgressCurrent] = useState('0')
  const [progressTotal, setProgressTotal] = useState('')
  const [progressUnit, setProgressUnit] = useState<VaultProgressUnit>('Ep')
  const [year, setYear] = useState('')
  const [creator, setCreator] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [review, setReview] = useState('')
  const [coverMediaId, setCoverMediaId] = useState<string | null>(null)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [urlInputOpen, setUrlInputOpen] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')
  const [uploading, setUploading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const activeCoverSrc = coverMediaId ? `tarz-media://${coverMediaId}` : coverUrl
  const resolvedCover = useMediaUrl(activeCoverSrc)

  useEffect(() => {
    if (!open) return
    if (item) {
      setTitle(item.title)
      setShelfId(item.shelfId)
      setStatus(item.status)
      setRating(item.rating !== null ? String(item.rating) : '')
      setProgressCurrent(String(item.progressCurrent))
      setProgressTotal(item.progressTotal !== null ? String(item.progressTotal) : '')
      setProgressUnit(item.progressUnit)
      setYear(item.year !== null ? String(item.year) : '')
      setCreator(item.creator)
      setTagsText(item.tags.join(', '))
      setReview(item.review)
      setCoverMediaId(item.coverMediaId)
      setCoverUrl(item.coverUrl)
    } else {
      const targetShelf = shelves.find((s) => s.id === defaultShelfId) ?? shelves[0]
      const lower = (targetShelf?.name || '').toLowerCase()
      setTitle('')
      setShelfId(targetShelf?.id || defaultShelfId)
      setStatus('active')
      setRating('')
      setProgressCurrent('0')
      setProgressTotal('')
      setProgressUnit(lower.includes('manga') ? 'Ch' : lower.includes('book') ? 'Page' : 'Ep')
      setYear('')
      setCreator('')
      setTagsText('')
      setReview('')
      setCoverMediaId(null)
      setCoverUrl(null)
    }
    setUrlInputOpen(false)
    setUrlDraft('')
  }, [open, item, defaultShelfId, shelves])

  const currentShelfName = shelves.find((s) => s.id === shelfId)?.name ?? ''

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const rec = await compressAndSaveImage(file, { maxWidth: 480, quality: 0.8 })
      setCoverMediaId(rec.id)
      setCoverUrl(null)
      triggerHaptic(8, haptics)
      onToast('Poster saved locally (WebP)')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not process image')
    } finally {
      setUploading(false)
    }
  }

  const handlePasteCover = async () => {
    setUploading(true)
    try {
      const blob = await readClipboardImageBlob()
      if (blob) {
        const rec = await compressAndSaveImage(blob, { maxWidth: 480, quality: 0.8 })
        setCoverMediaId(rec.id)
        setCoverUrl(null)
        triggerHaptic(8, haptics)
        onToast('Pasted cover image')
        return
      }
      // Fallback: check clipboard text for image URL
      const text = (await navigator.clipboard?.readText?.())?.trim() || ''
      if (/^https?:\/\//i.test(text)) {
        try {
          const rec = await fetchAndSaveImageUrl(text, { maxWidth: 480, quality: 0.8 })
          setCoverMediaId(rec.id)
          setCoverUrl(null)
          onToast('Downloaded & compressed cover')
        } catch {
          setCoverUrl(text)
          setCoverMediaId(null)
          onToast('Linked cover image URL')
        }
      } else {
        onToast('No image found in clipboard')
      }
    } catch {
      onToast('Clipboard access blocked — try Upload or URL')
    } finally {
      setUploading(false)
    }
  }

  const handleApplyUrl = async () => {
    const clean = urlDraft.trim()
    if (!/^https?:\/\//i.test(clean)) {
      onToast('Enter a valid https:// image URL')
      return
    }
    setUploading(true)
    try {
      const rec = await fetchAndSaveImageUrl(clean, { maxWidth: 480, quality: 0.8 })
      setCoverMediaId(rec.id)
      setCoverUrl(null)
      onToast('Saved compressed poster')
    } catch {
      setCoverUrl(clean)
      setCoverMediaId(null)
      onToast('Linked external cover URL')
    } finally {
      setUploading(false)
      setUrlInputOpen(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      onToast('Please enter a title')
      return
    }
    const parsedRating = rating.trim() ? Math.min(10, Math.max(0, Number(rating))) : null
    const parsedCurrent = Math.max(0, parseInt(progressCurrent, 10) || 0)
    const parsedTotal = progressTotal.trim() ? Math.max(0, parseInt(progressTotal, 10) || 0) : null
    const parsedYear = year.trim() ? parseInt(year, 10) || null : null
    const tags = tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean)

    const now = Date.now()
    const payload: VaultItem = {
      id: item?.id ?? createId('v'),
      title: title.trim(),
      shelfId,
      status,
      rating: Number.isFinite(parsedRating as number) ? parsedRating : null,
      progressCurrent: parsedCurrent,
      progressTotal: parsedTotal,
      progressUnit,
      year: parsedYear,
      creator: creator.trim(),
      tags,
      review,
      coverMediaId,
      coverUrl,
      linkedNoteId: item?.linkedNoteId ?? null,
      createdAt: item?.createdAt ?? now,
      updatedAt: now,
    }
    await onSave(payload)
    triggerHaptic(8, haptics)
    onClose()
  }

  return (
    <>
      <SpringSheet
        open={open}
        onClose={onClose}
        maxHeightClass="max-h-[90dvh]"
        ariaLabel={item ? 'Edit collection item' : 'Add collection item'}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 pb-4">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {item ? 'Edit Entry' : 'New Entry'}
            </h3>
            {item && (
              <button
                type="button"
                aria-label="Delete entry"
                onClick={() => setConfirmDelete(true)}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.9} />
              </button>
            )}
          </div>

          {/* Cover image picker row */}
          <div className="flex items-start gap-3">
            <div
              className="relative h-[112px] w-[76px] shrink-0 overflow-hidden rounded-[14px] flex items-center justify-center"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {resolvedCover ? (
                <>
                  <img src={resolvedCover} alt="Cover" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove cover"
                    onClick={() => {
                      setCoverMediaId(null)
                      setCoverUrl(null)
                    }}
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'rgba(23,27,42,0.72)', color: '#FFFFFF' }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <span className="text-[10.5px] font-medium text-center px-1" style={{ color: 'var(--ink-tertiary)' }}>
                  {uploading ? '...' : '2:3 Cover'}
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title (movie, manga, book...)"
                className="h-[42px] w-full rounded-[14px] px-3 text-[15px] font-semibold outline-none placeholder:text-[var(--ink-tertiary)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handlePasteCover}
                  className="inline-flex h-[32px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Paste Cover
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-[32px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  Upload
                </button>
                <button
                  type="button"
                  onClick={() => setUrlInputOpen((v) => !v)}
                  className="inline-flex h-[32px] items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <Link2 className="h-3.5 w-3.5" />
                  URL
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleUploadFile}
                />
              </div>

              {urlInputOpen && (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="https://example.com/poster.jpg"
                    className="h-[34px] flex-1 rounded-full px-3 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      border: '1px solid var(--border-strong)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyUrl()}
                    className="h-[34px] rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                  >
                    Set
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Shelf & Status */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Shelf
              </span>
              <select
                value={shelfId}
                onChange={(e) => setShelfId(e.target.value)}
                className="h-[40px] rounded-[13px] px-3 text-[13.5px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                {shelves.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Status
              </span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VaultStatus)}
                className="h-[40px] rounded-[13px] px-3 text-[13.5px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {getStatusLabel(st, currentShelfName)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Progress current / total / unit */}
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Current
              </span>
              <input
                type="number"
                min={0}
                value={progressCurrent}
                onChange={(e) => setProgressCurrent(e.target.value)}
                className="h-[38px] rounded-[12px] px-2.5 text-[14px] font-semibold tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Total
              </span>
              <input
                type="number"
                min={0}
                value={progressTotal}
                placeholder="—"
                onChange={(e) => setProgressTotal(e.target.value)}
                className="h-[38px] rounded-[12px] px-2.5 text-[14px] tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Unit
              </span>
              <select
                value={progressUnit}
                onChange={(e) => setProgressUnit(e.target.value as VaultProgressUnit)}
                className="h-[38px] rounded-[12px] px-2.5 text-[13.5px] font-medium outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Rating, Year, Creator */}
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Rating (0-10)
              </span>
              <input
                type="number"
                min={0}
                max={10}
                step={0.5}
                value={rating}
                placeholder="—"
                onChange={(e) => setRating(e.target.value)}
                className="h-[38px] rounded-[12px] px-2.5 text-[14px] tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Year
              </span>
              <input
                type="number"
                value={year}
                placeholder="2026"
                onChange={(e) => setYear(e.target.value)}
                className="h-[38px] rounded-[12px] px-2.5 text-[14px] tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Creator
              </span>
              <input
                type="text"
                value={creator}
                placeholder="Author / Dir"
                onChange={(e) => setCreator(e.target.value)}
                className="h-[38px] rounded-[12px] px-2.5 text-[13px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-strong)',
                }}
              />
            </label>
          </div>

          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Genres / tags (comma separated)"
            className="h-[38px] w-full rounded-[12px] px-3 text-[13px] outline-none placeholder:text-[var(--ink-tertiary)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--border-strong)',
            }}
          />

          {/* Personal Review / Thoughts */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Review / Thoughts (Markdown)
              </span>
              {item && title.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onOpenLinkedNote(title.trim(), item.linkedNoteId, item.id)
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
                  style={{ color: 'var(--accent-coral)' }}
                >
                  <ExternalLink className="h-3 w-3" />
                  Open [[{title.trim().slice(0, 14)}]] Note
                </button>
              )}
            </div>
            <textarea
              rows={4}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="Write your notes, favorite quotes, or thoughts..."
              className="selectable-text w-full rounded-[14px] p-3 text-[14px] leading-relaxed outline-none resize-none placeholder:text-[var(--ink-tertiary)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-strong)',
              }}
            />
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            className="h-[48px] w-full rounded-full text-[15px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            {item ? 'Save Changes' : 'Add to Vault'}
          </motion.button>
        </form>
      </SpringSheet>

      <ConfirmSheet
        open={confirmDelete}
        title={`Remove “${item?.title ?? ''}”?`}
        description="This deletes the entry from your Vault collection. Linked notes are kept safe."
        confirmLabel="Remove"
        destructive
        onConfirm={() => {
          if (item) {
            void onDelete(item.id)
            onClose()
          }
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  )
}
