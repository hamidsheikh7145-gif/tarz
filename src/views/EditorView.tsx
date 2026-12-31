import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Extension } from '@codemirror/state'
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Clock,
  FileText,
  FolderClosed,
  Hash,
  ImagePlus,
  Layers,
  Link2,
  Lock,
  Pin,
  Plus,
  Sparkles,
  Star,
  Unlock,
  X,
  Video,
} from 'lucide-react'
import {
  FONT_META,
  getNoteSnapshots,
  saveNoteSnapshotIfNeeded,
  type AppSettings,
  type CommandRecord,
  type Folder,
  type HighlightColorId,
  type Note,
  type NoteSnapshot,
  type PluginRecord,
  type VaultItem,
} from '../db/database'
import { BUILTIN_PLUGIN_IDS, TEMPLATE_EVENT_NAME } from '../plugins/builtIn'
import { pluginManager } from '../plugins/manager'
import type { RegisteredToolbarButton } from '../plugins/types'
import { getReadingStats } from '../lib/dates'
import { compressAndSaveImage, fetchAndSaveImageUrl } from '../lib/media'
import { parseYouTubeUrl } from '../lib/youtube'
import { exportEpubBook } from '../lib/epub'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { exportSingleNoteMarkdown } from '../lib/backup'
import type { InlineImageClickPayload } from '../editor/livePreview'
import {
  TarzCodeEditor,
  type EditorMode,
  type TarzCodeEditorHandle,
  type WikiTriggerState,
} from '../components/TarzCodeEditor'
import { FormattingStrip, type FormatAction } from '../components/FormattingStrip'
import { ReaderSettingsSheet } from '../components/ReaderSettingsSheet'
import { SpringSheet } from '../components/SpringSheet'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { ImageLightbox, type LightboxTarget } from '../components/ImageLightbox'
import { IconButton, SegmentedControl } from '../components/ui'

interface EditorViewProps {
  note: Note
  allNotes: Note[]
  vaultItems: VaultItem[]
  folders: Folder[]
  settings: AppSettings
  plugins: PluginRecord[]
  pluginExtensions: Extension[]
  pluginToolbarButtons: RegisteredToolbarButton[]
  editorCommands: CommandRecord[]
  onRunCommand: (cmd: CommandRecord) => void
  onBack: (latestNote: { title: string; body: string }) => void
  onSaveNote: (id: string, changes: Partial<Note>) => Promise<void>
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onDuplicate: (id: string) => void
  onOpenNoteByTitle: (title: string) => void
  onOpenPlugins: () => void
  onToast: (
    text: string,
    options?: { actionLabel?: string; onAction?: () => void }
  ) => void
  initialMode?: EditorMode
}

