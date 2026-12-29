import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  DEFAULT_SETTINGS,
  THEME_META,
  createFolder,
  createNote,
  createShelf,
  createTask,
  db,
  deleteFolder,
  deleteShelf,
  deleteTask,
  deleteVaultItem,
  duplicateNote,
  emptyTrash,
  ensureDatabaseSeeded,
  ensureDefaultShelvesSeeded,
  permanentlyDeleteNote,
  restoreNote,
  softDeleteNote,
  toggleTask,
  updateFolder,
  updateNote,
  updateSettings,
  updateShelf,
  updateVaultItem,
  upsertVaultItem,
  type AppSettings,
  type Note,
  type VaultItem,
} from './db/database'
import { exportSingleNoteMarkdown } from './lib/backup'
import { extractChecklistItems, toggleMarkdownCheckboxLine } from './lib/markdown'
import { revokeAllMediaUrls } from './lib/media'
import { SPRINGS } from './lib/motion'
import { triggerHaptic } from './lib/haptics'
import { ensureBuiltInPluginsSeeded, pluginManager } from './plugins/manager'
import { FloatingDock, type DockTab } from './components/FloatingDock'
import { SearchOverlay } from './components/SearchOverlay'
import { Toast, type ToastMessage } from './components/Toast'
import { HomeView } from './views/HomeView'
import { FoldersView } from './views/FoldersView'

// Lazy-load heavy modules so initial cold boot on Android is fast & small
const EditorView = lazy(() => import('./views/EditorView'))
const VaultView = lazy(() => import('./views/VaultView'))
const SettingsView = lazy(() => import('./views/SettingsView'))

function ViewFallback() {
  return (
    <div className="flex min-h-[40dvh] items-center justify-center">
      <div
        className="h-2.5 w-2.5 rounded-full animate-pulse"
        style={{ backgroundColor: 'var(--accent-coral)' }}
      />
    </div>
  )
}

