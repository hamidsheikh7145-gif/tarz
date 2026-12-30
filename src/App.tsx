import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useLiveQuery } from 'dexie-react-hooks'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { StatusBar, Style } from '@capacitor/status-bar'
import {
  DEFAULT_SETTINGS,
  THEME_META,
  bulkPermanentlyDeleteNotes,
  bulkRestoreNotes,
  bulkSoftDeleteNotes,
  bulkUpdateNotes,
  computeLocalDataHash,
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
  type CommandRecord,
  type Note,
  type VaultItem,
} from './db/database'
import { ensureDefaultCommandsSeeded } from './commands/starters'
import { runCommandScript, type CommandHostBridge } from './commands/runtime'
import {
  exportSelectedNotesZip,
  exportSingleNoteMarkdown,
} from './lib/backup'
import { getGDriveSession, uploadBackupToDrive } from './lib/gdrive'
import { extractChecklistItems, toggleMarkdownCheckboxLine } from './lib/markdown'
import { revokeAllMediaUrls } from './lib/media'
import { SPRINGS } from './lib/motion'
import { triggerHaptic } from './lib/haptics'
import { ensureBuiltInPluginsSeeded, pluginManager } from './plugins/manager'
import { FloatingDock, type DockTab } from './components/FloatingDock'
import { SearchOverlay } from './components/SearchOverlay'
import { Toast, type ToastMessage } from './components/Toast'
import {
  PromptFormSheet,
  type ActivePromptRequest,
  type PromptField,
} from './components/PromptFormSheet'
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
  const [showCommandsInSettings, setShowCommandsInSettings] = useState(false)
  const [multiSelectActive, setMultiSelectActive] = useState(false)
  const [scrolledDeep, setScrolledDeep] = useState(false)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [promptRequest, setPromptRequest] = useState<ActivePromptRequest | null>(null)

  const toastTimerRef = useRef<number | null>(null)
  const newEmptyNoteIdsRef = useRef<Set<string>>(new Set())
  const autoBackupBusyRef = useRef(false)

  // Seed IndexedDB, built-in plugins, default Vault shelves, and starter commands safely
  useEffect(() => {
    void ensureDatabaseSeeded()
      .then(() => ensureBuiltInPluginsSeeded())
      .then(() => ensureDefaultShelvesSeeded())
      .then(() => ensureDefaultCommandsSeeded())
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
  const rawCommands = useLiveQuery(() => db.commands.toArray(), [], []) ?? []
  const commands = useMemo(
    () => [...rawCommands].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt),
    [rawCommands]
  )
  const rawPlugins = useLiveQuery(() => db.plugins.toArray(), [], []) ?? []
  const plugins = useMemo(
    () => [...rawPlugins].sort((a, b) => a.createdAt - b.createdAt),
    [rawPlugins]
  )
  const settingsRecord = useLiveQuery(() => db.settings.get('preferences'), [], undefined)
  const settings: AppSettings = settingsRecord ?? DEFAULT_SETTINGS

  const settingsRef = useRef(settings)
  settingsRef.current = settings

  const [pluginRuntime, setPluginRuntime] = useState(() => pluginManager.getSnapshot())
  useEffect(() => {
    setPluginRuntime(pluginManager.reload(plugins, Boolean(settings.safeMode)))
  }, [plugins, settings.safeMode])

  // Sync theme & global UI scale to <html> and native Android StatusBar
  useEffect(() => {
    const themeId = settings.theme
    document.documentElement.setAttribute('data-theme', themeId)
    document.documentElement.setAttribute('data-ui-scale', settings.uiScale ?? 'default')
    const metaEl = document.getElementById('theme-color-meta')
    if (metaEl) {
      metaEl.setAttribute('content', THEME_META[themeId].themeColor)
    }
    if (Capacitor.isNativePlatform()) {
      const bgColor = THEME_META[themeId].themeColor
      // Capacitor StatusBar: Style.Dark = light icons (for dark bg), Style.Light = dark icons (for light bg)
      const iconStyle = themeId === 'soft-dark' ? Style.Dark : Style.Light
      void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {})
      void StatusBar.setBackgroundColor({ color: bgColor }).catch(() => {})
      void StatusBar.setStyle({ style: iconStyle }).catch(() => {})
    }
  }, [settings.theme, settings.uiScale])

  useEffect(() => {
    const onScroll = () => {
      setScrolledDeep(window.scrollY > 180)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Android Back gesture / hash sync
  const overlayStateRef = useRef({
    searchOpen: false,
    promptOpen: false,
    settingsSub: false,
    openNoteId: null as string | null,
    activeTab: 'home' as DockTab,
  })
  overlayStateRef.current = {
    searchOpen,
    promptOpen: promptRequest !== null,
    settingsSub: showTrashInSettings || showPluginsInSettings || showCommandsInSettings,
    openNoteId,
    activeTab,
  }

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

  useEffect(() => {
    const onPopState = () => {
      if (overlayStateRef.current.promptOpen) {
        setPromptRequest((prev) => {
          prev?.resolve(null)
          return null
        })
        return
      }
      if (overlayStateRef.current.searchOpen) {
        setSearchOpen(false)
        return
      }
      if (overlayStateRef.current.settingsSub) {
        setShowTrashInSettings(false)
        setShowPluginsInSettings(false)
        setShowCommandsInSettings(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  // Native Capacitor Android hardware/gesture Back button integration
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null
    handlePromise = CapApp.addListener('backButton', () => {
      // 1. Give topmost open SpringSheet / Lightbox / Settings subview first chance
      const sheetEvent = new CustomEvent('tarz:back', { cancelable: true })
      window.dispatchEvent(sheetEvent)
      if (sheetEvent.defaultPrevented) return

      // 2. Close Prompt overlay
      if (overlayStateRef.current.promptOpen) {
        setPromptRequest((prev) => {
          prev?.resolve(null)
          return null
        })
        return
      }

      // 3. Close Search overlay
      if (overlayStateRef.current.searchOpen) {
        setSearchOpen(false)
        return
      }

      // 4. Exit Editor cleanly (flushing unsaved edits & discarding empty drafts)
      if (overlayStateRef.current.openNoteId) {
        const edEvent = new CustomEvent('tarz:editor-back', { cancelable: true })
        window.dispatchEvent(edEvent)
        if (!edEvent.defaultPrevented) {
          setOpenNoteId(null)
          window.location.hash = `#/${overlayStateRef.current.activeTab}`
        }
        return
      }

      // 5. Return from secondary tabs to Home root screen
      if (overlayStateRef.current.activeTab !== 'home') {
        setActiveTab('home')
        setShowTrashInSettings(false)
        setShowPluginsInSettings(false)
        setShowCommandsInSettings(false)
        setMultiSelectActive(false)
        window.location.hash = '#/home'
        return
      }

      // 6. Only minimize/exit when on Home root with nothing open
      void CapApp.minimizeApp()
    })

    return () => {
      void handlePromise?.then((h) => h.remove())
    }
  }, [])

  // Quiet Smart Auto-Backup to Google Drive when enabled & token is valid
  useEffect(() => {
    if (!ready || !settings.gdriveAutoBackup) return
    const timer = window.setTimeout(() => {
      void (async () => {
        if (autoBackupBusyRef.current) return
        const session = getGDriveSession()
        if (!session.token) return
        try {
          const hash = await computeLocalDataHash()
          if (hash === settingsRef.current.gdriveLastDataHash) return
          autoBackupBusyRef.current = true
          await uploadBackupToDrive({
            keepLatest5: settingsRef.current.gdriveKeepLatest5 !== false,
          })
        } catch {
          // Silent on auto-backup; user sees status in Settings -> Google Drive
        } finally {
          autoBackupBusyRef.current = false
        }
      })()
    }, 6000)
    return () => window.clearTimeout(timer)
  }, [ready, settings.gdriveAutoBackup, notes.length, vaultItems.length, tasks.length, commands.length, plugins.length])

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

  const promptFields = useCallback((title: string, fields: PromptField[]) => {
    return new Promise<Record<string, string> | null>((resolve) => {
      window.history.pushState({ tarzOverlay: 'prompt' }, '')
      setPromptRequest({ title, fields, resolve })
    })
  }, [])

  const commandBridge = useMemo<CommandHostBridge>(
    () => ({
      getActiveNote: () => pluginManager.getActiveNote(),
      insertText: (text: string) => pluginManager.insertTextToActiveEditor(text),
      toast: (msg: string) => showToast(msg),
      promptFields,
      getProxyUrl: () => settingsRef.current.proxyUrl || '',
    }),
    [promptFields, showToast]
  )

  const handleRunCommand = useCallback(
    async (cmd: CommandRecord) => {
      triggerHaptic(7, settingsRef.current.haptics)
      const res = await runCommandScript(cmd, commandBridge)
      if (!res.ok && res.error) {
        showToast(`${cmd.name}: ${res.error}`)
      }
    },
    [commandBridge, showToast]
  )

  const handleOpenNote = useCallback((id: string) => {
    setOpenNoteId(id)
    window.location.hash = `#/note/${id}`
  }, [])

  const handleTabChange = useCallback((tab: DockTab) => {
    setActiveTab(tab)
    setShowTrashInSettings(false)
    setShowPluginsInSettings(false)
    setShowCommandsInSettings(false)
    setMultiSelectActive(false)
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
      if (template === 'note') {
        newEmptyNoteIdsRef.current.add(created.id)
      }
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

      if (closingId && !latest.title.trim() && !latest.body.trim()) {
        if (newEmptyNoteIdsRef.current.has(closingId)) {
          newEmptyNoteIdsRef.current.delete(closingId)
          await permanentlyDeleteNote(closingId)
          showToast('Discarded empty draft')
          return
        }
        if (settings.autoArchiveEmpty) {
          await updateNote(closingId, { archived: true })
          showToast('Empty draft moved to Archive')
        }
      } else if (closingId) {
        newEmptyNoteIdsRef.current.delete(closingId)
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

  const handleBulkPin = useCallback(
    async (ids: string[]) => {
      const selected = notes.filter((n) => ids.includes(n.id))
      const shouldPin = selected.some((n) => !n.pinned)
      await bulkUpdateNotes(ids, { pinned: shouldPin })
      triggerHaptic(8, settings.haptics)
      showToast(shouldPin ? `Pinned ${ids.length} notes` : `Unpinned ${ids.length} notes`)
    },
    [notes, settings.haptics, showToast]
  )

  const handleBulkMove = useCallback(
    async (ids: string[], folderId: string | null) => {
      await bulkUpdateNotes(ids, { folderId })
      triggerHaptic(8, settings.haptics)
      showToast(`Moved ${ids.length} notes`)
    },
    [settings.haptics, showToast]
  )

  const handleBulkExport = useCallback(
    async (ids: string[]) => {
      try {
        const noteCount = await exportSelectedNotesZip(ids)
        triggerHaptic(8, settings.haptics)
        showToast(`Exported ${noteCount} notes (.zip)`)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Export failed')
      }
    },
    [settings.haptics, showToast]
  )

  const handleBulkDelete = useCallback(
    async (ids: string[]) => {
      await bulkSoftDeleteNotes(ids)
      triggerHaptic(10, settings.haptics)
      showToast(`Moved ${ids.length} notes to Trash`, {
        actionLabel: 'Undo',
        onAction: () => void bulkRestoreNotes(ids),
      })
    },
    [settings.haptics, showToast]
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

  const handleStepVaultProgress = useCallback(
    async (item: VaultItem, delta: number) => {
      const rawNext = Math.max(0, item.progressCurrent + delta)
      const next =
        item.progressTotal !== null && item.progressTotal > 0
          ? Math.min(item.progressTotal, rawNext)
          : rawNext
      const autoComplete =
        delta > 0 &&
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

  const editorCommands = useMemo(
    () => commands.filter((c) => c.enabled && (c.placement === 'editor' || c.placement === 'both')),
    [commands]
  )
  const vaultCommands = useMemo(
    () => commands.filter((c) => c.enabled && (c.placement === 'vault' || c.placement === 'both')),
    [commands]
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
                  onChangeSort={(sort) => void updateSettings({ homeSort: sort })}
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
                  onBulkPin={(ids) => void handleBulkPin(ids)}
                  onBulkMove={(ids, folderId) => void handleBulkMove(ids, folderId)}
                  onBulkExport={(ids) => void handleBulkExport(ids)}
                  onBulkDelete={(ids) => void handleBulkDelete(ids)}
                  onSelectModeChange={setMultiSelectActive}
                  onOpenTasks={() => {
                    setVaultInitialSubTab('todos')
                    handleTabChange('vault')
                  }}
                  onToast={(m) => showToast(m)}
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
                    showToast('Folder deleted — notes moved to Uncategorized')
                  }}
                  onCreateNoteInFolder={(folderId) => void handleCreateNote('note', folderId)}
                  onDeleteNote={(n) => void handleSoftDelete(n)}
                  onBulkPin={(ids) => void handleBulkPin(ids)}
                  onBulkMove={(ids, folderId) => void handleBulkMove(ids, folderId)}
                  onBulkExport={(ids) => void handleBulkExport(ids)}
                  onBulkDelete={(ids) => void handleBulkDelete(ids)}
                  onSelectModeChange={setMultiSelectActive}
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
                    vaultCommands={vaultCommands}
                    settings={settings}
                    initialSubTab={vaultInitialSubTab}
                    openVaultItemId={openVaultItemId}
                    onClearOpenVaultItem={() => setOpenVaultItemId(null)}
                    onSelectModeChange={setMultiSelectActive}
                    onRunCommand={(cmd) => void handleRunCommand(cmd)}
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
                    onCreateShelf={async (name, icon) => {
                      await createShelf(name, icon)
                      showToast(`Created shelf “${name}”`)
                    }}
                    onUpdateShelf={async (id, name, icon) => {
                      await updateShelf(id, { name, icon })
                      showToast('Shelf updated')
                    }}
                    onDeleteShelf={async (id) => {
                      await deleteShelf(id)
                      showToast('Shelf deleted')
                    }}
                    onSaveVaultItem={async (item) => {
                      await upsertVaultItem(item)
                      showToast(`Saved “${item.title}”`)
                    }}
                    onStepProgress={handleStepVaultProgress}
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
                key={`view-settings-${showTrashInSettings ? 'trash' : showPluginsInSettings ? 'plugins' : showCommandsInSettings ? 'commands' : 'main'}`}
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
                    commands={commands}
                    commandBridge={commandBridge}
                    pluginSettingSchemas={pluginRuntime.settingSchemas}
                    pluginErrors={pluginRuntime.errors}
                    settings={settings}
                    showTrashInitially={showTrashInSettings}
                    showPluginsInitially={showPluginsInSettings}
                    showCommandsInitially={showCommandsInSettings}
                    onBackFromTrash={() => {
                      setShowTrashInSettings(false)
                      setMultiSelectActive(false)
                    }}
                    onBackFromPlugins={() => setShowPluginsInSettings(false)}
                    onBackFromCommands={() => setShowCommandsInSettings(false)}
                    onUpdateSettings={(changes) => void updateSettings(changes)}
                    onRestoreNote={(id) => {
                      void restoreNote(id)
                      showToast('Note restored')
                    }}
                    onBulkRestoreNotes={(ids) => {
                      void bulkRestoreNotes(ids)
                      showToast(`Restored ${ids.length} notes`)
                    }}
                    onPermanentlyDeleteNote={(id) => {
                      void permanentlyDeleteNote(id)
                      showToast('Deleted permanently')
                    }}
                    onBulkPermanentlyDeleteNotes={(ids) => {
                      void bulkPermanentlyDeleteNotes(ids)
                      showToast(`Deleted ${ids.length} permanently`)
                    }}
                    onEmptyTrash={() => {
                      void emptyTrash()
                      showToast('Trash emptied')
                    }}
                    onSelectModeChange={setMultiSelectActive}
                    onToast={(t) => showToast(t)}
                  />
                </Suspense>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Floating Bottom Dock (hidden inside Editor, Search, and Multi-Select mode) */}
        {!activeNote && !searchOpen && !multiSelectActive && (
          <FloatingDock
            activeTab={activeTab}
            onTabChange={handleTabChange}
            onQuickNewNote={() => void handleCreateNote('note')}
            onQuickNewChecklist={() => void handleCreateNote('checklist')}
            onOpenSearch={() => {
              window.history.pushState({ tarzOverlay: 'search' }, '')
              setSearchOpen(true)
            }}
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
                editorCommands={editorCommands}
                onRunCommand={(cmd) => void handleRunCommand(cmd)}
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

        {/* In-App Command Prompt / Form Sheet */}
        <PromptFormSheet
          request={promptRequest}
          onClose={() => setPromptRequest(null)}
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
