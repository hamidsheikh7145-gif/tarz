import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Archive,
  CheckSquare,
  Copy,
  Download,
  FolderClosed,
  FolderInput,
  LayoutGrid,
  List,
  Lock,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import type { AppSettings, Folder, HomeSortId, Note } from '../db/database'
import { getChecklistProgress } from '../lib/markdown'
import { VIEW_TRANSITION } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { DateWidget } from '../components/DateWidget'
import { NoteCard } from '../components/NoteCard'
import { AccordionSection } from '../components/AccordionSection'
import { BulkActionDock } from '../components/BulkActionDock'
import { SpringSheet } from '../components/SpringSheet'
import { RenameSheet } from '../components/RenameSheet'
import { ActionButton, IconButton, SegmentedControl, TagChip } from '../components/ui'

type HomeTab = 'all' | 'pinned' | 'folders'
type ExtraFilter = null | 'checklist' | 'archive'

interface HomeViewProps {
  notes: Note[]
  folders: Folder[]
  openTaskCount: number
  settings: AppSettings
  unlockedIds?: Set<string>
  showBackupReminder?: boolean
  onOpenBackup?: () => void
  onDismissBackupReminder?: () => void
  onOpenNote: (id: string) => void
  onCreateNote: (template?: 'note' | 'checklist') => void
  onToggleViewMode: () => void
  onChangeSort: (sort: HomeSortId) => void
  onPinToggle: (note: Note) => void
  onTogglePrivacyLock?: (note: Note) => void
  onRenameNote: (noteId: string, title: string) => void
  onArchiveToggle: (note: Note) => void
  onDuplicate: (note: Note) => void
  onDelete: (note: Note) => void
  onExportNote: (note: Note) => void
  onMoveNoteFolder: (noteId: string, folderId: string | null) => void
  onBulkPin: (ids: string[]) => void
  onBulkMove: (ids: string[], folderId: string | null) => void
  onBulkExport: (ids: string[]) => void
  onBulkDelete: (ids: string[]) => void
  onSelectModeChange?: (active: boolean) => void
  onOpenTasks: () => void
  onOpenSearch: () => void
  onOpenFoldersTab: () => void
  onToast: (msg: string) => void
}

const HOME_TABS = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'folders', label: 'Folders' },
] as const

const SORT_OPTIONS: { id: HomeSortId; label: string }[] = [
  { id: 'updated', label: 'Updated' },
  { id: 'created', label: 'Created' },
  { id: 'alpha', label: 'A–Z' },
]

