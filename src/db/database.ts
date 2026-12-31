import Dexie, { type Table } from 'dexie'
import { toDateKey } from '../lib/dates'

export type ThemeId = 'porcelain' | 'warm-paper' | 'soft-dark' | 'pure-ink'
export type FontId = 'plus-jakarta' | 'newsreader' | 'lora' | 'jetbrains'

export const THEME_META: Record<
  ThemeId,
  { label: string; canvas: string; surface: string; ring: string; ink: string; themeColor: string }
> = {
  porcelain: {
    label: 'Porcelain',
    canvas: '#F2F5F9',
    surface: '#FFFFFF',
    ring: '#171B2A',
    ink: '#171B2A',
    themeColor: '#F2F5F9',
  },
  'warm-paper': {
    label: 'Warm Paper',
    canvas: '#F7F2E8',
    surface: '#FFFCF6',
    ring: '#D96846',
    ink: '#2B2520',
    themeColor: '#F7F2E8',
  },
  'soft-dark': {
    label: 'Soft Dark',
    canvas: '#12151C',
    surface: '#1B202B',
    ring: '#C9F26B',
    ink: '#F2F4F8',
    themeColor: '#12151C',
  },
  'pure-ink': {
    label: 'Pure Ink',
    canvas: '#FAFAFA',
    surface: '#FFFFFF',
    ring: '#111111',
    ink: '#111111',
    themeColor: '#FAFAFA',
  },
}

export const FONT_META: Record<
  FontId,
  { label: string; shortLabel: string; cssVar: string; sample: string }
> = {
  'plus-jakarta': {
    label: 'Plus Jakarta Sans',
    shortLabel: 'Plus Jakarta',
    cssVar: 'var(--font-ui)',
    sample: 'Quiet clarity for everyday thoughts.',
  },
  newsreader: {
    label: 'Newsreader',
    shortLabel: 'Newsreader',
    cssVar: 'var(--font-newsreader)',
    sample: 'Editorial warmth for long reflection.',
  },
  lora: {
    label: 'Lora',
    shortLabel: 'Lora',
    cssVar: 'var(--font-lora)',
    sample: 'Timeless prose with gentle curves.',
  },
  jetbrains: {
    label: 'JetBrains Mono',
    shortLabel: 'JetBrains',
    cssVar: 'var(--font-mono)',
    sample: 'Structured notes & crisp code.',
  },
}

export const FOLDER_COLORS = [
  { id: 'slate', label: 'Slate', hex: '#5D6B82' },
  { id: 'sage', label: 'Sage', hex: '#5C8A6D' },
  { id: 'coral', label: 'Coral', hex: '#E56B52' },
  { id: 'amber', label: 'Amber', hex: '#C98A3A' },
  { id: 'sky', label: 'Sky', hex: '#5587B5' },
  { id: 'sand', label: 'Sand', hex: '#9A8772' },
] as const

export interface Folder {
  id: string
  name: string
  color: string
  privacyLocked?: boolean
  createdAt: number
  order: number
}

export type HighlightColorId = 'amber' | 'sage' | 'coral' | 'sky' | 'lavender' | 'sand'
export type ReadingWidthId = 'compact' | 'book' | 'wide'

export interface Note {
  id: string
  title: string
  body: string
  folderId: string | null
  tags: string[]
  pinned: boolean
  archived: boolean
  deletedAt: number | null
  locked: boolean
  privacyLocked?: boolean
  lastScrollTop?: number
  lastCursorPos?: number
  manuscriptMode?: boolean
  bookIndent?: boolean
  dropCap?: boolean
  readingWidth?: ReadingWidthId
  wordGoal?: number | null
  createdAt: number
  updatedAt: number
}

export interface NoteSnapshot {
  id: string
  noteId: string
  title: string
  body: string
  createdAt: number
}

export interface TaskItem {
  id: string
  title: string
  completed: boolean
  dueDate: string | null
  createdAt: number
  updatedAt: number
  completedAt: number | null
  order: number
}

