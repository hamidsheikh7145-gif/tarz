import {
  db,
  createId,
  DEFAULT_SETTINGS,
  FOLDER_COLORS,
  type AppSettings,
  type Folder,
  type MediaRecord,
  type Note,
  type PluginRecord,
  type Shelf,
  type TaskItem,
  type VaultItem,
} from '../db/database'
import { parseFrontmatter } from './markdown'
import { toDateKey } from './dates'
import { getExtFromMime, getMimeFromFilename } from './media'

function slugifyFilename(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-_]/g, '')
    .replace(/\s+/g, '-')
    .slice(0, 48)
  return cleaned || 'untitled-note'
}

function escapeYamlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`
}

export function noteToMarkdownFile(note: Note, folderName: string | null): string {
  const tagsYaml = `[${note.tags.map((t) => escapeYamlString(t)).join(', ')}]`
  const frontmatter = [
    '---',
    `id: ${escapeYamlString(note.id)}`,
    `title: ${escapeYamlString(note.title || 'Untitled')}`,
    `folder: ${escapeYamlString(folderName || '')}`,
    `tags: ${tagsYaml}`,
    `pinned: ${note.pinned}`,
    `archived: ${note.archived}`,
    `createdAt: ${note.createdAt}`,
    `updatedAt: ${note.updatedAt}`,
    '---',
    '',
  ].join('\n')
  return frontmatter + note.body
}

export function vaultItemToMarkdownFile(item: VaultItem, shelfName: string): string {
  const tagsYaml = `[${item.tags.map((t) => escapeYamlString(t)).join(', ')}]`
  const frontmatter = [
    '---',
    `id: ${escapeYamlString(item.id)}`,
    `type: "vault"`,
    `title: ${escapeYamlString(item.title || 'Untitled')}`,
    `shelf: ${escapeYamlString(shelfName)}`,
    `status: ${escapeYamlString(item.status)}`,
    `rating: ${item.rating ?? ''}`,
    `progressCurrent: ${item.progressCurrent}`,
    `progressTotal: ${item.progressTotal ?? ''}`,
    `progressUnit: ${escapeYamlString(item.progressUnit)}`,
    `year: ${item.year ?? ''}`,
    `creator: ${escapeYamlString(item.creator || '')}`,
    `tags: ${tagsYaml}`,
    `coverMediaId: ${escapeYamlString(item.coverMediaId || '')}`,
    `coverUrl: ${escapeYamlString(item.coverUrl || '')}`,
    `linkedNoteId: ${escapeYamlString(item.linkedNoteId || '')}`,
    `createdAt: ${item.createdAt}`,
    `updatedAt: ${item.updatedAt}`,
    '---',
    '',
  ].join('\n')
  return frontmatter + item.review
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function exportSingleNoteMarkdown(note: Note, folderName: string | null): void {
  const content = noteToMarkdownFile(note, folderName)
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  triggerBlobDownload(blob, `${slugifyFilename(note.title)}.md`)
}

export async function exportAllNotesZip(): Promise<{
  noteCount: number
  taskCount: number
  vaultCount: number
  mediaCount: number
}> {
  // Dynamically load JSZip so initial cold boot stays lightweight on Android
  const { default: JSZip } = await import('jszip')

  const [notes, folders, tasks, shelves, vaultItems, mediaList] = await Promise.all([
    db.notes.filter((n) => n.deletedAt === null).toArray(),
    db.folders.toArray(),
    db.tasks.toArray(),
    db.shelves.toArray(),
    db.vaultItems.toArray(),
    db.media.toArray(),
  ])

  const folderMap = new Map(folders.map((f) => [f.id, f.name]))
  const shelfMap = new Map(shelves.map((s) => [s.id, s.name]))
  const zip = new JSZip()
  const usedNames = new Set<string>()

  for (const note of notes) {
    const folderName = note.folderId ? folderMap.get(note.folderId) ?? null : null
    const baseName = slugifyFilename(note.title)
    const dir = folderName ? `${slugifyFilename(folderName)}/` : ''
    let candidate = `${dir}${baseName}.md`
    let suffix = 2
    while (usedNames.has(candidate)) {
      candidate = `${dir}${baseName}-${suffix}.md`
      suffix++
    }
    usedNames.add(candidate)
    zip.file(candidate, noteToMarkdownFile(note, folderName))
  }

  // Export Vault items inside `vault/` as Markdown with YAML frontmatter
  const usedVaultNames = new Set<string>()
  for (const item of vaultItems) {
    const shelfName = shelfMap.get(item.shelfId) ?? 'Collection'
    const baseName = slugifyFilename(item.title)
    let candidate = `vault/${slugifyFilename(shelfName)}/${baseName}.md`
    let suffix = 2
    while (usedVaultNames.has(candidate)) {
      candidate = `vault/${slugifyFilename(shelfName)}/${baseName}-${suffix}.md`
      suffix++
    }
    usedVaultNames.add(candidate)
    zip.file(candidate, vaultItemToMarkdownFile(item, shelfName))
  }

  // Export compressed media binaries inside `media/`
  const mediaManifest: Record<string, { mime: string; width: number; height: number; ext: string }> = {}
  for (const m of mediaList) {
    const ext = getExtFromMime(m.mime)
    zip.file(`media/${m.id}.${ext}`, m.blob)
    mediaManifest[m.id] = { mime: m.mime, width: m.width, height: m.height, ext }
  }

  zip.file('tasks.json', JSON.stringify(tasks, null, 2))
  zip.file(
    'meta.json',
    JSON.stringify(
      {
        app: 'Tarz',
        version: 2,
        exportedAt: Date.now(),
        folders,
        shelves,
        media: mediaManifest,
      },
      null,
      2
    )
  )

  const blob = await zip.generateAsync({ type: 'blob' })
  triggerBlobDownload(blob, `tarz-backup-${toDateKey(Date.now())}.zip`)
  return {
    noteCount: notes.length,
    taskCount: tasks.length,
    vaultCount: vaultItems.length,
    mediaCount: mediaList.length,
  }
}

export interface FullJsonBackup {
  app: 'Tarz'
  version: 1 | 2 | 3
  exportedAt: number
  notes: Note[]
  folders: Folder[]
  tasks: TaskItem[]
  plugins?: PluginRecord[]
  shelves?: Shelf[]
  vaultItems?: VaultItem[]
  settings?: AppSettings
}

export async function exportFullJsonBackup(): Promise<{
  noteCount: number
  folderCount: number
  taskCount: number
  pluginCount: number
  vaultCount: number
}> {
  const [notes, folders, tasks, plugins, shelves, vaultItems, settings] = await Promise.all([
    db.notes.toArray(),
    db.folders.toArray(),
    db.tasks.toArray(),
    db.plugins.toArray(),
    db.shelves.toArray(),
    db.vaultItems.toArray(),
    db.settings.get('preferences'),
  ])

  const payload: FullJsonBackup = {
    app: 'Tarz',
    version: 3,
    exportedAt: Date.now(),
    notes,
    folders,
    tasks,
    plugins,
    shelves,
    vaultItems,
    settings: settings ?? DEFAULT_SETTINGS,
  }

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  triggerBlobDownload(blob, `tarz-full-backup-${toDateKey(Date.now())}.json`)
  return {
    noteCount: notes.length,
    folderCount: folders.length,
    taskCount: tasks.length,
    pluginCount: plugins.length,
    vaultCount: vaultItems.length,
  }
}

export interface ImportSummary {
  notesAdded: number
  notesUpdated: number
  foldersAdded: number
  tasksAdded: number
  vaultAdded: number
  mediaAdded: number
}

async function resolveFolderByName(name: string): Promise<string | null> {
  const trimmed = name.trim()
  if (!trimmed) return null
  const existing = await db.folders
    .filter((f) => f.name.toLowerCase() === trimmed.toLowerCase())
    .first()
  if (existing) return existing.id
  const count = await db.folders.count()
  const color = FOLDER_COLORS[count % FOLDER_COLORS.length].hex
  const created: Folder = {
    id: createId('f'),
    name: trimmed,
    color,
    createdAt: Date.now(),
    order: count,
  }
  await db.folders.put(created)
  return created.id
}

async function resolveShelfByName(name: string): Promise<string> {
  const trimmed = name.trim() || 'Movies'
  const existing = await db.shelves
    .filter((s) => s.name.toLowerCase() === trimmed.toLowerCase())
    .first()
  if (existing) return existing.id
  const count = await db.shelves.count()
  const created: Shelf = {
    id: createId('sh'),
    name: trimmed,
    order: count,
    isBuiltIn: false,
    createdAt: Date.now(),
  }
  await db.shelves.put(created)
  return created.id
}

export async function importBackupFile(file: File): Promise<ImportSummary> {
  const summary: ImportSummary = {
    notesAdded: 0,
    notesUpdated: 0,
    foldersAdded: 0,
    tasksAdded: 0,
    vaultAdded: 0,
    mediaAdded: 0,
  }
  const lowerName = file.name.toLowerCase()

  if (lowerName.endsWith('.json')) {
    const raw = await file.text()
    const parsed = JSON.parse(raw) as Partial<FullJsonBackup>
    const folderIdsBefore = new Set(await db.folders.toCollection().primaryKeys())

    if (Array.isArray(parsed.folders)) {
      for (const f of parsed.folders) {
        if (f && typeof f.id === 'string' && typeof f.name === 'string') {
          if (!folderIdsBefore.has(f.id)) {
            await db.folders.put(f)
            summary.foldersAdded++
          }
        }
      }
    }

    if (Array.isArray(parsed.shelves)) {
      for (const s of parsed.shelves) {
        if (s && typeof s.id === 'string' && typeof s.name === 'string') {
          if (!(await db.shelves.get(s.id))) {
            await db.shelves.put(s)
          }
        }
      }
    }

    if (Array.isArray(parsed.vaultItems)) {
      for (const v of parsed.vaultItems) {
        if (v && typeof v.id === 'string' && typeof v.title === 'string') {
          const existing = await db.vaultItems.get(v.id)
          if (!existing || (v.updatedAt || 0) > existing.updatedAt) {
            await db.vaultItems.put(v)
            if (!existing) summary.vaultAdded++
          }
        }
      }
    }

    if (Array.isArray(parsed.notes)) {
      for (const n of parsed.notes) {
        if (!n || typeof n.id !== 'string' || typeof n.body !== 'string') continue
        const existing = await db.notes.get(n.id)
        if (!existing) {
          await db.notes.put(n)
          summary.notesAdded++
        } else if ((n.updatedAt || 0) > existing.updatedAt) {
          await db.notes.put(n)
          summary.notesUpdated++
        }
      }
    }

    if (Array.isArray(parsed.tasks)) {
      for (const t of parsed.tasks) {
        if (!t || typeof t.id !== 'string' || typeof t.title !== 'string') continue
        if (!(await db.tasks.get(t.id))) {
          await db.tasks.put(t)
          summary.tasksAdded++
        }
      }
    }

    if (Array.isArray(parsed.plugins)) {
      for (const p of parsed.plugins) {
        if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') continue
        const existing = await db.plugins.get(p.id)
        if (!existing || (p.updatedAt || 0) > existing.updatedAt) {
          await db.plugins.put({
            ...p,
            settings: p.settings && typeof p.settings === 'object' ? p.settings : {},
          })
        }
      }
    }

    if (parsed.settings && parsed.settings.id === 'preferences') {
      const current = (await db.settings.get('preferences')) ?? DEFAULT_SETTINGS
      await db.settings.put({ ...current, ...parsed.settings, id: 'preferences', hasSeeded: true })
    }
    return summary
  }

  if (lowerName.endsWith('.zip')) {
    const { default: JSZip } = await import('jszip')
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const entries = Object.values(zip.files).filter((e) => !e.dir)

    // Restore folders, shelves, and media metadata if present
    let mediaMeta: Record<string, { mime?: string; width?: number; height?: number }> = {}
    const metaEntry = entries.find((e) => e.name.endsWith('meta.json'))
    if (metaEntry) {
      try {
        const meta = JSON.parse(await metaEntry.async('text')) as {
          folders?: Folder[]
          shelves?: Shelf[]
          media?: Record<string, { mime?: string; width?: number; height?: number }>
        }
        if (Array.isArray(meta.folders)) {
          for (const f of meta.folders) {
            if (f && f.id && f.name && !(await db.folders.get(f.id))) {
              await db.folders.put(f)
              summary.foldersAdded++
            }
          }
        }
        if (Array.isArray(meta.shelves)) {
          for (const s of meta.shelves) {
            if (s && s.id && s.name && !(await db.shelves.get(s.id))) {
              await db.shelves.put(s)
            }
          }
        }
        if (meta.media && typeof meta.media === 'object') {
          mediaMeta = meta.media
        }
      } catch {
        // Ignore malformed meta.json
      }
    }

    // Restore media binaries from `media/`
    for (const entry of entries) {
      if (!entry.name.startsWith('media/')) continue
      const filePart = entry.name.slice('media/'.length)
      const id = filePart.replace(/\.[^.]+$/, '')
      if (!id || (await db.media.get(id))) continue
      const info = mediaMeta[id]
      const mime = info?.mime || getMimeFromFilename(filePart)
      const ab = await entry.async('arraybuffer')
      const blob = new Blob([ab], { type: mime })
      const rec: MediaRecord = {
        id,
        mime,
        blob,
        width: info?.width ?? 0,
        height: info?.height ?? 0,
        size: blob.size,
        createdAt: Date.now(),
      }
      await db.media.put(rec)
      summary.mediaAdded++
    }

    // Restore tasks if present
    const tasksEntry = entries.find((e) => e.name.endsWith('tasks.json'))
    if (tasksEntry) {
      try {
        const tasks = JSON.parse(await tasksEntry.async('text')) as TaskItem[]
        if (Array.isArray(tasks)) {
          for (const t of tasks) {
            if (t && t.id && t.title && !(await db.tasks.get(t.id))) {
              await db.tasks.put(t)
              summary.tasksAdded++
            }
          }
        }
      } catch {
        // Ignore malformed tasks.json
      }
    }

    // Restore .md notes and vault items
    for (const entry of entries) {
      if (!entry.name.toLowerCase().endsWith('.md')) continue
      const content = await entry.async('text')
      const { meta, body } = parseFrontmatter(content)

      if (entry.name.startsWith('vault/') || meta.type === 'vault') {
        const shelfName = typeof meta.shelf === 'string' ? meta.shelf : 'Movies'
        const shelfId = await resolveShelfByName(shelfName)
        const id = typeof meta.id === 'string' && meta.id ? meta.id : createId('v')
        const existing = await db.vaultItems.get(id)
        const now = Date.now()
        const validStatuses = ['active', 'completed', 'planned', 'on-hold', 'dropped']
        const status =
          typeof meta.status === 'string' && validStatuses.includes(meta.status)
            ? (meta.status as VaultItem['status'])
            : 'planned'
        const validUnits = ['Ch', 'Ep', 'Page', 'Vol']
        const unit =
          typeof meta.progressUnit === 'string' && validUnits.includes(meta.progressUnit)
            ? (meta.progressUnit as VaultItem['progressUnit'])
            : 'Ep'
        const vaultItem: VaultItem = {
          id,
          title: typeof meta.title === 'string' ? meta.title : 'Untitled',
          shelfId,
          status,
          rating: typeof meta.rating === 'number' ? meta.rating : null,
          progressCurrent: typeof meta.progressCurrent === 'number' ? meta.progressCurrent : 0,
          progressTotal: typeof meta.progressTotal === 'number' ? meta.progressTotal : null,
          progressUnit: unit,
          year: typeof meta.year === 'number' ? meta.year : null,
          creator: typeof meta.creator === 'string' ? meta.creator : '',
          tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
          review: body,
          coverMediaId: typeof meta.coverMediaId === 'string' && meta.coverMediaId ? meta.coverMediaId : null,
          coverUrl: typeof meta.coverUrl === 'string' && meta.coverUrl ? meta.coverUrl : null,
          linkedNoteId: typeof meta.linkedNoteId === 'string' && meta.linkedNoteId ? meta.linkedNoteId : null,
          createdAt: typeof meta.createdAt === 'number' ? meta.createdAt : now,
          updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : now,
        }
        if (!existing || vaultItem.updatedAt > existing.updatedAt) {
          await db.vaultItems.put(vaultItem)
          if (!existing) summary.vaultAdded++
        }
        continue
      }

      const fallbackTitle =
        entry.name
          .split('/')
          .pop()
          ?.replace(/\.md$/i, '')
          .replace(/[-_]+/g, ' ') || 'Imported Note'

      const folderName = typeof meta.folder === 'string' ? meta.folder : ''
      const folderId = folderName ? await resolveFolderByName(folderName) : null
      const noteId = typeof meta.id === 'string' && meta.id ? meta.id : createId('n')
      const existing = await db.notes.get(noteId)
      const now = Date.now()
      const noteObj: Note = {
        id: existing && !meta.id ? createId('n') : noteId,
        title: typeof meta.title === 'string' ? meta.title : fallbackTitle,
        body,
        folderId,
        tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
        pinned: Boolean(meta.pinned),
        archived: Boolean(meta.archived),
        deletedAt: null,
        locked: false,
        createdAt: typeof meta.createdAt === 'number' ? meta.createdAt : now,
        updatedAt: typeof meta.updatedAt === 'number' ? meta.updatedAt : now,
      }
      if (!existing) {
        await db.notes.put(noteObj)
        summary.notesAdded++
      } else if (noteObj.updatedAt > existing.updatedAt) {
        await db.notes.put(noteObj)
        summary.notesUpdated++
      }
    }
    return summary
  }

  if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown') || lowerName.endsWith('.txt')) {
    const content = await file.text()
    const { meta, body } = parseFrontmatter(content)
    const fallbackTitle = file.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[-_]+/g, ' ')
    const folderName = typeof meta.folder === 'string' ? meta.folder : ''
    const folderId = folderName ? await resolveFolderByName(folderName) : null
    const now = Date.now()
    const note: Note = {
      id: createId('n'),
      title: typeof meta.title === 'string' ? meta.title : fallbackTitle,
      body,
      folderId,
      tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
      pinned: Boolean(meta.pinned),
      archived: false,
      deletedAt: null,
      locked: false,
      createdAt: typeof meta.createdAt === 'number' ? meta.createdAt : now,
      updatedAt: now,
    }
    await db.notes.put(note)
    summary.notesAdded++
    return summary
  }

  throw new Error('Please choose a .zip, .json, or .md backup file.')
}
