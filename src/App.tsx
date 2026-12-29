import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DEFAULT_SETTINGS,
  THEME_META,
  createFolder,
  createNote,
  createTask,
  db,
  deleteFolder,
  deleteTask,
  duplicateNote,
  emptyTrash,
  ensureDatabaseSeeded,
  permanentlyDeleteNote,
  restoreNote,
  softDeleteNote,
  toggleTask,
  updateFolder,
  updateNote,
  updateSettings,
  type AppSettings,
  type Note,
} from './db/database'
import { exportSingleNoteMarkdown } from './lib/backup'
import { extractChecklistItems, toggleMarkdownCheckboxLine } from './lib/markdown'
import { formatShortDateLabel } from './lib/dates'
import { SPRINGS } from './lib/motion'
import { triggerHaptic } from './lib/haptics'
import { ensureBuiltInPluginsSeeded, pluginManager } from './plugins/manager'
import { FloatingDock, type DockTab } from './components/FloatingDock'
import { SearchOverlay } from './components/SearchOverlay'
import { Toast, type ToastMessage } from './components/Toast'
import { HomeView } from './views/HomeView'
import { EditorView } from './views/EditorView'
import { TasksCalendarView } from './views/TasksCalendarView'
import { FoldersView } from './views/FoldersView'
import { SettingsView } from './views/SettingsView'