export interface PluginRecord {
  id: string
  name: string
  version: string
  author: string
  description: string
  enabled: boolean
  isBuiltIn: boolean
  code?: string
  settings: Record<string, string | number | boolean>
  createdAt: number
  updatedAt: number
}

export type UiScaleId = 'compact' | 'snug' | 'default' | 'large'

export const UI_SCALE_META: Record<UiScaleId, { label: string; pct: string; factor: number }> = {
  compact: { label: 'Compact', pct: '85%', factor: 0.85 },
  snug: { label: 'Snug', pct: '92%', factor: 0.92 },
  default: { label: 'Default', pct: '100%', factor: 1.0 },
  large: { label: 'Large', pct: '108%', factor: 1.08 },
}

export interface Shelf {
  id: string
  name: string
  icon?: string
  order: number
  isBuiltIn?: boolean
  privacyLocked?: boolean
  createdAt: number
}

export type VaultStatus = 'active' | 'completed' | 'planned' | 'on-hold' | 'dropped'
export type VaultProgressUnit = 'Ch' | 'Ep' | 'Vol' | 'Page' | 'Min'

export interface VaultItem {
  id: string
  title: string
  altTitle?: string
  shelfId: string
  status: VaultStatus
  rating: number | null // 0.0..10.0
  progressCurrent: number
  progressTotal: number | null
  progressUnit: VaultProgressUnit
  season?: number | null
  year: number | null
  creator: string
  tags: string[]
  review: string
  coverMediaId: string | null
  coverUrl: string | null
  galleryMediaIds?: string[]
  galleryUrls?: string[]
  sourceUrl?: string | null
  linkedNoteId: string | null
  createdAt: number
  updatedAt: number
}

export type CommandPlacement = 'editor' | 'vault' | 'both' | 'quick'

export interface CommandRecord {
  id: string
  name: string
  description: string
  icon: string
  color: string
  placement: CommandPlacement
  code: string
  enabled: boolean
  order: number
  createdAt: number
  updatedAt: number
}

export interface MediaRecord {
  id: string
  mime: string
  blob: Blob
  width: number
  height: number
  size: number
  createdAt: number
}

export type HomeSortId = 'updated' | 'created' | 'alpha'

export interface AppSettings {
  id: 'preferences'
  theme: ThemeId
  fontFamily: FontId
  fontSize: number
  lineHeight: number
  fontWeight: 400 | 500
  textAlign: 'left' | 'justify'
  ligatures: boolean
  autoPairMarkdown: boolean
  showReadingStats: boolean
  haptics: boolean
  compactCards: boolean
  autoArchiveEmpty: boolean
  safeMode?: boolean
  uiScale?: UiScaleId
  homeSort?: HomeSortId
  proxyUrl?: string
  gdriveClientId?: string
  gdriveAutoBackup?: boolean
  gdriveKeepLatest5?: boolean
  gdriveLastBackupAt?: number
  gdriveLastDataHash?: string
  lastBackupAt?: number
  backupReminderDismissedAt?: number
  pinHash?: string
  fluidBoost?: boolean
  lastHighlightColor?: HighlightColorId
  viewMode: 'list' | 'grid'
  hasSeeded: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'preferences',
  theme: 'porcelain',
  fontFamily: 'plus-jakarta',
  fontSize: 15,
  lineHeight: 1.6,
  fontWeight: 400,
  textAlign: 'left',
  ligatures: true,
  autoPairMarkdown: true,
  showReadingStats: true,
  haptics: true,
  compactCards: false,
  autoArchiveEmpty: false,
  safeMode: false,
  uiScale: 'default',
  homeSort: 'updated',
  proxyUrl: '',
  gdriveClientId: '',
  gdriveAutoBackup: false,
  gdriveKeepLatest5: true,
  gdriveLastBackupAt: undefined,
  gdriveLastDataHash: '',
  fluidBoost: false,
  lastHighlightColor: 'amber',
  viewMode: 'list',
  hasSeeded: true,
}

