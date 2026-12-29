import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import type { Extension } from '@codemirror/state'
import {
  ChevronLeft,
  Clock,
  FileText,
  FolderClosed,
  Hash,
  Lock,
  Pin,
  Plus,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react'
import {
  FONT_META,
  type AppSettings,
  type Folder,
  type Note,
  type PluginRecord,
} from '../db/database'
import { BUILTIN_PLUGIN_IDS, TEMPLATE_EVENT_NAME } from '../plugins/builtIn'
import { pluginManager } from '../plugins/manager'
import type { RegisteredToolbarButton } from '../plugins/types'
import { getReadingStats } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { exportSingleNoteMarkdown } from '../lib/backup'
import {
  TarzCodeEditor,
  type EditorMode,
  type TarzCodeEditorHandle,
} from '../components/TarzCodeEditor'
import { FormattingStrip, type FormatAction } from '../components/FormattingStrip'
import { ReaderSettingsSheet } from '../components/ReaderSettingsSheet'
import { SpringSheet } from '../components/SpringSheet'

interface EditorViewProps {
  note: Note
  folders: Folder[]
  settings: AppSettings
  plugins: PluginRecord[]
  pluginExtensions: Extension[]
  pluginToolbarButtons: RegisteredToolbarButton[]
  onBack: (latestNote: { title: string; body: string }) => void
  onSaveNote: (id: string, changes: Partial<Note>) => Promise<void>
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onDuplicate: (id: string) => void
  onToast: (text: string) => void
  initialMode?: EditorMode
}

export function EditorView({
  note,
  folders,
  settings,
  plugins,
  pluginExtensions,
  pluginToolbarButtons,
  onBack,
  onSaveNote,
  onUpdateSettings,
  onDuplicate,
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
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [scrolled, setScrolled] = useState(false)

  const titleRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<TarzCodeEditorHandle>(null)
  const saveTimerRef = useRef<number | null>(null)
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
      showToast: onToast,
    })
  }, [note, onToast])

  // Listen for Quick Templates toolbar trigger
  useEffect(() => {
    const onOpenTemplates = () => setTemplatesOpen(true)
    window.addEventListener(TEMPLATE_EVENT_NAME, onOpenTemplates)
    return () => window.removeEventListener(TEMPLATE_EVENT_NAME, onOpenTemplates)
  }, [])

  // Sync when switching to another note ID
  useEffect(() => {
    setTitle(note.title)
    setBody(note.body)
    setMode(note.locked ? 'read' : initialMode)
    dirtyRef.current = false
    setSaveState('saved')
    pluginManager.emitEvent('note:open', note)
  }, [note.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-resize title textarea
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

  // Flush unsaved edits on visibilitychange / pagehide (Android app-switch safety)
  useEffect(() => {
    const onHide = () => {
      void flushSave()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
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

  const handleFormatAction = (action: FormatAction) => {
    editorRef.current?.applyFormat(action)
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
        showToast: onToast,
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

  const currentFolder = useMemo(
    () => folders.find((f) => f.id === note.folderId) ?? null,
    [folders, note.folderId]
  )
  const stats = useMemo(() => getReadingStats(body), [body])

  // Built-in plugin runtime states
  const writingStatsPlugin = plugins.find((p) => p.id === BUILTIN_PLUGIN_IDS.WRITING_STATS)
  const showWritingStatsPill = Boolean(writingStatsPlugin?.enabled)
  const dailyWordGoal = Math.max(50, Number(writingStatsPlugin?.settings?.dailyWordGoal ?? 500))
  const showCharsInPill = writingStatsPlugin?.settings?.showCharacters !== false
  const goalPct = Math.min(100, Math.round((stats.words / dailyWordGoal) * 100))

  const quickTemplatesPlugin = plugins.find((p) => p.id === BUILTIN_PLUGIN_IDS.QUICK_TEMPLATES)
  const customSnippet = String(
    quickTemplatesPlugin?.settings?.customSnippet ?? '## Key Takeaway\n- \n\n## Next Step\n- [ ] '
  )

  // CSS custom properties feeding CM6 live typography theme
  const editorCssVars = {
    '--editor-font-family': FONT_META[settings.fontFamily].cssVar,
    '--editor-font-size': `${settings.fontSize}px`,
    '--editor-line-height': String(settings.lineHeight),
    '--editor-font-weight': String(settings.fontWeight),
    '--editor-text-align': settings.textAlign,
    '--editor-ligatures': settings.ligatures ? 'common-ligatures' : 'none',
  } as React.CSSProperties

  const handleBack = async () => {
    triggerHaptic(5, settings.haptics)
    await flushSave()
    onBack(latestRef.current)
  }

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

          <div className="flex items-center gap-1">
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.button }}
              transition={SPRINGS.tap}
              aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
              onClick={() => {
                triggerHaptic(7, settings.haptics)
                void onSaveNote(note.id, { pinned: !note.pinned })
              }}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer"
              style={{
                color: note.pinned ? 'var(--accent-coral)' : 'var(--ink-secondary)',
                backgroundColor: note.pinned ? 'var(--accent-coral-soft)' : 'transparent',
              }}
            >
              <Pin
                className="h-[17px] w-[17px]"
                strokeWidth={1.9}
                fill={note.pinned ? 'currentColor' : 'none'}
              />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.button }}
              transition={SPRINGS.tap}
              aria-label={note.locked ? 'Unlock note for editing' : 'Lock note in read mode'}
              onClick={() => {
                triggerHaptic(7, settings.haptics)
                const nextLocked = !note.locked
                void onSaveNote(note.id, { locked: nextLocked })
                setMode(nextLocked ? 'read' : 'live')
              }}
              className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer"
              style={{
                color: note.locked ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                backgroundColor: note.locked ? 'var(--bg-recessed)' : 'transparent',
              }}
            >
              {note.locked ? (
                <Lock className="h-[16px] w-[16px]" strokeWidth={2} />
              ) : (
                <Unlock className="h-[16px] w-[16px]" strokeWidth={1.9} />
              )}
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              aria-label="Open reader and appearance settings"
              onClick={() => {
                triggerHaptic(6, settings.haptics)
                setAaOpen(true)
              }}
              className="ml-0.5 inline-flex h-[36px] items-center justify-center rounded-full px-3 text-[13.5px] font-bold tracking-[-0.02em] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                color: 'var(--ink-primary)',
              }}
            >
              Aa
            </motion.button>
          </div>
        </header>

        {/* Scrollable breathing canvas */}
        <motion.div
          animate={{ scale: aaOpen || folderPickerOpen || templatesOpen ? 0.97 : 1 }}
          transition={SPRINGS.sheet}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 10)}
          className="flex-1 overflow-y-auto no-scrollbar px-5 pt-3 pb-[148px]"
          style={{ transformOrigin: 'top center' }}
        >
          {/* Live / Source / Read sliding pill toggle + compact reading stats */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div
              className="relative inline-flex rounded-full p-1"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {(['live', 'source', 'read'] as const).map((m) => {
                const active = mode === m
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={m !== 'read' && note.locked}
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      setMode(m)
                    }}
                    className="relative h-[30px] rounded-full px-3 text-[12px] font-semibold cursor-pointer disabled:opacity-35"
                    style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
                  >
                    {active && (
                      <motion.span
                        layoutId="editor-mode-pill"
                        transition={SPRINGS.pill}
                        className="absolute inset-0 rounded-full"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-thumb)',
                        }}
                      />
                    )}
                    <span className="relative z-10 capitalize">{m}</span>
                  </button>
                )
              })}
            </div>

            {settings.showReadingStats && (
              <span
                className="text-[11px] font-medium tabular-nums"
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
              className="selectable-text w-full resize-none bg-transparent text-[24px] font-semibold leading-[1.24] tracking-[-0.025em] outline-none placeholder:text-[var(--ink-tertiary)] overflow-hidden"
              style={{
                color: 'var(--ink-primary)',
                fontFamily: FONT_META[settings.fontFamily].cssVar,
              }}
            />
          ) : (
            <h1
              className="selectable-text text-[24px] font-semibold leading-[1.24] tracking-[-0.025em]"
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

          {/* CodeMirror 6 Body Editor (Live Preview / Source / Read Lock) */}
          <TarzCodeEditor
            ref={editorRef}
            noteKey={note.id}
            value={body}
            mode={note.locked ? 'read' : mode}
            autoPair={settings.autoPairMarkdown}
            pluginExtensions={pluginExtensions}
            style={editorCssVars}
            onChange={handleBodyChange}
            onHistoryChange={(u, r) => {
              setCanUndo(u)
              setCanRedo(r)
            }}
            onCheckboxToggle={() => triggerHaptic(9, settings.haptics)}
          />
        </motion.div>

        {/* Writing Stats Plugin floating pill */}
        {showWritingStatsPill && !aaOpen && !folderPickerOpen && !templatesOpen && (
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

        {/* Keyboard-aware Formatting Strip (Live & Source modes) */}
        {mode !== 'read' && !note.locked && !aaOpen && !folderPickerOpen && !templatesOpen && (
          <FormattingStrip
            onAction={handleFormatAction}
            canUndo={canUndo}
            canRedo={canRedo}
            pluginButtons={pluginToolbarButtons}
            onPluginButtonPress={handlePluginButtonPress}
            haptics={settings.haptics}
          />
        )}
      </div>

      {/* Aa Reader Settings Sheet */}
      <ReaderSettingsSheet
        open={aaOpen}
        onClose={() => setAaOpen(false)}
        settings={settings}
        noteBody={body}
        onUpdateSettings={onUpdateSettings}
        onExportMarkdown={() => {
          exportSingleNoteMarkdown(
            { ...note, title, body },
            currentFolder?.name ?? null
          )
          onToast('Exported note as .md')
        }}
        onDuplicate={() => onDuplicate(note.id)}
        onOpenMoveFolder={() => setFolderPickerOpen(true)}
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
                  `\n## Meeting Notes\n**Date:** ${nowStamp()}\n**Topics:**\n- \n\n## Action Items\n- [ ] \n`,
                  'Meeting Notes'
                )
              }
              className="flex h-[52px] w-full items-center gap-3 px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
            >
              <FileText className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} />
              <div>
                <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Meeting Notes
                </div>
                <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                  Date, topics & action items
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
          <h3
            className="px-1 text-[16px] font-semibold"
            style={{ color: 'var(--ink-primary)' }}
          >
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
    </motion.div>
  )
}
