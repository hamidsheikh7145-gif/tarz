import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  BookOpen,
  CheckSquare,
  ChevronLeft,
  FolderClosed,
  FolderInput,
  Hash,
  Lock,
  Pencil,
  Pin,
  Plus,
  Trash2,
  Download,
} from 'lucide-react'
import {
  FOLDER_COLORS,
  type AppSettings,
  type Folder,
  type Note,
} from '../db/database'
import { exportEpubBook } from '../lib/epub'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { NoteCard } from '../components/NoteCard'
import { BulkActionDock } from '../components/BulkActionDock'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { RenameSheet } from '../components/RenameSheet'

interface FoldersViewProps {
  notes: Note[]
  folders: Folder[]
  settings: AppSettings
  unlockedIds?: Set<string>
  onRequestUnlock?: (id: string, label: string, onUnlocked: () => void) => void
  onToggleNotePrivacyLock?: (note: Note) => void
  onToggleFolderPrivacyLock?: (folder: Folder) => void
  onOpenNote: (id: string) => void
  onPinToggle: (note: Note) => void
  onRenameNote: (noteId: string, title: string) => void
  onCreateFolder: (name: string, color: string) => Promise<void>
  onUpdateFolder: (id: string, changes: Partial<Folder>) => Promise<void>
  onDeleteFolder: (id: string) => Promise<void>
  onCreateNoteInFolder: (folderId: string | null) => void
  onDeleteNote: (note: Note) => void
  onBulkPin: (ids: string[]) => void
  onBulkMove: (ids: string[], folderId: string | null) => void
  onBulkExport: (ids: string[]) => void
  onBulkDelete: (ids: string[]) => void
  onSelectModeChange?: (active: boolean) => void
  onOpenTrash: () => void
  onToast?: (msg: string) => void
}