class TarzDatabase extends Dexie {
  notes!: Table<Note, string>
  folders!: Table<Folder, string>
  tasks!: Table<TaskItem, string>
  settings!: Table<AppSettings, string>
  plugins!: Table<PluginRecord, string>
  shelves!: Table<Shelf, string>
  vaultItems!: Table<VaultItem, string>
  media!: Table<MediaRecord, string>
  commands!: Table<CommandRecord, string>
  snapshots!: Table<NoteSnapshot, string>

  constructor() {
    super('tarz_notes_db')
    this.version(1).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
    })
    this.version(2).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
      plugins: 'id, isBuiltIn, enabled, createdAt, updatedAt',
    })
    this.version(3).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
      plugins: 'id, isBuiltIn, enabled, createdAt, updatedAt',
    })
    this.version(4).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
      plugins: 'id, isBuiltIn, enabled, createdAt, updatedAt',
      shelves: 'id, name, order, createdAt',
      vaultItems: 'id, shelfId, status, rating, year, updatedAt, createdAt, *tags',
      media: 'id, mime, createdAt',
    })
    this.version(5).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
      plugins: 'id, isBuiltIn, enabled, createdAt, updatedAt',
      shelves: 'id, name, order, createdAt',
      vaultItems: 'id, shelfId, status, rating, year, updatedAt, createdAt, *tags',
      media: 'id, mime, createdAt',
      commands: 'id, placement, enabled, order, createdAt, updatedAt',
    })
    this.version(6).stores({
      notes: 'id, folderId, pinned, archived, deletedAt, createdAt, updatedAt, *tags',
      folders: 'id, name, order, createdAt',
      tasks: 'id, completed, dueDate, order, createdAt',
      settings: 'id',
      plugins: 'id, isBuiltIn, enabled, createdAt, updatedAt',
      shelves: 'id, name, order, createdAt',
      vaultItems: 'id, shelfId, status, rating, year, updatedAt, createdAt, *tags',
      media: 'id, mime, createdAt',
      commands: 'id, placement, enabled, order, createdAt, updatedAt',
      snapshots: 'id, noteId, createdAt',
    })
  }
}

export const db = new TarzDatabase()

export function createId(prefix = 'n'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

let storagePersistRequested = false

export async function requestPersistentStorage(): Promise<void> {
  if (storagePersistRequested) return
  storagePersistRequested = true
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      await navigator.storage.persist()
    }
  } catch {
    // Non-fatal
  }
}

let initPromise: Promise<void> | null = null

