import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import type {
  AppSettings,
  Note,
  Shelf,
  TaskItem,
  VaultItem,
  VaultStatus,
} from '../db/database'
import { extractChecklistItems } from '../lib/markdown'
import { toDateKey } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { AccordionSection } from '../components/AccordionSection'
import { AnimatedCheckbox } from '../components/AnimatedCheckbox'
import { VaultCard, STATUS_META } from '../components/VaultCard'
import { VaultDetailSheet } from '../components/VaultDetailSheet'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'

type SortKey = 'updated' | 'rating' | 'title' | 'year'

interface VaultViewProps {
  notes: Note[]
  tasks: TaskItem[]
  shelves: Shelf[]
  vaultItems: VaultItem[]
  settings: AppSettings
  initialSubTab?: 'collections' | 'todos'
  openVaultItemId?: string | null
  onClearOpenVaultItem?: () => void
  onAddTask: (title: string, dueDate: string | null) => void
  onToggleTask: (id: string) => void
  onDeleteTask: (id: string) => void
  onToggleNoteChecklist: (noteId: string, lineIndex: number) => void
  onOpenNote: (id: string) => void
  onCreateShelf: (name: string) => Promise<void>
  onUpdateShelf: (id: string, name: string) => Promise<void>
  onDeleteShelf: (id: string) => Promise<void>
  onSaveVaultItem: (item: VaultItem) => Promise<void>
  onIncrementProgress: (item: VaultItem) => Promise<void>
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
  settings,
  initialSubTab = 'collections',
  openVaultItemId,
  onClearOpenVaultItem,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onToggleNoteChecklist,
  onOpenNote,
  onCreateShelf,
  onUpdateShelf,
  onDeleteShelf,
  onSaveVaultItem,
  onIncrementProgress,
  onDeleteVaultItem,
  onOpenLinkedNote,
  onToast,
}: VaultViewProps) {
  const [subTab, setSubTab] = useState<'collections' | 'todos'>(initialSubTab)

  // Collections state
  const [selectedShelfId, setSelectedShelfId] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | VaultStatus>('all')
  const [sortBy, setSortBy] = useState<SortKey>('updated')
  const [searchQuery, setSearchQuery] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<VaultItem | null>(null)
  const [shelfSheetOpen, setShelfSheetOpen] = useState(false)
  const [editingShelf, setEditingShelf] = useState<Shelf | null>(null)
  const [shelfNameDraft, setShelfNameDraft] = useState('')
  const [confirmDeleteShelf, setConfirmDeleteShelf] = useState<Shelf | null>(null)

  // Todo's state
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [openSection, setOpenSection] = useState(true)
  const [doneSection, setDoneSection] = useState(false)
  const todayKey = toDateKey(Date.now())

  // Open specific Vault item when navigated via [[wiki-link]]
  const linkedExternalItem = useMemo(
    () => (openVaultItemId ? vaultItems.find((v) => v.id === openVaultItemId) ?? null : null),
    [openVaultItemId, vaultItems]
  )

  const shelfMap = useMemo(() => new Map(shelves.map((s) => [s.id, s.name])), [shelves])
  const liveNotes = useMemo(() => notes.filter((n) => n.deletedAt === null), [notes])

  const filteredVault = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const list = vaultItems.filter((item) => {
      if (selectedShelfId !== 'all' && item.shelfId !== selectedShelfId) return false
      if (statusFilter !== 'all' && item.status !== statusFilter) return false
      if (q) {
        const hay = `${item.title} ${item.creator} ${item.tags.join(' ')} ${item.review}`.toLowerCase()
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
        case 'updated':
        default:
          return b.updatedAt - a.updatedAt
      }
    })
  }, [vaultItems, selectedShelfId, statusFilter, searchQuery, sortBy])

  // Inline note checklists synced with Tasks
  const inlineItems = useMemo(() => {
    const list: {
      noteId: string
      noteTitle: string
      lineIndex: number
      text: string
      checked: boolean
    }[] = []
    for (const note of liveNotes) {
      if (note.archived) continue
      const extracted = extractChecklistItems(note.body)
      for (const item of extracted) {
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

  const activeStandalone = useMemo(
    () => tasks.filter((t) => !t.completed).sort((a, b) => b.createdAt - a.createdAt),
    [tasks]
  )
  const completedStandalone = useMemo(
    () => tasks.filter((t) => t.completed).sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)),
    [tasks]
  )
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
      await onUpdateShelf(editingShelf.id, shelfNameDraft.trim())
    } else {
      await onCreateShelf(shelfNameDraft.trim())
    }
    setShelfSheetOpen(false)
    setEditingShelf(null)
    setShelfNameDraft('')
  }

  const effectiveDetailOpen = detailOpen || Boolean(linkedExternalItem)
  const effectiveDetailItem = linkedExternalItem ?? editingItem

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Header */}
      <header className="mb-3.5 flex items-center justify-between px-0.5">
        <h1
          className="text-[22px] font-semibold tracking-[-0.025em] leading-none"
          style={{ color: 'var(--ink-primary)' }}
        >
          Vault
        </h1>

        {subTab === 'collections' ? (
          <motion.button
            type="button"
            whileTap={{ scale: TAP_SCALE.pill }}
            transition={SPRINGS.tap}
            onClick={() => {
              setEditingItem(null)
              setDetailOpen(true)
            }}
            className="tarz-lime-pill inline-flex h-[36px] items-center gap-1 rounded-full px-3.5 text-[12.5px] font-semibold cursor-pointer"
          >
            <Plus className="h-4 w-4" strokeWidth={2.3} />
            Add Entry
          </motion.button>
        ) : (
          <span
            className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
          >
            {totalOpen} open
          </span>
        )}
      </header>

      {/* Top Segmented Pill: Collections | Todo's */}
      <div
        role="tablist"
        aria-label="Vault mode"
        className="flex items-center rounded-full p-1"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {(
          [
            { id: 'collections', label: 'Collections' },
            { id: 'todos', label: "Todo's" },
          ] as const
        ).map((tab) => {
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
              }}
              className="relative flex h-[36px] flex-1 items-center justify-center rounded-full text-[13px] font-semibold cursor-pointer"
              style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
            >
              {active && (
                <motion.span
                  layoutId="vault-subtab-pill"
                  transition={SPRINGS.pill}
                  className="absolute inset-0 rounded-full"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-thumb)',
                  }}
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
            className="mt-3.5 flex flex-col gap-3"
          >
            {/* Shelf Pills with layoutId + "+ Shelf" */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  setSelectedShelfId('all')
                }}
                className="relative h-[32px] shrink-0 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                style={{
                  color: selectedShelfId === 'all' ? 'var(--ink-inverse)' : 'var(--ink-secondary)',
                }}
              >
                {selectedShelfId === 'all' && (
                  <motion.span
                    layoutId="vault-shelf-pill"
                    transition={SPRINGS.pill}
                    className="absolute inset-0 rounded-full"
                    style={{ backgroundColor: 'var(--ink-primary)' }}
                  />
                )}
                <span className="relative z-10">All</span>
              </button>

              {shelves.map((shelf) => {
                const active = selectedShelfId === shelf.id
                return (
                  <button
                    key={shelf.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      setSelectedShelfId(shelf.id)
                    }}
                    className="relative h-[32px] shrink-0 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                    style={{ color: active ? 'var(--ink-inverse)' : 'var(--ink-secondary)' }}
                  >
                    {active && (
                      <motion.span
                        layoutId="vault-shelf-pill"
                        transition={SPRINGS.pill}
                        className="absolute inset-0 rounded-full"
                        style={{ backgroundColor: 'var(--ink-primary)' }}
                      />
                    )}
                    <span className="relative z-10">{shelf.name}</span>
                  </button>
                )
              })}

              <button
                type="button"
                onClick={() => {
                  setEditingShelf(null)
                  setShelfNameDraft('')
                  setShelfSheetOpen(true)
                }}
                className="inline-flex h-[32px] shrink-0 items-center gap-0.5 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-secondary)',
                  border: '1px dashed var(--border-strong)',
                }}
              >
                <Plus className="h-3 w-3" />
                Shelf
              </button>
            </div>

            {/* Search + Sort Bar */}
            <div className="flex items-center gap-2">
              <div
                className="flex h-[38px] flex-1 items-center gap-2 rounded-full px-3"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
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
                  <button
                    type="button"
                    aria-label="Clear vault search"
                    onClick={() => setSearchQuery('')}
                    className="cursor-pointer"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                aria-label="Sort vault"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-[38px] shrink-0 rounded-full px-3 text-[12px] font-semibold outline-none cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-primary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <option value="updated">Recent</option>
                <option value="rating">Top Rated</option>
                <option value="title">Title</option>
                <option value="year">Year</option>
              </select>
            </div>

            {/* Status Filter Chips + Selected Shelf Manage */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {STATUS_FILTERS.map((sf) => {
                  const active = statusFilter === sf.id
                  return (
                    <button
                      key={sf.id}
                      type="button"
                      onClick={() => setStatusFilter(sf.id)}
                      className="h-[26px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold cursor-pointer"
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
                        setShelfSheetOpen(true)
                      }
                    }}
                    className="flex h-[26px] w-[26px] items-center justify-center rounded-full cursor-pointer"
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
                      className="flex h-[26px] w-[26px] items-center justify-center rounded-full cursor-pointer"
                      style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 2-Column Visual Poster Grid */}
            {filteredVault.length === 0 ? (
              <div className="tarz-card mt-2 flex flex-col items-center px-6 py-10 text-center">
                <h2 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Your Vault is quiet
                </h2>
                <p
                  className="mt-1.5 max-w-[250px] text-[13px] leading-relaxed"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  Track manga, movies, series, and books with cover posters, ratings, and quick +1 progress.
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
              <div className="grid grid-cols-2 gap-2.5">
                <AnimatePresence initial={false}>
                  {filteredVault.map((item) => (
                    <VaultCard
                      key={item.id}
                      item={item}
                      shelfName={shelfMap.get(item.shelfId) ?? 'Vault'}
                      onOpen={(it) => {
                        setEditingItem(it)
                        setDetailOpen(true)
                      }}
                      onIncrement={(it) => void onIncrementProgress(it)}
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
            {/* Quick-add pill */}
            <form
              onSubmit={handleSubmitTask}
              className="tarz-hero-card flex h-[52px] items-center gap-2 pl-4 pr-1.5"
            >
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

            {/* Active Tasks Accordion — exact 44px/22px/11px geometry */}
            <AccordionSection
              title="Today / Unplanned"
              count={totalOpen}
              open={openSection}
              onToggle={() => setOpenSection((v) => !v)}
              accentDot
            >
              {totalOpen === 0 ? (
                <div className="tarz-card px-4 py-6 text-center">
                  <p className="text-[13.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    All clear for now. Add a task above or check off your day.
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
                          <AnimatedCheckbox
                            checked={task.completed}
                            haptics={settings.haptics}
                            label={`Complete ${task.title}`}
                            onChange={() => onToggleTask(task.id)}
                          />
                          <div
                            className="selectable-text flex-1 min-w-0 py-[11px] pr-1 text-[15px] font-medium leading-[22px] break-words"
                            style={{ color: 'var(--ink-primary)' }}
                          >
                            {task.title}
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${task.title}`}
                          onClick={() => onDeleteTask(task.id)}
                          className="flex h-[44px] w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer opacity-55 active:opacity-100"
                          style={{ color: 'var(--ink-tertiary)' }}
                        >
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
                          <AnimatedCheckbox
                            checked={item.checked}
                            haptics={settings.haptics}
                            label={`Complete ${item.text}`}
                            onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)}
                          />
                          <div className="min-w-0 flex-1 py-[11px]">
                            <div
                              className="selectable-text text-[15px] font-medium leading-[22px] break-words"
                              style={{ color: 'var(--ink-primary)' }}
                            >
                              {item.text}
                            </div>
                            <button
                              type="button"
                              onClick={() => onOpenNote(item.noteId)}
                              className="mt-1 inline-flex items-center gap-1 text-[11.5px] leading-[16px] font-medium cursor-pointer"
                              style={{ color: 'var(--ink-tertiary)' }}
                            >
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

            {/* Completed Accordion */}
            <AccordionSection
              title="Completed"
              count={totalDone}
              open={doneSection}
              onToggle={() => setDoneSection((v) => !v)}
            >
              {totalDone === 0 ? (
                <div className="tarz-card px-4 py-5 text-center">
                  <p className="text-[13px]" style={{ color: 'var(--ink-tertiary)' }}>
                    Finished tasks will slide in here.
                  </p>
                </div>
              ) : (
                <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                  {completedStandalone.map((task) => (
                    <div key={task.id} className="flex items-start justify-between pl-1 pr-1">
                      <div className="flex items-start min-w-0 flex-1">
                        <AnimatedCheckbox
                          checked
                          haptics={settings.haptics}
                          label={`Reopen ${task.title}`}
                          onChange={() => onToggleTask(task.id)}
                        />
                        <div
                          className="flex-1 min-w-0 py-[11px] pr-1 text-[15px] leading-[22px] break-words opacity-52"
                          style={{
                            color: 'var(--ink-secondary)',
                            textDecoration: 'line-through',
                            textDecorationThickness: '1.5px',
                          }}
                        >
                          {task.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Delete ${task.title}`}
                        onClick={() => onDeleteTask(task.id)}
                        className="flex h-[44px] w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer opacity-50"
                        style={{ color: 'var(--ink-tertiary)' }}
                      >
                        <Trash2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
                      </button>
                    </div>
                  ))}
                  {completedInline.map((item) => (
                    <div
                      key={`${item.noteId}_${item.lineIndex}`}
                      className="flex items-start justify-between pl-1 pr-3"
                    >
                      <div className="flex items-start min-w-0 flex-1">
                        <AnimatedCheckbox
                          checked
                          haptics={settings.haptics}
                          label={`Reopen ${item.text}`}
                          onChange={() => onToggleNoteChecklist(item.noteId, item.lineIndex)}
                        />
                        <div className="min-w-0 flex-1 py-[11px]">
                          <div
                            className="text-[15px] leading-[22px] break-words opacity-52"
                            style={{
                              color: 'var(--ink-secondary)',
                              textDecoration: 'line-through',
                              textDecorationThickness: '1.5px',
                            }}
                          >
                            {item.text}
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenNote(item.noteId)}
                            className="mt-1 inline-flex items-center gap-1 text-[11.5px] leading-[16px] cursor-pointer"
                            style={{ color: 'var(--ink-tertiary)' }}
                          >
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

      {/* Add/Edit Vault Item Sheet */}
      <VaultDetailSheet
        open={effectiveDetailOpen}
        item={effectiveDetailItem}
        shelves={shelves}
        defaultShelfId={selectedShelfId === 'all' ? shelves[0]?.id ?? 'sh_manga' : selectedShelfId}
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

      {/* Create / Rename Shelf Sheet */}
      <SpringSheet
        open={shelfSheetOpen}
        onClose={() => setShelfSheetOpen(false)}
        ariaLabel={editingShelf ? 'Rename shelf' : 'Create shelf'}
      >
        <form onSubmit={handleSaveShelf} className="flex flex-col gap-3.5 pb-2">
          <h3 className="px-1 text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {editingShelf ? 'Rename Shelf' : 'New Shelf'}
          </h3>
          <input
            autoFocus
            type="text"
            value={shelfNameDraft}
            onChange={(e) => setShelfNameDraft(e.target.value)}
            placeholder="e.g. Anime, Games, Essays..."
            className="h-[46px] w-full rounded-[15px] px-4 text-[15px] outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--border-strong)',
            }}
          />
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
