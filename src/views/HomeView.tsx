import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Archive,
  Copy,
  Download,
  FolderInput,
  LayoutGrid,
  List,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react'
import type { AppSettings, Folder, Note } from '../db/database'
import { getChecklistProgress } from '../lib/markdown'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { DateWidget } from '../components/DateWidget'
import { NoteCard } from '../components/NoteCard'
import { AccordionSection } from '../components/AccordionSection'
import { SpringSheet } from '../components/SpringSheet'

type HomeFilter = 'all' | 'pinned' | 'checklist' | 'archive'

interface HomeViewProps {
  notes: Note[]
  folders: Folder[]
  openTaskCount: number
  settings: AppSettings
  onOpenNote: (id: string) => void
  onCreateNote: (template?: 'note' | 'checklist') => void
  onToggleViewMode: () => void
  onPinToggle: (note: Note) => void
  onArchiveToggle: (note: Note) => void
  onDuplicate: (note: Note) => void
  onDelete: (note: Note) => void
  onExportNote: (note: Note) => void
  onMoveNoteFolder: (noteId: string, folderId: string | null) => void
  onOpenTasks: () => void
}

const FILTERS: { id: HomeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'checklist', label: 'Checklist' },
  { id: 'archive', label: 'Archive' },
]

export function HomeView({
  notes,
  folders,
  openTaskCount,
  settings,
  onOpenNote,
  onCreateNote,
  onToggleViewMode,
  onPinToggle,
  onArchiveToggle,
  onDuplicate,
  onDelete,
  onExportNote,
  onMoveNoteFolder,
  onOpenTasks,
}: HomeViewProps) {
  const [filter, setFilter] = useState<HomeFilter>('all')
  const [pinnedOpen, setPinnedOpen] = useState(true)
  const [actionNote, setActionNote] = useState<Note | null>(null)
  const [moveSheetNote, setMoveSheetNote] = useState<Note | null>(null)

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])
  const liveNotes = useMemo(() => notes.filter((n) => n.deletedAt === null), [notes])
  const nonArchivedCount = useMemo(
    () => liveNotes.filter((n) => !n.archived).length,
    [liveNotes]
  )

  const filteredNotes = useMemo(() => {
    const sorted = [...liveNotes].sort((a, b) => b.updatedAt - a.updatedAt)
    switch (filter) {
      case 'pinned':
        return sorted.filter((n) => n.pinned && !n.archived)
      case 'checklist':
        return sorted.filter((n) => !n.archived && getChecklistProgress(n.body).total > 0)
      case 'archive':
        return sorted.filter((n) => n.archived)
      case 'all':
      default:
        return sorted.filter((n) => !n.archived)
    }
  }, [liveNotes, filter])

  const pinnedNotes = useMemo(
    () => (filter === 'all' ? filteredNotes.filter((n) => n.pinned) : []),
    [filteredNotes, filter]
  )
  const regularNotes = useMemo(
    () => (filter === 'all' ? filteredNotes.filter((n) => !n.pinned) : filteredNotes),
    [filteredNotes, filter]
  )

  const emptyCopy: Record<HomeFilter, { title: string; body: string; cta: string; tpl?: 'checklist' }> = {
    all: {
      title: 'A quiet page awaits',
      body: 'Capture a quick thought, outline an idea, or start a checklist.',
      cta: 'Create note',
    },
    pinned: {
      title: 'No pinned notes',
      body: 'Tap the pin icon on any note to keep it close at the top.',
      cta: 'Create note',
    },
    checklist: {
      title: 'No checklists yet',
      body: 'Add `- [ ]` lines inside any note or tap below to start one.',
      cta: 'New checklist',
      tpl: 'checklist',
    },
    archive: {
      title: 'Archive is empty',
      body: 'Archived notes stay searchable and out of your main feed.',
      cta: 'Create note',
    },
  }

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Brand subtle header row */}
      <header className="flex items-center justify-between mb-3.5 px-0.5">
        <div className="flex items-center gap-2">
          <h1
            className="text-[23px] font-semibold tracking-[-0.025em] leading-none"
            style={{ color: 'var(--ink-primary)' }}
          >
            Tarz
          </h1>
          <span
            className="h-[6px] w-[6px] rounded-full mt-1"
            style={{ backgroundColor: 'var(--accent-coral)' }}
          />
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: TAP_SCALE.button }}
          transition={SPRINGS.tap}
          onClick={() => {
            triggerHaptic(6, settings.haptics)
            onToggleViewMode()
          }}
          aria-label={settings.viewMode === 'list' ? 'Switch to grid view' : 'Switch to list view'}
          className="flex h-[40px] w-[40px] items-center justify-center rounded-full cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--ink-primary)',
            boxShadow: 'var(--shadow-card)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {settings.viewMode === 'list' ? (
            <LayoutGrid className="h-[17px] w-[17px]" strokeWidth={1.85} />
          ) : (
            <List className="h-[18px] w-[18px]" strokeWidth={1.9} />
          )}
        </motion.button>
      </header>

      {/* Hero Date Widget */}
      <div className="flex items-stretch gap-2.5">
        <DateWidget
          noteCount={nonArchivedCount}
          openTaskCount={openTaskCount}
          onClick={onOpenTasks}
        />
      </div>

      {/* Sliding layoutId filter pills */}
      <div
        role="tablist"
        aria-label="Filter notes"
        className="mt-4 flex items-center gap-1 rounded-full p-1"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {FILTERS.map((item) => {
          const active = filter === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(5, settings.haptics)
                setFilter(item.id)
              }}
              className="relative flex h-[34px] flex-1 items-center justify-center rounded-full text-[12.5px] font-semibold cursor-pointer focus:outline-none"
              style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
            >
              {active && (
                <motion.span
                  layoutId="home-filter-pill"
                  transition={SPRINGS.pill}
                  className="absolute inset-0 rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-thumb)',
                  }}
                />
              )}
              <span className="relative z-10">{item.label}</span>
            </button>
          )
        })}
      </div>

      {/* Notes Content */}
      <div className="mt-4 flex flex-col gap-3">
        {filteredNotes.length === 0 ? (
          <motion.div
            key={`empty-${filter}`}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRINGS.list}
            className="tarz-card mt-3 flex flex-col items-center px-6 py-10 text-center"
          >
            <h2
              className="text-[16px] font-semibold tracking-[-0.015em]"
              style={{ color: 'var(--ink-primary)' }}
            >
              {emptyCopy[filter].title}
            </h2>
            <p
              className="mt-1.5 max-w-[240px] text-[13.5px] leading-relaxed"
              style={{ color: 'var(--ink-secondary)' }}
            >
              {emptyCopy[filter].body}
            </p>
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={() => onCreateNote(emptyCopy[filter].tpl ?? 'note')}
              className="tarz-lime-pill mt-5 inline-flex h-[44px] items-center gap-1.5 rounded-full px-5 text-[14px] font-semibold cursor-pointer"
            >
              <Plus className="h-4 w-4" strokeWidth={2.4} />
              {emptyCopy[filter].cta}
            </motion.button>
          </motion.div>
        ) : (
          <>
            {/* Collapsible Pinned section */}
            {pinnedNotes.length > 0 && (
              <AccordionSection
                title="Pinned"
                count={pinnedNotes.length}
                open={pinnedOpen}
                onToggle={() => {
                  triggerHaptic(5, settings.haptics)
                  setPinnedOpen((o) => !o)
                }}
                accentDot
              >
                <div
                  className={
                    settings.viewMode === 'grid'
                      ? 'grid grid-cols-2 gap-2.5'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  <AnimatePresence initial={false}>
                    {pinnedNotes.map((note) => (
                      <NoteCard
                        key={note.id}
                        note={note}
                        folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                        viewMode={settings.viewMode}
                        compact={settings.compactCards}
                        onOpen={onOpenNote}
                        onPinToggle={onPinToggle}
                        onMore={(n) => setActionNote(n)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              </AccordionSection>
            )}

            {/* Recent / Filtered section */}
            {regularNotes.length > 0 && (
              <section className="flex flex-col gap-2.5">
                {filter === 'all' && pinnedNotes.length > 0 && (
                  <div className="flex items-center gap-2 px-1 pt-1">
                    <h2
                      className="text-[14px] font-semibold tracking-[-0.01em]"
                      style={{ color: 'var(--ink-primary)' }}
                    >
                      Recent Notes
                    </h2>
                    <span
                      className="inline-flex h-[20px] min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums"
                      style={{
                        backgroundColor: 'var(--bg-recessed)',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {regularNotes.length}
                    </span>
                  </div>
                )}

                <div
                  className={
                    settings.viewMode === 'grid'
                      ? 'grid grid-cols-2 gap-2.5'
                      : 'flex flex-col gap-2.5'
                  }
                >
                  <AnimatePresence initial={false}>
                    {regularNotes.map((note) => (
                      <NoteCard
                        key={note.id}
                        note={note}
                        folder={note.folderId ? folderMap.get(note.folderId) : undefined}
                        viewMode={settings.viewMode}
                        compact={settings.compactCards}
                        onOpen={onOpenNote}
                        onPinToggle={onPinToggle}
                        onMore={(n) => setActionNote(n)}
                      />
                    ))}
                  </AnimatePresence>
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {/* Note Action Sheet */}
      <SpringSheet
        open={actionNote !== null}
        onClose={() => setActionNote(null)}
        ariaLabel="Note options"
      >
        {actionNote && (
          <div className="flex flex-col gap-2 pb-2">
            <div className="px-1.5 pb-1">
              <h3
                className="text-[16px] font-semibold truncate"
                style={{ color: 'var(--ink-primary)' }}
              >
                {actionNote.title.trim() || 'Untitled note'}
              </h3>
            </div>

            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  onPinToggle(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Pin className="h-[17px] w-[17px]" style={{ color: 'var(--accent-coral)' }} />
                {actionNote.pinned ? 'Unpin note' : 'Pin to top'}
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = actionNote
                  setActionNote(null)
                  setTimeout(() => setMoveSheetNote(target), 140)
                }}
                className="flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <FolderInput className="h-[17px] w-[17px]" style={{ color: 'var(--ink-secondary)' }} />
                Move to folder
              </button>

              <button
                type="button"
                onClick={() => {
                  onDuplicate(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Copy className="h-[17px] w-[17px]" style={{ color: 'var(--ink-secondary)' }} />
                Duplicate note
              </button>

              <button
                type="button"
                onClick={() => {
                  onExportNote(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Download className="h-[17px] w-[17px]" style={{ color: 'var(--ink-secondary)' }} />
                Export as .md
              </button>

              <button
                type="button"
                onClick={() => {
                  onArchiveToggle(actionNote)
                  setActionNote(null)
                }}
                className="flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Archive className="h-[17px] w-[17px]" style={{ color: 'var(--ink-secondary)' }} />
                {actionNote.archived ? 'Restore from archive' : 'Archive note'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                onDelete(actionNote)
                setActionNote(null)
              }}
              className="tarz-card flex h-[50px] w-full items-center gap-3 px-4 text-[14.5px] font-semibold cursor-pointer active:opacity-80"
              style={{ color: 'var(--danger)' }}
            >
              <Trash2 className="h-[17px] w-[17px]" />
              Move to Trash
            </button>
          </div>
        )}
      </SpringSheet>

      {/* Move to Folder Sheet */}
      <SpringSheet
        open={moveSheetNote !== null}
        onClose={() => setMoveSheetNote(null)}
        ariaLabel="Move note to folder"
      >
        {moveSheetNote && (
          <div className="flex flex-col gap-2 pb-2">
            <h3
              className="px-1 text-[16px] font-semibold"
              style={{ color: 'var(--ink-primary)' }}
            >
              Move to folder
            </h3>
            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  onMoveNoteFolder(moveSheetNote.id, null)
                  setMoveSheetNote(null)
                }}
                className="flex h-[48px] w-full items-center justify-between px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span>No folder</span>
                {moveSheetNote.folderId === null && (
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: 'var(--accent-coral)' }}
                  />
                )}
              </button>
              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => {
                    onMoveNoteFolder(moveSheetNote.id, folder.id)
                    setMoveSheetNote(null)
                  }}
                  className="flex h-[48px] w-full items-center justify-between px-4 text-[14px] font-medium cursor-pointer"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: folder.color }}
                    />
                    {folder.name}
                  </span>
                  {moveSheetNote.folderId === folder.id && (
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: 'var(--accent-coral)' }}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </SpringSheet>
    </div>
  )
}