export async function ensureDatabaseSeeded(): Promise<void> {
  if (initPromise) return initPromise
  initPromise = (async () => {
    await db.open()
    const existingSettings = await db.settings.get('preferences')
    if (existingSettings?.hasSeeded) {
      return
    }

    const now = Date.now()
    const folderPersonalId = 'f_personal'
    const folderIdeasId = 'f_ideas'

    const starterFolders: Folder[] = [
      { id: folderPersonalId, name: 'Personal', color: '#5C8A6D', createdAt: now - 3600_000, order: 0 },
      { id: folderIdeasId, name: 'Ideas', color: '#5587B5', createdAt: now - 3500_000, order: 1 },
    ]

    const starterNotes: Note[] = [
      {
        id: 'n_welcome_tarz',
        title: 'Welcome to Tarz',
        body: `Tarz is a quiet, offline-first home for notes and daily tasks. Everything lives privately on your device with instant IndexedDB persistence.

## Quick Writing Shortcuts
- Type \`- [ ] \` at the start of a line to create an interactive task
- Wrap words in \`==double equals==\` for soft ==highlights==
- Use \`**bold**\`, \`*italic*\`, \`> quotes\`, and \`# headings\`
- Tap the **Aa** pill above to switch themes, fonts, text size, and spacing

> Tip: Switch between **Edit** and **Preview** at any time — checklist items stay clickable inside Preview and sync straight to your Tasks view.

## Safe Backups
Open **Settings** anytime to export every note as clean \`.md\` files inside a single \`.zip\` archive, or create a lossless JSON backup.`,
        folderId: folderIdeasId,
        tags: ['guide', 'markdown'],
        pinned: true,
        archived: false,
        deletedAt: null,
        locked: false,
        createdAt: now - 1800_000,
        updatedAt: now - 120_000,
      },
      {
        id: 'n_quick_checklist',
        title: 'Quick Checklist',
        body: `A light starting list to try out interactive checkboxes:

- [ ] Tap Aa to explore Porcelain, Warm Paper, Soft Dark, and Pure Ink
- [ ] Pin or archive a note from the card menu
- [x] Everything saves automatically as you type`,
        folderId: folderPersonalId,
        tags: ['checklist'],
        pinned: false,
        archived: false,
        deletedAt: null,
        locked: false,
        createdAt: now - 900_000,
        updatedAt: now - 60_000,
      },
    ]

    const todayKey = toDateKey(now)
    const starterTasks: TaskItem[] = [
      {
        id: 't_starter_1',
        title: 'Try creating a note with the lime + button',
        completed: false,
        dueDate: todayKey,
        createdAt: now - 600_000,
        updatedAt: now - 600_000,
        completedAt: null,
        order: 0,
      },
      {
        id: 't_starter_2',
        title: 'Export a backup archive from Settings',
        completed: false,
        dueDate: todayKey,
        createdAt: now - 500_000,
        updatedAt: now - 500_000,
        completedAt: null,
        order: 1,
      },
    ]

    await db.transaction('rw', db.folders, db.notes, db.tasks, db.settings, async () => {
      const folderCount = await db.folders.count()
      const noteCount = await db.notes.count()
      if (folderCount === 0) await db.folders.bulkPut(starterFolders)
      if (noteCount === 0) await db.notes.bulkPut(starterNotes)
      const taskCount = await db.tasks.count()
      if (taskCount === 0) await db.tasks.bulkPut(starterTasks)
      await db.settings.put({ ...DEFAULT_SETTINGS, ...(existingSettings || {}), hasSeeded: true })
    })
  })()
  return initPromise
}

// ── CRUD Helpers ──────────────────────────────────────────────────────────

export async function createNote(partial: Partial<Note> = {}): Promise<Note> {
  const now = Date.now()
  const note: Note = {
    id: partial.id ?? createId('n'),
    title: partial.title ?? '',
    body: partial.body ?? '',
    folderId: partial.folderId ?? null,
    tags: partial.tags ?? [],
    pinned: partial.pinned ?? false,
    archived: partial.archived ?? false,
    deletedAt: null,
    locked: partial.locked ?? false,
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  }
  await db.notes.put(note)
  void requestPersistentStorage()
  return note
}

export async function updateNote(id: string, changes: Partial<Note>): Promise<void> {
  await db.notes.update(id, {
    ...changes,
    updatedAt: changes.updatedAt ?? Date.now(),
  })
  void requestPersistentStorage()
}

export async function softDeleteNote(id: string): Promise<void> {
  await db.notes.update(id, { deletedAt: Date.now(), pinned: false })
}

export async function restoreNote(id: string): Promise<void> {
  await db.notes.update(id, { deletedAt: null, updatedAt: Date.now() })
}

export async function permanentlyDeleteNote(id: string): Promise<void> {
  await db.notes.delete(id)
}

export async function emptyTrash(): Promise<void> {
  const trashed = await db.notes.filter((n) => n.deletedAt !== null).primaryKeys()
  if (trashed.length > 0) {
    await db.notes.bulkDelete(trashed)
  }
}

