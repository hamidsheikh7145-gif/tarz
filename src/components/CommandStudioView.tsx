import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, lineNumbers } from '@codemirror/view'
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Globe,
  Play,
  Plus,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  createId,
  deleteCommand,
  upsertCommand,
  type AppSettings,
  type CommandPlacement,
  type CommandRecord,
} from '../db/database'
import {
  COMMAND_COLORS,
  COMMAND_ICON_NAMES,
  getCommandIcon,
} from '../lib/commandIcons'
import { COMMAND_HELPER_SNIPPETS } from '../commands/starters'
import {
  runCommandScript,
  type CommandHostBridge,
  type ConsoleLogEntry,
} from '../commands/runtime'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { TactileToggle } from './TactileToggle'
import { ConfirmSheet } from './ConfirmSheet'

const tarzJsHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword], color: 'var(--accent-coral)', fontWeight: '600' },
  { tag: [tags.string, tags.special(tags.string)], color: 'var(--success)' },
  { tag: [tags.number, tags.bool, tags.null], color: '#B57424' },
  { tag: [tags.comment], color: 'var(--ink-tertiary)', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.propertyName], color: '#4A82B5' },
])

function CodeMirrorJsEditor({
  value,
  onChange,
  editorRef,
}: {
  value: string
  onChange: (next: string) => void
  editorRef: React.MutableRefObject<EditorView | null>
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const view = new EditorView({
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          closeBrackets(),
          javascript(),
          syntaxHighlighting(tarzJsHighlight),
          keymap.of([...closeBracketsKeymap, ...historyKeymap, ...defaultKeymap]),
          EditorView.lineWrapping,
          EditorView.theme({
            '&': {
              fontFamily: 'var(--font-mono)',
              fontSize: '12.5px',
              lineHeight: '1.58',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              borderRadius: '16px',
              border: '1px solid var(--border-strong)',
              overflow: 'hidden',
            },
            '.cm-scroller': { maxHeight: '300px', overflow: 'auto' },
            '.cm-content': { padding: '10px 6px', caretColor: 'var(--accent-coral)' },
            '.cm-gutters': {
              backgroundColor: 'var(--bg-recessed)',
              color: 'var(--ink-tertiary)',
              borderRight: '1px solid var(--border-hairline)',
              fontSize: '11px',
            },
          }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString())
          }),
        ],
      }),
      parent: host,
    })
    editorRef.current = view
    return () => {
      view.destroy()
      editorRef.current = null
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={hostRef} className="w-full" />
}

interface CommandStudioViewProps {
  commands: CommandRecord[]
  settings: AppSettings
  bridge: CommandHostBridge
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onBack: () => void
  onToast: (msg: string) => void
}

const PLACEMENTS: { id: CommandPlacement; label: string }[] = [
  { id: 'editor', label: 'Editor' },
  { id: 'vault', label: 'Vault' },
  { id: 'both', label: 'Both' },
  { id: 'quick', label: 'Quick' },
]

