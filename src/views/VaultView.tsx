import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckSquare,
  FileText,
  FolderInput,
  LayoutGrid,
  List,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import {
  bulkDeleteVaultItems,
  bulkUpdateVaultItems,
  type AppSettings,
  type CommandRecord,
  type Note,
  type Shelf,
  type TaskItem,
  type VaultItem,
  type VaultStatus,
} from '../db/database'
import { COMMAND_ICON_NAMES, getCommandIcon } from '../lib/commandIcons'
import { extractChecklistItems } from '../lib/markdown'
import { toDateKey } from '../lib/dates'
import { SPRINGS, TAP_SCALE, VIEW_TRANSITION } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { AccordionSection } from '../components/AccordionSection'
import { AnimatedCheckbox } from '../components/AnimatedCheckbox'
import { VaultCard, STATUS_META, getStatusLabel } from '../components/VaultCard'
import { VaultDetailSheet } from '../components/VaultDetailSheet'
import { BulkActionDock } from '../components/BulkActionDock'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { RenameSheet } from '../components/RenameSheet'
import { ActionButton, IconButton, SegmentedControl, TagChip } from '../components/ui'

type SortKey = 'updated' | 'rating' | 'title' | 'year' | 'progress'

interface VaultViewProps {
  notes: Note[]
  tasks: TaskItem[]
  shelves: Shelf[]
  vaultItems: VaultItem[]
  vaultCommands: CommandRecord[]
  settings: AppSettings
  unlockedIds?: Set<string>
  onRequestUnlock?: (id: string, label: string, onUnlocked: () => void) => void
  onToggleShelfPrivacyLock?: (shelf: Shelf) => void
  initialSubTab?: 'collections' | 'todos'
  openVaultItemId?: string | null
  onClearOpenVaultItem?: () => void
  onSelectModeChange?: (active: boolean) => void
  onRunCommand: (cmd: CommandRecord) => void
  onAddTask: (title: string, dueDate: string | null) => void
  onToggleTask: (id: string) => void
  onDeleteTask: (id: string) => void
  onToggleNoteChecklist: (noteId: string, lineIndex: number) => void
  onOpenNote: (id: string) => void
  onCreateShelf: (name: string, icon: string) => Promise<void>
  onUpdateShelf: (id: string, name: string, icon: string) => Promise<void>
  onDeleteShelf: (id: string) => Promise<void>
  onSaveVaultItem: (item: VaultItem) => Promise<void>
  onStepProgress: (item: VaultItem, delta: number) => Promise<void>
  onDeleteVaultItem: (id: string) => Promise<void>
  onOpenLinkedNote: (title: string, linkedNoteId: string | null, itemId: string) => void
  onToast: (msg: string) => void
}

const VAULT_TABS = [
  { id: 'collections', label: 'Collections' },
  { id: 'todos', label: "Todo's" },
] as const

const STATUS_FILTERS: { id: 'all' | VaultStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Done' },
  { id: 'planned', label: 'Planned' },
  { id: 'on-hold', label: 'Hold' },
  { id: 'dropped', label: 'Dropped' },
]

const SORT_OPTIONS: { id: SortKey; label: string }[] = [
  { id: 'updated', label: 'Updated' },
  { id: 'rating', label: 'Rating' },
  { id: 'title', label: 'A–Z' },
  { id: 'year', label: 'Year' },
  { id: 'progress', label: '%' },
]

