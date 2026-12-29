import { useEffect, useState } from 'react'
import { createId, db, requestPersistentStorage, type MediaRecord } from '../db/database'

const DIRECT_IMAGE_URL_RE =
  /^https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif|avif)(?:\?\S*)?$/i

export function isDirectImageUrl(text: string): boolean {
  const trimmed = text.trim()
  return DIRECT_IMAGE_URL_RE.test(trimmed)
}

export function extractMediaId(src: string): string | null {
  if (!src.startsWith('tarz-media://')) return null
  const id = src.slice('tarz-media://'.length).trim()
  return id || null
}

export function getExtFromMime(mime: string): string {
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('png')) return 'png'
  if (mime.includes('gif')) return 'gif'
  if (mime.includes('avif')) return 'avif'
  return 'jpg'
}

export function getMimeFromFilename(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.avif')) return 'image/avif'
  return 'image/jpeg'
}

/**
 * Compress an image Blob/File on-device using Canvas to WebP (fallback JPEG/PNG).
 * Notes: maxWidth = 1080px, quality = 0.8
 * Vault posters: maxWidth = 480px, quality = 0.8
 */
export async function compressAndSaveImage(
  file: Blob,
  options: { maxWidth?: number; quality?: number } = {}
): Promise<MediaRecord> {
  const maxWidth = options.maxWidth ?? 1080
  const quality = options.quality ?? 0.8

  const sourceUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not decode image'))
      el.src = sourceUrl
    })

    const origW = img.naturalWidth || img.width || 1
    const origH = img.naturalHeight || img.height || 1
    const scale = origW > maxWidth ? maxWidth / origW : 1
    const targetW = Math.max(1, Math.round(origW * scale))
    const targetH = Math.max(1, Math.round(origH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable')
    }
    ctx.drawImage(img, 0, 0, targetW, targetH)

    const toBlob = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

    // Prefer WebP; fall back cleanly to JPEG or PNG if unsupported
    let outBlob = await toBlob('image/webp')
    if (!outBlob || outBlob.type !== 'image/webp') {
      outBlob = await toBlob('image/jpeg')
    }
    if (!outBlob) {
      outBlob = (await toBlob('image/png')) ?? file
    }

    const record: MediaRecord = {
      id: createId('m'),
      mime: outBlob.type || 'image/webp',
      blob: outBlob,
      width: targetW,
      height: targetH,
      size: outBlob.size,
      createdAt: Date.now(),
    }

    await db.media.put(record)
    void requestPersistentStorage()
    return record
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}

/**
 * Fetch a remote image URL and compress it into local IndexedDB media (falls back to throwing on CORS failure).
 */
export async function fetchAndSaveImageUrl(
  url: string,
  options: { maxWidth?: number; quality?: number } = {}
): Promise<MediaRecord> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  if (!blob.type.startsWith('image/')) {
    throw new Error('URL does not point to an image')
  }
  return compressAndSaveImage(blob, options)
}

// ── Cached ObjectURL Manager (prevents Android RAM leaks) ─────────────
interface CacheEntry {
  url: string
  refs: number
}

const urlCache = new Map<string, CacheEntry>()

export async function acquireMediaUrl(id: string): Promise<string | null> {
  const cached = urlCache.get(id)
  if (cached) {
    cached.refs++
    return cached.url
  }
  const record = await db.media.get(id)
  if (!record) return null
  const url = URL.createObjectURL(record.blob)
  urlCache.set(id, { url, refs: 1 })
  return url
}

export function releaseMediaUrl(id: string): void {
  const entry = urlCache.get(id)
  if (!entry) return
  entry.refs--
  if (entry.refs <= 0) {
    URL.revokeObjectURL(entry.url)
    urlCache.delete(id)
  }
}

export function evictMediaUrl(id: string): void {
  const entry = urlCache.get(id)
  if (!entry) return
  URL.revokeObjectURL(entry.url)
  urlCache.delete(id)
}

export function revokeAllMediaUrls(): void {
  for (const entry of urlCache.values()) {
    URL.revokeObjectURL(entry.url)
  }
  urlCache.clear()
}

/**
 * React hook resolving either a `tarz-media://<id>` / media ID or normal URL cleanly with automatic cleanup.
 */
export function useMediaUrl(mediaIdOrSrc: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => {
    if (!mediaIdOrSrc) return null
    if (/^https?:\/\//i.test(mediaIdOrSrc)) return mediaIdOrSrc
    const id = mediaIdOrSrc.startsWith('tarz-media://')
      ? extractMediaId(mediaIdOrSrc)
      : mediaIdOrSrc
    return id ? urlCache.get(id)?.url ?? null : null
  })

  useEffect(() => {
    if (!mediaIdOrSrc) {
      setUrl(null)
      return
    }
    if (/^https?:\/\//i.test(mediaIdOrSrc)) {
      setUrl(mediaIdOrSrc)
      return
    }
    const id = mediaIdOrSrc.startsWith('tarz-media://')
      ? extractMediaId(mediaIdOrSrc)
      : mediaIdOrSrc
    if (!id) {
      setUrl(null)
      return
    }

    let cancelled = false
    let acquired = false
    void acquireMediaUrl(id).then((resolved) => {
      if (cancelled) {
        if (resolved) releaseMediaUrl(id)
        return
      }
      acquired = Boolean(resolved)
      setUrl(resolved)
    })

    return () => {
      cancelled = true
      if (acquired) {
        releaseMediaUrl(id)
      }
    }
  }, [mediaIdOrSrc])

  return url
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * Read pasted image blobs from a ClipboardEvent or navigator.clipboard.read().
 */
export async function readClipboardImageBlob(): Promise<Blob | null> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.read) {
    return null
  }
  const items = await navigator.clipboard.read()
  for (const item of items) {
    const imgType = item.types.find((t) => t.startsWith('image/'))
    if (imgType) {
      return item.getType(imgType)
    }
  }
  return null
}