export function FoldersView({
  notes,
  folders,
  settings,
  unlockedIds,
  onRequestUnlock,
  onToggleNotePrivacyLock,
  onToggleFolderPrivacyLock,
  onOpenNote,
  onPinToggle,
  onRenameNote,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onCreateNoteInFolder,
  onDeleteNote,
  onBulkPin,
  onBulkMove,
  onBulkExport,
  onBulkDelete,
  onSelectModeChange,
  onOpenTrash,
  onToast,
}: FoldersViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null)
  const [folderName, setFolderName] = useState('')
  const [folderColor, setFolderColor] = useState<string>(FOLDER_COLORS[0].hex)
  const [confirmDelete, setConfirmDelete] = useState<Folder | null>(null)
  const [actionNote, setActionNote] = useState<Note | null>(null)
  const [renameNote, setRenameNote] = useState<Note | null>(null)
  const [renameFolder, setRenameFolder] = useState<Folder | null>(null)
  const [exportingEpub, setExportingEpub] = useState(false)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false)

  const setSelectActive = (active: boolean, initialId?: string) => {
    setSelectMode(active)
    setSelectedIds(active && initialId ? new Set([initialId]) : new Set())
    onSelectModeChange?.(active)
  }

  const toggleSelectId = (id: string) => {
    triggerHaptic(5, settings.haptics)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const liveNotes = useMemo(
    () => notes.filter((n) => n.deletedAt === null && !n.archived),
    [notes]
  )
  const trashCount = useMemo(() => notes.filter((n) => n.deletedAt !== null).length, [notes])

  const countsByFolder = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of liveNotes) {
      if (n.folderId) map.set(n.folderId, (map.get(n.folderId) ?? 0) + 1)
    }
    return map
  }, [liveNotes])

  const tagCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of liveNotes) {
      for (const t of n.tags) {
        map.set(t, (map.get(t) ?? 0) + 1)
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1])
  }, [liveNotes])

  const activeFolder = folders.find((f) => f.id === selectedFolderId) ?? null
  const filteredNotes = useMemo(() => {
    if (selectedFolderId) {
      return liveNotes
        .filter((n) => n.folderId === selectedFolderId)
        .sort((a, b) => b.updatedAt - a.updatedAt)
    }
    if (selectedTag) {
      return liveNotes
        .filter((n) => n.tags.includes(selectedTag))
        .sort((a, b) => b.updatedAt - a.updatedAt)
    }
    return []
  }, [liveNotes, selectedFolderId, selectedTag])

  const openCreateSheet = () => {
    setEditingFolder(null)
    setFolderName('')
    setFolderColor(FOLDER_COLORS[folders.length % FOLDER_COLORS.length].hex)
    setEditorOpen(true)
  }

  const openEditSheet = (folder: Folder) => {
    setEditingFolder(folder)
    setFolderName(folder.name)
    setFolderColor(folder.color)
    setEditorOpen(true)
  }

  const handleSaveFolder = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!folderName.trim()) return
    triggerHaptic(8, settings.haptics)
    if (editingFolder) {
      await onUpdateFolder(editingFolder.id, { name: folderName.trim(), color: folderColor })
    } else {
      await onCreateFolder(folderName.trim(), folderColor)
    }
    setEditorOpen(false)
  }

  const inDetail = selectedFolderId !== null || selectedTag !== null
  const allFilteredSelected =
    filteredNotes.length > 0 && filteredNotes.every((n) => selectedIds.has(n.id))

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      <header className="mb-4 flex items-center justify-between px-0.5">
        {selectMode ? (
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[16px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {selectedIds.size} selected
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (allFilteredSelected) setSelectedIds(new Set())
                  else setSelectedIds(new Set(filteredNotes.map((n) => n.id)))
                }}
                className="h-[34px] rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                {allFilteredSelected ? 'Deselect All' : 'Select All'}
              </button>
              <button
                type="button"
                onClick={() => setSelectActive(false)}
                className="h-[34px] rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {inDetail ? (
              <div className="flex items-center gap-2 min-w-0">
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    setSelectedFolderId(null)
                    setSelectedTag(null)
                    if (selectMode) setSelectActive(false)
                  }}
                  className="inline-flex h-[36px] shrink-0 items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
                  All
                </motion.button>
                <h1
                  className="text-[20px] font-semibold tracking-[-0.02em] truncate"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  {activeFolder ? activeFolder.name : `#${selectedTag}`}
                </h1>
              </div>
            ) : (
              <h1
                className="text-[23px] font-semibold tracking-[-0.025em] leading-none"
                style={{ color: 'var(--ink-primary)' }}
              >
                Folders
              </h1>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              {activeFolder && filteredNotes.length > 0 && (
                <button
                  type="button"
                  disabled={exportingEpub}
                  aria-label="Export folder as EPUB"
                  title="Export as EPUB"
                  onClick={async () => {
                    if (exportingEpub) return
                    setExportingEpub(true)
                    try {
                      const ordered = [...filteredNotes].sort((a, b) => a.createdAt - b.createdAt)
                      await exportEpubBook({
                        bookTitle: activeFolder.name,
                        notes: ordered,
                      })
                      triggerHaptic(8, settings.haptics)
                      onToast?.(`Exported “${activeFolder.name}.epub”`)
                    } catch (err) {
                      onToast?.(err instanceof Error ? err.message : 'EPUB export failed')
                    } finally {
                      setExportingEpub(false)
                    }
                  }}
                  className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--shadow-card)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <BookOpen className="h-4 w-4" strokeWidth={2} />
                </button>
              )}
              {inDetail && filteredNotes.length > 0 && (
                <button
                  type="button"
                  aria-label="Select multiple notes"
                  onClick={() => setSelectActive(true)}
                  className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--shadow-card)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <CheckSquare className="h-4 w-4" strokeWidth={2} />
                </button>
              )}
              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onClick={() => {
                  if (activeFolder) {
                    onCreateNoteInFolder(activeFolder.id)
                  } else {
                    openCreateSheet()
                  }
                }}
                aria-label={activeFolder ? 'New note in folder' : 'Create folder'}
                className="inline-flex h-[38px] items-center gap-1 rounded-full px-3.5 text-[13px] font-semibold cursor-pointer shrink-0"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  boxShadow: 'var(--shadow-card)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Plus className="h-4 w-4" strokeWidth={2.2} />
                {activeFolder ? 'Note' : 'New'}
              </motion.button>
            </div>
          </>
        )}
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {inDetail ? (
          <motion.div
            key="detail"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={SPRINGS.pill}
            className="flex flex-col gap-2.5"
          >
            {filteredNotes.length === 0 ? (
              <div className="tarz-card px-5 py-9 text-center">
                <p className="text-[14px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                  No notes here yet.
                </p>
                {activeFolder && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: TAP_SCALE.pill }}
                    transition={SPRINGS.tap}
                    onClick={() => onCreateNoteInFolder(activeFolder.id)}
                    className="tarz-lime-pill mt-4 inline-flex h-[42px] items-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold cursor-pointer"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.3} />
                    Add note to {activeFolder.name}
                  </motion.button>
                )}
              </div>
            ) : (
              filteredNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  folder={note.folderId ? folders.find((f) => f.id === note.folderId) : undefined}
                  viewMode="list"
                  compact={settings.compactCards}
                  selectMode={selectMode}
                  selected={selectedIds.has(note.id)}
                  privacyUnlocked={unlockedIds?.has(note.id) ?? false}
                  onToggleSelect={toggleSelectId}
                  onOpen={onOpenNote}
                  onPinToggle={onPinToggle}
                  onMore={(n) => setActionNote(n)}
                />
              ))
            )}
          </motion.div>
        ) : (
          <motion.div
            key="index"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={SPRINGS.pill}
            className="flex flex-col gap-4"
          >
            {/* Folders List */}
            {folders.length === 0 ? (
              <div className="tarz-card px-5 py-8 text-center">
                <p className="text-[14px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                  Organize notes into calm, color-coded collections.
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={openCreateSheet}
                  className="tarz-lime-pill mt-4 inline-flex h-[42px] items-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.3} />
                  Create folder
                </motion.button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {folders.map((folder) => {
                  const count = countsByFolder.get(folder.id) ?? 0
                  const isFolderLocked = Boolean(folder.privacyLocked && !unlockedIds?.has(folder.id))
                  return (
                    <motion.div
                      key={folder.id}
                      layout="position"
                      whileTap={{ scale: TAP_SCALE.card }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(5, settings.haptics)
                        if (isFolderLocked && onRequestUnlock) {
                          onRequestUnlock(folder.id, folder.name, () => setSelectedFolderId(folder.id))
                          return
                        }
                        setSelectedFolderId(folder.id)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        triggerHaptic(10, settings.haptics)
                        setRenameFolder(folder)
                      }}
                      role="button"
                      tabIndex={0}
                      className="tarz-card flex min-h-[106px] flex-col justify-between p-3.5 cursor-pointer"
                    >
                      <div className="flex items-start justify-between">
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                          style={{
                            backgroundColor: `${folder.color}1F`,
                            color: folder.color,
                          }}
                        >
                          {isFolderLocked ? (
                            <Lock className="h-[17px] w-[17px]" strokeWidth={2} />
                          ) : (
                            <FolderClosed className="h-[18px] w-[18px]" strokeWidth={2} />
                          )}
                        </span>

                        <div className="flex items-center -mr-1.5 -mt-1">
                          {onToggleFolderPrivacyLock && (
                            <button
                              type="button"
                              aria-label={folder.privacyLocked ? `Unlock ${folder.name}` : `Lock ${folder.name}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                onToggleFolderPrivacyLock(folder)
                              }}
                              className="flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                              style={{ color: folder.privacyLocked ? 'var(--accent-coral)' : 'var(--ink-tertiary)' }}
                            >
                              <Lock className="h-3.5 w-3.5" strokeWidth={2} />
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              openEditSheet(folder)
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                            style={{ color: 'var(--ink-tertiary)' }}
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${folder.name}`}
                            onClick={(e) => {
                              e.stopPropagation()
                              setConfirmDelete(folder)
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                            style={{ color: 'var(--ink-tertiary)' }}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3">
                        <div
                          className="text-[14.5px] font-semibold truncate"
                          style={{ color: 'var(--ink-primary)' }}
                        >
                          {folder.name}
                        </div>
                        <div
                          className="text-[11.5px] font-medium tabular-nums"
                          style={{ color: 'var(--ink-secondary)' }}
                        >
                          {isFolderLocked ? 'Locked' : `${count} ${count === 1 ? 'note' : 'notes'}`}
                        </div>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            )}

            {/* Tags section */}
            {tagCounts.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2
                  className="px-1 text-[14px] font-semibold"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  Tags
                </h2>
                <div className="flex flex-wrap gap-2">
                  {tagCounts.map(([tag, count]) => (
                    <motion.button
                      key={tag}
                      type="button"
                      whileTap={{ scale: TAP_SCALE.pill }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(5, settings.haptics)
                        setSelectedTag(tag)
                      }}
                      className="tarz-card inline-flex h-[36px] items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-medium cursor-pointer"
                      style={{ color: 'var(--ink-primary)' }}
                    >
                      <Hash className="h-3.5 w-3.5 opacity-60" />
                      {tag}
                      <span
                        className="ml-0.5 text-[11px] tabular-nums"
                        style={{ color: 'var(--ink-tertiary)' }}
                      >
                        {count}
                      </span>
                    </motion.button>
                  ))}
                </div>
              </section>
            )}

            {/* Soft Trash shortcut */}
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.card }}
              transition={SPRINGS.tap}
              onClick={onOpenTrash}
              className="tarz-card flex h-[54px] items-center justify-between px-4 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-[11px]"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.9} />
                </span>
                <span className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Trash
                </span>
              </div>
              <span
                className="rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
              >
                {trashCount}
              </span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit Folder Spring Sheet */}
      <SpringSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        ariaLabel={editingFolder ? 'Edit folder' : 'New folder'}
      >
        <form onSubmit={handleSaveFolder} className="flex flex-col gap-4 pb-2">
          <h3 className="px-1 text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {editingFolder ? 'Edit folder' : 'New folder'}
          </h3>

          <input
            autoFocus
            type="text"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Folder name"
            className="h-[48px] w-full rounded-[16px] px-4 text-[16px] outline-none placeholder:text-[var(--ink-tertiary)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--border-strong)',
            }}
          />

          <div>
            <div className="px-1 pb-2 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Muted Accent Color
            </div>
            <div className="flex items-center justify-between gap-2 px-1">
              {FOLDER_COLORS.map((c) => {
                const active = folderColor === c.hex
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={c.label}
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      setFolderColor(c.hex)
                    }}
                    className="flex h-[42px] w-[42px] items-center justify-center rounded-full cursor-pointer"
                    style={{
                      border: active ? `2.5px solid var(--ink-primary)` : '2px solid transparent',
                    }}
                  >
                    <span
                      className="h-[28px] w-[28px] rounded-full"
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                )
              })}
            </div>
          </div>

          <motion.button
            type="submit"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            disabled={!folderName.trim()}
            className="h-[48px] w-full rounded-full text-[15px] font-semibold cursor-pointer disabled:opacity-40"
            style={{
              backgroundColor: 'var(--ink-primary)',
              color: 'var(--ink-inverse)',
            }}
          >
            {editingFolder ? 'Save changes' : 'Create folder'}
          </motion.button>
        </form>
      </SpringSheet>

      <ConfirmSheet
        open={confirmDelete !== null}
        title={`Delete “${confirmDelete?.name ?? ''}”?`}
        description="Notes inside this folder will be kept safe and moved to Uncategorized."
        confirmLabel="Delete folder"
        destructive
        onConfirm={() => {
          if (confirmDelete) {
            void onDeleteFolder(confirmDelete.id)
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />

      {/* Note Action Sheet */}
      <SpringSheet
        open={actionNote !== null}
        onClose={() => setActionNote(null)}
        ariaLabel="Note actions"
      >
        {actionNote && (
          <div className="flex flex-col gap-1.5 pb-2">
            <h3 className="px-2 pb-1 text-[15px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
              {actionNote.title.trim() || 'Untitled note'}
            </h3>
            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const t = actionNote
                  setActionNote(null)
                  setTimeout(() => setRenameNote(t), 140)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Pencil className="h-4 w-4" />
                Rename note
              </button>
              {onToggleNotePrivacyLock && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleNotePrivacyLock(actionNote)
                    setActionNote(null)
                  }}
                  className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <Lock className="h-4 w-4" />
                  {actionNote.privacyLocked ? 'Unlock note (PIN)' : 'Lock note (PIN)'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onPinToggle(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Pin className="h-4 w-4" />
                {actionNote.pinned ? 'Unpin' : 'Pin note'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = actionNote.id
                  setActionNote(null)
                  setSelectActive(true, id)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <CheckSquare className="h-4 w-4" />
                Select Multiple
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteNote(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--danger)' }}
              >
                <Trash2 className="h-4 w-4" />
                Move to Trash
              </button>
            </div>
          </div>
        )}
      </SpringSheet>

      {/* Bulk Move Folder Sheet */}
      <SpringSheet
        open={bulkMoveOpen}
        onClose={() => setBulkMoveOpen(false)}
        ariaLabel="Move selected notes"
      >
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Move {selectedIds.size} selected
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                onBulkMove(Array.from(selectedIds), null)
                setBulkMoveOpen(false)
                setSelectActive(false)
              }}
              className="flex h-[48px] w-full items-center justify-between px-4 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-primary)' }}
            >
              <span>Uncategorized</span>
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  onBulkMove(Array.from(selectedIds), folder.id)
                  setBulkMoveOpen(false)
                  setSelectActive(false)
                }}
                className="flex h-[48px] w-full items-center gap-2.5 px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: folder.color }} />
                {folder.name}
              </button>
            ))}
          </div>
        </div>
      </SpringSheet>

      <AnimatePresence>
        {selectMode && selectedIds.size > 0 && (
          <BulkActionDock
            actions={[
              {
                id: 'pin',
                label: 'Pin',
                icon: <Pin className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                onClick: () => {
                  onBulkPin(Array.from(selectedIds))
                  setSelectActive(false)
                },
              },
              {
                id: 'move',
                label: 'Move',
                icon: <FolderInput className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                onClick: () => setBulkMoveOpen(true),
              },
              {
                id: 'export',
                label: 'Export',
                icon: <Download className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                onClick: () => {
                  onBulkExport(Array.from(selectedIds))
                  setSelectActive(false)
                },
              },
              {
                id: 'delete',
                label: 'Delete',
                destructive: true,
                icon: <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                onClick: () => {
                  onBulkDelete(Array.from(selectedIds))
                  setSelectActive(false)
                },
              },
            ]}
          />
        )}
      </AnimatePresence>

      <RenameSheet
        open={renameNote !== null}
        title="Rename note"
        initialValue={renameNote?.title ?? ''}
        placeholder="Untitled note"
        onSave={(nextTitle) => {
          if (renameNote) onRenameNote(renameNote.id, nextTitle)
          setRenameNote(null)
        }}
        onClose={() => setRenameNote(null)}
      />

      <RenameSheet
        open={renameFolder !== null}
        title="Rename folder"
        initialValue={renameFolder?.name ?? ''}
        placeholder="Folder name"
        onSave={(nextName) => {
          if (renameFolder && nextName.trim()) {
            void onUpdateFolder(renameFolder.id, { name: nextName.trim() })
          }
          setRenameFolder(null)
        }}
        onClose={() => setRenameFolder(null)}
      />
    </div>
  )
}