export function VaultView({
  notes,
  tasks,
  shelves,
  vaultItems,
  vaultCommands,
  settings,
  unlockedIds,
  onRequestUnlock,
  onToggleShelfPrivacyLock,
  initialSubTab = 'collections',
  openVaultItemId,
  onClearOpenVaultItem,
  onSelectModeChange,
  onRunCommand,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onToggleNoteChecklist,
  onOpenNote,
  onCreateShelf,
  onUpdateShelf,
  onDeleteShelf,
  onSaveVaultItem,
  onStepProgress,
  onDeleteVaultItem,
  onOpenLinkedNote,
  onToast,
}: VaultViewProps) {
  const [subTab, setSubTab] = useState<'collections' | 'todos'>(initialSubTab)
  const [selectedShelfId, setSelectedShelfId] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | VaultStatus>('all')
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('updated')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [searchQuery, setSearchQuery] = useState('')
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  const [menuSheetOpen, setMenuSheetOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<VaultItem | null>(null)
  const [shelfSheetOpen, setShelfSheetOpen] = useState(false)
  const [editingShelf, setEditingShelf] = useState<Shelf | null>(null)
  const [shelfNameDraft, setShelfNameDraft] = useState('')
  const [shelfIconDraft, setShelfIconDraft] = useState('Layers')
  const [confirmDeleteShelf, setConfirmDeleteShelf] = useState<Shelf | null>(null)
  const [actionItem, setActionItem] = useState<VaultItem | null>(null)
  const [renameItem, setRenameItem] = useState<VaultItem | null>(null)

  // Multi-select state
  const [selectMode, setSelectMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatusOpen, setBulkStatusOpen] = useState(false)
  const [bulkShelfOpen, setBulkShelfOpen] = useState(false)
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false)

  // Todo's state
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [openSection, setOpenSection] = useState(true)
  const [doneSection, setDoneSection] = useState(false)
  const todayKey = toDateKey(Date.now())

  const hasActiveFilters =
    statusFilter !== 'all' || tagFilter !== null || searchQuery.trim() !== '' || sortBy !== 'updated'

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

  const linkedExternalItem = useMemo(
    () => (openVaultItemId ? vaultItems.find((v) => v.id === openVaultItemId) ?? null : null),
    [openVaultItemId, vaultItems]
  )

  const shelfMap = useMemo(() => new Map(shelves.map((s) => [s.id, s.name])), [shelves])
  const liveNotes = useMemo(() => notes.filter((n) => n.deletedAt === null), [notes])

  const allVaultTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const v of vaultItems) {
      for (const t of v.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([t]) => t)
  }, [vaultItems])

  const stats = useMemo(() => {
    const scope = selectedShelfId === 'all' ? vaultItems : vaultItems.filter((v) => v.shelfId === selectedShelfId)
    return {
      total: scope.length,
      active: scope.filter((v) => v.status === 'active').length,
      completed: scope.filter((v) => v.status === 'completed').length,
    }
  }, [vaultItems, selectedShelfId])

  const filteredVault = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const lockedShelfIds = new Set(
      shelves.filter((s) => s.privacyLocked && !unlockedIds?.has(s.id)).map((s) => s.id)
    )
    const list = vaultItems.filter((item) => {
      if (selectedShelfId === 'all' && lockedShelfIds.has(item.shelfId)) return false
      if (selectedShelfId !== 'all' && item.shelfId !== selectedShelfId) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (tagFilter && !item.tags.includes(tagFilter)) return false
      if (q) {
        const hay = `${item.title} ${item.altTitle || ''} ${item.creator} ${item.tags.join(' ')} ${item.review}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return list.sort((a, b) => {
      switch (sortBy) {
        case 'rating':
          return (b.rating ?? -1) - (a.rating ?? -1) || b.updatedAt - a.updatedAt
        case 'title':
          return a.title.localeCompare(b.title)
        case 'year':
          return (b.year ?? 0) - (a.year ?? 0) || b.updatedAt - a.updatedAt
        case 'progress': {
          const pA = a.progressTotal ? a.progressCurrent / a.progressTotal : 0
          const pB = b.progressTotal ? b.progressCurrent / b.progressTotal : 0
          return pB - pA || b.updatedAt - a.updatedAt
        }
        case 'updated':
        default:
          return b.updatedAt - a.updatedAt
      }
    })
  }, [vaultItems, selectedShelfId, statusFilter, tagFilter, searchQuery, sortBy])

  const inlineItems = useMemo(() => {
    const list: { noteId: string; noteTitle: string; lineIndex: number; text: string; checked: boolean }[] = []
    for (const note of liveNotes) {
      if (note.archived) continue
      for (const item of extractChecklistItems(note.body)) {
        if (!item.text.trim()) continue
        list.push({
          noteId: note.id,
          noteTitle: note.title.trim() || 'Untitled',
          lineIndex: item.lineIndex,
          text: item.text,
          checked: item.checked,
        })
      }
    }
    return list
  }, [liveNotes])

  const activeStandalone = useMemo(() => tasks.filter((t) => !t.completed).sort((a, b) => b.createdAt - a.createdAt), [tasks])
  const completedStandalone = useMemo(() => tasks.filter((t) => t.completed).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)), [tasks])
  const activeInline = useMemo(() => inlineItems.filter((i) => !i.checked), [inlineItems])
  const completedInline = useMemo(() => inlineItems.filter((i) => i.checked), [inlineItems])
  const totalOpen = activeStandalone.length + activeInline.length
  const totalDone = completedStandalone.length + completedInline.length

  const handleSubmitTask = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTaskTitle.trim()) return
    triggerHaptic(8, settings.haptics)
    onAddTask(newTaskTitle.trim(), todayKey)
    setNewTaskTitle('')
  }

  const handleSaveShelf = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!shelfNameDraft.trim()) return
    if (editingShelf) {
      await onUpdateShelf(editingShelf.id, shelfNameDraft.trim(), shelfIconDraft)
    } else {
      await onCreateShelf(shelfNameDraft.trim(), shelfIconDraft)
    }
    setShelfSheetOpen(false)
    setEditingShelf(null)
    setShelfNameDraft('')
  }

  const activeShelf = selectedShelfId !== 'all' ? shelves.find((s) => s.id === selectedShelfId) ?? null : null
  const effectiveDetailOpen = detailOpen || Boolean(linkedExternalItem)
  const effectiveDetailItem = linkedExternalItem ?? editingItem

  return (
    <div className="flex w-full flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Calm Header or Multi-Select Top Bar */}
      {selectMode && subTab === 'collections' ? (
        <header className="mb-3.5 flex min-h-[44px] w-full items-center justify-between gap-2 px-0.5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="truncate text-[16px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
              {selectedIds.length} selected
            </span>
            <TagChip
              onClick={() => {
                if (selectedIds.length === filteredVault.length) {
                  setSelectedIds([])
                } else {
                  setSelectedIds(filteredVault.map((v) => v.id))
                }
              }}
            >
              {selectedIds.length === filteredVault.length ? 'Clear' : 'All'}
            </TagChip>
          </div>
          <ActionButton variant="primary" size="sm" onClick={() => updateSelectMode(false)}>
            Done
          </ActionButton>
        </header>
      ) : (
        <header className="mb-3.5 flex min-h-[44px] w-full items-center justify-between gap-2 px-0.5">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.025em] leading-none" style={{ color: 'var(--ink-primary)' }}>
            Vault
          </h1>

          {subTab === 'collections' ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <IconButton
                ariaLabel="Filter and sort Vault"
                variant="surface"
                badgeDot={hasActiveFilters}
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  setFilterSheetOpen(true)
                }}
              >
                <SlidersHorizontal className="h-[17px] w-[17px]" strokeWidth={1.9} />
              </IconButton>

              <IconButton
                ariaLabel="Vault options"
                variant="surface"
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  setMenuSheetOpen(true)
                }}
              >
                <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </IconButton>

              <IconButton
                ariaLabel="Add Vault entry"
                variant="lime"
                onClick={() => {
                  triggerHaptic(8, settings.haptics)
                  setEditingItem(null)
                  setDetailOpen(true)
                }}
              >
                <Plus className="h-[19px] w-[19px]" strokeWidth={2.3} />
              </IconButton>
            </div>
          ) : (
            <TagChip>{totalOpen} open</TagChip>
          )}
        </header>
      )}

      {/* ONE unified SegmentedControl: Collections | Todo's */}
      <SegmentedControl
        groupId="vault-subtab-segment"
        ariaLabel="Vault mode"
        options={VAULT_TABS}
        value={subTab}
        haptics={settings.haptics}
        onChange={(next) => {
          setSubTab(next)
          if (next !== 'collections') updateSelectMode(false)
        }}
      />

      <AnimatePresence mode="wait" initial={false}>
        {subTab === 'collections' ? (
          <motion.div
            key="collections-mode"
            {...VIEW_TRANSITION}
            className="mt-3.5 flex flex-col gap-3"
          >
            {/* Single clean Shelf Pill Row */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  setSelectedShelfId('all')
                }}
                className="relative h-[34px] shrink-0 rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
                style={{ color: selectedShelfId === 'all' ? 'var(--ink-inverse)' : 'var(--ink-secondary)' }}
              >
                {selectedShelfId === 'all' && (
                  <motion.span layoutId="vault-shelf-pill" transition={SPRINGS.pill} className="absolute inset-0 rounded-full" style={{ backgroundColor: 'var(--ink-primary)' }} />
                )}
                <span className="relative z-10">All</span>
              </button>

              {shelves.map((shelf) => {
                const active = selectedShelfId === shelf.id
                const isShelfLocked = Boolean(shelf.privacyLocked && !unlockedIds?.has(shelf.id))
                const Icon = isShelfLocked ? Lock : getCommandIcon(shelf.icon)
                return (
                  <button
                    key={shelf.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      if (isShelfLocked && onRequestUnlock) {
                        onRequestUnlock(shelf.id, shelf.name, () => setSelectedShelfId(shelf.id))
                        return
                      }
                      setSelectedShelfId(shelf.id)
                    }}
                    className="relative inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
                    style={{ color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)' }}
                  >
                    {active && (
                      <motion.span layoutId="vault-shelf-pill" transition={SPRINGS.pill} className="absolute inset-0 rounded-full" style={{ backgroundColor: 'var(--ink-primary)' }} />
                    )}
                    <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span className="relative z-10 whitespace-nowrap">{shelf.name}</span>
                  </button>
                )
              })}

              <button
                type="button"
                aria-label="Create shelf"
                onClick={() => {
                  setEditingShelf(null)
                  setShelfNameDraft('')
                  setShelfIconDraft('Layers')
                  setShelfSheetOpen(true)
                }}
                className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-secondary)', border: '1px dashed var(--border-strong)' }}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Active filter indicator only when user actually applied a filter */}
            {hasActiveFilters && (
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  {statusFilter !== 'all' && (
                    <TagChip dotColor={STATUS_META[statusFilter].dot}>
                      {STATUS_FILTERS.find((f) => f.id === statusFilter)?.label}
                    </TagChip>
                  )}
                  {tagFilter && <TagChip>#{tagFilter}</TagChip>}
                  {searchQuery.trim() && <TagChip>“{searchQuery.trim()}”</TagChip>}
                  {sortBy !== 'updated' && (
                    <TagChip>Sort: {SORT_OPTIONS.find((s) => s.id === sortBy)?.label}</TagChip>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all')
                    setTagFilter(null)
                    setSearchQuery('')
                    setSortBy('updated')
                  }}
                  className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              </div>
            )}

            {/* Grid or List */}
            {filteredVault.length === 0 ? (
              <div className="tarz-card mt-2 flex flex-col items-center px-6 py-10 text-center">
                <h2 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  {hasActiveFilters ? 'No matching entries' : 'Your Vault is quiet'}
                </h2>
                <p className="mt-1.5 max-w-[250px] text-[13px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                  {hasActiveFilters
                    ? 'Try clearing your active filters or search query.'
                    : 'Track movies, manga, shows, anime, and books with covers and progress.'}
                </p>
                {hasActiveFilters ? (
                  <ActionButton
                    variant="recessed"
                    className="mt-4"
                    onClick={() => {
                      setStatusFilter('all')
                      setTagFilter(null)
                      setSearchQuery('')
                      setSortBy('updated')
                    }}
                  >
                    Clear filters
                  </ActionButton>
                ) : (
                  <ActionButton
                    variant="lime"
                    className="mt-4"
                    onClick={() => {
                      setEditingItem(null)
                      setDetailOpen(true)
                    }}
                  >
                    <Plus className="h-4 w-4" strokeWidth={2.3} />
                    Add first entry
                  </ActionButton>
                )}
              </div>
            ) : (
              <div className={viewMode === 'grid' ? 'grid grid-cols-2 gap-2.5' : 'flex flex-col gap-2'}>
                <AnimatePresence initial={false}>
                  {filteredVault.map((item) => (
                    <VaultCard
                      key={item.id}
                      item={item}
                      shelfName={shelfMap.get(item.shelfId) ?? 'Vault'}
                      viewMode={viewMode}
                      selectMode={selectMode}
                      selected={selectedIds.includes(item.id)}
                      haptics={settings.haptics}
                      onOpen={(it) => {
                        setEditingItem(it)
                        setDetailOpen(true)
                      }}
                      onStepProgress={(it, delta) => void onStepProgress(it, delta)}
                      onToggleSelect={toggleSelected}
                      onLongPress={(it) => {
                        triggerHaptic(12, settings.haptics)
                        setActionItem(it)
                      }}
                    />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div
            key="todos-mode"
            {...VIEW_TRANSITION}
            className="mt-4 flex flex-col gap-3"
          >
            <form onSubmit={handleSubmitTask} className="tarz-hero-card flex h-[52px] items-center gap-2 pl-4 pr-1.5">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="+ Add task..."
                className="min-w-0 flex-1 bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-tertiary)]"
                style={{ color: 'var(--ink-primary)' }}
              />
              <IconButton
                type="submit"
                variant="lime"
                disabled={!newTaskTitle.trim()}
                ariaLabel="Add task"
              >
                <Plus className="h-[19px] w-[19px]" strokeWidth={2.4} />
              </IconButton>
            </form>

            <AccordionSection title="Today / Unplanned" count={totalOpen} open={openSection} onToggle={() => setOpenSection((v) => !v)} accentDot>
              {totalOpen === 0 ? (
                <div className="tarz-card px-4 py-6 text-center">
                  <p className="text-[13.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    All clear for now.
                  </p>
                </div>
              ) : (
                <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  <AnimatePresence initial={false}>
                    {activeStandalone.map((task) => (
                      <motion.div
                        key={task.id}
                        layout="position"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={SPRINGS.list}
                        className="flex items-start justify-between pl-1 pr-1"
                      >
                        <div className="flex min-w-0 flex-1 items-start">
                          <AnimatedCheckbox checked={task.completed} haptics={settings.haptics} label={`Complete ${task.title}`} onChange={() => onToggleTask(task.id)} />
                          <div className="selectable-text min-w-0 flex-1 py-[11px] pr-1 text-[15px] font-medium leading-[22px] break-words" style={{ color: 'var(--ink-primary)' }}>
                            {task.title}
                          </div>
                        </div>
                        <button type="button" aria-label={`Delete ${task.title}`} onClick={() => onDeleteTask(task.id)} className="flex h-[44px] w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer opacity-55 active:opacity-100" style={{ color: 'var(--ink-tertiary)' }}>
                          <Trash2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
                        </button>
                      </motion.div>
                    ))}
                    {activeInline.map((item) => (
                      <motion.div
                        key={`${item.noteId}_${item.lineIndex}`}
                        layout="position"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={SPRINGS.list}
                        className="flex items-start justify-between pl-1 pr-3"
                      >
                        <div className="flex min-w-0 flex-1 items-start">
                          <AnimatedCheckbox checked={item.checked} haptics={settings.haptics} label={`Complete ${item.text}`} onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)} />
                          <div className="min-w-0 flex-1 py-[11px]">
                            <div className="selectable-text text-[15px] font-medium leading-[22px] break-words" style={{ color: 'var(--ink-primary)' }}>
                              {item.text}
                            </div>
                            <button type="button" onClick={() => onOpenNote(item.noteId)} className="mt-1 inline-flex max-w-full items-center gap-1 text-[11.5px] leading-[16px] font-medium cursor-pointer" style={{ color: 'var(--ink-tertiary)' }}>
                              <FileText className="h-3 w-3 shrink-0" />
                              <span className="truncate">{item.noteTitle}</span>
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </AccordionSection>

            <AccordionSection title="Completed" count={totalDone} open={doneSection} onToggle={() => setDoneSection((v) => !v)}>
              {totalDone === 0 ? (
                <div className="tarz-card px-4 py-5 text-center">
                  <p className="text-[13px]" style={{ color: 'var(--ink-tertiary)' }}>Finished tasks will slide in here.</p>
                </div>
              ) : (
                <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {completedStandalone.map((task) => (
                    <div key={task.id} className="flex items-start justify-between pl-1 pr-1">
                      <div className="flex min-w-0 flex-1 items-start">
                        <AnimatedCheckbox checked haptics={settings.haptics} label={`Reopen ${task.title}`} onChange={() => onToggleTask(task.id)} />
                        <div className="min-w-0 flex-1 py-[11px] pr-1 text-[15px] leading-[22px] break-words opacity-52" style={{ color: 'var(--ink-secondary)', textDecoration: 'line-through', textDecorationThickness: '1.5px' }}>
                          {task.title}
                        </div>
                      </div>
                      <button type="button" aria-label={`Delete ${task.title}`} onClick={() => onDeleteTask(task.id)} className="flex h-[44px] w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer opacity-50" style={{ color: 'var(--ink-tertiary)' }}>
                        <Trash2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
                      </button>
                    </div>
                  ))}
                  {completedInline.map((item) => (
                    <div key={`${item.noteId}_${item.lineIndex}`} className="flex items-start justify-between pl-1 pr-3">
                      <div className="flex min-w-0 flex-1 items-start">
                        <AnimatedCheckbox checked haptics={settings.haptics} label={`Reopen ${item.text}`} onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)} />
                        <div className="min-w-0 flex-1 py-[11px]">
                          <div className="text-[15px] leading-[22px] break-words opacity-52" style={{ color: 'var(--ink-secondary)', textDecoration: 'line-through', textDecorationThickness: '1.5px' }}>
                            {item.text}
                          </div>
                          <button type="button" onClick={() => onOpenNote(item.noteId)} className="mt-1 inline-flex max-w-full items-center gap-1 text-[11.5px] leading-[16px] cursor-pointer" style={{ color: 'var(--ink-tertiary)' }}>
                            <FileText className="h-3 w-3 shrink-0" />
                            <span className="truncate">{item.noteTitle}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </AccordionSection>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filter & Sort Spring Sheet */}
      <SpringSheet open={filterSheetOpen} onClose={() => setFilterSheetOpen(false)} ariaLabel="Filter and sort Vault">
        <div className="flex flex-col gap-4 pb-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Filter & Sort
            </h3>
            <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
              {stats.total} total · {stats.active} active · {stats.completed} done
            </span>
          </div>

          {/* Search */}
          <div
            className="flex h-[42px] items-center gap-2 rounded-[14px] px-3.5"
            style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-strong)' }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search titles, creators, tags..."
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ink-tertiary)]"
              style={{ color: 'var(--ink-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
                className="shrink-0 p-1 cursor-pointer"
                style={{ color: 'var(--ink-tertiary)' }}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Sort */}
          <div className="flex flex-col gap-1.5">
            <span className="px-1 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Sort by
            </span>
            <SegmentedControl
              groupId="vault-sort-segment"
              ariaLabel="Sort vault items"
              size="sm"
              options={SORT_OPTIONS}
              value={sortBy}
              haptics={settings.haptics}
              onChange={(k) => setSortBy(k)}
            />
          </div>

          {/* Status Filter */}
          <div className="flex flex-col gap-1.5">
            <span className="px-1 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Status
            </span>
            <div className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((sf) => (
                <TagChip
                  key={sf.id}
                  active={statusFilter === sf.id}
                  dotColor={sf.id === 'all' ? undefined : STATUS_META[sf.id].dot}
                  onClick={() => setStatusFilter(sf.id)}
                >
                  {sf.label}
                </TagChip>
              ))}
            </div>
          </div>

          {/* Genre / Tag Filter */}
          {allVaultTags.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="px-1 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Genres & Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {allVaultTags.map((tag) => (
                  <TagChip
                    key={tag}
                    active={tagFilter === tag}
                    onClick={() => setTagFilter(tagFilter === tag ? null : tag)}
                  >
                    #{tag}
                  </TagChip>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            {hasActiveFilters && (
              <ActionButton
                variant="recessed"
                fullWidth
                onClick={() => {
                  setStatusFilter('all')
                  setTagFilter(null)
                  setSearchQuery('')
                  setSortBy('updated')
                }}
              >
                Reset
              </ActionButton>
            )}
            <ActionButton variant="primary" fullWidth onClick={() => setFilterSheetOpen(false)}>
              Show {filteredVault.length}
            </ActionButton>
          </div>
        </div>
      </SpringSheet>

      {/* Vault Overflow Menu Sheet (View Mode, Select, Quick Commands, Shelf Manage) */}
      <SpringSheet open={menuSheetOpen} onClose={() => setMenuSheetOpen(false)} ariaLabel="Vault options">
        <div className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Vault Actions
          </h3>

          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))
                setMenuSheetOpen(false)
              }}
              className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
              style={{ color: 'var(--ink-primary)' }}
            >
              {viewMode === 'grid' ? (
                <List className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              ) : (
                <LayoutGrid className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              )}
              <span className="truncate">
                {viewMode === 'grid' ? 'Switch to List view' : 'Switch to Poster Grid'}
              </span>
            </button>

            <button
              type="button"
              disabled={filteredVault.length === 0}
              onClick={() => {
                setMenuSheetOpen(false)
                updateSelectMode(true)
              }}
              className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-40"
              style={{ color: 'var(--ink-primary)' }}
            >
              <CheckSquare className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <span className="truncate">Select multiple</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuSheetOpen(false)
                setEditingShelf(null)
                setShelfNameDraft('')
                setShelfIconDraft('Layers')
                setShelfSheetOpen(true)
              }}
              className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
              style={{ color: 'var(--ink-primary)' }}
            >
              <Plus className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <span className="truncate">New shelf</span>
            </button>

            {activeShelf && (
              <>
                {onToggleShelfPrivacyLock && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuSheetOpen(false)
                      onToggleShelfPrivacyLock(activeShelf)
                    }}
                    className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    <Lock className="h-[16px] w-[16px] shrink-0" style={{ color: activeShelf.privacyLocked ? 'var(--accent-coral)' : 'var(--ink-secondary)' }} />
                    <span className="truncate">
                      {activeShelf.privacyLocked ? `Unlock “${activeShelf.name}” (PIN)` : `Lock “${activeShelf.name}” (PIN)`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuSheetOpen(false)
                    setEditingShelf(activeShelf)
                    setShelfNameDraft(activeShelf.name)
                    setShelfIconDraft(activeShelf.icon || 'Layers')
                    setShelfSheetOpen(true)
                  }}
                  className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  <Pencil className="h-[16px] w-[16px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                  <span className="truncate">Rename “{activeShelf.name}”</span>
                </button>
                {shelves.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuSheetOpen(false)
                      setConfirmDeleteShelf(activeShelf)
                    }}
                    className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                    style={{ color: 'var(--danger)' }}
                  >
                    <Trash2 className="h-[16px] w-[16px] shrink-0" />
                    <span className="truncate">Delete “{activeShelf.name}”</span>
                  </button>
                )}
              </>
            )}
          </div>

          {vaultCommands.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="px-1 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Quick Commands
              </span>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                {vaultCommands.map((cmd) => {
                  const Icon = getCommandIcon(cmd.icon)
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        setMenuSheetOpen(false)
                        onRunCommand(cmd)
                      }}
                      className="flex h-[50px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
                    >
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                        style={{ backgroundColor: `${cmd.color}20`, color: cmd.color }}
                      >
                        <Icon className="h-4 w-4" strokeWidth={2} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                          {cmd.name}
                        </div>
                        <div className="truncate text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                          {cmd.description}
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </SpringSheet>

      {/* Morphing Bulk Action Dock for Vault Multi-Select */}
      <AnimatePresence>
        {selectMode && subTab === 'collections' && selectedIds.length > 0 && (
          <BulkActionDock
            actions={[
              {
                id: 'status',
                label: 'Status',
                icon: <RefreshCw className="h-[18px] w-[18px]" />,
                onClick: () => setBulkStatusOpen(true),
              },
              {
                id: 'shelf',
                label: 'Move Shelf',
                icon: <FolderInput className="h-[18px] w-[18px]" />,
                onClick: () => setBulkShelfOpen(true),
              },
              {
                id: 'delete',
                label: 'Delete',
                icon: <Trash2 className="h-[18px] w-[18px]" />,
                destructive: true,
                onClick: () => setConfirmBulkDelete(true),
              },
            ]}
          />
        )}
      </AnimatePresence>

      {/* Bulk Change Status Sheet */}
      <SpringSheet open={bulkStatusOpen} onClose={() => setBulkStatusOpen(false)} ariaLabel="Change status">
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Change Status ({selectedIds.length})
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {(['active', 'completed', 'planned', 'on-hold', 'dropped'] as VaultStatus[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={async () => {
                  await bulkUpdateVaultItems(selectedIds, { status: st })
                  setBulkStatusOpen(false)
                  updateSelectMode(false)
                  onToast(`Updated ${selectedIds.length} items`)
                }}
                className="flex h-[48px] w-full items-center gap-2.5 px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: STATUS_META[st].dot }} />
                {getStatusLabel(st, '')}
              </button>
            ))}
          </div>
        </div>
      </SpringSheet>

      {/* Bulk Move Shelf Sheet */}
      <SpringSheet open={bulkShelfOpen} onClose={() => setBulkShelfOpen(false)} ariaLabel="Move shelf">
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Move to Shelf ({selectedIds.length})
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {shelves.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={async () => {
                  await bulkUpdateVaultItems(selectedIds, { shelfId: s.id })
                  setBulkShelfOpen(false)
                  updateSelectMode(false)
                  onToast(`Moved ${selectedIds.length} items to ${s.name}`)
                }}
                className="flex h-[48px] w-full items-center px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="truncate">{s.name}</span>
              </button>
            ))}
          </div>
        </div>
      </SpringSheet>

      <ConfirmSheet
        open={confirmBulkDelete}
        title={`Delete ${selectedIds.length} Vault items?`}
        description="This removes the selected items permanently."
        confirmLabel="Delete Selected"
        destructive
        onConfirm={async () => {
          await bulkDeleteVaultItems(selectedIds)
          onToast(`Deleted ${selectedIds.length} items`)
          updateSelectMode(false)
        }}
        onCancel={() => setConfirmBulkDelete(false)}
      />

      {/* Detail Sheet */}
      <VaultDetailSheet
        open={effectiveDetailOpen}
        item={effectiveDetailItem}
        shelves={shelves}
        defaultShelfId={selectedShelfId === 'all' ? shelves[0]?.id ?? 'sh_movies' : selectedShelfId}
        haptics={settings.haptics}
        onClose={() => {
          setDetailOpen(false)
          setEditingItem(null)
          onClearOpenVaultItem?.()
        }}
        onSave={onSaveVaultItem}
        onDelete={onDeleteVaultItem}
        onOpenLinkedNote={onOpenLinkedNote}
        onToast={onToast}
      />

      {/* Create / Rename Shelf Sheet with Custom Icon Picker */}
      <SpringSheet open={shelfSheetOpen} onClose={() => setShelfSheetOpen(false)} ariaLabel={editingShelf ? 'Rename shelf' : 'Create shelf'}>
        <form onSubmit={handleSaveShelf} className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {editingShelf ? 'Edit Shelf' : 'New Shelf'}
          </h3>
          <input
            autoFocus
            type="text"
            value={shelfNameDraft}
            onChange={(e) => setShelfNameDraft(e.target.value)}
            placeholder="e.g. Games, Essays, Podcasts..."
            className="h-[44px] w-full rounded-[14px] px-4 text-[15px] outline-none"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-strong)' }}
          />
          <div className="grid grid-cols-7 gap-1.5">
            {COMMAND_ICON_NAMES.slice(0, 14).map((icName) => {
              const Ic = getCommandIcon(icName)
              const active = shelfIconDraft === icName
              return (
                <button
                  key={icName}
                  type="button"
                  onClick={() => setShelfIconDraft(icName)}
                  className="flex h-[36px] items-center justify-center rounded-[10px] cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-recessed)',
                    color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)',
                  }}
                >
                  <Ic className="h-4 w-4" />
                </button>
              )
            })}
          </div>
          <motion.button
            type="submit"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            disabled={!shelfNameDraft.trim()}
            className="h-[46px] w-full rounded-[14px] text-[15px] font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            {editingShelf ? 'Save' : 'Create Shelf'}
          </motion.button>
        </form>
      </SpringSheet>

      <ConfirmSheet
        open={confirmDeleteShelf !== null}
        title={`Delete “${confirmDeleteShelf?.name ?? ''}”?`}
        description="Entries on this shelf will be moved safely to another shelf."
        confirmLabel="Delete shelf"
        destructive
        onConfirm={() => {
          if (confirmDeleteShelf) {
            void onDeleteShelf(confirmDeleteShelf.id)
            setSelectedShelfId('all')
          }
        }}
        onCancel={() => setConfirmDeleteShelf(null)}
      />

      {/* Vault Item Long-Press Action Sheet */}
      <SpringSheet
        open={actionItem !== null}
        onClose={() => setActionItem(null)}
        ariaLabel="Vault item options"
      >
        {actionItem && (
          <div className="flex flex-col gap-2 pb-2">
            <h3 className="truncate px-1.5 pb-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {actionItem.title}
            </h3>
            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  const it = actionItem
                  setActionItem(null)
                  setTimeout(() => setRenameItem(it), 140)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <Pencil className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Rename</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const it = actionItem
                  setActionItem(null)
                  setTimeout(() => {
                    setEditingItem(it)
                    setDetailOpen(true)
                  }, 140)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <FileText className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Edit details</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = actionItem.id
                  setActionItem(null)
                  updateSelectMode(true)
                  setSelectedIds([id])
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--ink-primary)' }}
              >
                <CheckSquare className="h-[17px] w-[17px] shrink-0" style={{ color: 'var(--ink-secondary)' }} />
                <span className="truncate">Select multiple</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = actionItem.id
                  setActionItem(null)
                  void onDeleteVaultItem(id)
                }}
                className="flex h-[48px] w-full items-center gap-3 px-4 text-[14px] font-medium cursor-pointer active:bg-[var(--bg-recessed)]"
                style={{ color: 'var(--danger)' }}
              >
                <Trash2 className="h-[17px] w-[17px] shrink-0" />
                <span className="truncate">Delete</span>
              </button>
            </div>
          </div>
        )}
      </SpringSheet>

      <RenameSheet
        open={renameItem !== null}
        title="Rename entry"
        initialValue={renameItem?.title ?? ''}
        placeholder="Entry title"
        onSave={(nextTitle) => {
          if (renameItem && nextTitle.trim()) {
            void onSaveVaultItem({ ...renameItem, title: nextTitle.trim(), updatedAt: Date.now() })
          }
          setRenameItem(null)
        }}
        onClose={() => setRenameItem(null)}
      />
    </div>
  )
}

export default VaultView
