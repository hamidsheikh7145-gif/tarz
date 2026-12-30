import {
  createId,
  createNote,
  createShelf,
  db,
  updateVaultItem,
  upsertVaultItem,
  type CommandRecord,
  type Note,
  type VaultItem,
  type VaultProgressUnit,
  type VaultStatus,
} from '../db/database'
import { compressAndSaveImage, fetchAndSaveImageUrl } from '../lib/media'
import { nativeRequest, type NativeHttpResponse } from '../lib/nativeHttp'
import type { PromptField } from '../components/PromptFormSheet'

export interface ConsoleLogEntry {
  id: number
  level: 'log' | 'error' | 'info'
  text: string
  timeMs: number
}

export interface CommandRunResult {
  ok: boolean
  elapsedMs: number
  logs: ConsoleLogEntry[]
  error?: string
}

export interface CommandHostBridge {
  getActiveNote: () => Note | null
  insertText: (text: string) => void
  toast: (msg: string) => void
  promptFields: (title: string, fields: PromptField[]) => Promise<Record<string, string> | null>
  getProxyUrl: () => string
  onLog?: (entry: ConsoleLogEntry) => void
}

function formatLogArg(arg: unknown): string {
  if (typeof arg === 'string') return arg
  if (arg instanceof Error) return arg.stack || arg.message
  try {
    return JSON.stringify(arg, null, 2)
  } catch {
    return String(arg)
  }
}

async function resolveShelfId(name?: string): Promise<string> {
  const clean = (name || 'Movies').trim()
  const existing = await db.shelves
    .filter((s) => s.name.toLowerCase() === clean.toLowerCase())
    .first()
  if (existing) return existing.id
  const created = await createShelf(clean)
  return created.id
}

function buildBridgeUrl(proxyBase: string, targetUrl: string): string {
  const base = proxyBase.trim()
  if (!base) return targetUrl
  if (base.includes('{url}')) return base.replace('{url}', encodeURIComponent(targetUrl))
  if (base.endsWith('=') || base.endsWith('/')) return `${base}${encodeURIComponent(targetUrl)}`
  return `${base}${base.includes('?') ? '&' : '?'}url=${encodeURIComponent(targetUrl)}`
}