export async function duplicateNote(id: string): Promise<Note | null> {
  const orig = await db.notes.get(id)
  if (!orig) return null
  const now = Date.now()
  const copy: Note = {
    ...orig,
    id: createId('n'),
    title: orig.title ? `${orig.title} (Copy)` : 'Untitled Copy',
    pinned: false,
    deletedAt: null,
    locked: false,
    createdAt: now,
    updatedAt: now,
  }
  await db.notes.put(copy)
  return copy
}

export async function createFolder(name: string, color: string): Promise<Folder> {
  const count = await db.folders.count()
  const folder: Folder = {
    id: createId('f'),
    name: name.trim(),
    color,
    createdAt: Date.now(),
    order: count,
  }
  await db.folders.put(folder)
  void requestPersistentStorage()
  return folder
}

export async function updateFolder(id: string, changes: Partial<Folder>): Promise<void> {
  await db.folders.update(id, changes)
}

export async function deleteFolder(id: string): Promise<void> {
  await db.transaction('rw', db.folders, db.notes, async () => {
    await db.notes.where('folderId').equals(id).modify({ folderId: null })
    await db.folders.delete(id)
  })
}

export async function createTask(title: string, dueDate: string | null = null): Promise<TaskItem> {
  const now = Date.now()
  const count = await db.tasks.count()
  const task: TaskItem = {
    id: createId('t'),
    title: title.trim(),
    completed: false,
    dueDate,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    order: count,
  }
  await db.tasks.put(task)
  void requestPersistentStorage()
  return task
}

export async function toggleTask(id: string, completed?: boolean): Promise<void> {
  const existing = await db.tasks.get(id)
  if (!existing) return
  const next = completed ?? !existing.completed
  await db.tasks.update(id, {
    completed: next,
    completedAt: next ? Date.now() : null,
    updatedAt: Date.now(),
  })
}

export async function updateTaskTitle(id: string, title: string): Promise<void> {
  await db.tasks.update(id, { title: title.trim(), updatedAt: Date.now() })
}

export async function deleteTask(id: string): Promise<void> {
  await db.tasks.delete(id)
}

export async function updateSettings(changes: Partial<AppSettings>): Promise<void> {
  const current = (await db.settings.get('preferences')) ?? DEFAULT_SETTINGS
  await db.settings.put({ ...current, ...changes, id: 'preferences' })
}

export async function upsertPlugin(plugin: PluginRecord): Promise<void> {
  await db.plugins.put(plugin)
  void requestPersistentStorage()
}

export async function updatePlugin(id: string, changes: Partial<PluginRecord>): Promise<void> {
  await db.plugins.update(id, {
    ...changes,
    updatedAt: changes.updatedAt ?? Date.now(),
  })
}

export async function deletePlugin(id: string): Promise<void> {
  await db.plugins.delete(id)
}

// ── Vault Shelves & Items ──────────────────────────────────────────────

export const DEFAULT_SHELVES: Omit<Shelf, 'createdAt'>[] = [
  { id: 'sh_movies', name: 'Movies', icon: 'Film', order: 0, isBuiltIn: true },
  { id: 'sh_manga', name: 'Manga', icon: 'BookOpen', order: 1, isBuiltIn: true },
  { id: 'sh_shows', name: 'Shows', icon: 'Tv', order: 2, isBuiltIn: true },
  { id: 'sh_anime', name: 'Anime', icon: 'Sparkles', order: 3, isBuiltIn: true },
  { id: 'sh_books', name: 'Books', icon: 'Bookmark', order: 4, isBuiltIn: true },
]

export async function ensureDefaultShelvesSeeded(): Promise<void> {
  await db.open()
  const now = Date.now()
  for (const s of DEFAULT_SHELVES) {
    const existing = await db.shelves.get(s.id)
    if (!existing) {
      await db.shelves.put({ ...s, createdAt: now })
    } else if (!existing.icon && s.icon) {
      await db.shelves.update(s.id, { icon: s.icon })
    }
  }
}

