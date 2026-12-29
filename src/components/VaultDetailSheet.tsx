import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ClipboardPaste,
  ExternalLink,
  ImagePlus,
  Link2,
  Plus,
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
import { parseYouTubeUrl } from '../lib/youtube'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { SpringSheet } from './SpringSheet'
import { ConfirmSheet } from './ConfirmSheet'
import { ImageLightbox, type LightboxTarget } from './ImageLightbox'
import { YouTubeEmbed } from './YouTubeEmbed'
import { getStatusLabel } from './VaultCard'

const STATUSES: VaultStatus[] = ['active', 'completed', 'planned', 'on-hold', 'dropped']
const UNITS: VaultProgressUnit[] = ['Ch', 'Ep', 'Vol', 'Page', 'Min']

function GalleryThumb({
  src,
  onClick,
}: {
  src: string
  onClick: () => void
}) {
  const resolved = useMediaUrl(src)
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative h-[78px] w-[112px] shrink-0 overflow-hidden rounded-[12px] cursor-pointer"
      style={{
        backgroundColor: 'var(--bg-recessed)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      {resolved ? (
        <img src={resolved} alt="Screenshot" loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
          ...
        </span>
      )}
    </button>
  )
}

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
  const [altTitle, setAltTitle] = useState('')
  const [shelfId, setShelfId] = useState(defaultShelfId)
  const [status, setStatus] = useState<VaultStatus>('active')
  const [rating, setRating] = useState<number | null>(null)
  const [progressCurrent, setProgressCurrent] = useState('0')
  const [progressTotal, setProgressTotal] = useState('')
  const [progressUnit, setProgressUnit] = useState<VaultProgressUnit>('Ep')
  const [season, setSeason] = useState('')
  const [year, setYear] = useState('')
  const [creator, setCreator] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [review, setReview] = useState('')
  const [coverMediaId, setCoverMediaId] = useState<string | null>(null)
  const [coverUrl, setCoverUrl] = useState<string | null>(null)
  const [galleryMediaIds, setGalleryMediaIds] = useState<string[]>([])
  const [galleryUrls, setGalleryUrls] = useState<string[]>([])
  const [urlInputOpen, setUrlInputOpen] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')
  const [uploading, setUploading] = useState(false)
  const [lightbox, setLightbox] = useState<LightboxTarget | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const coverFileRef = useRef<HTMLInputElement>(null)
  const galleryFileRef = useRef<HTMLInputElement>(null)
  const activeCoverSrc = coverMediaId ? `tarz-media://${coverMediaId}` : coverUrl
  const resolvedCover = useMediaUrl(activeCoverSrc)
  const hasYouTubeSource = Boolean(sourceUrl && parseYouTubeUrl(sourceUrl))

  useEffect(() => {
    if (!open) return
    if (item) {
      setTitle(item.title)
      setAltTitle(item.altTitle || '')
      setShelfId(item.shelfId)
      setStatus(item.status)
      setRating(item.rating)
      setProgressCurrent(String(item.progressCurrent))
      setProgressTotal(item.progressTotal !== null ? String(item.progressTotal) : '')
      setProgressUnit(item.progressUnit)
      setSeason(item.season !== null && item.season !== undefined ? String(item.season) : '')
      setYear(item.year !== null ? String(item.year) : '')
      setCreator(item.creator)
      setSourceUrl(item.sourceUrl || '')
      setTagsText(item.tags.join(', '))
      setReview(item.review)
      setCoverMediaId(item.coverMediaId)
      setCoverUrl(item.coverUrl)
      setGalleryMediaIds(item.galleryMediaIds || [])
      setGalleryUrls(item.galleryUrls || [])
    } else {
      const targetShelf = shelves.find((s) => s.id === defaultShelfId) ?? shelves[0]
      const lower = (targetShelf?.name || '').toLowerCase()
      setTitle('')
      setAltTitle('')
      setShelfId(targetShelf?.id || defaultShelfId)
      setStatus('active')
      setRating(null)
      setProgressCurrent('0')
      setProgressTotal('')
      setProgressUnit(
        lower.includes('manga')
          ? 'Ch'
          : lower.includes('book')
          ? 'Page'
          : lower.includes('movie')
          ? 'Min'
          : 'Ep'
      )
      setSeason('')
      setYear('')
      setCreator('')
      setSourceUrl('')
      setTagsText('')
      setReview('')
      setCoverMediaId(null)
      setCoverUrl(null)
      setGalleryMediaIds([])
      setGalleryUrls([])
    }
    setUrlInputOpen(false)
    setUrlDraft('')
  }, [open, item, defaultShelfId, shelves])

  const currentShelfName = shelves.find((s) => s.id === shelfId)?.name ?? ''

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploading(true)
    try {
      const rec = await compressAndSaveImage(file, { maxWidth: 480, quality: 0.8 })
      setCoverMediaId(rec.id)
      setCoverUrl(null)
      triggerHaptic(8, haptics)
      onToast('Poster saved (WebP)')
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
      const text = (await navigator.clipboard?.readText?.())?.trim() || ''
      if (/^https?:\/\//i.test(text)) {
        try {
          const rec = await fetchAndSaveImageUrl(text, { maxWidth: 480, quality: 0.8 })
          setCoverMediaId(rec.id)
          setCoverUrl(null)
          onToast('Compressed & saved cover')
        } catch {
          setCoverUrl(text)
          setCoverMediaId(null)
          onToast('Linked cover image URL')
        }
      } else {
        onToast('No image found in clipboard')
      }
    } catch {
      onToast('Clipboard blocked — use Upload or URL')
    } finally {
      setUploading(false)
    }
  }

  const handleApplyUrl = async () => {
    const clean = urlDraft.trim()
    if (!/^https?:\/\//i.test(clean)) {
      onToast('Enter a valid https:// URL')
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
      onToast('Linked cover URL')
    } finally {
      setUploading(false)
      setUrlInputOpen(false)
    }
  }

  const handleAddGalleryFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length === 0) return
    setUploading(true)
    try {
      const added: string[] = []
      for (const f of files) {
        const rec = await compressAndSaveImage(f, { maxWidth: 1080, quality: 0.8 })
        added.push(rec.id)
      }
      setGalleryMediaIds((p) => [...p, ...added])
      onToast(`Added ${added.length} screenshot${added.length === 1 ? '' : 's'}`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add screenshots')
    } finally {
      setUploading(false)
    }
  }

  const handlePasteGallery = async () => {
    setUploading(true)
    try {
      const blob = await readClipboardImageBlob()
      if (blob) {
        const rec = await compressAndSaveImage(blob, { maxWidth: 1080, quality: 0.8 })
        setGalleryMediaIds((p) => [...p, rec.id])
        onToast('Pasted screenshot')
        return
      }
      const text = (await navigator.clipboard?.readText?.())?.trim() || ''
      if (/^https?:\/\//i.test(text)) {
        try {
          const rec = await fetchAndSaveImageUrl(text, { maxWidth: 1080, quality: 0.8 })
          setGalleryMediaIds((p) => [...p, rec.id])
          onToast('Added screenshot')
        } catch {
          setGalleryUrls((p) => [...p, text])
          onToast('Linked screenshot URL')
        }
      } else {
        onToast('No image found in clipboard')
      }
    } catch {
      onToast('Clipboard blocked — try Upload')
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) {
      onToast('Please enter a title')
      return
    }
    const parsedCurrent = Math.max(0, parseInt(progressCurrent, 10) || 0)
    const parsedTotal = progressTotal.trim() ? Math.max(0, parseInt(progressTotal, 10) || 0) : null
    const parsedSeason = season.trim() ? Math.max(1, parseInt(season, 10) || 1) : null
    const parsedYear = year.trim() ? parseInt(year, 10) || null : null
    const tags = tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
      .filter(Boolean)

    const now = Date.now()
    const payload: VaultItem = {
      id: item?.id ?? createId('v'),
      title: title.trim(),
      altTitle: altTitle.trim(),
      shelfId,
      status,
      rating,
      progressCurrent: parsedCurrent,
      progressTotal: parsedTotal,
      progressUnit,
      season: parsedSeason,
      year: parsedYear,
      creator: creator.trim(),
      tags,
      review,
      coverMediaId,
      coverUrl,
      galleryMediaIds,
      galleryUrls,
      sourceUrl: sourceUrl.trim() || null,
      linkedNoteId: item?.linkedNoteId ?? null,
      createdAt: item?.createdAt ?? now,
      updatedAt: now,
    }
    await onSave(payload)
    triggerHaptic(8, haptics)
    onClose()
  }

  const allGallery = [
    ...galleryMediaIds.map((id) => ({ key: `m:${id}`, src: `tarz-media://${id}`, mediaId: id })),
    ...galleryUrls.map((url, idx) => ({ key: `u:${idx}:${url}`, src: url, mediaId: null as string | null })),
  ]

  return (
    <>
      <SpringSheet
        open={open}
        onClose={onClose}
        maxHeightClass="max-h-[92dvh]"
        ariaLabel={item ? 'Edit Vault item' : 'Add Vault item'}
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

          {/* Cover & Titles */}
          <div className="flex items-start gap-3">
            <div
              className="relative h-[120px] w-[82px] shrink-0 overflow-hidden rounded-[14px] flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                border: '1px solid var(--border-hairline)',
              }}
              onClick={() => {
                if (activeCoverSrc) {
                  setLightbox({
                    src: activeCoverSrc,
                    alt: title,
                    mediaId: coverMediaId,
                    onDelete: () => {
                      setCoverMediaId(null)
                      setCoverUrl(null)
                    },
                  })
                }
              }}
            >
              {resolvedCover ? (
                <>
                  <img src={resolvedCover} alt="Cover" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove cover"
                    onClick={(e) => {
                      e.stopPropagation()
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

            <div className="flex flex-1 flex-col gap-1.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Title"
                className="h-[40px] w-full rounded-[13px] px-3 text-[14.5px] font-semibold outline-none placeholder:text-[var(--ink-tertiary)]"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
              />
              <input
                type="text"
                value={altTitle}
                onChange={(e) => setAltTitle(e.target.value)}
                placeholder="Alt / original title (optional)"
                className="h-[34px] w-full rounded-[11px] px-3 text-[12px] outline-none placeholder:text-[var(--ink-tertiary)]"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-secondary)', border: '1px solid var(--border-hairline)' }}
              />
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={handlePasteCover}
                  className="inline-flex h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <ClipboardPaste className="h-3 w-3" />
                  Paste
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => coverFileRef.current?.click()}
                  className="inline-flex h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <ImagePlus className="h-3 w-3" />
                  Upload
                </button>
                <button
                  type="button"
                  onClick={() => setUrlInputOpen((v) => !v)}
                  className="inline-flex h-[30px] items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <Link2 className="h-3 w-3" />
                  URL
                </button>
                <input ref={coverFileRef} type="file" accept="image/*" className="hidden" onChange={handleUploadCover} />
              </div>
              {urlInputOpen && (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    placeholder="https://..."
                    className="h-[32px] flex-1 rounded-full px-3 text-[11.5px] outline-none"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyUrl()}
                    className="h-[32px] rounded-full px-3 text-[11.5px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                  >
                    Set
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Shelf & Status */}
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Shelf"
              value={shelfId}
              onChange={(e) => setShelfId(e.target.value)}
              className="h-[38px] rounded-[12px] px-3 text-[13px] font-medium outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
            >
              {shelves.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              aria-label="Status"
              value={status}
              onChange={(e) => setStatus(e.target.value as VaultStatus)}
              className="h-[38px] rounded-[12px] px-3 text-[13px] font-medium outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>{getStatusLabel(st, currentShelfName)}</option>
              ))}
            </select>
          </div>

          {/* Rating 0.0–10.0 Slider */}
          <div className="tarz-card flex items-center gap-3 px-3.5 py-2.5">
            <span className="text-[11.5px] font-semibold shrink-0" style={{ color: 'var(--ink-secondary)' }}>
              Rating
            </span>
            <input
              type="range"
              min={0}
              max={10}
              step={0.5}
              value={rating ?? 0}
              onChange={(e) => {
                const v = Number(e.target.value)
                setRating(v === 0 ? null : v)
              }}
              className="flex-1 accent-[#F06449]"
            />
            <span
              className="w-[34px] text-right text-[13.5px] font-bold tabular-nums"
              style={{ color: 'var(--ink-primary)' }}
            >
              {rating !== null ? rating.toFixed(1) : '—'}
            </span>
          </div>

          {/* Progress Current / Total / Season / Unit */}
          <div className="grid grid-cols-4 gap-1.5">
            <label className="flex flex-col gap-0.5">
              <span className="px-1 text-[10.5px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>Current</span>
              <input
                type="number"
                min={0}
                value={progressCurrent}
                onChange={(e) => setProgressCurrent(e.target.value)}
                className="h-[36px] rounded-[11px] px-2 text-[13px] font-semibold tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="px-1 text-[10.5px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>Total</span>
              <input
                type="number"
                min={0}
                value={progressTotal}
                placeholder="—"
                onChange={(e) => setProgressTotal(e.target.value)}
                className="h-[36px] rounded-[11px] px-2 text-[13px] tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="px-1 text-[10.5px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>Season</span>
              <input
                type="number"
                min={1}
                value={season}
                placeholder="—"
                onChange={(e) => setSeason(e.target.value)}
                className="h-[36px] rounded-[11px] px-2 text-[13px] tabular-nums outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
              />
            </label>
            <label className="flex flex-col gap-0.5">
              <span className="px-1 text-[10.5px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>Unit</span>
              <select
                value={progressUnit}
                onChange={(e) => setProgressUnit(e.target.value as VaultProgressUnit)}
                className="h-[36px] rounded-[11px] px-1.5 text-[12.5px] font-medium outline-none"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Year & Creator */}
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="Year"
              className="h-[36px] rounded-[11px] px-2.5 text-[13px] tabular-nums outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
            />
            <input
              type="text"
              value={creator}
              onChange={(e) => setCreator(e.target.value)}
              placeholder="Creator / Director / Studio"
              className="col-span-2 h-[36px] rounded-[11px] px-2.5 text-[13px] outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
            />
          </div>

          {/* Source / Trailer URL + YouTube Facade */}
          <div className="flex flex-col gap-2">
            <input
              type="text"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="Source / Trailer URL (YouTube links embed automatically)"
              className="h-[36px] w-full rounded-[11px] px-3 text-[12.5px] outline-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
            />
            {hasYouTubeSource && <YouTubeEmbed url={sourceUrl} compact />}
          </div>

          {/* Screenshots / Media Gallery Strip */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Screenshots / Panels ({allGallery.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePasteGallery()}
                  className="inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[10.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <ClipboardPaste className="h-3 w-3" />
                  Paste
                </button>
                <button
                  type="button"
                  onClick={() => galleryFileRef.current?.click()}
                  className="inline-flex h-[26px] items-center gap-1 rounded-full px-2.5 text-[10.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
                <input ref={galleryFileRef} type="file" accept="image/*" multiple className="hidden" onChange={handleAddGalleryFiles} />
              </div>
            </div>

            {allGallery.length > 0 && (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {allGallery.map((g) => (
                  <GalleryThumb
                    key={g.key}
                    src={g.src}
                    onClick={() =>
                      setLightbox({
                        src: g.src,
                        alt: `${title} screenshot`,
                        mediaId: g.mediaId,
                        onDelete: () => {
                          if (g.mediaId) {
                            setGalleryMediaIds((p) => p.filter((id) => id !== g.mediaId))
                          } else {
                            setGalleryUrls((p) => p.filter((u) => u !== g.src))
                          }
                        },
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>

          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Genres / tags (comma separated)"
            className="h-[36px] w-full rounded-[11px] px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
          />

          {/* Review / Notes */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Personal Review & Thoughts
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
                  Create / Open Linked Note
                </button>
              )}
            </div>
            <textarea
              rows={4}
              value={review}
              onChange={(e) => setReview(e.target.value)}
              placeholder="Markdown review, favorite scenes, quotes..."
              className="selectable-text w-full rounded-[14px] p-3 text-[13.5px] leading-relaxed outline-none resize-none"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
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

      <ImageLightbox target={lightbox} onClose={() => setLightbox(null)} />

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