export async function runCommandScript(
  cmd: Pick<CommandRecord, 'name' | 'code'>,
  bridge: CommandHostBridge
): Promise<CommandRunResult> {
  const started = performance.now()
  const logs: ConsoleLogEntry[] = []
  let logSeq = 0

  const emitLog = (level: ConsoleLogEntry['level'], args: unknown[]) => {
    const entry: ConsoleLogEntry = {
      id: ++logSeq,
      level,
      text: args.map(formatLogArg).join(' '),
      timeMs: Math.round(performance.now() - started),
    }
    logs.push(entry)
    bridge.onLog?.(entry)
  }

  const normalizeHeaders = (raw?: HeadersInit): Record<string, string> => {
    const out: Record<string, string> = {}
    if (!raw) return out
    if (raw instanceof Headers) {
      raw.forEach((v, k) => {
        out[k] = v
      })
    } else if (Array.isArray(raw)) {
      for (const [k, v] of raw) out[k] = v
    } else {
      Object.assign(out, raw)
    }
    return out
  }

  const smartFetch = async (
    url: string,
    opts?: RequestInit & { useBridge?: boolean }
  ): Promise<NativeHttpResponse> => {
    const proxyBase = bridge.getProxyUrl()
    const shouldProxy = Boolean(opts?.useBridge && proxyBase)
    const reqOpts = {
      method: opts?.method || 'GET',
      headers: normalizeHeaders(opts?.headers),
      body: typeof opts?.body === 'string' ? opts.body : undefined,
    }

    if (shouldProxy) {
      return nativeRequest(buildBridgeUrl(proxyBase, url), reqOpts)
    }

    try {
      const res = await nativeRequest(url, reqOpts)
      if (!res.ok && proxyBase && res.status >= 400) {
        emitLog('info', [`Direct fetch returned HTTP ${res.status}, trying bridge...`])
        return nativeRequest(buildBridgeUrl(proxyBase, url), reqOpts)
      }
      return res
    } catch (err) {
      if (proxyBase) {
        emitLog('info', ['Direct fetch failed, retrying via Proxy / Bridge URL...'])
        return nativeRequest(buildBridgeUrl(proxyBase, url), reqOpts)
      }
      throw err
    }
  }

  const ctx = {
    prompt: async (label: string, defaultVal = ''): Promise<string | null> => {
      const res = await bridge.promptFields(label, [
        { key: 'value', label, type: 'text', defaultValue: defaultVal, placeholder: label },
      ])
      return res ? res.value : null
    },

    form: async (fields: PromptField[], title?: string): Promise<Record<string, string> | null> => {
      return bridge.promptFields(title || cmd.name, fields)
    },

    fetch: smartFetch,

    fetchJSON: async (url: string, opts?: RequestInit & { useBridge?: boolean }) => {
      const res = await smartFetch(url, opts)
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${url}`)
      return res.json()
    },

    fetchHTML: async (url: string, opts?: RequestInit & { useBridge?: boolean }) => {
      const res = await smartFetch(url, opts)
      const html = await res.text()
      const doc = new DOMParser().parseFromString(html, 'text/html')
      return { html, doc, status: res.status }
    },

    saveImage: async (urlOrBlob: string | Blob): Promise<string> => {
      const rec =
        typeof urlOrBlob === 'string'
          ? await fetchAndSaveImageUrl(urlOrBlob, { maxWidth: 1080, quality: 0.8 })
          : await compressAndSaveImage(urlOrBlob, { maxWidth: 1080, quality: 0.8 })
      return `tarz-media://${rec.id}`
    },

    insertText: (md: string) => bridge.insertText(md),

    getActiveNote: () => bridge.getActiveNote(),

    createNote: async (input: {
      title?: string
      body?: string
      folder?: string
      tags?: string[]
    }) => {
      let folderId: string | null = null
      if (input.folder) {
        const f = await db.folders
          .filter((x) => x.name.toLowerCase() === input.folder!.trim().toLowerCase())
          .first()
        folderId = f?.id ?? null
      }
      return createNote({
        title: input.title ?? '',
        body: input.body ?? '',
        folderId,
        tags: Array.isArray(input.tags) ? input.tags : [],
      })
    },

    addToVault: async (input: Partial<VaultItem> & {
      title: string
      shelf?: string
      unit?: VaultProgressUnit
      genres?: string[]
      galleryUrls?: string[]
    }) => {
      const shelfId = input.shelfId || (await resolveShelfId(input.shelf))
      const now = Date.now()
      const item: VaultItem = {
        id: input.id || createId('v'),
        title: input.title.trim() || 'Untitled',
        altTitle: input.altTitle || '',
        shelfId,
        status: (input.status as VaultStatus) || 'planned',
        rating: typeof input.rating === 'number' ? input.rating : null,
        progressCurrent: typeof input.progressCurrent === 'number' ? input.progressCurrent : 0,
        progressTotal: typeof input.progressTotal === 'number' ? input.progressTotal : null,
        progressUnit: input.unit || input.progressUnit || 'Ep',
        season: typeof input.season === 'number' ? input.season : null,
        year: typeof input.year === 'number' ? input.year : null,
        creator: input.creator || '',
        tags: Array.isArray(input.genres)
          ? input.genres
          : Array.isArray(input.tags)
          ? input.tags
          : [],
        review: input.review || '',
        coverMediaId: input.coverMediaId || null,
        coverUrl: input.coverUrl || null,
        galleryMediaIds: input.galleryMediaIds || [],
        galleryUrls: input.galleryUrls || [],
        sourceUrl: input.sourceUrl || null,
        linkedNoteId: input.linkedNoteId || null,
        createdAt: now,
        updatedAt: now,
      }
      return upsertVaultItem(item)
    },

    updateVaultItem: async (id: string, patch: Partial<VaultItem>) => {
      await updateVaultItem(id, patch)
    },

    log: (...args: unknown[]) => emitLog('log', args),

    toast: (msg: string) => bridge.toast(String(msg)),
  }

  const fakeConsole = {
    log: (...args: unknown[]) => emitLog('log', args),
    info: (...args: unknown[]) => emitLog('info', args),
    warn: (...args: unknown[]) => emitLog('info', args),
    error: (...args: unknown[]) => emitLog('error', args),
  }

  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor as new (
      ...args: string[]
    ) => (c: typeof ctx, con: typeof fakeConsole) => Promise<void>
    const runner = new AsyncFunction('ctx', 'console', cmd.code)
    await runner(ctx, fakeConsole)
    const elapsedMs = Math.round(performance.now() - started)
    return { ok: true, elapsedMs, logs }
  } catch (err) {
    const msg = err instanceof Error ? err.stack || err.message : String(err)
    emitLog('error', [msg])
    return {
      ok: false,
      elapsedMs: Math.round(performance.now() - started),
      logs,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}
