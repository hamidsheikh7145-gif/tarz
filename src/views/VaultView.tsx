import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CheckSquare,
  FileText,
  FolderInput,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RefreshCw,
  Search,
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
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { AccordionSection } from '../components/AccordionSection'
import { AnimatedCheckbox } from '../components/AnimatedCheckbox'
import { VaultCard, STATUS_META, getStatusLabel } from '../components/VaultCard'
import { VaultDetailSheet } from '../components/VaultDetailSheet'
import { BulkActionDock } from '../components/BulkActionDock'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'

type SortKey = 'updated' | 'rating' | 'title' | 'year' | 'progress'

interface VaultViewProps {
  notes: Note[]
  tasks: TaskItem[]
  shelves: Shelf[]
  vaultItems: VaultItem[]
  vaultCommands: CommandRecord[]
  settings: AppSettings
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

const STATUS_FILTERS: { id: 'all' | VaultStatus; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'completed', label: 'Done' },
  { id: 'planned', label: 'Planned' },
  { id: 'on-hold', label: 'Hold' },
  { id: 'dropped', label: 'Dropped' },
]

export function VaultView({
  notes,
  tasks,
  shelves,
  vaultItems,
  vaultCommands,
  settings,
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
  const [detailOpen, setDetailOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<VaultItem | null>(null)
  const [shelfSheetOpen, setShelfSheetOpen] = useState(false)
  const [editingShelf, setEditingShelf] = useState<Shelf | null>(null)
  const [shelfNameDraft, setShelfNameDraft] = useState('')
  const [shelfIconDraft, setShelfIconDraft] = useState('Layers')
  const [confirmDeleteShelf, setConfirmDeleteShelf] = useState<Shelf | null>(null)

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
      .slice(0, 8)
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
    const list = vaultItems.filter((item) => {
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

  const effectiveDetailOpen = detailOpen || Boolean(linkedExternalItem)
  const effectiveDetailItem = linkedExternalItem ?? editingItem

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Header or Multi-Select Top Bar */}
      {selectMode && subTab === 'collections' ? (
        <header className="mb-3.5 flex h-[40px] items-center justify-between px-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                if (selectedIds.length === filteredVault.length) {
                  setSelectedIds([])
                } else {
                  setSelectedIds(filteredVault.map((v) => v.id))
                }
              }}
              className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
            >
              {selectedIds.length === filteredVault.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => updateSelectMode(false)}
            className="h-[34px] rounded-full px-3.5 text-[12.5px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            Done
          </button>
        </header>
      ) : (
        <header className="mb-3.5 flex items-center justify-between gap-2 px-0.5">
          <h1 className="text-[22px] font-semibold tracking-[-0.025em] leading-none" style={{ color: 'var(--ink-primary)' }}>
            Vault
          </h1>

          {subTab === 'collections' ? (
            <div className="flex items-center gap-1.5">
              {/* Quick-run Vault Command Icon Buttons */}
              {vaultCommands.map((cmd) => {
                const Icon = getCommandIcon(cmd.icon)
                return (
                  <motion.button
                    key={cmd.id}
                    type="button"
                    whileTap={{ scale: TAP_SCALE.button }}
                    transition={SPRINGS.tap}
                    title={cmd.name}
                    aria-label={cmd.name}
                    onClick={() => onRunCommand(cmd)}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: `${cmd.color}22`, color: cmd.color }}
                  >
                    <Icon className="h-4 w-4" strokeWidth={2} />
                  </motion.button>
                )
              })}

              <button
                type="button"
                aria-label="Toggle grid/list view"
                onClick={() => setViewMode((m) => (m === 'grid' ? 'list' : 'grid'))}
                className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-hairline)' }}
              >
                {viewMode === 'grid' ? <List className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
              </button>

              {filteredVault.length > 0 && (
                <button
                  type="button"
                  aria-label="Select multiple"
                  onClick={() => updateSelectMode(true)}
                  className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-secondary)', border: '1px solid var(--border-hairline)' }}
                >
                  <CheckSquare className="h-4 w-4" />
                </button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.pill }}
                transition={SPRINGS.tap}
                onClick={() => {
                  setEditingItem(null)
                  setDetailOpen(true)
                }}
                className="tarz-lime-pill inline-flex h-[34px] items-center gap-1 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
                Add
              </motion.button>
            </div>
          ) : (
            <span
              className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
            >
              {totalOpen} open
            </span>
          )}
        </header>
      )}

      {/* Segmented Toggle: Collections | Todo's */}
      <div
        role="tablist"
        aria-label="Vault mode"
        className="flex items-center rounded-full p-1"
        style={{ backgroundColor: 'var(--bg-recessed)', border: '1px solid var(--border-hairline)' }}
      >
        {([{ id: 'collections', label: 'Collections' }, { id: 'todos', label: "Todo's" }] as const).map((tab) => {
          const active = subTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                triggerHaptic(5, settings.haptics)
                setSubTab(tab.id)
                if (tab.id !== 'collections') updateSelectMode(false)
              }}
              className="relative flex h-[36px] flex-1 items-center justify-center rounded-full text-[13px] font-semibold cursor-pointer"
              style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
            >
              {active && (
                <motion.span
                  layoutId="vault-subtab-pill"
                  transition={SPRINGS.pill}
                  className="absolute inset-0 rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface)', boxShadow: 'var(--shadow-thumb)' }}
                />
              )}
              <span className="relative z-10">{tab.label}</span>
            </button>
          )
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {subTab === 'collections' ? (
          <motion.div
            key="collections-mode"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRINGS.fade}
            className="mt-3 flex flex-col gap-2.5"
          >
            {/* Compact Inline Stats Strip */}
            <div className="flex items-center justify-between px-1 text-[11px] font-semibold tabular-nums" style={{ color: 'var(--ink-secondary)' }}>
              <span>{stats.total} Total</span>
              <span style={{ color: 'var(--accent-coral)' }}>{stats.active} Active</span>
              <span style={{ color: 'var(--success)' }}>{stats.completed} Completed</span>
            </div>

            {/* Shelf Pills with Icons + "+ Shelf" */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  setSelectedShelfId('all')
                }}
                className="relative h-[32px] shrink-0 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                style={{ color: selectedShelfId === 'all' ? 'var(--ink-inverse)' : 'var(--ink-secondary)' }}
              >
                {selectedShelfId === 'all' && (
                  <motion.span layoutId="vault-shelf-pill" transition={SPRINGS.pill} className="absolute inset-0 rounded-full" style={{ backgroundColor: 'var(--ink-primary)' }} />
                )}
                <span className="relative z-10">All</span>
              </button>

              {shelves.map((shelf) => {
                const active = selectedShelfId === shelf.id
                const Icon = getCommandIcon(shelf.icon)
                return (
                  <button
                    key={shelf.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      setSelectedShelfId(shelf.id)
                    }}
                    className="relative inline-flex h-[32px] shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                    style={{ color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)' }}
                  >
                    {active && (
                      <motion.span layoutId="vault-shelf-pill" transition={SPRINGS.pill} className="absolute inset-0 rounded-full" style={{ backgroundColor: 'var(--ink-primary)' }} />
                    )}
                    <Icon className="relative z-10 h-3 w-3" strokeWidth={2.1} />
                    <span className="relative z-10">{shelf.name}</span>
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => {
                  setEditingShelf(null)
                  setShelfNameDraft('')
                  setShelfIconDraft('Layers')
                  setShelfSheetOpen(true)
                }}
                className="inline-flex h-[32px] shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-secondary)', border: '1px dashed var(--border-strong)' }}
              >
                <Plus className="h-3 w-3" />
                Shelf
              </button>
            </div>

            {/* Search + Sort Bar */}
            <div className="flex items-center gap-2">
              <div
                className="flex h-[36px] flex-1 items-center gap-2 rounded-full px-3"
                style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
              >
                <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vault..."
                  className="w-full bg-transparent text-[13px] outline-none placeholder:text-[var(--ink-tertiary)]"
                  style={{ color: 'var(--ink-primary)' }}
                />
                {searchQuery && (
                  <button type="button" onClick={() => setSearchQuery('')} className="cursor-pointer" style={{ color: 'var(--ink-tertiary)' }}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="Sort vault"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-[36px] shrink-0 rounded-full px-3 text-[11.5px] font-semibold outline-none cursor-pointer"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', border: '1px solid var(--border-hairline)' }}
              >
                <option value="updated">Updated</option>
                <option value="rating">Rating</option>
                <option value="title">Title</option>
                <option value="year">Year</option>
                <option value="progress">Progress %</option>
              </select>
            </div>

            {/* Status chips + shelf rename/delete */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {STATUS_FILTERS.map((sf) => {
                  const active = statusFilter === sf.id
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => setStatusFilter(sf.id)}
                      className="h-[25px] shrink-0 rounded-full px-2.5 text-[10.5px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? sf.id === 'all'
                            ? 'var(--accent-coral-soft)'
                            : STATUS_META[sf.id].bg
                          : 'var(--bg-recessed)',
                        color: active
                          ? sf.id === 'all'
                            ? 'var(--accent-coral)'
                            : STATUS_META[sf.id].color
                          : 'var(--ink-secondary)',
                      }}
                    >
                      {sf.label}
                    </button>
                  )
                })}
              </div>

              {selectedShelfId !== 'all' && (
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Rename shelf"
                    onClick={() => {
                      const s = shelves.find((x) => x.id === selectedShelfId)
                      if (s) {
                        setEditingShelf(s)
                        setShelfNameDraft(s.name)
                        setShelfIconDraft(s.icon || 'Layers')
                        setShelfSheetOpen(true)
                      }
                    }}
                    className="flex h-[25px] w-[25px] items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  {shelves.length > 1 && (
                    <button
                      type="button"
                      aria-label="Delete shelf"
                      onClick={() => {
                        const s = shelves.find((x) => x.id === selectedShelfId)
                        if (s) setConfirmDeleteShelf(s)
                      }}
                      className="flex h-[25px] w-[25px] items-center justify-center rounded-full cursor-pointer"
                      style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Genre / Tag filter row */}
            {allVaultTags.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {allVaultTags.map((tag) => {
                  const active = tagFilter === tag
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setTagFilter(active ? null : tag)}
                      className="h-[24px] shrink-0 rounded-full px-2.5 text-[10.5px] font-medium cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--ink-primary)' : 'var(--bg-surface)',
                        color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      #{tag}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Grid or List */}
            {filteredVault.length === 0 ? (
              <div className="tarz-card mt-2 flex flex-col items-center px-6 py-10 text-center">
                <h2 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Your Vault is quiet
                </h2>
                <p className="mt-1.5 max-w-[250px] text-[13px] leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                  Track movies, manga, shows, anime, and books with posters, screenshots, ratings, and -/+1 progress.
                </p>
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    setEditingItem(null)
                    setDetailOpen(true)
                  }}
                  className="tarz-lime-pill mt-4 inline-flex h-[42px] items-center gap-1.5 rounded-full px-5 text-[13.5px] font-semibold cursor-pointer"
                >
                  <Plus className="h-4 w-4" strokeWidth={2.3} />
                  Add First Entry
                </motion.button>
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
                        updateSelectMode(true)
                        setSelectedIds([it.id])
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
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRINGS.fade}
            className="mt-4 flex flex-col gap-3"
          >
            <form onSubmit={handleSubmitTask} className="tarz-hero-card flex h-[52px] items-center gap-2 pl-4 pr-1.5">
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="+ Add task..."
                className="w-full bg-transparent text-[15.5px] outline-none placeholder:text-[var(--ink-tertiary)]"
                style={{ color: 'var(--ink-primary)' }}
              />
              <motion.button
                type="submit"
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                disabled={!newTaskTitle.trim()}
                aria-label="Add task"
                className="tarz-lime-pill flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer disabled:opacity-40"
              >
                <Plus className="h-[19px] w-[19px]" strokeWidth={2.4} />
              </motion.button>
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
                        <div className="flex items-start min-w-0 flex-1">
                          <AnimatedCheckbox checked={task.completed} haptics={settings.haptics} label={`Complete ${task.title}`} onChange={() => onToggleTask(task.id)} />
                          <div className="selectable-text flex-1 min-w-0 py-[11px] pr-1 text-[15px] font-medium leading-[22px] break-words" style={{ color: 'var(--ink-primary)' }}>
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
                        <div className="flex items-start min-w-0 flex-1">
                          <AnimatedCheckbox checked={item.checked} haptics={settings.haptics} label={`Complete ${item.text}`} onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)} />
                          <div className="min-w-0 flex-1 py-[11px]">
                            <div className="selectable-text text-[15px] font-medium leading-[22px] break-words" style={{ color: 'var(--ink-primary)' }}>
                              {item.text}
                            </div>
                            <button type="button" onClick={() => onOpenNote(item.noteId)} className="mt-1 inline-flex items-center gap-1 text-[11.5px] leading-[16px] font-medium cursor-pointer" style={{ color: 'var(--ink-tertiary)' }}>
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
                      <div className="flex items-start min-w-0 flex-1">
                        <AnimatedCheckbox checked haptics={settings.haptics} label={`Reopen ${task.title}`} onChange={() => onToggleTask(task.id)} />
                        <div className="flex-1 min-w-0 py-[11px] pr-1 text-[15px] leading-[22px] break-words opacity-52" style={{ color: 'var(--ink-secondary)', textDecoration: 'line-through', textDecorationThickness: '1.5px' }}>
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
                      <div className="flex items-start min-w-0 flex-1">
                        <AnimatedCheckbox checked haptics={settings.haptics} label={`Reopen ${item.text}`} onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)} />
                        <div className="min-w-0 flex-1 py-[11px]">
                          <div className="text-[15px] leading-[22px] break-words opacity-52" style={{ color: 'var(--ink-secondary)', textDecoration: 'line-through', textDecorationThickness: '1.5px' }}>
                            {item.text}
                          </div>
                          <button type="button" onClick={() => onOpenNote(item.noteId)} className="mt-1 inline-flex items-center gap-1 text-[11.5px] leading-[16px] cursor-pointer" style={{ color: 'var(--ink-tertiary)' }}>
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
                className="flex h-[48px] w-full items-center px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: STATUS_META[st].color }}
              >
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
                {s.name}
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
            className="h-[46px] w-full rounded-full text-[15px] font-semibold cursor-pointer disabled:opacity-40"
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
    </div>
  )
}

export default VaultView