export function HomeView({
  notes,
  folders,
  openTaskCount,
  settings,
  unlockedIds,
  showBackupReminder = false,
  onOpenBackup,
  onDismissBackupReminder,
  onOpenNote,
  onCreateNote,
  onToggleViewMode,
  onChangeSort,
  onPinToggle,
  onTogglePrivacyLock,
  onRenameNote,
  onArchiveToggle,
  onDuplicate,
  onDelete,
  onExportNote,
  onMoveNoteFolder,
  onBulkPin,
  onBulkMove,
  onBulkExport,
  onBulkDelete,
  onSelectModeChange,
  onOpenTasks,
  onOpenSearch,
  onOpenFoldersTab,
  onToast,
}: HomeViewProps) {
  const [tab, setTab] = useState<HomeTab>('all')
  const [extraFilter, setExtraFilter] = useState<ExtraFilter>(null)
  const [pinnedOpen, setPinnedOpen] = useState(true)
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false)
  const [actionNote, setActionNote] = useState<Note | null>(null)
  const [renameNote, setRenameNote] = useState<Note | null>(null)
  const [moveSheetNote, setMoveSheetNote] = useState<Note | null>(null)
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false)
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)

  const homeSort: HomeSortId = settings.homeSort ?? 'updated'
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const liveNotes = useMemo(() => notes.filter((n) => n.deletedAt === null), [notes])
  const nonArchivedCount = useMemo(() => liveNotes.filter((n) => !n.archived).length, [liveNotes])

  const folderCounts = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of liveNotes) {
      if (!n.archived && n.folderId) {
        map.set(n.folderId, (map.get(n.folderId) ?? 0) + 1)
      }
    }
    return map
  }, [liveNotes])

  const updateSelectMode = (next: boolean) => {
    setSelectMode(next)
    if (!next) setSelectedIds([])
    onSelectModeChange?.(next)
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    )
  }

  const filteredNotes = useMemo(() => {
    const sorted = [...liveNotes].sort((a, b) => {
      if (homeSort === 'created') return b.createdAt - a.createdAt
      if (homeSort === 'alpha') {
        return (a.title || 'Untitled').localeCompare(b.title || 'Untitled')
      }
      return b.updatedAt - a.updatedAt
    })

    if (extraFilter === 'checklist') {
      return sorted.filter((n) => !n.archived && getChecklistProgress(n.body).total > 0)
    }
    if (extraFilter === 'archive') {
      return sorted.filter((n) => n.archived)
    }
    if (tab === 'pinned') {
      return sorted.filter((n) => n.pinned && !n.archived)
    }
    if (tab === 'folders' && selectedFolderId) {
      return sorted.filter((n) => !n.archived && n.folderId === selectedFolderId)
    }
    return sorted.filter((n) => !n.archived)
  }, [liveNotes, tab, extraFilter, homeSort, selectedFolderId])

  const showPinnedAccordion = tab === 'all' && !extraFilter
  const pinnedNotes = useMemo(
    () => (showPinnedAccordion ? filteredNotes.filter((n) => n.pinned) : []),
    [filteredNotes, showPinnedAccordion]
  )
  const regularNotes = useMemo(
    () => (showPinnedAccordion ? filteredNotes.filter((n) => !n.pinned) : filteredNotes),
    [filteredNotes, showPinnedAccordion]
  )

  const handleShareNote = async (note: Note) => {
    const text = `${note.title ? note.title + '\n\n' : ''}${note.body}`
    try {
      if (navigator.share) {
        await navigator.share({ title: note.title || 'Tarz Note', text })
      } else {
        await navigator.clipboard?.writeText(text)
        onToast('Copied note to clipboard')
      }
    } catch {
      // User cancelled share dialog
    }
  }

  const activeFolderObj = selectedFolderId ? folderMap.get(selectedFolderId) ?? null : null

  return (
    <div className="flex w-full flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Calm compact header OR Multi-Select bar */}
      {selectMode ? (
        <header className="mb-3.5 flex min-h-[44px] w-full items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              className="truncate text-[16px] font-semibold tabular-nums"
              style={{ color: 'var(--ink-primary)' }}
            >
              {selectedIds.length} selected
            </span>
            <TagChip
              onClick={() => {
                if (selectedIds.length === filteredNotes.length) {
                  setSelectedIds([])
                } else {
                  setSelectedIds(filteredNotes.map((n) => n.id))
                }
              }}
            >
              {selectedIds.length === filteredNotes.length ? 'Clear' : 'All'}
            </TagChip>
          </div>
          <ActionButton variant="primary" size="sm" onClick={() => updateSelectMode(false)}>
            Done
          </ActionButton>
        </header>
      ) : (
        <header className="mb-3.5 flex min-h-[44px] w-full items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <h1
              className="truncate text-[22px] font-semibold tracking-[-0.025em] leading-none"
              style={{ color: 'var(--ink-primary)' }}
            >
              Tarz
            </h1>
            <span
              className="mt-0.5 h-[6px] w-[6px] shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--accent-coral)' }}
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <IconButton
              ariaLabel="Search notes, tags, and folders"
              variant="surface"
              onClick={() => {
                triggerHaptic(5, settings.haptics)
                onOpenSearch()
              }}
            >
              <Search className="h-[17px] w-[17px]" strokeWidth={1.9} />
            </IconButton>

            <IconButton
              ariaLabel="More options"
              variant="surface"
              badgeDot={extraFilter !== null}
              onClick={() => {
                triggerHaptic(5, settings.haptics)
                setHeaderMenuOpen(true)
              }}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </IconButton>
          </div>
        </header>
      )}

      {/* Compact Date Hero */}
      <div className="flex w-full items-stretch">
        <DateWidget noteCount={nonArchivedCount} openTaskCount={openTaskCount} onClick={onOpenTasks} />
      </div>

      {/* ONE clean horizontal SegmentedControl */}
      <div className="mt-4">
        <SegmentedControl
          groupId="home-main-segment"
          ariaLabel="Notes view filter"
          options={HOME_TABS}
          value={tab}
          haptics={settings.haptics}
          onChange={(next) => {
            setTab(next)
            setExtraFilter(null)
            if (next !== 'folders') setSelectedFolderId(null)
          }}
        />
      </div>

      {/* Active overflow filter pill (only shown when Checklists or Archive selected) */}
      {extraFilter && (
        <div className="mt-3 flex items-center justify-between gap-2 px-0.5">
          <TagChip dotColor="var(--accent-coral)">
            {extraFilter === 'checklist' ? 'Checklists' : 'Archive'}
          </TagChip>
          <button
            type="button"
            onClick={() => setExtraFilter(null)}
            className="inline-flex h-[28px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        </div>
      )}

      {/* Content */}
      <AnimatePresence mode="wait" initial={false}>
        {tab === 'folders' && !extraFilter && !selectedFolderId ? (
          <motion.div
            key="home-folders"
            {...VIEW_TRANSITION}
            className="mt-4 flex flex-col gap-3"
          >
            {folders.length === 0 ? (
              <div className="tarz-card flex flex-col items-center px-6 py-9 text-center">
                <p className="text-[13.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  Organize notes into calm folders.
                </p>
                <ActionButton variant="lime" className="mt-4" onClick={onOpenFoldersTab}>
                  <Plus className="h-4 w-4" strokeWidth={2.2} />
                  Manage folders
                </ActionButton>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  {folders.map((folder) => {
                    const count = folderCounts.get(folder.id) ?? 0
                    return (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(5, settings.haptics)
                          setSelectedFolderId(folder.id)
                        }}
                        className="tarz-card flex min-h-[88px] flex-col justify-between p-3.5 text-left cursor-pointer active:scale-[0.97] transition-transform"
                      >
                        <span
                          className="flex h-8 w-8 items-center justify-center rounded-[11px]"
                          style={{ backgroundColor: `${folder.color}1E`, color: folder.color }}
                        >
                          <FolderClosed className="h-4 w-4" strokeWidth={2} />
                        </span>
                        <div className="mt-2.5 min-w-0">
                          <div className="truncate text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                            {folder.name}
                          </div>
                          <div className="text-[11.5px] tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
                            {count} {count === 1 ? 'note' : 'notes'}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
                <ActionButton variant="surface" size="sm" fullWidth onClick={onOpenFoldersTab}>
                  Manage folders & tags
                </ActionButton>
              </>
            )}
          </motion.div>
        ) : (
          <motion.div
            key={`home-notes-${extraFilter ?? tab}-${selectedFolderId ?? 'all'}`}
            {...VIEW_TRANSITION}
            className="mt-4 flex flex-col gap-3"
          >
            {showBackupReminder && !selectMode && onOpenBackup && onDismissBackupReminder && (
              <div
                className="tarz-card flex items-center justify-between gap-2 px-3.5 py-2.5"
                style={{ border: '1px solid var(--border-hairline)' }}
              >
                <button
                  type="button"
                  onClick={onOpenBackup}
                  className="min-w-0 flex-1 text-left text-[12px] font-medium cursor-pointer truncate"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  7+ days since last backup · <span style={{ color: 'var(--accent-coral)', fontWeight: 600 }}>Back up</span>
                </button>
                <button
                  type="button"
                  aria-label="Dismiss backup reminder"
                  onClick={onDismissBackupReminder}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full cursor-pointer"
                  style={{ color: 'var(--ink-tertiary)' }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {tab === 'folders' && activeFolderObj && !extraFilter && (
              <div className="flex items-center justify-between gap-2 px-0.5">
                <TagChip dotColor={activeFolderObj.color} maxWidthClass="max-w-[200px]">
                  {activeFolderObj.name}
                </TagChip>
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(null)}
                  className="inline-flex h-[28px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                >
                  All folders
                </button>
              </div>
            )}

            {filteredNotes.length === 0 ? (
              <div className="tarz-card mt-2 flex flex-col items-center px-6 py-10 text-center">
                <h2 className="text-[16px] font-semibold tracking-[-0.015em]" style={{ color: 'var(--ink-primary)' }}>
                  {extraFilter === 'archive'
                    ? 'Archive is empty'
                    : extraFilter === 'checklist'
                    ? 'No checklists yet'
                    : tab === 'pinned'
                    ? 'No pinned notes'
                    : 'A quiet page awaits'}
                </h2>
                <p className="mt-1.5 max-w-[240px] text-[13px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                  {extraFilter === 'archive'
                    ? 'Archived notes stay searchable and out of your main feed.'
                    : extraFilter === 'checklist'
                    ? 'Add checklist items inside any note or start one now.'
                    : tab === 'pinned'
                    ? 'Long-press any note to pin it to the top.'
                    : 'Capture a quick thought, note, or checklist.'}
                </p>
                <ActionButton
                  variant="lime"
                  className="mt-5"
                  onClick={() => onCreateNote(extraFilter === 'checklist' ? 'checklist' : 'note')}
                >
                  <Plus className="h-4 w-4" strokeWidth={2.4} />
                  {extraFilter === 'checklist' ? 'New checklist' : 'Create note'}
                </ActionButton>
              </div>
            ) : (
              <>
                {pinnedNotes.length > 0 && (
                  <AccordionSection
                    title="Pinned"
                    count={pinnedNotes.length}
                    open={pinnedOpen}
                    onToggle={() => setPinnedOpen((o) => !o)}
                    accentDot
                  >
                    <div className={settings.viewMode === 'grid' ? 'grid grid-cols-2 gap-2.5' : 'flex flex-col gap-2.5'}>
                      <AnimatePresence initial={false}>
                        {pinnedNotes.map((note) => (
                          <NoteCard
                            key={note.id}
                            note={note}
                            folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                            viewMode={settings.viewMode}
                            compact={settings.compactCards}
                            selectMode={selectMode}
                            selected={selectedIds.includes(note.id)}
                            privacyUnlocked={unlockedIds?.has(note.id) ?? false}
                            haptics={settings.haptics}
                            onOpen={onOpenNote}
                            onMore={(n) => setActionNote(n)}
                            onToggleSelect={toggleSelected}
                          />
                        ))}
                      </AnimatePresence>
                    </div>
                  </AccordionSection>
                )}

                {regularNotes.length > 0 && (
                  <section className="flex flex-col gap-2.5">
                    {showPinnedAccordion && pinnedNotes.length > 0 && (
                      <div className="flex items-center gap-2 px-1 pt-1">
                        <h2 className="text-[14px] font-semibold tracking-[-0.01em]" style={{ color: 'var(--ink-primary)' }}>
                          Recent
                        </h2>
                        <span
                          className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums"
                          style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                        >
                          {regularNotes.length}
                        </span>
                      </div>
                    )}

                    <div className={settings.viewMode === 'grid' ? 'grid grid-cols-2 gap-2.5' : 'flex flex-col gap-2.5'}>
                      <AnimatePresence initial={false}>
                        {regularNotes.map((note) => (
                          <NoteCard
                            key={note.id}
                            note={note}
                            folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                            viewMode={settings.viewMode}
                            compact={settings.compactCards}
                            selectMode={selectMode}
                            selected={selectedIds.includes(note.id)}
                            privacyUnlocked={unlockedIds?.has(note.id) ?? false}
                            haptics={settings.haptics}
                            onOpen={onOpenNote}
                            onMore={(n) => setActionNote(n)}
                            onToggleSelect={toggleSelected}
                          />
                        ))}
                      </AnimatePresence>
                    </div>
                  </section>
                )}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Morphing Bulk Action Dock for Notes Multi-Select */}
      <AnimatePresence>
        {selectMode && selectedIds.length > 0 && (
          <BulkActionDock
            actions={[
              {
                id: 'pin',
                label: 'Pin',
                icon: <Pin className="h-[18px] w-[18px]" />,
                onClick: () => {
                  onBulkPin(selectedIds)
                  updateSelectMode(false)
                },
              },
              {
                id: 'move',
                label: 'Move',
                icon: <FolderInput className="h-[18px] w-[18px]" />,
                onClick: () => setBulkMoveOpen(true),
              },
              {
                id: 'export',
                label: 'Export',
                icon: <Download className="h-[18px] w-[18px]" />,
                onClick: () => {
                  onBulkExport(selectedIds)
                  updateSelectMode(false)
                },
              },
              {
                id: 'delete',
                label: 'Delete',
                icon: <Trash2 className="h-[18px] w-[18px]" />,
                destructive: true,
                onClick: () => {
                  onBulkDelete(selectedIds)
                  updateSelectMode(false)
                },
              },
            ]}
          />
        )}
      </AnimatePresence>

      {/* Home Overflow Menu Sheet (Sort, View Mode, Select, Checklists, Archive) */}
      <SpringSheet open={headerMenuOpen} onClose={() => setHeaderMenuOpen(false)} ariaLabel="Home options">
        <div className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            View & Sort
          </h3>

          <SegmentedControl
            groupId="home-sort-segment"
            ariaLabel="Sort notes by"
            options={SORT_OPTIONS}
            value={homeSort}
            haptics={settings.haptics}
            onChange={(sort) => onChangeSort(sort)}
          />

          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                onToggleViewMode()
                setHeaderMenuOpen(false)
              }}
              className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
              style={{ color: 'var(--ink-primary)' }}
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                {settings.viewMode === 'list' ? (
                  <LayoutGrid className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                ) : (
                  <List className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                )}
                <span className="truncate">
                  {settings.viewMode === 'list' ? 'Switch to Grid view' : 'Switch to List view'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHeaderMenuOpen(false)
                updateSelectMode(true)
              }}
              disabled={filteredNotes.length === 0}
              className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-40"
              style={{ color: 'var(--ink-primary)' }}
            >
              <CheckSquare className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <span className="truncate">Select multiple</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setExtraFilter(extraFilter === 'checklist' ? null : 'checklist')
                setHeaderMenuOpen(false)
              }}
              className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
              style={{ color: 'var(--ink-primary)' }}
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <CheckSquare className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--accent-coral)' }} />
                <span className="truncate">Checklists only</span>
              </span>
              {extraFilter === 'checklist' && (
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setExtraFilter(extraFilter === 'archive' ? null : 'archive')
                setHeaderMenuOpen(false)
              }}
              className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
              style={{ color: 'var(--ink-primary)' }}
            >
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <Archive className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Archive</span>
              </span>
              {extraFilter === 'archive' && (
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
              )}
            </button>
          </div>
        </div>
      </SpringSheet>

      {/* Note Long-Press / Action Sheet */}
      <SpringSheet open={actionNote !== null} onClose={() => setActionNote(null)} ariaLabel="Note options">
        {actionNote && (
          <div className="flex flex-col gap-2 pb-2">
            <h3 className="truncate px-1.5 pb-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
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
                <Pencil className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Rename note</span>
              </button>
              {onTogglePrivacyLock && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePrivacyLock(actionNote)
                    setActionNote(null)
                  }}
                  className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <Lock className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                  <span className="truncate">
                    {actionNote.privacyLocked ? 'Unlock note (PIN)' : 'Lock note (PIN)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => { onPinToggle(actionNote); setActionNote(null) }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Pin className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--accent-coral)' }} />
                <span className="truncate">{actionNote.pinned ? 'Unpin note' : 'Pin to top'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const t = actionNote
                  setActionNote(null)
                  setTimeout(() => setMoveSheetNote(t), 140)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <FolderInput className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Move to folder</span>
              </button>
              <button
                type="button"
                onClick={() => { onDuplicate(actionNote); setActionNote(null) }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Copy className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Duplicate note</span>
              </button>
              <button
                type="button"
                onClick={() => { void handleShareNote(actionNote); setActionNote(null) }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Share2 className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Share</span>
              </button>
              <button
                type="button"
                onClick={() => { onExportNote(actionNote); setActionNote(null) }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Download className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Export as .md</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  updateSelectMode(true)
                  setSelectedIds([actionNote.id])
                  setActionNote(null)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <CheckSquare className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Select multiple</span>
              </button>
              <button
                type="button"
                onClick={() => { onArchiveToggle(actionNote); setActionNote(null) }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Archive className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">{actionNote.archived ? 'Restore from archive' : 'Archive note'}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => { onDelete(actionNote); setActionNote(null) }}
              className="tarz-card flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-semibold cursor-pointer active:opacity-80"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 className="h-[17px] w-[17px] shrink-0" />
              <span className="truncate">Move to Trash</span>
            </button>
          </div>
        )}
      </SpringSheet>

      {/* Single Move to Folder Sheet */}
      <SpringSheet open={moveSheetNote !== null} onClose={() => setMoveSheetNote(null)} ariaLabel="Move note to folder">
        {moveSheetNote && (
          <div className="flex flex-col gap-2 pb-2">
            <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Move to folder
            </h3>
            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => { onMoveNoteFolder(moveSheetNote.id, null); setMoveSheetNote(null) }}
                className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="truncate">Uncategorized</span>
                {moveSheetNote.folderId === null && (
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
                )}
              </button>
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => { onMoveNoteFolder(moveSheetNote.id, folder.id); setMoveSheetNote(null) }}
                  className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-[14px] font-medium cursor-pointer"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: folder.color }} />
                    <span className="truncate">{folder.name}</span>
                  </span>
                  {moveSheetNote.folderId === folder.id && (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </SpringSheet>

      {/* Bulk Move to Folder Sheet */}
      <SpringSheet open={bulkMoveOpen} onClose={() => setBulkMoveOpen(false)} ariaLabel="Move selected notes">
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Move {selectedIds.length} notes to...
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                onBulkMove(selectedIds, null)
                setBulkMoveOpen(false)
                updateSelectMode(false)
              }}
              className="flex h-[48px] w-full items-center px-4 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-primary)' }}
            >
              Uncategorized
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  onBulkMove(selectedIds, folder.id)
                  setBulkMoveOpen(false)
                  updateSelectMode(false)
                }}
                className="flex h-[48px] w-full items-center gap-2.5 px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: folder.color }} />
                <span className="truncate">{folder.name}</span>
              </button>
            ))}
          </div>
        </div>
      </SpringSheet>

      <RenameSheet
        open={renameNote !== null}
        title="Rename note"
        initialValue={renameNote?.title ?? ''}
        placeholder="Untitled note"
        onSave={(nextTitle) => {
          if (renameNote) {
            onRenameNote(renameNote.id, nextTitle)
          }
          setRenameNote(null)
        }}
        onClose={() => setRenameNote(null)}
      />
    </div>
  )
}
