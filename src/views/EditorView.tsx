import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ChevronLeft,
  FolderClosed,
  Hash,
  Lock,
  Pin,
  Plus,
  Unlock,
  X,
} from 'lucide-react'
import {
  FONT_META,
  type AppSettings,
  type Folder,
  type Note,
} from '../db/database'
import { getReadingStats } from '../lib/dates'
import { toggleMarkdownCheckboxLine } from '../lib/markdown'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { exportSingleNoteMarkdown } from '../lib/backup'
import { MarkdownRenderer } from '../components/MarkdownRenderer'
import { FormattingStrip, type FormatAction } from '../components/FormattingStrip'
import { ReaderSettingsSheet } from '../components/ReaderSettingsSheet'
import { SpringSheet } from '../components/SpringSheet'

interface EditorViewProps {
  note: Note
  folders: Folder[]
  settings: AppSettings
  onBack: (latestNote: { title: string; body: string }) => void
  onSaveNote: (id: string, changes: Partial<Note>) => Promise<void>
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onDuplicate: (id: string) => void
  onToast: (text: string) => void
  initialMode?: 'edit' | 'preview'
}

const PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  '*': '*',
  '`': '`',
  '=': '=',
}

export function EditorView({
  note,
  folders,
  settings,
  onBack,
  onSaveNote,
  onUpdateSettings,
  onDuplicate,
  onToast,
  initialMode = 'edit',
}: EditorViewProps) {
  const [title, setTitle] = useState(note.title)
  const [body, setBody] = useState(note.body)
  const [mode, setMode] = useState<'edit' | 'preview'>(note.locked ? 'preview' : initialMode)
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [aaOpen, setAaOpen] = useState(false)
  const [folderPickerOpen, setFolderPickerOpen] = useState(false)
  const [tagInputOpen, setTagInputOpen] = useState(false)
  const [newTag, setNewTag] = useState('')
  const [scrolled, setScrolled] = useState(false)

  // Simple Undo/Redo history for body edits
  const [history, setHistory] = useState<string[]>([note.body])
  const [historyIdx, setHistoryIdx] = useState(0)

  const titleRef = useRef<HTMLTextAreaElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const saveTimerRef = useRef<number | null>(null)
  const dirtyRef = useRef(false)
  const latestRef = useRef({ title: note.title, body: note.body })

  latestRef.current = { title, body }

  // Sync when switching to another note ID
  useEffect(() => {
    setTitle(note.title)
    setBody(note.body)
    setHistory([note.body])
    setHistoryIdx(0)
    setMode(note.locked ? 'preview' : initialMode)
    dirtyRef.current = false
    setSaveState('saved')
  }, [note.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-resize title textarea
  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  // Auto-resize body textarea for seamless scroll
  useEffect(() => {
    if (mode !== 'edit') return
    const el = bodyRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.max(320, el.scrollHeight)}px`
  }, [body, mode, settings.fontSize, settings.lineHeight, settings.fontFamily])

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
    setSaveState('saved')
  }, [note.id, onSaveNote])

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

  const pushHistory = (nextBody: string) => {
    setHistory((prev) => {
      const sliced = prev.slice(0, historyIdx + 1)
      if (sliced[sliced.length - 1] === nextBody) return sliced
      const updated = [...sliced, nextBody].slice(-40)
      setHistoryIdx(updated.length - 1)
      return updated
    })
  }

  const handleBodyChange = (next: string) => {
    setBody(next)
    pushHistory(next)
    scheduleSave(title, next)
  }

  const handleTitleChange = (next: string) => {
    const clean = next.replace(/\r?\n/g, ' ')
    setTitle(clean)
    scheduleSave(clean, body)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget
    const start = el.selectionStart
    const end = el.selectionEnd

    // Auto-continue bullet & checklist on Enter
    if (e.key === 'Enter' && start === end) {
      const lineStart = body.lastIndexOf('\n', start - 1) + 1
      const currentLine = body.slice(lineStart, start)
      const taskMatch = currentLine.match(/^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/)
      const bulletMatch = currentLine.match(/^(\s*[-*]\s+)(.*)$/)

      if (taskMatch) {
        e.preventDefault()
        if (!taskMatch[2].trim()) {
          // Empty checklist line exits list
          const next = body.slice(0, lineStart) + body.slice(start)
          handleBodyChange(next)
          requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart))
        } else {
          const insert = '\n- [ ] '
          const next = body.slice(0, start) + insert + body.slice(end)
          handleBodyChange(next)
          requestAnimationFrame(() => el.setSelectionRange(start + insert.length, start + insert.length))
        }
        return
      }

      if (bulletMatch) {
        e.preventDefault()
        if (!bulletMatch[2].trim()) {
          const next = body.slice(0, lineStart) + body.slice(start)
          handleBodyChange(next)
          requestAnimationFrame(() => el.setSelectionRange(lineStart, lineStart))
        } else {
          const insert = `\n${bulletMatch[1]}`
          const next = body.slice(0, start) + insert + body.slice(end)
          handleBodyChange(next)
          requestAnimationFrame(() => el.setSelectionRange(start + insert.length, start + insert.length))
        }
        return
      }
    }

    // Obsidian-style auto-pairing
    if (settings.autoPairMarkdown && PAIRS[e.key] && !e.metaKey && !e.ctrlKey) {
      const closeChar = PAIRS[e.key]
      if (start !== end) {
        // Wrap selection
        e.preventDefault()
        const selected = body.slice(start, end)
        const next = body.slice(0, start) + e.key + selected + closeChar + body.slice(end)
        handleBodyChange(next)
        requestAnimationFrame(() => el.setSelectionRange(start + 1, end + 1))
      } else if (e.key !== '=') {
        e.preventDefault()
        const next = body.slice(0, start) + e.key + closeChar + body.slice(end)
        handleBodyChange(next)
        requestAnimationFrame(() => el.setSelectionRange(start + 1, start + 1))
      }
    }
  }

  const applyFormat = (action: FormatAction) => {
    if (action === 'undo') {
      if (historyIdx > 0) {
        const nextIdx = historyIdx - 1
        setHistoryIdx(nextIdx)
        setBody(history[nextIdx])
        scheduleSave(title, history[nextIdx])
      }
      return
    }
    if (action === 'redo') {
      if (historyIdx < history.length - 1) {
        const nextIdx = historyIdx + 1
        setHistoryIdx(nextIdx)
        setBody(history[nextIdx])
        scheduleSave(title, history[nextIdx])
      }
      return
    }

    const el = bodyRef.current
    const start = el?.selectionStart ?? body.length
    const end = el?.selectionEnd ?? body.length
    const selected = body.slice(start, end)

    const wrap = (prefix: string, suffix = prefix) => {
      const content = selected || ''
      const next = body.slice(0, start) + prefix + content + suffix + body.slice(end)
      handleBodyChange(next)
      requestAnimationFrame(() => {
        el?.focus()
        const cursor = start + prefix.length + content.length
        el?.setSelectionRange(
          selected ? start + prefix.length : cursor,
          selected ? cursor : cursor
        )
      })
    }

    const prefixLine = (prefix: string) => {
      const lineStart = body.lastIndexOf('\n', Math.max(0, start - 1)) + 1
      const next = body.slice(0, lineStart) + prefix + body.slice(lineStart)
      handleBodyChange(next)
      requestAnimationFrame(() => {
        el?.focus()
        const cursor = start + prefix.length
        el?.setSelectionRange(cursor, cursor)
      })
    }

    switch (action) {
      case 'heading':
        prefixLine('## ')
        break
      case 'bold':
        wrap('**')
        break
      case 'italic':
        wrap('*')
        break
      case 'highlight':
        wrap('==')
        break
      case 'code':
        wrap('`')
        break
      case 'task':
        prefixLine('- [ ] ')
        break
      case 'bullet':
        prefixLine('- ')
        break
    }
  }

  const handleToggleCheckboxInPreview = (lineIndex: number) => {
    const updated = toggleMarkdownCheckboxLine(body, lineIndex)
    if (updated !== body) {
      handleBodyChange(updated)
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

  const editorFontStyle: React.CSSProperties = {
    fontFamily: FONT_META[settings.fontFamily].cssVar,
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineHeight,
    fontWeight: settings.fontWeight,
    textAlign: settings.textAlign,
    fontVariantLigatures: settings.ligatures ? 'common-ligatures' : 'none',
    color: 'var(--ink-primary)',
  }

  const handleBack = async () => {
    triggerHaptic(5, settings.haptics)
    await flushSave()
    onBack(latestRef.current)
  }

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

            {/* Saved status micro dot */}
            <span
              className="inline-flex items-center gap-1.5 text-[11px] font-medium"
              style={{ color: 'var(--ink-tertiary)' }}
              aria-live="polite"
            >
              <motion.span
                className="h-[6px] w-[6px] rounded-full"
                animate={{
                  backgroundColor: saveState === 'saving' ? 'var(--accent-coral)' : 'var(--success)',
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
              <Pin className="h-[17px] w-[17px]" strokeWidth={1.9} fill={note.pinned ? 'currentColor' : 'none'} />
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
                if (nextLocked) setMode('preview')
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
          animate={{ scale: aaOpen || folderPickerOpen ? 0.97 : 1 }}
          transition={SPRINGS.sheet}
          onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 10)}
          className="flex-1 overflow-y-auto no-scrollbar px-5 pt-3 pb-[110px]"
          style={{ transformOrigin: 'top center' }}
        >
          {/* Edit / Preview sliding pill toggle + optional reading stats */}
          <div className="flex items-center justify-between gap-2 mb-4">
            <div
              className="relative inline-flex rounded-full p-1"
              style={{
                backgroundColor: 'var(--bg-recessed)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {(['edit', 'preview'] as const).map((m) => {
                const active = mode === m
                return (
                  <button
                    key={m}
                    type="button"
                    disabled={m === 'edit' && note.locked}
                    onClick={() => {
                      triggerHaptic(5, settings.haptics)
                      setMode(m)
                    }}
                    className="relative h-[30px] rounded-full px-3.5 text-[12px] font-semibold cursor-pointer disabled:opacity-35"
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
          {mode === 'edit' && !note.locked ? (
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

          {/* Body Editor or Interactive Markdown Preview */}
          {mode === 'edit' && !note.locked ? (
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => handleBodyChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Start writing… use - [ ] for tasks, ==highlight==, or # headings"
              className="selectable-text w-full resize-none bg-transparent outline-none placeholder:text-[var(--ink-tertiary)] overflow-hidden min-h-[340px]"
              style={editorFontStyle}
            />
          ) : (
            <MarkdownRenderer
              content={body}
              onToggleCheckbox={handleToggleCheckboxInPreview}
              haptics={settings.haptics}
              style={editorFontStyle}
            />
          )}
        </motion.div>

        {/* Keyboard-aware Formatting Strip (only in Edit mode) */}
        {mode === 'edit' && !note.locked && !aaOpen && !folderPickerOpen && (
          <FormattingStrip
            onAction={applyFormat}
            canUndo={historyIdx > 0}
            canRedo={historyIdx < history.length - 1}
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