export function App() {
  const [ready, setReady] = useState(false)
  const [activeTab, setActiveTab] = useState<DockTab>('home')
  const [vaultInitialSubTab, setVaultInitialSubTab] = useState<'collections' | 'todos'>('collections')
  const [openVaultItemId, setOpenVaultItemId] = useState<string | null>(null)
  const [openNoteId, setOpenNoteId] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [showTrashInSettings, setShowTrashInSettings] = useState(false)
  const [showPluginsInSettings, setShowPluginsInSettings] = useState(false)
  const [scrolledDeep, setScrolledDeep] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  // Seed IndexedDB, built-in plugins, and default Vault shelves safely
  useEffect(() => {
    void ensureDatabaseSeeded()
      .then(() => ensureBuiltInPluginsSeeded())
      .then(() => ensureDefaultShelvesSeeded())
      .then(async () => {
        // Handle Android Chrome PWA share_target quick draft creation
        const params = new URLSearchParams(window.location.search)
        const sTitle = params.get('share_title')?.trim() || ''
        const sText = params.get('share_text')?.trim() || ''
        const sUrl = params.get('share_url')?.trim() || ''
        if (sTitle || sText || sUrl) {
          const bodyParts = [sText, sUrl].filter(Boolean).join('\n\n')
          const draft = await createNote({
            title: sTitle || 'Shared Draft',
            body: bodyParts,
            tags: ['shared'],
          })
          // Strip share query params cleanly without reloading
          params.delete('share_title')
          params.delete('share_text')
          params.delete('share_url')
          const qs = params.toString()
          const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}#/note/${draft.id}`
          window.history.replaceState({}, '', nextUrl)
          setOpenNoteId(draft.id)
        }
        setReady(true)
      })
  }, [])

  // Revoke any cached blob objectURLs when the app unmounts
  useEffect(() => {
    return () => revokeAllMediaUrls()
  }, [])

  // Reactive IndexedDB queries
  const notes = useLiveQuery(() => db.notes.toArray(), [], []) ?? []
  const folders = useLiveQuery(() => db.folders.orderBy('order').toArray(), [], []) ?? []
  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []) ?? []
  const shelves = useLiveQuery(() => db.shelves.orderBy('order').toArray(), [], []) ?? []
  const vaultItems = useLiveQuery(() => db.vaultItems.toArray(), [], []) ?? []
  const rawPlugins = useLiveQuery(() => db.plugins.toArray(), [], []) ?? []
  const plugins = useMemo(
    () => [...rawPlugins].sort((a, b) => a.createdAt - b.createdAt),
    [rawPlugins]
  )
  const settingsRecord = useLiveQuery(() => db.settings.get('preferences'), [], undefined)
  const settings: AppSettings = settingsRecord ?? DEFAULT_SETTINGS

  const [pluginRuntime, setPluginRuntime] = useState(() => pluginManager.getSnapshot())
  useEffect(() => {
    setPluginRuntime(pluginManager.reload(plugins, Boolean(settings.safeMode)))
  }, [plugins, settings.safeMode])

  // Sync theme & global UI scale to <html>
  useEffect(() => {
    const themeId = settings.theme
    document.documentElement.setAttribute('data-theme', themeId)
    document.documentElement.setAttribute('data-ui-scale', settings.uiScale ?? 'default')
    const metaEl = document.getElementById('theme-color-meta')
    if (metaEl) {
      metaEl.setAttribute('content', THEME_META[themeId].themeColor)
    }
  }, [settings.theme, settings.uiScale])

  useEffect(() => {
    const onScroll = () => {
      setScrolledDeep(window.scrollY > 180)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const syncFromHash = () => {
      const h = window.location.hash.replace(/^#\/?/, '')
      if (h.startsWith('note/')) {
        setOpenNoteId(h.slice(5))
      } else {
        setOpenNoteId(null)
        if (h === 'folders' || h === 'vault' || h === 'settings' || h === 'home') {
          setActiveTab(h)
        } else if (h === 'tasks') {
          setVaultInitialSubTab('todos')
          setActiveTab('vault')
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
      toastTimerRef.current = window.setTimeout(
        () => setToast(null),
        options?.actionLabel ? 4600 : 2800
      )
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
    setShowPluginsInSettings(false)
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
      pluginManager.emitEvent('note:create', created)
      handleOpenNote(created.id)
    },
    [handleOpenNote]
  )

  const handleEditorBack = useCallback(
    async (latest: { title: string; body: string }) => {
      const closingId = openNoteId
      setOpenNoteId(null)
      window.location.hash = `#/${activeTab}`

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

  const handleOpenNoteByTitle = useCallback(
    (rawTitle: string) => {
      const needle = rawTitle.trim().toLowerCase()
      if (!needle) return
      const matchedNote = notes.find(
        (n) => n.deletedAt === null && n.title.trim().toLowerCase() === needle
      )
      if (matchedNote) {
        handleOpenNote(matchedNote.id)
        return
      }
      const matchedVault = vaultItems.find(
        (v) => v.title.trim().toLowerCase() === needle
      )
      if (matchedVault) {
        setOpenNoteId(null)
        setVaultInitialSubTab('collections')
        setOpenVaultItemId(matchedVault.id)
        setActiveTab('vault')
        window.location.hash = '#/vault'
        return
      }
      showToast(`No entry “${rawTitle}”`, {
        actionLabel: 'Create',
        onAction: async () => {
          const created = await createNote({ title: rawTitle.trim(), body: '' })
          handleOpenNote(created.id)
        },
      })
    },
    [notes, vaultItems, handleOpenNote, showToast]
  )

  const handleOpenLinkedNoteFromVault = useCallback(
    async (title: string, linkedNoteId: string | null, itemId: string) => {
      if (linkedNoteId) {
        const existing = await db.notes.get(linkedNoteId)
        if (existing && existing.deletedAt === null) {
          handleOpenNote(existing.id)
          return
        }
      }
      const byTitle = notes.find(
        (n) => n.deletedAt === null && n.title.trim().toLowerCase() === title.trim().toLowerCase()
      )
      if (byTitle) {
        await updateVaultItem(itemId, { linkedNoteId: byTitle.id })
        handleOpenNote(byTitle.id)
        return
      }
      const created = await createNote({
        title,
        body: `Linked from Vault: [[${title}]]\n\n## Review & Thoughts\n`,
        tags: ['vault'],
      })
      await updateVaultItem(itemId, { linkedNoteId: created.id })
      handleOpenNote(created.id)
    },
    [notes, handleOpenNote]
  )

  const handleIncrementVaultProgress = useCallback(
    async (item: VaultItem) => {
      const next = item.progressTotal
        ? Math.min(item.progressTotal, item.progressCurrent + 1)
        : item.progressCurrent + 1
      const autoComplete =
        item.progressTotal !== null &&
        item.progressTotal > 0 &&
        next >= item.progressTotal
      await updateVaultItem(item.id, {
        progressCurrent: next,
        ...(autoComplete ? { status: 'completed' } : {}),
      })
      triggerHaptic(7, settings.haptics)
      if (autoComplete) {
        showToast(`Completed “${item.title}”`)
      }
    },
    [settings.haptics, showToast]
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
                  onOpenTasks={() => {
                    setVaultInitialSubTab('todos')
                    handleTabChange('vault')
                  }}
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

            {activeTab === 'vault' && (
              <motion.div
                key={`view-vault-${vaultInitialSubTab}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <Suspense fallback={<ViewFallback />}>
                  <VaultView
                    notes={notes}
                    tasks={tasks}
                    shelves={shelves}
                    vaultItems={vaultItems}
                    settings={settings}
                    initialSubTab={vaultInitialSubTab}
                    openVaultItemId={openVaultItemId}
                    onClearOpenVaultItem={() => setOpenVaultItemId(null)}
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
                    onCreateShelf={async (name) => {
                      await createShelf(name)
                      showToast(`Created shelf “${name}”`)
                    }}
                    onUpdateShelf={async (id, name) => {
                      await updateShelf(id, { name })
                      showToast('Shelf renamed')
                    }}
                    onDeleteShelf={async (id) => {
                      await deleteShelf(id)
                      showToast('Shelf deleted')
                    }}
                    onSaveVaultItem={async (item) => {
                      await upsertVaultItem(item)
                      showToast(`Saved “${item.title}”`)
                    }}
                    onIncrementProgress={handleIncrementVaultProgress}
                    onDeleteVaultItem={async (id) => {
                      await deleteVaultItem(id)
                      showToast('Removed from Vault')
                    }}
                    onOpenLinkedNote={handleOpenLinkedNoteFromVault}
                    onToast={(t) => showToast(t)}
                  />
                </Suspense>
              </motion.div>
            )}

            {activeTab === 'settings' && (
              <motion.div
                key={`view-settings-${showTrashInSettings ? 'trash' : showPluginsInSettings ? 'plugins' : 'main'}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SPRINGS.fade}
              >
                <Suspense fallback={<ViewFallback />}>
                  <SettingsView
                    notes={notes}
                    folders={folders}
                    tasks={tasks}
                    plugins={plugins}
                    pluginSettingSchemas={pluginRuntime.settingSchemas}
                    pluginErrors={pluginRuntime.errors}
                    settings={settings}
                    showTrashInitially={showTrashInSettings}
                    showPluginsInitially={showPluginsInSettings}
                    onBackFromTrash={() => setShowTrashInSettings(false)}
                    onBackFromPlugins={() => setShowPluginsInSettings(false)}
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
                </Suspense>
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

        {/* Code-Split Full-Screen Note Editor */}
        <AnimatePresence>
          {activeNote && (
            <Suspense fallback={<ViewFallback />}>
              <EditorView
                key={activeNote.id}
                note={activeNote}
                allNotes={notes}
                vaultItems={vaultItems}
                folders={folders}
                settings={settings}
                plugins={plugins}
                pluginExtensions={pluginRuntime.extensions}
                pluginToolbarButtons={pluginRuntime.toolbarButtons}
                onBack={(latest) => void handleEditorBack(latest)}
                onSaveNote={updateNote}
                onUpdateSettings={(changes) => void updateSettings(changes)}
                onDuplicate={(id) => void handleDuplicate(id)}
                onOpenNoteByTitle={handleOpenNoteByTitle}
                onOpenPlugins={() => {
                  setOpenNoteId(null)
                  setShowPluginsInSettings(true)
                  setActiveTab('settings')
                  window.location.hash = '#/settings'
                }}
                onToast={(t, opts) => showToast(t, opts)}
              />
            </Suspense>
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