export function EditorView({
  note,
  allNotes,
  vaultItems,
  folders,
  settings,
  plugins,
  pluginExtensions,
  pluginToolbarButtons,
  editorCommands,
  onRunCommand,
  onBack,
  onSaveNote,
  onUpdateSettings,
  onDuplicate,
  onOpenNoteByTitle,
  onOpenPlugins,
  onToast,
  initialMode = 'live',
}: EditorViewProps) {
  const [title, setTitle] = useState(note.title)
  const [body, setBody] = useState(note.body)
  const [mode, setMode] = useState<EditorMode>(note.locked ? 'read' : initialMode)
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [aaOpen, setAaOpen] = useState(false)
  const [folderPickerOpen, setFolderPickerOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [imageSheetOpen, setImageSheetOpen] = useState(false)
  const [imageUrlDraft, setImageUrlDraft] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const [youtubeSheetOpen, setVideoSheetOpen] = useState(false)
  const [youtubeUrlDraft, setVideoUrlDraft] = useState('')
  const [lightboxTarget, setLightboxTarget] = useState<LightboxTarget | null>(null)
  const [wikiTrigger, setWikiTrigger] = useState<WikiTriggerState | null>(null)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [scrolled, setScrolled] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const [findQuery, setFindQuery] = useState('')
  const [replaceQuery, setReplaceQuery] = useState('')
  const [findIdx, setFindIdx] = useState(0)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [snapshots, setSnapshots] = useState<NoteSnapshot[]>([])
  const [selectedSnapshot, setSelectedSnapshot] = useState<NoteSnapshot | null>(null)
  const [confirmRestoreSnap, setConfirmRestoreSnap] = useState<NoteSnapshot | null>(null)

  const titleRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<TarzCodeEditorHandle>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const saveTimerRef = useRef<number | null>(null)
  const scrollSaveTimerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const latestRef = useRef({ title: note.title, body: note.body })

  latestRef.current = { title, body }

  // Sync plugin bridge to active CM6 editor instance
  useEffect(() => {
    pluginManager.setBridge({
      getActiveNote: () => ({
        ...note,
        title: latestRef.current.title,
        body: latestRef.current.body,
      }),
      insertText: (text) => editorRef.current?.insertText(text),
      wrapSelection: (before, after) => editorRef.current?.wrapSelection(before, after),
      showToast: (msg) => onToast(msg),
    })
  }, [note, onToast])

  useEffect(() => {
    const onOpenTemplates = () => setTemplatesOpen(true)
    window.addEventListener(TEMPLATE_EVENT_NAME, onOpenTemplates)
    return () => window.removeEventListener(TEMPLATE_EVENT_NAME, onOpenTemplates)
  }, [])

  useEffect(() => {
    setTitle(note.title)
    setBody(note.body)
    setMode(note.locked ? 'read' : initialMode)
    setWikiTrigger(null)
    dirtyRef.current = false
    setSaveState('saved')
    pluginManager.emitEvent('note:open', note)
  }, [note.id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  const flushSave = useCallback(async () => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = null
    }
    if (!dirtyRef.current) return
    dirtyRef.current = false
    await onSaveNote(note.id, {
      title: latestRef.current.title,
      body: latestRef.current.body,
    })
    void saveNoteSnapshotIfNeeded(note.id, latestRef.current.title, latestRef.current.body)
    pluginManager.emitEvent('note:save', {
      ...note,
      title: latestRef.current.title,
      body: latestRef.current.body,
    })
    setSaveState('saved')
  }, [note, onSaveNote])

  const scheduleSave = useCallback(
    (nextTitle: string, nextBody: string) => {
      dirtyRef.current = true
      latestRef.current = { title: nextTitle, body: nextBody }
      setSaveState('saving')
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current)
      }
      saveTimerRef.current = window.setTimeout(() => {
        void flushSave()
      }, 300)
    },
    [flushSave]
  )

  useEffect(() => {
    const onHide = () => {
      void flushSave()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
      if (scrollSaveTimerRef.current !== null) {
        window.clearTimeout(scrollSaveTimerRef.current)
        scrollSaveTimerRef.current = null
      }
      void flushSave()
    }
  }, [flushSave])

  const handleBodyChange = useCallback(
    (next: string) => {
      setBody(next)
      scheduleSave(latestRef.current.title, next)
    },
    [scheduleSave]
  )

  const handleTitleChange = (next: string) => {
    const clean = next.replace(/\r?\n/g, ' ')
    setTitle(clean)
    scheduleSave(clean, latestRef.current.body)
  }

  const saveAndInsertImageBlob = useCallback(
    async (blob: Blob, alt = 'image') => {
      setImageBusy(true)
      try {
        const rec = await compressAndSaveImage(blob, { maxWidth: 1080, quality: 0.8 })
        editorRef.current?.insertText(`\n![${alt}](tarz-media://${rec.id})\n`)
        triggerHaptic(8, settings.haptics)
        onToast('Image compressed & saved locally')
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Could not save image')
      } finally {
        setImageBusy(false)
      }
    },
    [onToast, settings.haptics]
  )

  const handlePasteImageUrl = useCallback(
    (url: string) => {
      onToast('Image link pasted', {
        actionLabel: 'Embed',
        onAction: async () => {
          try {
            const rec = await fetchAndSaveImageUrl(url, { maxWidth: 1080, quality: 0.8 })
            editorRef.current?.insertText(`\n![image](tarz-media://${rec.id})\n`)
            onToast('Embedded compressed image')
          } catch {
            editorRef.current?.insertText(`\n![image](${url})\n`)
            onToast('Embedded external image link')
          }
        },
      })
    },
    [onToast]
  )

  const handleInsertImageUrlFromSheet = async () => {
    const clean = imageUrlDraft.trim()
    if (!/^https?:\/\//i.test(clean)) {
      onToast('Enter a valid https:// image URL')
      return
    }
    setImageBusy(true)
    try {
      const rec = await fetchAndSaveImageUrl(clean, { maxWidth: 1080, quality: 0.8 })
      editorRef.current?.insertText(`\n![image](tarz-media://${rec.id})\n`)
      onToast('Image compressed & embedded')
    } catch {
      editorRef.current?.insertText(`\n![image](${clean})\n`)
      onToast('Embedded image URL')
    } finally {
      setImageBusy(false)
      setImageUrlDraft('')
      setImageSheetOpen(false)
    }
  }

  const handleGalleryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImageSheetOpen(false)
    await saveAndInsertImageBlob(file, file.name.replace(/\.[^.]+$/, '') || 'image')
  }

  const handleImageClick = useCallback((payload: InlineImageClickPayload) => {
    setLightboxTarget({
      src: payload.src,
      alt: payload.alt,
      mediaId: payload.mediaId,
      onDelete: () => {
        editorRef.current?.deleteRange(payload.from, payload.to)
        onToast('Removed image from note')
      },
    })
  }, [onToast])

  const handleFormatAction = (action: FormatAction) => {
    if (action === 'image') {
      setImageSheetOpen(true)
      return
    }
    if (action === 'youtube') {
      setVideoSheetOpen(true)
      return
    }
    editorRef.current?.applyFormat(action)
  }

  const handleInsertYouTube = () => {
    const clean = youtubeUrlDraft.trim()
    const parsed = parseYouTubeUrl(clean)
    if (!parsed) {
      onToast('Enter a valid YouTube URL (watch, youtu.be, or shorts)')
      return
    }
    editorRef.current?.insertText(`\n${parsed.canonicalUrl}\n`)
    setVideoUrlDraft('')
    setVideoSheetOpen(false)
    triggerHaptic(7, settings.haptics)
    onToast('Embedded YouTube video card')
  }

  const handlePluginButtonPress = (btn: RegisteredToolbarButton) => {
    try {
      void btn.onPress({
        pluginId: btn.pluginId,
        registerCommand: () => () => {},
        registerToolbarButton: () => () => {},
        registerEditorExtension: () => () => {},
        onEvent: () => () => {},
        getActiveNote: () => ({ ...note, title: latestRef.current.title, body: latestRef.current.body }),
        insertText: (text) => editorRef.current?.insertText(text),
        wrapSelection: (b, a) => editorRef.current?.wrapSelection(b, a),
        showToast: (msg) => onToast(msg),
        defineSettings: () => {},
        getSetting: (key, fb) => {
          const rec = plugins.find((p) => p.id === btn.pluginId)
          return (rec?.settings?.[key] ?? fb) as never
        },
        setSetting: async () => {},
        addStyles: () => () => {},
      })
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Plugin action failed')
    }
  }

  const handleAddTag = () => {
    const cleaned = newTag.trim().replace(/^#+/, '').toLowerCase().replace(/\s+/g, '-')
    if (!cleaned) {
      setTagInputOpen(false)
      return
    }
    if (!note.tags.includes(cleaned)) {
      void onSaveNote(note.id, { tags: [...note.tags, cleaned] })
    }
    setNewTag('')
    setTagInputOpen(false)
  }

  const handleRemoveTag = (tag: string) => {
    void onSaveNote(note.id, { tags: note.tags.filter((t) => t !== tag) })
  }

  // [[Wiki-Link]] autocomplete candidates (Notes + Vault items)
  const wikiSuggestions = useMemo(() => {
    if (!wikiTrigger) return []
    const q = wikiTrigger.query.trim().toLowerCase()
    const items: { id: string; title: string; kind: 'note' | 'vault' }[] = []

    for (const n of allNotes) {
      if (n.deletedAt !== null || n.id === note.id) continue
      const t = n.title.trim()
      if (!t) continue
      if (!q || t.toLowerCase().includes(q)) {
        items.push({ id: n.id, title: t, kind: 'note' })
      }
    }
    for (const v of vaultItems) {
      const t = v.title.trim()
      if (!t) continue
      if (!q || t.toLowerCase().includes(q)) {
        items.push({ id: v.id, title: t, kind: 'vault' })
      }
    }
    return items.slice(0, 6)
  }, [wikiTrigger, allNotes, vaultItems, note.id])

  const currentFolder = useMemo(
    () => folders.find((f) => f.id === note.folderId) ?? null,
    [folders, note.folderId]
  )
  const stats = useMemo(() => getReadingStats(body), [body])

  const writingStatsPlugin = plugins.find((p) => p.id === BUILTIN_PLUGIN_IDS.WRITING_STATS)
  const showWritingStatsPill = Boolean(writingStatsPlugin?.enabled)
  const dailyWordGoal = Math.max(50, Number(writingStatsPlugin?.settings?.dailyWordGoal ?? 500))
  const showCharsInPill = writingStatsPlugin?.settings?.showCharacters !== false
  const goalPct = Math.min(100, Math.round((stats.words / dailyWordGoal) * 100))

  const quickTemplatesPlugin = plugins.find((p) => p.id === BUILTIN_PLUGIN_IDS.QUICK_TEMPLATES)
  const customSnippet = String(
    quickTemplatesPlugin?.settings?.customSnippet ?? '## Key Takeaway\n- \n\n## Next Step\n- [ ] '
  )

  const editorCssVars = {
    '--editor-font-family': FONT_META[settings.fontFamily].cssVar,
    '--editor-font-size': `${settings.fontSize}px`,
    '--editor-line-height': String(settings.lineHeight),
    '--editor-font-weight': String(settings.fontWeight),
    '--editor-text-align': settings.textAlign,
    '--editor-ligatures': settings.ligatures ? 'common-ligatures' : 'none',
  } as React.CSSProperties

  const handleBack = useCallback(async () => {
    triggerHaptic(5, settings.haptics)
    await flushSave()
    onBack(latestRef.current)
  }, [flushSave, onBack, settings.haptics])

  useEffect(() => {
    const onNativeEditorBack = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      void handleBack()
    }
    window.addEventListener('tarz:editor-back', onNativeEditorBack)
    return () => window.removeEventListener('tarz:editor-back', onNativeEditorBack)
  }, [handleBack])

  const insertTemplate = (text: string, label: string) => {
    editorRef.current?.insertText(text)
    setTemplatesOpen(false)
    triggerHaptic(7, settings.haptics)
    onToast(`Inserted ${label}`)
  }

  const nowStamp = () =>
    new Date().toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })

  const findMatches = useMemo(() => {
    if (!findOpen || !findQuery) return []
    const needle = findQuery.toLowerCase()
    const hay = body.toLowerCase()
    const list: { from: number; to: number }[] = []
    let idx = 0
    while ((idx = hay.indexOf(needle, idx)) !== -1) {
      list.push({ from: idx, to: idx + needle.length })
      idx += Math.max(1, needle.length)
      if (list.length >= 500) break
    }
    return list
  }, [findOpen, findQuery, body])

  const clampedFindIdx = findMatches.length > 0 ? Math.min(findIdx, findMatches.length - 1) : 0

  const jumpFind = (delta: 1 | -1) => {
    if (findMatches.length === 0) return
    const next = (clampedFindIdx + delta + findMatches.length) % findMatches.length
    setFindIdx(next)
    const m = findMatches[next]
    editorRef.current?.selectRange(m.from, m.to)
  }

  const handleReplaceCurrent = () => {
    if (findMatches.length === 0 || mode === 'read') return
    const m = findMatches[clampedFindIdx]
    editorRef.current?.replaceRange(m.from, m.to, replaceQuery)
  }

  const handleReplaceAll = () => {
    if (!findQuery || mode === 'read') return
    const count = editorRef.current?.replaceAllMatches(findQuery, replaceQuery) ?? 0
    if (count > 0) {
      triggerHaptic(7, settings.haptics)
      onToast(`Replaced ${count} match${count === 1 ? '' : 'es'}`)
      setFindIdx(0)
    } else {
      onToast('No matches to replace')
    }
  }

  const handleSelectHighlight = (color: HighlightColorId | 'clear') => {
    if (color !== 'clear') {
      onUpdateSettings({ lastHighlightColor: color })
    }
    editorRef.current?.applyHighlight(color)
  }

  const handleOpenHistory = async () => {
    const list = await getNoteSnapshots(note.id)
    setSnapshots(list)
    setSelectedSnapshot(list[0] ?? null)
    setHistoryOpen(true)
  }

  const handleExportEpub = async () => {
    try {
      await exportEpubBook({
        bookTitle: title.trim() || 'Untitled Note',
        notes: [{ ...note, title, body }],
        bookIndent: Boolean(note.bookIndent),
        dropCap: Boolean(note.dropCap),
      })
      triggerHaptic(8, settings.haptics)
      onToast('Exported EPUB book')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'EPUB export failed')
    }
  }

  const chapterGoalTarget = note.wordGoal && note.wordGoal > 0 ? note.wordGoal : 0
  const chapterGoalPct = chapterGoalTarget > 0 ? Math.min(100, Math.round((stats.words / chapterGoalTarget) * 100)) : 0

  return (
    <motion.div
      initial={{ opacity: 0, x: 18 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 18 }}
      transition={SPRINGS.sheet}
      className="fixed inset-0 z-30 flex flex-col items-center"
      style={{ backgroundColor: 'var(--bg-surface)' }}
    >
      <div className="relative flex h-[100dvh] w-full max-w-[440px] flex-col">
        {/* Minimal floating top bar */}
        <header
          className="relative z-20 flex h-[60px] shrink-0 items-center justify-between px-3.5 pt-[env(safe-area-inset-top)] transition-shadow"
          style={{
            backgroundColor: scrolled ? 'var(--bg-surface-translucent)' : 'var(--bg-surface)',
            borderBottom: scrolled ? '1px solid var(--border-hairline)' : '1px solid transparent',
          }}
        >
          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={handleBack}
              className="inline-flex h-[38px] items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13.5px] font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--ink-primary)',
              }}
            >
              <ChevronLeft className="h-[18px] w-[18px]" strokeWidth={2.2} />
              Back
            </motion.button>

            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium"
              style={{ color: 'var(--ink-tertiary)' }}
              aria-live="polite"
            >
              <motion.span
                className="h-[6px] w-[6px] rounded-full"
                animate={{
                  backgroundColor:
                    saveState === 'saving' ? 'var(--accent-coral)' : 'var(--success)',
                  scale: saveState === 'saving' ? [1, 1.35, 1] : 1,
                }}
                transition={{ duration: 0.4 }}
              />
              {saveState === 'saving' ? 'Saving' : 'Saved'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <IconButton
              ariaLabel={note.pinned ? 'Unpin note' : 'Pin note'}
              variant={note.pinned ? 'coral' : 'ghost'}
              onClick={() => {
                triggerHaptic(7, settings.haptics)
                void onSaveNote(note.id, { pinned: !note.pinned })
              }}
            >
              <Pin
                className="h-[17px] w-[17px]"
                strokeWidth={1.9}
                fill={note.pinned ? 'currentColor' : 'none'}
              />
            </IconButton>

            <IconButton
              ariaLabel={note.locked ? 'Unlock note for editing' : 'Lock note in read mode'}
              variant={note.locked ? 'recessed' : 'ghost'}
              onClick={() => {
                triggerHaptic(7, settings.haptics)
                const nextLocked = !note.locked
                void onSaveNote(note.id, { locked: nextLocked })
                setMode(nextLocked ? 'read' : 'live')
              }}
            >
              {note.locked ? (
                <Lock className="h-[16px] w-[16px]" strokeWidth={2} />
              ) : (
                <Unlock className="h-[16px] w-[16px]" strokeWidth={1.9} />
              )}
            </IconButton>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              transition={SPRINGS.tap}
              aria-label="Open reader and appearance settings"
              onClick={() => {
                triggerHaptic(6, settings.haptics)
                setAaOpen(true)
              }}
              className="ml-1 inline-flex h-[40px] shrink-0 items-center justify-center rounded-full px-3 text-[13.5px] font-bold tracking-[-0.02em] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--ink-primary)',
              }}
            >
              Aa
            </motion.button>
          </div>
        </header>

        {/* Optional Chapter Word Goal Hairline Bar */}
        {chapterGoalTarget > 0 && (
          <div className="shrink-0 w-full px-4 pb-1" style={{ backgroundColor: 'var(--bg-surface)' }}>
            <div className="flex items-center gap-2">
              <div
                className="h-[3px] flex-1 overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-recessed)' }}
              >
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${chapterGoalPct}%`,
                    backgroundColor: chapterGoalPct >= 100 ? 'var(--success)' : 'var(--accent-coral)',
                  }}
                />
              </div>
              <span
                className="shrink-0 text-[10.5px] font-semibold tabular-nums"
                style={{ color: chapterGoalPct >= 100 ? 'var(--success)' : 'var(--ink-tertiary)' }}
              >
                {stats.words}/{chapterGoalTarget}
              </span>
            </div>
          </div>
        )}

        {/* Compact In-Note Find & Replace Bar */}
        <AnimatePresence initial={false}>
          {findOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="shrink-0 overflow-hidden border-b"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-hairline)',
              }}
            >
              <div className="flex flex-col gap-1.5 px-3.5 py-2">
                <div className="flex items-center gap-1.5">
                  <input
                    autoFocus
                    type="text"
                    value={findQuery}
                    onChange={(e) => {
                      setFindQuery(e.target.value)
                      setFindIdx(0)
                    }}
                    placeholder="Find in note..."
                    className="h-[34px] min-w-0 flex-1 rounded-[10px] px-2.5 text-[13px] outline-none"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  />
                  <span
                    className="shrink-0 text-[11px] font-semibold tabular-nums px-1"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    {findMatches.length > 0 ? `${clampedFindIdx + 1}/${findMatches.length}` : '0/0'}
                  </span>
                  <button
                    type="button"
                    aria-label="Previous match"
                    onClick={() => jumpFind(-1)}
                    className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next match"
                    onClick={() => jumpFind(1)}
                    className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Close find bar"
                    onClick={() => setFindOpen(false)}
                    className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {mode !== 'read' && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={replaceQuery}
                      onChange={(e) => setReplaceQuery(e.target.value)}
                      placeholder="Replace with..."
                      className="h-[34px] min-w-0 flex-1 rounded-[10px] px-2.5 text-[13px] outline-none"
                      style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                    />
                    <button
                      type="button"
                      disabled={findMatches.length === 0}
                      onClick={handleReplaceCurrent}
                      className="h-[32px] shrink-0 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                      style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      disabled={findMatches.length === 0}
                      onClick={handleReplaceAll}
                      className="h-[32px] shrink-0 rounded-full px-2.5 text-[11.5px] font-semibold cursor-pointer disabled:opacity-40"
                      style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                    >
                      All
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable breathing canvas */}
        <motion.div
          animate={{ scale: aaOpen || folderPickerOpen || templatesOpen || imageSheetOpen || youtubeSheetOpen ? 0.97 : 1 }}
          transition={SPRINGS.sheet}
          ref={(el) => {
            if (el && el.dataset.restoredFor !== note.id) {
              el.dataset.restoredFor = note.id
              if (typeof note.lastScrollTop === 'number' && note.lastScrollTop > 0) {
                requestAnimationFrame(() => {
                  el.scrollTop = note.lastScrollTop ?? 0
                })
              } else {
                el.scrollTop = 0
              }
            }
          }}
          onScroll={(e) => {
            const st = e.currentTarget.scrollTop
            setScrolled(st > 10)
            if (mode === 'read' && document.activeElement instanceof HTMLElement) {
              document.activeElement.blur()
            }
            if (scrollSaveTimerRef.current !== null) {
              window.clearTimeout(scrollSaveTimerRef.current)
            }
            scrollSaveTimerRef.current = window.setTimeout(() => {
              void onSaveNote(note.id, { lastScrollTop: Math.round(st) })
            }, 600)
          }}
          className="flex-1 overflow-y-auto no-scrollbar px-5 pt-3 pb-[156px]"
          style={{ transformOrigin: 'top center' }}
        >
          {/* Live / Source / Read unified SegmentedControl */}
          <div className="mb-4 flex items-center justify-between gap-2">
            <SegmentedControl
              groupId="editor-mode-segment"
              ariaLabel="Editor mode"
              size="sm"
              fullWidth={false}
              options={[
                { id: 'live', label: 'Live', disabled: note.locked },
                { id: 'source', label: 'Source', disabled: note.locked },
                { id: 'read', label: 'Read' },
              ]}
              value={mode}
              haptics={settings.haptics}
              onChange={(m) => setMode(m)}
            />

            {settings.showReadingStats && (
              <span
                className="shrink-0 text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--ink-tertiary)' }}
              >
                {stats.words}w · ~{stats.readMinutes}m
              </span>
            )}
          </div>

          {/* Auto-expanding Title */}
          {mode !== 'read' && !note.locked ? (
            <textarea
              ref={titleRef}
              rows={1}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder="Title"
              className="selectable-text w-full resize-none bg-transparent text-[22px] font-semibold leading-[1.24] tracking-[-0.025em] outline-none placeholder:text-[var(--ink-tertiary)] overflow-hidden"
              style={{
                color: 'var(--ink-primary)',
                fontFamily: FONT_META[settings.fontFamily].cssVar,
              }}
            />
          ) : (
            <h1
              className="selectable-text text-[22px] font-semibold leading-[1.24] tracking-[-0.025em]"
              style={{
                color: title.trim() ? 'var(--ink-primary)' : 'var(--ink-tertiary)',
                fontFamily: FONT_META[settings.fontFamily].cssVar,
              }}
            >
              {title.trim() || 'Untitled note'}
            </h1>
          )}

          {/* Inline folder & #tags chip row */}
          <div className="mt-2.5 mb-5 flex flex-wrap items-center gap-1.5">
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={() => setFolderPickerOpen(true)}
              className="inline-flex h-[28px] items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--ink-secondary)',
              }}
            >
              {currentFolder ? (
                <span
                  className="h-[6px] w-[6px] rounded-full"
                  style={{ backgroundColor: currentFolder.color }}
                />
              ) : (
                <FolderClosed className="h-3 w-3 opacity-70" />
              )}
              {currentFolder ? currentFolder.name : 'Folder'}
            </motion.button>

            {note.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex h-[28px] items-center gap-1 rounded-full pl-2.5 pr-1.5 text-[11.5px] font-medium"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--ink-secondary)',
                }}
              >
                <Hash className="h-2.5 w-2.5 opacity-60" />
                {tag}
                {!note.locked && (
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() => handleRemoveTag(tag)}
                    className="flex h-4 w-4 items-center justify-center rounded-full cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--ink-tertiary)' }}
                  >
                    <X className="h-2.5 w-2.5" strokeWidth={2.5} />
                  </button>
                )}
              </span>
            ))}

            {!note.locked &&
              (tagInputOpen ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    handleAddTag()
                  }}
                  className="inline-flex items-center"
                >
                  <input
                    autoFocus
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onBlur={handleAddTag}
                    placeholder="tag-name"
                    className="h-[28px] w-[96px] rounded-full px-2.5 text-[12px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-recessed)',
                      color: 'var(--ink-primary)',
                      border: '1px solid var(--border-strong)',
                    }}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setTagInputOpen(true)}
                  className="inline-flex h-[28px] items-center gap-0.5 rounded-full px-2.5 text-[11.5px] font-medium cursor-pointer"
                  style={{
                    backgroundColor: 'transparent',
                    color: 'var(--ink-tertiary)',
                    border: '1px dashed var(--border-strong)',
                  }}
                >
                  <Plus className="h-3 w-3" />
                  tag
                </button>
              ))}
          </div>

          {/* CodeMirror 6 Body Editor */}
          <TarzCodeEditor
            ref={editorRef}
            noteKey={note.id}
            value={body}
            mode={note.locked ? 'read' : mode}
            autoPair={settings.autoPairMarkdown}
            initialCursorPos={note.lastCursorPos}
            onCursorChange={(pos) => void onSaveNote(note.id, { lastCursorPos: pos })}
            manuscriptMode={Boolean(note.manuscriptMode)}
            bookIndent={Boolean(note.bookIndent)}
            dropCap={Boolean(note.dropCap)}
            readingWidth={note.readingWidth ?? 'book'}
            pluginExtensions={pluginExtensions}
            style={editorCssVars}
            onChange={handleBodyChange}
            onHistoryChange={(u, r) => {
              setCanUndo(u)
              setCanRedo(r)
            }}
            onCheckboxToggle={() => triggerHaptic(9, settings.haptics)}
            onImageClick={handleImageClick}
            onWikiLinkClick={onOpenNoteByTitle}
            onPasteImage={(blob) => void saveAndInsertImageBlob(blob)}
            onPasteImageUrl={handlePasteImageUrl}
            onWikiTrigger={setWikiTrigger}
          />
        </motion.div>

        {/* Floating [[Wiki-Link]] Autocomplete Popup */}
        <AnimatePresence>
          {wikiTrigger && wikiSuggestions.length > 0 && mode !== 'read' && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={SPRINGS.toast}
              className="fixed left-0 right-0 z-40 flex justify-center px-4"
              style={{
                bottom: showWritingStatsPill
                  ? 'calc(104px + env(safe-area-inset-bottom))'
                  : 'calc(66px + env(safe-area-inset-bottom))',
              }}
            >
              <div
                className="tarz-dock w-full max-w-[390px] overflow-hidden rounded-[20px] divide-y divide-[var(--border-hairline)]"
                style={{ border: '1px solid var(--border-hairline)' }}
              >
                {wikiSuggestions.map((s) => (
                  <button
                    key={`${s.kind}_${s.id}`}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      editorRef.current?.replaceRange(
                        wikiTrigger.from,
                        wikiTrigger.to,
                        `[[${s.title}]]`
                      )
                      setWikiTrigger(null)
                      triggerHaptic(5, settings.haptics)
                    }}
                    className="flex h-[42px] w-full items-center justify-between gap-2 px-3.5 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {s.kind === 'vault' ? (
                        <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-coral)' }} />
                      ) : (
                        <FileText className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                      )}
                      <span
                        className="text-[13px] font-medium truncate"
                        style={{ color: 'var(--ink-primary)' }}
                      >
                        {s.title}
                      </span>
                    </span>
                    <span
                      className="text-[10.5px] font-semibold uppercase tracking-[0.04em] shrink-0"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      {s.kind}
                    </span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Writing Stats Plugin floating pill */}
        {showWritingStatsPill && !aaOpen && !folderPickerOpen && !templatesOpen && !imageSheetOpen && (
          <div
            className="pointer-events-none fixed left-0 right-0 z-20 flex justify-center px-4"
            style={{
              bottom:
                mode !== 'read' && !note.locked
                  ? 'calc(66px + env(safe-area-inset-bottom))'
                  : 'calc(18px + env(safe-area-inset-bottom))',
            }}
          >
            <div
              className="tarz-dock inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-[11px] font-semibold tabular-nums"
              style={{ border: '1px solid var(--border-hairline)', color: 'var(--ink-primary)' }}
            >
              <span>{stats.words} words</span>
              {showCharsInPill && (
                <span style={{ color: 'var(--ink-tertiary)' }}>{stats.characters} chars</span>
              )}
              <span style={{ color: 'var(--ink-secondary)' }}>~{stats.readMinutes}m</span>
              <div className="flex items-center gap-1.5">
                <div
                  className="h-[4px] w-[38px] overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-recessed)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${goalPct}%`,
                      backgroundColor: goalPct >= 100 ? 'var(--success)' : 'var(--accent-coral)',
                    }}
                  />
                </div>
                <span style={{ color: goalPct >= 100 ? 'var(--success)' : 'var(--ink-secondary)' }}>
                  {goalPct}%
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Keyboard-aware Formatting Strip */}
        {mode !== 'read' &&
          !note.locked &&
          !aaOpen &&
          !folderPickerOpen &&
          !templatesOpen &&
          !imageSheetOpen &&
          !youtubeSheetOpen &&
          !historyOpen && (
            <FormattingStrip
              onAction={handleFormatAction}
              lastHighlightColor={settings.lastHighlightColor ?? 'amber'}
              onSelectHighlight={handleSelectHighlight}
              canUndo={canUndo}
              canRedo={canRedo}
              pluginButtons={pluginToolbarButtons}
              onPluginButtonPress={handlePluginButtonPress}
              commandButtons={editorCommands}
              onCommandPress={onRunCommand}
              haptics={settings.haptics}
            />
          )}
      </div>

      {/* Hidden gallery image picker */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleGalleryFile}
      />

      {/* Insert YouTube Video Spring Sheet */}
      <SpringSheet
        open={youtubeSheetOpen}
        onClose={() => setVideoSheetOpen(false)}
        ariaLabel="Embed YouTube video"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleInsertYouTube()
          }}
          className="flex flex-col gap-3 pb-2"
        >
          <div className="flex items-center gap-2 px-1">
            <Video className="h-4 w-4" style={{ color: 'var(--accent-coral)' }} />
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Embed YouTube Video
            </h3>
          </div>
          <p className="px-1 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
            Paste any watch, youtu.be, or shorts URL. Loads as a lightweight tap-to-play card.
          </p>
          <input
            autoFocus
            type="url"
            value={youtubeUrlDraft}
            onChange={(e) => setVideoUrlDraft(e.target.value)}
            placeholder="https://youtu.be/... or youtube.com/watch?v=..."
            className="h-[46px] w-full rounded-[14px] px-3.5 text-[14.5px] outline-none"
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
            disabled={!youtubeUrlDraft.trim()}
            className="h-[46px] w-full rounded-full text-[14.5px] font-semibold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            Insert Video Card
          </motion.button>
        </form>
      </SpringSheet>

      {/* Insert Image Spring Sheet */}
      <SpringSheet
        open={imageSheetOpen}
        onClose={() => setImageSheetOpen(false)}
        ariaLabel="Insert image"
      >
        <div className="flex flex-col gap-3 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Insert Image
          </h3>

          <button
            type="button"
            disabled={imageBusy}
            onClick={() => imageInputRef.current?.click()}
            className="tarz-card flex h-[54px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
          >
            <span
              className="flex h-9 w-9 items-center justify-center rounded-[12px]"
              style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
            >
              <ImagePlus className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </span>
            <div>
              <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                Upload from Gallery
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                Auto-compressed to WebP offline
              </div>
            </div>
          </button>

          <div className="tarz-card flex flex-col gap-2 p-3.5">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              <Link2 className="h-3.5 w-3.5" />
              From Image URL
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={imageUrlDraft}
                onChange={(e) => setImageUrlDraft(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                className="h-[40px] flex-1 rounded-[12px] px-3 text-[13.5px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--ink-primary)',
                }}
              />
              <button
                type="button"
                disabled={imageBusy || !imageUrlDraft.trim()}
                onClick={() => void handleInsertImageUrlFromSheet()}
                className="h-[40px] rounded-full px-4 text-[13px] font-semibold cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
              >
                {imageBusy ? '...' : 'Add'}
              </button>
            </div>
          </div>
        </div>
      </SpringSheet>

      {/* Aa Reader Settings Sheet */}
      <ReaderSettingsSheet
        open={aaOpen}
        onClose={() => setAaOpen(false)}
        settings={settings}
        noteBody={body}
        note={note}
        onUpdateNote={(changes) => void onSaveNote(note.id, changes)}
        onUpdateSettings={onUpdateSettings}
        onExportMarkdown={() => {
          exportSingleNoteMarkdown({ ...note, title, body }, currentFolder?.name ?? null)
          onToast('Exported note as .md')
        }}
        onExportEpub={() => void handleExportEpub()}
        onOpenFindReplace={() => setFindOpen(true)}
        onOpenHistory={() => void handleOpenHistory()}
        onDuplicate={() => onDuplicate(note.id)}
        onOpenMoveFolder={() => setFolderPickerOpen(true)}
        onJumpToLine={(line) => editorRef.current?.scrollToLine(line)}
        onOpenPlugins={onOpenPlugins}
      />

      {/* Quick Templates Sheet */}
      <SpringSheet
        open={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        ariaLabel="Quick templates"
      >
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Quick Templates
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => insertTemplate(nowStamp(), 'date & time')}
              className="flex h-[52px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
            >
              <Clock className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-coral)' }} />
              <div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Date & Time Stamp
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  {nowStamp()}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertTemplate(
                  `\n## Focus\n- [ ] \n\n## Log\n- \n\n## Reflection\n`,
                  'Daily Note layout'
                )
              }
              className="flex h-[52px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
            >
              <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Daily Note Layout
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  Focus checklist, log & reflection
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                insertTemplate(
                  `\n## Review\n**Title:** \n**Rating:** /10\n**Status:** \n\n### Thoughts\n\n### Favorite Moment / Quote\n> \n`,
                  'Movie/Manga Review'
                )
              }
              className="flex h-[52px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
            >
              <Star className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-coral)' }} />
              <div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Movie / Manga Review
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  Rating, status, thoughts & favorite quote
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => insertTemplate(`\n${customSnippet}`, 'custom snippet')}
              className="flex h-[52px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
            >
              <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--accent-coral)' }} />
              <div className="min-w-0">
                <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Custom Snippet
                </div>
                <div className="text-[11px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                  Editable in Settings → Plugins
                </div>
              </div>
            </button>
          </div>
        </div>
      </SpringSheet>

      {/* Folder Picker Sheet */}
      <SpringSheet
        open={folderPickerOpen}
        onClose={() => setFolderPickerOpen(false)}
        ariaLabel="Choose folder"
      >
        <div className="flex flex-col gap-2 pb-2">
          <h3 className="px-1 text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            Assign folder
          </h3>
          <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                void onSaveNote(note.id, { folderId: null })
                setFolderPickerOpen(false)
              }}
              className="flex h-[48px] w-full items-center justify-between px-4 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-primary)' }}
            >
              <span>No folder</span>
              {note.folderId === null && (
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
              )}
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  void onSaveNote(note.id, { folderId: folder.id })
                  setFolderPickerOpen(false)
                }}
                className="flex h-[48px] w-full items-center justify-between px-4 text-[14px] font-medium cursor-pointer"
                style={{ color: 'var(--ink-primary)' }}
              >
                <span className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: folder.color }} />
                  {folder.name}
                </span>
                {note.folderId === folder.id && (
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: 'var(--accent-coral)' }} />
                )}
              </button>
            ))}
          </div>
        </div>
      </SpringSheet>

      {/* Tap-to-zoom Image Lightbox */}
      <ImageLightbox target={lightboxTarget} onClose={() => setLightboxTarget(null)} />

      {/* Version History Spring Sheet */}
      <SpringSheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        ariaLabel="Version history"
      >
        <div className="flex flex-col gap-3 pb-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[16px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Version History
            </h3>
            <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
              Last {snapshots.length}/8
            </span>
          </div>

          {snapshots.length === 0 ? (
            <div className="tarz-card px-4 py-8 text-center">
              <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                No snapshots yet. Tarz saves automatic checkpoints quietly as you edit.
              </p>
            </div>
          ) : (
            <>
              <div className="tarz-card max-h-[180px] overflow-y-auto no-scrollbar divide-y divide-[var(--border-hairline)]">
                {snapshots.map((snap) => {
                  const active = selectedSnapshot?.id === snap.id
                  const label = new Date(snap.createdAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                  const words = snap.body.trim() ? snap.body.trim().split(/\s+/).length : 0
                  return (
                    <button
                      key={snap.id}
                      type="button"
                      onClick={() => setSelectedSnapshot(snap)}
                      className="flex h-[48px] w-full items-center justify-between gap-2 px-4 text-left cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--bg-recessed)' : 'transparent',
                      }}
                    >
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                        {label}
                      </span>
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
                        {words}w
                      </span>
                    </button>
                  )
                })}
              </div>

              {selectedSnapshot && (
                <div className="flex flex-col gap-2">
                  <div
                    className="tarz-card max-h-[150px] overflow-y-auto p-3.5 text-[12.5px] leading-relaxed whitespace-pre-wrap"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <div className="mb-1 text-[13.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {selectedSnapshot.title.trim() || 'Untitled note'}
                    </div>
                    {selectedSnapshot.body.slice(0, 600) || '(Empty body)'}
                  </div>
                  <motion.button
                    type="button"
                    whileTap={{ scale: TAP_SCALE.button }}
                    transition={SPRINGS.tap}
                    onClick={() => setConfirmRestoreSnap(selectedSnapshot)}
                    className="h-[46px] w-full rounded-full text-[14.5px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                  >
                    Restore This Version
                  </motion.button>
                </div>
              )}
            </>
          )}
        </div>
      </SpringSheet>

      <ConfirmSheet
        open={confirmRestoreSnap !== null}
        title="Restore this snapshot?"
        description="Your current note title and body will be replaced with the selected snapshot."
        confirmLabel="Restore"
        onConfirm={() => {
          if (confirmRestoreSnap) {
            setTitle(confirmRestoreSnap.title)
            setBody(confirmRestoreSnap.body)
            void onSaveNote(note.id, {
              title: confirmRestoreSnap.title,
              body: confirmRestoreSnap.body,
            })
            setConfirmRestoreSnap(null)
            setHistoryOpen(false)
            triggerHaptic(8, settings.haptics)
            onToast('Snapshot restored')
          }
        }}
        onCancel={() => setConfirmRestoreSnap(null)}
      />
    </motion.div>
  )
}

export default EditorView