export function CommandStudioView({
  commands,
  settings,
  bridge,
  onUpdateSettings,
  onBack,
  onToast,
}: CommandStudioViewProps) {
  const [editing, setEditing] = useState<CommandRecord | null>(null)
  const [creating, setCreating] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState<CommandRecord | null>(null)
  const [proxyDraft, setProxyDraft] = useState(settings.proxyUrl || '')

  // Editor form state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState('Sparkles')
  const [color, setColor] = useState<string>(COMMAND_COLORS[1].hex)
  const [placement, setPlacement] = useState<CommandPlacement>('vault')
  const [code, setCode] = useState('')
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [running, setRunning] = useState(false)
  const [logs, setLogs] = useState<ConsoleLogEntry[]>([])
  const [lastElapsed, setLastElapsed] = useState<number | null>(null)

  const cmRef = useRef<EditorView | null>(null)

  const openEditor = (cmd: CommandRecord | null) => {
    setLogs([])
    setLastElapsed(null)
    setConsoleOpen(false)
    if (cmd) {
      setCreating(false)
      setEditing(cmd)
      setName(cmd.name)
      setDescription(cmd.description)
      setIcon(cmd.icon)
      setColor(cmd.color)
      setPlacement(cmd.placement)
      setCode(cmd.code)
    } else {
      setCreating(true)
      setEditing(null)
      setName('')
      setDescription('')
      setIcon('Zap')
      setColor(COMMAND_COLORS[0].hex)
      setPlacement('editor')
      setCode(`const input = await ctx.prompt('Say something', 'Hello Tarz');\nif (!input) return;\nctx.log('Entered:', input);\nctx.toast('Ran: ' + input);\n`)
    }
  }

  const insertSnippet = (snippet: string) => {
    const view = cmRef.current
    if (!view) return
    const { from, to } = view.state.selection.main
    view.dispatch({
      changes: { from, to, insert: snippet },
      selection: { anchor: from + snippet.length },
    })
    view.focus()
  }

  const handleSave = async () => {
    if (!name.trim()) {
      onToast('Enter a command name')
      return
    }
    const now = Date.now()
    const record: CommandRecord = {
      id: editing?.id ?? createId('cmd'),
      name: name.trim(),
      description: description.trim() || 'Custom Tarz command',
      icon,
      color,
      placement,
      code,
      enabled: editing?.enabled ?? true,
      order: editing?.order ?? commands.length,
      createdAt: editing?.createdAt ?? now,
      updatedAt: now,
    }
    await upsertCommand(record)
    triggerHaptic(8, settings.haptics)
    onToast(`Saved “${record.name}”`)
    setEditing(null)
    setCreating(false)
  }

  const handleRunTest = async (cmdObj: Pick<CommandRecord, 'name' | 'code'>) => {
    setRunning(true)
    setConsoleOpen(true)
    setLogs([])
    const res = await runCommandScript(cmdObj, {
      ...bridge,
      onLog: (entry) => setLogs((prev) => [...prev, entry]),
    })
    setLastElapsed(res.elapsedMs)
    setRunning(false)
    if (!res.ok) {
      onToast(`Error: ${res.error}`)
    }
  }

  if (editing || creating) {
    return (
      <div className="flex flex-col gap-3 px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-[110px]">
        <header className="flex items-center justify-between px-0.5">
          <button
            type="button"
            onClick={() => {
              setEditing(null)
              setCreating(false)
            }}
            className="inline-flex h-[36px] items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', boxShadow: 'var(--shadow-card)' }}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
            Back
          </button>

          <div className="flex items-center gap-2">
            <motion.button
              type="button"
              disabled={running}
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={() => void handleRunTest({ name: name || 'Test Command', code })}
              className="inline-flex h-[36px] items-center gap-1 rounded-full px-3 text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
            >
              <Play className="h-3.5 w-3.5" fill="currentColor" />
              Run
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: TAP_SCALE.pill }}
              transition={SPRINGS.tap}
              onClick={() => void handleSave()}
              className="tarz-lime-pill inline-flex h-[36px] items-center rounded-full px-3.5 text-[12.5px] font-semibold cursor-pointer"
            >
              Save
            </motion.button>
          </div>
        </header>

        {/* Name & Description */}
        <div className="tarz-card flex flex-col gap-2 p-3.5">
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Command name"
            className="h-[40px] rounded-[12px] px-3 text-[14.5px] font-semibold outline-none"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
          />
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short description"
            className="h-[36px] rounded-[12px] px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
          />

          {/* Placement selector */}
          <div className="flex items-center gap-1 rounded-full p-1" style={{ backgroundColor: 'var(--bg-recessed)' }}>
            {PLACEMENTS.map((p) => {
              const active = placement === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlacement(p.id)}
                  className="h-[28px] flex-1 rounded-full text-[11.5px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    boxShadow: active ? 'var(--shadow-thumb)' : 'none',
                  }}
                >
                  {p.label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Distinct Icon & Color Picker */}
        <div className="tarz-card flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar">
            {COMMAND_COLORS.map((c) => {
              const active = color === c.hex
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-label={c.label}
                  onClick={() => setColor(c.hex)}
                  className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                  style={{ border: active ? '2px solid var(--ink-primary)' : '2px solid transparent' }}
                >
                  <span className="h-[22px] w-[22px] rounded-full" style={{ backgroundColor: c.hex }} />
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {COMMAND_ICON_NAMES.map((icName) => {
              const Ic = getCommandIcon(icName)
              const active = icon === icName
              return (
                <button
                  key={icName}
                  type="button"
                  aria-label={icName}
                  onClick={() => setIcon(icName)}
                  className="flex h-[36px] items-center justify-center rounded-[11px] cursor-pointer"
                  style={{
                    backgroundColor: active ? `${color}22` : 'var(--bg-recessed)',
                    color: active ? color : 'var(--ink-secondary)',
                    border: active ? `1.5px solid ${color}` : '1px solid transparent',
                  }}
                >
                  <Ic className="h-4 w-4" strokeWidth={1.9} />
                </button>
              )
            })}
          </div>
        </div>

        {/* One-tap Helper Chips */}
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {COMMAND_HELPER_SNIPPETS.map((s) => (
            <button
              key={s.label}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insertSnippet(s.snippet)}
              className="h-[30px] shrink-0 rounded-full px-3 text-[11px] font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-primary)',
                border: '1px solid var(--border-hairline)',
                fontFamily: 'var(--font-mono)',
              }}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* CM6 JavaScript Editor */}
        <CodeMirrorJsEditor value={code} onChange={setCode} editorRef={cmRef} />

        {/* Collapsible Live Console Drawer */}
        <div className="tarz-card overflow-hidden">
          <button
            type="button"
            onClick={() => setConsoleOpen((o) => !o)}
            className="flex h-[42px] w-full items-center justify-between px-3.5 cursor-pointer"
          >
            <span className="flex items-center gap-2 text-[12px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--accent-coral)' }} />
              Console
              {lastElapsed !== null && (
                <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
                  {lastElapsed}ms
                </span>
              )}
            </span>
            {consoleOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>

          <AnimatePresence initial={false}>
            {consoleOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <div
                  className="max-h-[180px] overflow-y-auto p-3 text-[11.5px] leading-relaxed"
                  style={{ fontFamily: 'var(--font-mono)', backgroundColor: 'var(--bg-recessed)' }}
                >
                  {logs.length === 0 ? (
                    <span style={{ color: 'var(--ink-tertiary)' }}>
                      {running ? 'Running...' : 'Tap Run to inspect ctx.log / errors here.'}
                    </span>
                  ) : (
                    logs.map((entry) => (
                      <pre
                        key={entry.id}
                        className="whitespace-pre-wrap break-words m-0 mb-1.5"
                        style={{
                          color:
                            entry.level === 'error'
                              ? 'var(--danger)'
                              : entry.level === 'info'
                              ? 'var(--accent-coral)'
                              : 'var(--ink-primary)',
                        }}
                      >
                        {`[${entry.timeMs}ms] ${entry.text}`}
                      </pre>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      <header className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-[36px] items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--ink-primary)', boxShadow: 'var(--shadow-card)' }}
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
            Back
          </button>
          <h1 className="text-[20px] font-semibold tracking-[-0.02em]" style={{ color: 'var(--ink-primary)' }}>
            Commands
          </h1>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: TAP_SCALE.pill }}
          transition={SPRINGS.tap}
          onClick={() => openEditor(null)}
          className="tarz-lime-pill inline-flex h-[36px] items-center gap-1 rounded-full px-3 text-[12.5px] font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.3} />
          New
        </motion.button>
      </header>

      {/* Optional Proxy / Bridge URL */}
      <div className="tarz-card flex flex-col gap-2 p-3.5">
        <div className="flex items-center gap-2 text-[12.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
          <Globe className="h-4 w-4" style={{ color: 'var(--accent-coral)' }} />
          Proxy / Bridge URL (optional)
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={proxyDraft}
            onChange={(e) => setProxyDraft(e.target.value)}
            placeholder="https://your-proxy/?url={url}"
            className="h-[38px] flex-1 rounded-[12px] px-3 text-[12.5px] outline-none"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
          />
          <button
            type="button"
            onClick={() => {
              onUpdateSettings({ proxyUrl: proxyDraft.trim() })
              onToast('Proxy URL saved')
            }}
            className="h-[38px] rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            Save
          </button>
        </div>
      </div>

      {/* Command List */}
      <div className="flex flex-col gap-2.5">
        {commands.map((cmd) => {
          const Icon = getCommandIcon(cmd.icon)
          return (
            <div key={cmd.id} className="tarz-card flex flex-col gap-2 px-4 py-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                    style={{ backgroundColor: `${cmd.color}22`, color: cmd.color }}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[14.5px] font-semibold truncate" style={{ color: 'var(--ink-primary)' }}>
                        {cmd.name}
                      </span>
                      <span
                        className="rounded-full px-2 py-[1px] text-[10px] font-semibold uppercase"
                        style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                      >
                        {cmd.placement}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] leading-snug" style={{ color: 'var(--ink-secondary)' }}>
                      {cmd.description}
                    </p>
                  </div>
                </div>
                <TactileToggle
                  checked={cmd.enabled}
                  onChange={(next) => {
                    void upsertCommand({ ...cmd, enabled: next })
                  }}
                  label={`Toggle ${cmd.name}`}
                  haptics={settings.haptics}
                />
              </div>

              <div
                className="flex items-center justify-end gap-2 pt-1.5 border-t"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <button
                  type="button"
                  onClick={() => {
                    openEditor(cmd)
                    setTimeout(() => void handleRunTest(cmd), 120)
                  }}
                  className="inline-flex h-[32px] items-center gap-1 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                >
                  <Play className="h-3 w-3" fill="currentColor" />
                  Run
                </button>
                <button
                  type="button"
                  onClick={() => openEditor(cmd)}
                  className="inline-flex h-[32px] items-center rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${cmd.name}`}
                  onClick={() => setConfirmDelete(cmd)}
                  className="flex h-[32px] w-[32px] items-center justify-center rounded-full cursor-pointer"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <ConfirmSheet
        open={confirmDelete !== null}
        title={`Delete “${confirmDelete?.name ?? ''}”?`}
        description="This removes the command permanently from IndexedDB."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          if (confirmDelete) {
            void deleteCommand(confirmDelete.id)
            onToast(`Deleted “${confirmDelete.name}”`)
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
