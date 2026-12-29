import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Plus,
  Trash2,
} from 'lucide-react'
import type { AppSettings, Note, TaskItem } from '../db/database'
import { formatShortDateLabel, toDateKey } from '../lib/dates'
import { extractChecklistItems } from '../lib/markdown'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { AccordionSection } from '../components/AccordionSection'
import { AnimatedCheckbox } from '../components/AnimatedCheckbox'

interface TasksCalendarViewProps {
  notes: Note[]
  tasks: TaskItem[]
  settings: AppSettings
  onAddTask: (title: string, dueDate: string | null) => void
  onToggleTask: (id: string) => void
  onDeleteTask: (id: string) => void
  onToggleNoteChecklist: (noteId: string, lineIndex: number) => void
  onOpenNote: (id: string) => void
  onOpenDailyNote: (dateKey: string) => void
}

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

export function TasksCalendarView({
  notes,
  tasks,
  settings,
  onAddTask,
  onToggleTask,
  onDeleteTask,
  onToggleNoteChecklist,
  onOpenNote,
  onOpenDailyNote,
}: TasksCalendarViewProps) {
  const [subTab, setSubTab] = useState<'todos' | 'calendar'>('todos')
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [openSection, setOpenSection] = useState(true)
  const [doneSection, setDoneSection] = useState(false)

  // Calendar state
  const todayKey = toDateKey(Date.now())
  const [selectedDate, setSelectedDate] = useState(todayKey)
  const [viewMonth, setViewMonth] = useState(() => {
    const d = new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })

  const liveNotes = useMemo(() => notes.filter((n) => n.deletedAt === null), [notes])

  // Inline note checklist items aggregated across all non-archived notes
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

  // Calendar grid computation
  const { daysInMonth, startOffset, year, monthLabel } = useMemo(() => {
    const y = viewMonth.getFullYear()
    const m = viewMonth.getMonth()
    const firstDay = new Date(y, m, 1).getDay()
    // Monday-first offset (Mon=0 .. Sun=6)
    const offset = firstDay === 0 ? 6 : firstDay - 1
    const count = new Date(y, m + 1, 0).getDate()
    const label = viewMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    return { daysInMonth: count, startOffset: offset, year: y, monthLabel: label }
  }, [viewMonth])

  const activityByDate = useMemo(() => {
    const map = new Map<string, { notes: Note[]; tasks: TaskItem[] }>()
    const ensure = (k: string) => {
      let entry = map.get(k)
      if (!entry) {
        entry = { notes: [], tasks: [] }
        map.set(k, entry)
      }
      return entry
    }
    for (const n of liveNotes) {
      ensure(toDateKey(n.updatedAt)).notes.push(n)
    }
    for (const t of tasks) {
      const k = t.dueDate ?? toDateKey(t.createdAt)
      ensure(k).tasks.push(t)
    }
    return map
  }, [liveNotes, tasks])

  const selectedEntry = activityByDate.get(selectedDate) ?? { notes: [], tasks: [] }

  return (
    <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      {/* Header */}
      <header className="mb-3.5 flex items-center justify-between px-0.5">
        <h1
          className="text-[23px] font-semibold tracking-[-0.025em] leading-none"
          style={{ color: 'var(--ink-primary)' }}
        >
          {subTab === 'todos' ? 'Tasks' : 'Calendar'}
        </h1>
        <span
          className="rounded-full px-2.5 py-1 text-[11.5px] font-semibold tabular-nums"
          style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
        >
          {totalOpen} open
        </span>
      </header>

      {/* Segmented toggle: Todo's / Calendar */}
      <div
        role="tablist"
        aria-label="Tasks view mode"
        className="flex items-center rounded-full p-1"
        style={{
          backgroundColor: 'var(--bg-recessed)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        {(
          [
            { id: 'todos', label: "Todo's" },
            { id: 'calendar', label: 'Calendar' },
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
                  layoutId="tasks-subtab-pill"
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
        {subTab === 'todos' ? (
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

            {/* Today / Unplanned Accordion */}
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
                    <div
                      key={task.id}
                      className="flex items-start justify-between pl-1 pr-1"
                    >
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
        ) : (
          <motion.div
            key="calendar-mode"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={SPRINGS.fade}
            className="mt-4 flex flex-col gap-3.5"
          >
            {/* Minimal soft-white month grid card */}
            <div className="tarz-hero-card p-4">
              <div className="flex items-center justify-between mb-3">
                <span
                  className="text-[15.5px] font-semibold tracking-[-0.015em]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  {monthLabel}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Previous month"
                    onClick={() =>
                      setViewMonth(new Date(year, viewMonth.getMonth() - 1, 1))
                    }
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    aria-label="Next month"
                    onClick={() =>
                      setViewMonth(new Date(year, viewMonth.getMonth() + 1, 1))
                    }
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <ChevronRight className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-y-1 text-center mb-1.5">
                {WEEKDAYS.map((wd) => (
                  <span
                    key={wd}
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    {wd}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: startOffset }).map((_, i) => (
                  <div key={`pad_${i}`} className="h-[42px]" />
                ))}
                {Array.from({ length: daysInMonth }).map((_, idx) => {
                  const day = idx + 1
                  const dateKey = `${year}-${String(viewMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                  const isToday = dateKey === todayKey
                  const isSelected = dateKey === selectedDate
                  const hasData = activityByDate.has(dateKey)

                  return (
                    <motion.button
                      key={dateKey}
                      type="button"
                      whileTap={{ scale: 0.9 }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(5, settings.haptics)
                        setSelectedDate(dateKey)
                      }}
                      className="relative flex h-[42px] flex-col items-center justify-center rounded-[13px] text-[13px] font-semibold tabular-nums cursor-pointer"
                      style={{
                        backgroundColor: isSelected
                          ? isToday
                            ? 'var(--accent-coral)'
                            : 'var(--ink-primary)'
                          : isToday
                          ? 'var(--accent-coral-soft)'
                          : 'transparent',
                        color: isSelected
                          ? '#FFFFFF'
                          : isToday
                          ? 'var(--accent-coral)'
                          : 'var(--ink-primary)',
                      }}
                    >
                      {day}
                      {hasData && (
                        <span
                          className="mt-0.5 h-[4.5px] w-[4.5px] rounded-full"
                          style={{
                            backgroundColor: isSelected
                              ? 'rgba(255,255,255,0.9)'
                              : 'var(--accent-coral)',
                          }}
                        />
                      )}
                    </motion.button>
                  )
                })}
              </div>
            </div>

            {/* Selected Day Detail Card */}
            <div className="tarz-card p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2
                    className="text-[15px] font-semibold"
                    style={{ color: 'var(--ink-primary)' }}
                  >
                    {formatShortDateLabel(selectedDate)}
                  </h2>
                  <p className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                    {selectedEntry.notes.length} notes · {selectedEntry.tasks.length} tasks
                  </p>
                </div>

                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => onOpenDailyNote(selectedDate)}
                  className="tarz-lime-pill inline-flex h-[36px] shrink-0 items-center rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
                >
                  Open Daily Note
                </motion.button>
              </div>

              {selectedEntry.notes.length === 0 && selectedEntry.tasks.length === 0 ? (
                <p className="py-2 text-[13px]" style={{ color: 'var(--ink-tertiary)' }}>
                  No activity logged on this date yet.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {selectedEntry.notes.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onOpenNote(n.id)}
                      className="flex items-center gap-2.5 rounded-[14px] px-3 py-2.5 text-left cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-recessed)' }}
                    >
                      <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-coral)' }} />
                      <span
                        className="text-[13.5px] font-medium truncate"
                        style={{ color: 'var(--ink-primary)' }}
                      >
                        {n.title.trim() || 'Untitled note'}
                      </span>
                    </button>
                  ))}
                  {selectedEntry.tasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex items-start rounded-[14px] pl-0.5 pr-3"
                      style={{ backgroundColor: 'var(--bg-recessed)' }}
                    >
                      <AnimatedCheckbox
                        checked={t.completed}
                        size="sm"
                        haptics={settings.haptics}
                        onChange={() => onToggleTask(t.id)}
                      />
                      <div
                        className={`flex-1 min-w-0 py-[11px] text-[15px] leading-[22px] break-words ${t.completed ? 'opacity-52' : ''}`}
                        style={{
                          color: 'var(--ink-primary)',
                          ...(t.completed
                            ? {
                                textDecoration: 'line-through',
                                textDecorationThickness: '1.5px',
                              }
                            : {}),
                        }}
                      >
                        {t.title}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