export async function createShelf(name: string, icon = 'Layers'): Promise<Shelf> {
  const count = await db.shelves.count()
  const shelf: Shelf = {
    id: createId('sh'),
    name: name.trim(),
    icon,
    order: count,
    isBuiltIn: false,
    createdAt: Date.now(),
  }
  await db.shelves.put(shelf)
  void requestPersistentStorage()
  return shelf
}

export async function updateShelf(id: string, changes: Partial<Shelf>): Promise<void> {
  await db.shelves.update(id, changes)
}

export async function deleteShelf(id: string): Promise<void> {
  const fallback = (await db.shelves.filter((s) => s.id !== id).first())?.id ?? 'sh_movies'
  await db.transaction('rw', db.shelves, db.vaultItems, async () => {
    await db.vaultItems.where('shelfId').equals(id).modify({ shelfId: fallback })
    await db.shelves.delete(id)
  })
}

export async function upsertVaultItem(item: VaultItem): Promise<VaultItem> {
  const saved: VaultItem = { ...item, updatedAt: Date.now() }
  await db.vaultItems.put(saved)
  void requestPersistentStorage()
  return saved
}

export async function updateVaultItem(id: string, changes: Partial<VaultItem>): Promise<void> {
  await db.vaultItems.update(id, { ...changes, updatedAt: Date.now() })
}

export async function deleteVaultItem(id: string): Promise<void> {
  await db.vaultItems.delete(id)
}

export async function bulkUpdateVaultItems(ids: string[], changes: Partial<VaultItem>): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.vaultItems, async () => {
    for (const id of ids) {
      await db.vaultItems.update(id, { ...changes, updatedAt: now })
    }
  })
}

export async function bulkDeleteVaultItems(ids: string[]): Promise<void> {
  await db.vaultItems.bulkDelete(ids)
}

// ── Bulk Note Operations ───────────────────────────────────────────────

export async function bulkUpdateNotes(ids: string[], changes: Partial<Note>): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.notes, async () => {
    for (const id of ids) {
      await db.notes.update(id, { ...changes, updatedAt: now })
    }
  })
}

export async function bulkSoftDeleteNotes(ids: string[]): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.notes, async () => {
    for (const id of ids) {
      await db.notes.update(id, { deletedAt: now, pinned: false })
    }
  })
}

export async function bulkRestoreNotes(ids: string[]): Promise<void> {
  const now = Date.now()
  await db.transaction('rw', db.notes, async () => {
    for (const id of ids) {
      await db.notes.update(id, { deletedAt: null, updatedAt: now })
    }
  })
}

export async function bulkPermanentlyDeleteNotes(ids: string[]): Promise<void> {
  await db.notes.bulkDelete(ids)
}

// ── Commands CRUD ──────────────────────────────────────────────────────

export async function upsertCommand(cmd: CommandRecord): Promise<void> {
  await db.commands.put({ ...cmd, updatedAt: Date.now() })
  void requestPersistentStorage()
}

export async function updateCommand(id: string, changes: Partial<CommandRecord>): Promise<void> {
  await db.commands.update(id, { ...changes, updatedAt: Date.now() })
}

export async function deleteCommand(id: string): Promise<void> {
  await db.commands.delete(id)
}

// ── Media Storage Stats & Cleanup ──────────────────────────────────────

export async function deleteMedia(id: string): Promise<void> {
  await db.media.delete(id)
}

export async function getStorageStats(): Promise<{
  dataBytes: number
  mediaBytes: number
  mediaCount: number
}> {
  const [notes, folders, tasks, plugins, shelves, vaultItems, commands, mediaList] = await Promise.all([
    db.notes.toArray(),
    db.folders.toArray(),
    db.tasks.toArray(),
    db.plugins.toArray(),
    db.shelves.toArray(),
    db.vaultItems.toArray(),
    db.commands.toArray(),
    db.media.toArray(),
  ])
  const dataJson = JSON.stringify({ notes, folders, tasks, plugins, shelves, vaultItems, commands })
  const dataBytes = new TextEncoder().encode(dataJson).length
  const mediaBytes = mediaList.reduce((acc, m) => acc + (m.size || m.blob.size || 0), 0)
  return { dataBytes, mediaBytes, mediaCount: mediaList.length }
}