export function App() {
  const [ready, setReady] = useState(false)
  const [activeTab, setActiveTab] = useState<DockTab>('home')
  const [openNoteId, setOpenNoteId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [showTrashInSettings, setShowTrashInSettings] = useState(false)
  const [scrolledDeep, setScrolledDeep] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  // Seed IndexedDB & built-in plugins safely without overwriting existing user data
  useEffect(() => {
    void ensureDatabaseSeeded()
      .then(() => ensureBuiltInPluginsSeeded())
      .then(() => setReady(true))
  }, [])

  // Reactive IndexedDB queries
  const notes = useLiveQuery(() => db.notes.toArray(), [], []) ?? []
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), [], []) ?? []
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []) ?? []
  const rawPlugins = useLiveQuery(() => db.plugins.toArray(), [], []) ?? []
  const plugins = useMemo(
    () => [...rawPlugins].sort((a, b) => a.createdAt - b.createdAt),
    [rawPlugins]
  )
  const settingsRecord = useLiveQuery(() => db.settings.get('preferences'), [], undefined)
  const settings: AppSettings = settingsRecord ?? DEFAULT_SETTINGS

  // Re-evaluate plugin runtime cleanly inside useEffect (avoids DOM side effects during render)
  const [pluginRuntime, setPluginRuntime] = useState(() => pluginManager.getSnapshot())
  useEffect(() => {
    setPluginRuntime(pluginManager.reload(plugins, Boolean(settings.safeMode)))
  }, [plugins, settings.safeMode])

  // Sync theme to <html data-theme> and <meta name="theme-color">
  useEffect(() => {
    const themeId = settings.theme
    document.documentElement.setAttribute('data-theme', themeId)
    const metaEl = document.getElementById('theme-color-meta')
    if (metaEl) {
      metaEl.setAttribute('content', THEME_META[themeId].themeColor)
    }
  }, [settings.theme])

  // Track deep scroll on Home to smoothly tuck the search pill
  useEffect(() => {
    const onScroll = () => {
      setScrolledDeep(window.scrollY > 180)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Hash-based lightweight routing for Android back button ergonomics
  useEffect(() => {
    const syncFromHash = () => {
      const h = window.location.hash.replace(/^#\/?/, '')
      if (h.startsWith('note/')) {
        setOpenNoteId(h.slice(5))
      } else {
        setOpenNoteId(null)
        if (h === 'folders' || h === 'tasks' || h === 'settings' || h === 'home') {
          setActiveTab(h)
        }
      }
    }
    syncFromHash()
    window.addEventListener('hashchange', syncFromHash)
    return () => window.removeEventListener('hashchange', syncFromHash)
  }, [])

  const showToast = useCallback(
    (text: string, options?: { actionLabel?: string; onAction?: () => void }) => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      setToast({
        id: Date.now(),
        text,
        actionLabel: options?.actionLabel,
        onAction: options?.onAction,
      })
      toastTimerRef.current = window.setTimeout(() => setToast(null), options?.actionLabel ? 4600 : 2800)
    },
    []
  )

  const handleOpenNote = useCallback((id: string) => {
    setOpenNoteId(id)
    window.location.hash = `#/note/${id}`
  }, [])

  const handleTabChange = useCallback((tab: DockTab) => {
    setActiveTab(tab)
    setShowTrashInSettings(false)
    setOpenNoteId(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
    window.location.hash = `#/${tab}`
  }, [])

  const handleCreateNote = useCallback(
    async (template: 'note' | 'checklist' = 'note', folderId: string | null = null) => {
      const created = await createNote({
        title: template === 'checklist' ? 'Checklist' : '',
        body: template === 'checklist' ? '- [ ] ' : '',
        folderId,
      })
      handleOpenNote(created.id)
    },
    [handleOpenNote]
  )

  const handleEditorBack = useCallback(
    async (latest: { title: string; body: string }) => {
      const closingId = openNoteId
      setOpenNoteId(null)
      window.location.hash = `#/${activeTab}`

      // Optional auto-archive empty drafts if enabled
      if (closingId && settings.autoArchiveEmpty && !latest.title.trim() && !latest.body.trim()) {
        await updateNote(closingId, { archived: true })
        showToast('Empty draft moved to Archive')
      }
    },
    [openNoteId, activeTab, settings.autoArchiveEmpty, showToast]
  )

  const handleSoftDelete = useCallback(
    async (note: Note) => {
      await softDeleteNote(note.id)
      triggerHaptic(10, settings.haptics)
      if (openNoteId === note.id) {
        setOpenNoteId(null)
        window.location.hash = `#/${activeTab}`
      }
      showToast('Moved to Trash', {
        actionLabel: 'Undo',
        onAction: () => {
          void restoreNote(note.id)
        },
      })
    },
    [openNoteId, activeTab, settings.haptics, showToast]
  )

  const handleDuplicate = useCallback(
    async (id: string) => {
      const copy = await duplicateNote(id)
      if (copy) {
        showToast('Note duplicated')
        handleOpenNote(copy.id)
      }
    },
    [showToast, handleOpenNote]
  )

  const handleOpenDailyNote = useCallback(
    async (dateKey: string) => {
      const label = formatShortDateLabel(dateKey)
      const targetTitle = `Daily · ${label}`
      const existing = notes.find(
        (n) => n.deletedAt === null && n.title.toLowerCase() === targetTitle.toLowerCase()
      )
      if (existing) {
        handleOpenNote(existing.id)
        return
      }
      const created = await createNote({
        title: targetTitle,
        body: `## Focus\n- [ ] \n\n## Notes\n`,
        tags: ['daily'],
      })
      handleOpenNote(created.id)
    },
    [notes, handleOpenNote]
  )

  const handleToggleNoteChecklist = useCallback(
    async (noteId: string, lineIndex: number) => {
      const target = await db.notes.get(noteId)
      if (!target) return
      const nextBody = toggleMarkdownCheckboxLine(target.body, lineIndex)
      if (nextBody !== target.body) {
        await updateNote(noteId, { body: nextBody })
      }
    },
    []
  )

  const openTaskCount = useMemo(() => {
    const standalone = tasks.filter((t) => !t.completed).length
    let inline = 0
    for (const n of notes) {
      if (n.deletedAt !== null || n.archived) continue
      inline += extractChecklistItems(n.body).filter((i) => !i.checked && i.text.trim()).length
    }
    return standalone + inline
  }, [tasks, notes])

  const activeNote = useMemo(
    () => (openNoteId ? notes.find((n) => n.id === openNoteId) ?? null : null),
    [openNoteId, notes]
  )

  if (!ready) {
    return (
      <div
        className="flex min-h-[100dvh] items-center justify-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div
          className="h-3 w-3 rounded-full animate-pulse"
          style={{ backgroundColor: 'var(--accent-coral)' }}
        />
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative mx-auto min-h-[100dvh] w-full max-w-[440px]"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        {/* Main Views */}
        <main>
          <AnimatePresence mode="wait" initial={false}>
            {activeTab === 'home' && (
              <motion.div
                key="view-home"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <HomeView
                  notes={notes}
                  folders={folders}
                  openTaskCount={openTaskCount}
                  settings={settings}
                  onOpenNote={handleOpenNote}
                  onCreateNote={(tpl) => void handleCreateNote(tpl ?? 'note')}
                  onToggleViewMode={() =>
                    void updateSettings({
                      viewMode: settings.viewMode === 'list' ? 'grid' : 'list',
                    })
                  }
                  onPinToggle={(n) => {
                    triggerHaptic(7, settings.haptics)
                    void updateNote(n.id, { pinned: !n.pinned })
                  }}
                  onArchiveToggle={(n) => {
                    void updateNote(n.id, { archived: !n.archived, pinned: false })
                    showToast(n.archived ? 'Restored from archive' : 'Archived note', {
                      actionLabel: 'Undo',
                      onAction: () => void updateNote(n.id, { archived: n.archived }),
                    })
                  }}
                  onDuplicate={(n) => void handleDuplicate(n.id)}
                  onDelete={(n) => void handleSoftDelete(n)}
                  onExportNote={(n) => {
                    const folderName = folders.find((f) => f.id === n.folderId)?.name ?? null
                    exportSingleNoteMarkdown(n, folderName)
                    showToast('Exported note as .md')
                  }}
                  onMoveNoteFolder={(noteId, folderId) => {
                    void updateNote(noteId, { folderId })
                    showToast('Folder updated')
                  }}
                  onOpenTasks={() => handleTabChange('tasks')}
                />
              </motion.div>
            )}

            {activeTab === 'folders' && (
              <motion.div
                key="view-folders"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <FoldersView
                  notes={notes}
                  folders={folders}
                  settings={settings}
                  onOpenNote={handleOpenNote}
                  onPinToggle={(n) => {
                    triggerHaptic(7, settings.haptics)
                    void updateNote(n.id, { pinned: !n.pinned })
                  }}
                  onCreateFolder={async (name, color) => {
                    await createFolder(name, color)
                    showToast(`Created “${name}”`)
                  }}
                  onUpdateFolder={async (id, changes) => {
                    await updateFolder(id, changes)
                    showToast('Folder updated')
                  }}
                  onDeleteFolder={async (id) => {
                    await deleteFolder(id)
                    showToast('Folder deleted')
                  }}
                  onCreateNoteInFolder={(folderId) => void handleCreateNote('note', folderId)}
                  onDeleteNote={(n) => void handleSoftDelete(n)}
                  onOpenTrash={() => {
                    setShowTrashInSettings(true)
                    setActiveTab('settings')
                  }}
                />
              </motion.div>
            )}

            {activeTab === 'tasks' && (
              <motion.div
                key="view-tasks"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <TasksCalendarView
                  notes={notes}
                  tasks={tasks}
                  settings={settings}
                  onAddTask={(title, dueDate) => void createTask(title, dueDate)}
                  onToggleTask={(id) => void toggleTask(id)}
                  onDeleteTask={(id) => {
                    void deleteTask(id)
                    showToast('Task removed')
                  }}
                  onToggleNoteChecklist={(noteId, idx) =>
                    void handleToggleNoteChecklist(noteId, idx)
                  }
                  onOpenNote={handleOpenNote}
                  onOpenDailyNote={(dk) => void handleOpenDailyNote(dk)}
                />
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key={`view-settings-${showTrashInSettings ? 'trash' : 'main'}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <SettingsView
                  notes={notes}
                  folders={folders}
                  tasks={tasks}
                  plugins={plugins}
                  pluginSettingSchemas={pluginRuntime.settingSchemas}
                  pluginErrors={pluginRuntime.errors}
                  settings={settings}
                  showTrashInitially={showTrashInSettings}
                  onBackFromTrash={() => setShowTrashInSettings(false)}
                  onUpdateSettings={(changes) => void updateSettings(changes)}
                  onRestoreNote={(id) => {
                    void restoreNote(id)
                    showToast('Note restored')
                  }}
                  onPermanentlyDeleteNote={(id) => {
                    void permanentlyDeleteNote(id)
                    showToast('Deleted permanently')
                  }}
                  onEmptyTrash={() => {
                    void emptyTrash()
                    showToast('Trash emptied')
                  }}
                  onToast={(t) => showToast(t)}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Floating Bottom Dock (hidden inside Editor & Search) */}
        {!activeNote && !searchOpen && (
          <FloatingDock
            activeTab={activeTab}
            onTabChange={handleTabChange}
            onQuickNewNote={() => void handleCreateNote('note')}
            onQuickNewChecklist={() => void handleCreateNote('checklist')}
            onOpenSearch={() => setSearchOpen(true)}
            showSearchBar={activeTab === 'home' && !scrolledDeep}
            haptics={settings.haptics}
          />
        )}

        {/* Full-Screen Note Editor */}
        <AnimatePresence>
          {activeNote && (
            <EditorView
              key={activeNote.id}
              note={activeNote}
              folders={folders}
              settings={settings}
              plugins={plugins}
              pluginExtensions={pluginRuntime.extensions}
              pluginToolbarButtons={pluginRuntime.toolbarButtons}
              onBack={(latest) => void handleEditorBack(latest)}
              onSaveNote={updateNote}
              onUpdateSettings={(changes) => void updateSettings(changes)}
              onDuplicate={(id) => void handleDuplicate(id)}
              onToast={(t) => showToast(t)}
            />
          )}
        </AnimatePresence>

        {/* Live Full-Text Search Overlay */}
        <SearchOverlay
          open={searchOpen}
          notes={notes}
          folders={folders}
          onClose={() => setSearchOpen(false)}
          onSelectNote={handleOpenNote}
        />

        {/* Undo / Feedback Toast Pill */}
        <Toast
          toast={toast}
          onDismiss={() => setToast(null)}
          aboveDock={!activeNote}
        />
      </div>
    </MotionConfig>
  )
}

export default App
