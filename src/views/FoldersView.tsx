import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronLeft,
  FolderClosed,
  Hash,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  FOLDER_COLORS,
  type AppSettings,
  type Folder,
  type Note,
} from '../db/database'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { NoteCard } from '../components/NoteCard'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'

interface FoldersViewProps {
  notes: Note[]
  folders: Folder[]
  settings: AppSettings
  onOpenNote: (id: string) => void
  onPinToggle: (note: Note) => void
  onCreateFolder: (name: string, color: string) => Promise<void>
  onUpdateFolder: (id: string, changes: Partial<Folder>) => Promise<void>
  onDeleteFolder: (id: string) => Promise<void>
  onCreateNoteInFolder: (folderId: string | null) => void
  onDeleteNote: (note: Note) => void
  onOpenTrash: () => void
}

export function FoldersView({
  notes,
  folders,
  settings,
  onOpenNote,
  onPinToggle,
  onCreateFolder,
  onUpdateFolder,
  onDeleteFolder,
  onCreateNoteInFolder,
  onDeleteNote,
  onOpenTrash,
}: FoldersViewProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null)
  const [folderName, setFolderName] = useState('')
  const [folderColor, setFolderColor] = useState<string>(FOLDER_COLORS[0].hex)
  const [confirmDelete, setConfirmDelete] = useState<Folder | null>(null)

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

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      <header className="mb-4 flex items-center justify-between px-0.5">
        {inDetail ? (
          <div className="flex items-center gap-2 min-w-0">
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={() => {
                setSelectedFolderId(null)
                setSelectedTag(null)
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
                  onOpen={onOpenNote}
                  onPinToggle={onPinToggle}
                  onMore={(n) => onDeleteNote(n)}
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
                  return (
                    <motion.div
                      key={folder.id}
                      layout="position"
                      whileTap={{ scale: TAP_SCALE.card }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(5, settings.haptics)
                        setSelectedFolderId(folder.id)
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
                          <FolderClosed className="h-[18px] w-[18px]" strokeWidth={2} />
                        </span>

                        <div className="flex items-center -mr-1.5 -mt-1">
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
                          {count} {count === 1 ? 'note' : 'notes'}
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
        description="Notes inside this folder will be kept safe and moved to No folder."
        confirmLabel="Delete folder"
        destructive
        onConfirm={() => {
          if (confirmDelete) {
            void onDeleteFolder(confirmDelete.id)
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