export async function computeLocalDataHash(): Promise<string> {
  const [notes, vaultItems, tasks, commands] = await Promise.all([
    db.notes.toArray(),
    db.vaultItems.toArray(),
    db.tasks.toArray(),
    db.commands.toArray(),
  ])
  const summary = [
    notes.map((n) => `${n.id}:${n.updatedAt}:${n.deletedAt ?? ''}`).join(','),
    vaultItems.map((v) => `${v.id}:${v.updatedAt}`).join(','),
    tasks.map((t) => `${t.id}:${t.updatedAt}`).join(','),
    commands.map((c) => `${c.id}:${c.updatedAt}`).join(','),
  ].join('|')
  let hash = 2166136261
  for (let i = 0; i < summary.length; i++) {
    hash ^= summary.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export async function cleanUnusedMedia(): Promise<{ removed: number; freedBytes: number }> {
  const [notes, vaultItems, mediaList] = await Promise.all([
    db.notes.toArray(),
    db.vaultItems.toArray(),
    db.media.toArray(),
  ])

  const referenced = new Set<string>()
  const re = /tarz-media:\/\/([A-Za-z0-9_-]+)/g

  for (const n of notes) {
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(n.body)) !== null) {
      referenced.add(m[1])
    }
  }
  for (const v of vaultItems) {
    if (v.coverMediaId) referenced.add(v.coverMediaId)
    if (Array.isArray(v.galleryMediaIds)) {
      for (const gid of v.galleryMediaIds) referenced.add(gid)
    }
    let m: RegExpExecArray | null
    re.lastIndex = 0
    while ((m = re.exec(v.review)) !== null) {
      referenced.add(m[1])
    }
  }

  const unused = mediaList.filter((m) => !referenced.has(m.id))
  if (unused.length === 0) return { removed: 0, freedBytes: 0 }

  const freedBytes = unused.reduce((acc, m) => acc + (m.size || m.blob.size || 0), 0)
  await db.media.bulkDelete(unused.map((m) => m.id))
  return { removed: unused.length, freedBytes }
}

const MAX_SNAPSHOTS_PER_NOTE = 8
const SNAPSHOT_MIN_INTERVAL_MS = 2 * 60 * 1000 // 2 minutes
const SNAPSHOT_MIN_DELTA_CHARS = 80

export async function getNoteSnapshots(noteId: string): Promise<NoteSnapshot[]> {
  const rows = await db.snapshots.where('noteId').equals(noteId).toArray()
  return rows.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveNoteSnapshotIfNeeded(
  noteId: string,
  title: string,
  body: string,
  force = false
): Promise<boolean> {
  if (!title.trim() && !body.trim()) return false
  const existing = await getNoteSnapshots(noteId)
  const latest = existing[0]
  const now = Date.now()

  if (!force && latest) {
    if (latest.title === title && latest.body === body) return false
    const elapsed = now - latest.createdAt
    const delta = Math.abs(body.length - latest.body.length)
    if (elapsed < SNAPSHOT_MIN_INTERVAL_MS && delta < SNAPSHOT_MIN_DELTA_CHARS) {
      return false
    }
  }

  await db.snapshots.put({
    id: createId('snp'),
    noteId,
    title,
    body,
    createdAt: now,
  })

  if (existing.length + 1 > MAX_SNAPSHOTS_PER_NOTE) {
    const stale = existing.slice(MAX_SNAPSHOTS_PER_NOTE - 1)
    await db.snapshots.bulkDelete(stale.map((s) => s.id))
  }
  return true
}

export async function deleteNoteSnapshots(noteId: string): Promise<void> {
  const rows = await db.snapshots.where('noteId').equals(noteId).toArray()
  if (rows.length > 0) {
    await db.snapshots.bulkDelete(rows.map((r) => r.id))
  }
}
