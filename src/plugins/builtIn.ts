import { EditorSelection, EditorState } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { RangeSetBuilder } from '@codemirror/state'
import type { PluginRecord } from '../db/database'
import type { TarzPluginModule } from './types'

export const BUILTIN_PLUGIN_IDS = {
  FOCUS_MODE: 'builtin_focus_mode',
  WRITING_STATS: 'builtin_writing_stats',
  QUICK_TEMPLATES: 'builtin_quick_templates',
  SMART_TYPOGRAPHY: 'builtin_smart_typography',
} as const

export function getBuiltInPluginRecords(): PluginRecord[] {
  const now = Date.now()
  return [
    {
      id: BUILTIN_PLUGIN_IDS.FOCUS_MODE,
      name: 'Focus Mode',
      version: '1.0.0',
      author: 'Tarz',
      description: 'Gently dims unfocused paragraphs in the editor so your active thought stands out.',
      enabled: false,
      isBuiltIn: true,
      settings: { dimOpacity: 0.42 },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BUILTIN_PLUGIN_IDS.WRITING_STATS,
      name: 'Writing Stats',
      version: '1.0.0',
      author: 'Tarz',
      description: 'Shows a compact live pill with word count, characters, reading time, and daily goal progress.',
      enabled: false,
      isBuiltIn: true,
      settings: { dailyWordGoal: 500, showCharacters: true },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BUILTIN_PLUGIN_IDS.QUICK_TEMPLATES,
      name: 'Quick Templates',
      version: '1.0.0',
      author: 'Tarz',
      description: 'Adds a toolbar button to insert date/time stamps, Daily Note, Movie/Manga Review, or a custom snippet.',
      enabled: true,
      isBuiltIn: true,
      settings: {
        customSnippet: '## Key Takeaway\n- \n\n## Next Step\n- [ ] ',
      },
      createdAt: now,
      updatedAt: now,
    },
    {
      id: BUILTIN_PLUGIN_IDS.SMART_TYPOGRAPHY,
      name: 'Smart Typography',
      version: '1.0.0',
      author: 'Tarz',
      description: 'Automatically turns -- into — and ... into … while you write.',
      enabled: false,
      isBuiltIn: true,
      settings: { emDash: true, ellipsis: true },
      createdAt: now,
      updatedAt: now,
    },
  ]
}

// ── 1. Focus Mode Plugin ───────────────────────────────────────────────
function createFocusModeExtension() {
  const dimLine = Decoration.line({ class: 'tarz-focus-dim' })
  const activeLine = Decoration.line({ class: 'tarz-focus-active' })

  function compute(view: EditorView): DecorationSet {
    const { doc, selection } = view.state
    const cursorLineNo = doc.lineAt(selection.main.head).number

    // Find active paragraph bounds (bounded by blank lines)
    let paraStart = cursorLineNo
    while (paraStart > 1 && doc.line(paraStart - 1).text.trim() !== '') {
      paraStart--
    }
    let paraEnd = cursorLineNo
    while (paraEnd < doc.lines && doc.line(paraEnd + 1).text.trim() !== '') {
      paraEnd++
    }

    const builder = new RangeSetBuilder<Decoration>()
    for (const { from, to } of view.visibleRanges) {
      let lineNo = doc.lineAt(from).number
      const endNo = doc.lineAt(to).number
      while (lineNo <= endNo) {
        const line = doc.line(lineNo)
        const inActivePara = lineNo >= paraStart && lineNo <= paraEnd
        builder.add(line.from, line.from, inActivePara ? activeLine : dimLine)
        lineNo++
      }
    }
    return builder.finish()
  }

  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = compute(view)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = compute(update.view)
        }
      }
    },
    { decorations: (v) => v.decorations }
  )
}

const focusModeModule: TarzPluginModule = {
  id: BUILTIN_PLUGIN_IDS.FOCUS_MODE,
  name: 'Focus Mode',
  version: '1.0.0',
  author: 'Tarz',
  description: 'Dims unfocused paragraphs in the editor.',
  activate(ctx) {
    ctx.defineSettings([
      {
        key: 'dimOpacity',
        label: 'Unfocused Opacity',
        description: 'How softly surrounding paragraphs fade (0.2–0.75)',
        type: 'number',
        defaultValue: 0.42,
        min: 0.2,
        max: 0.75,
        step: 0.05,
      },
    ])
    const opacity = Number(ctx.getSetting('dimOpacity', 0.42))
    const clamped = Number.isFinite(opacity) ? Math.max(0.2, Math.min(0.75, opacity)) : 0.42
    ctx.addStyles(`
      .tarz-cm-host .cm-line.tarz-focus-dim {
        opacity: ${clamped};
        transition: opacity 180ms ease;
      }
      .tarz-cm-host .cm-line.tarz-focus-active {
        opacity: 1;
        transition: opacity 180ms ease;
      }
    `)
    ctx.registerEditorExtension(createFocusModeExtension())
  },
}

// ── 2. Writing Stats Plugin ────────────────────────────────────────────
const writingStatsModule: TarzPluginModule = {
  id: BUILTIN_PLUGIN_IDS.WRITING_STATS,
  name: 'Writing Stats',
  version: '1.0.0',
  author: 'Tarz',
  description: 'Floating live pill with words, characters, read time, and daily goal progress.',
  activate(ctx) {
    ctx.defineSettings([
      {
        key: 'dailyWordGoal',
        label: 'Daily Word Goal',
        description: 'Target words per note or writing session',
        type: 'number',
        defaultValue: 500,
        min: 50,
        max: 10000,
        step: 50,
      },
      {
        key: 'showCharacters',
        label: 'Show Character Count',
        type: 'toggle',
        defaultValue: true,
      },
    ])
  },
}

// ── 3. Quick Templates Plugin ──────────────────────────────────────────
export const TEMPLATE_EVENT_NAME = 'tarz:open-templates'

const quickTemplatesModule: TarzPluginModule = {
  id: BUILTIN_PLUGIN_IDS.QUICK_TEMPLATES,
  name: 'Quick Templates',
  version: '1.0.0',
  author: 'Tarz',
  description: 'Toolbar button inserting Date/Time, Daily Note, Meeting Notes, or custom snippet.',
  activate(ctx) {
    ctx.defineSettings([
      {
        key: 'customSnippet',
        label: 'Custom Snippet',
        description: 'Your own reusable Markdown template',
        type: 'textarea',
        defaultValue: '## Key Takeaway\n- \n\n## Next Step\n- [ ] ',
        placeholder: 'Write Markdown snippet...',
      },
    ])

    ctx.registerToolbarButton({
      id: 'templates',
      label: 'Templates',
      icon: 'template',
      onPress() {
        window.dispatchEvent(new CustomEvent(TEMPLATE_EVENT_NAME))
      },
    })

    ctx.registerCommand({
      id: 'insert-datetime',
      label: 'Insert Date & Time',
      icon: 'clock',
      run(c) {
        const stamp = new Date().toLocaleString([], {
          dateStyle: 'medium',
          timeStyle: 'short',
        })
        c.insertText(stamp)
        c.showToast('Inserted date & time')
      },
    })
  },
}

// ── 4. Smart Typography Plugin ─────────────────────────────────────────
function createSmartTypographyExtension(emDash: boolean, ellipsis: boolean) {
  const replace = (view: EditorView, from: number, to: number, text: string): boolean => {
    if (text === '-' && emDash && from === to && from > 0) {
      if (view.state.sliceDoc(from - 1, from) === '-') {
        view.dispatch({
          changes: { from: from - 1, to, insert: '—' },
          selection: EditorSelection.cursor(from),
          userEvent: 'tarz-smart-typo',
        })
        return true
      }
    }
    if (text === '.' && ellipsis && from === to && from >= 2) {
      if (view.state.sliceDoc(from - 2, from) === '..') {
        view.dispatch({
          changes: { from: from - 2, to, insert: '…' },
          selection: EditorSelection.cursor(from - 1),
          userEvent: 'tarz-smart-typo',
        })
        return true
      }
    }
    return false
  }

  return [
    EditorView.inputHandler.of((view, from, to, text) => replace(view, from, to, text)),
    EditorState.transactionFilter.of((tr) => {
      if (!tr.docChanged || tr.isUserEvent('tarz-smart-typo') || tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
        return tr
      }
      if (!tr.isUserEvent('input.type')) return tr
      let count = 0
      let fA = 0
      let tA = 0
      let ins = ''
      tr.changes.iterChanges((a, b, _c, _d, txt) => {
        count++
        fA = a
        tA = b
        ins = txt.toString()
      })
      if (count !== 1 || fA !== tA) return tr
      if (ins === '-' && emDash && fA > 0 && tr.startState.sliceDoc(fA - 1, fA) === '-') {
        return [
          {
            changes: { from: fA - 1, to: fA, insert: '—' },
            selection: EditorSelection.cursor(fA),
            userEvent: 'tarz-smart-typo',
          },
        ]
      }
      if (ins === '.' && ellipsis && fA >= 2 && tr.startState.sliceDoc(fA - 2, fA) === '..') {
        return [
          {
            changes: { from: fA - 2, to: fA, insert: '…' },
            selection: EditorSelection.cursor(fA - 1),
            userEvent: 'tarz-smart-typo',
          },
        ]
      }
      return tr
    }),
  ]
}

const smartTypographyModule: TarzPluginModule = {
  id: BUILTIN_PLUGIN_IDS.SMART_TYPOGRAPHY,
  name: 'Smart Typography',
  version: '1.0.0',
  author: 'Tarz',
  description: 'Converts -- to — and ... to … on input.',
  activate(ctx) {
    ctx.defineSettings([
      {
        key: 'emDash',
        label: 'Em-dash (-- → —)',
        type: 'toggle',
        defaultValue: true,
      },
      {
        key: 'ellipsis',
        label: 'Ellipsis (... → …)',
        type: 'toggle',
        defaultValue: true,
      },
    ])
    const emDash = Boolean(ctx.getSetting('emDash', true))
    const ellipsis = Boolean(ctx.getSetting('ellipsis', true))
    if (emDash || ellipsis) {
      ctx.registerEditorExtension(createSmartTypographyExtension(emDash, ellipsis))
    }
  },
}

export const BUILTIN_PLUGIN_MODULES: Record<string, TarzPluginModule> = {
  [BUILTIN_PLUGIN_IDS.FOCUS_MODE]: focusModeModule,
  [BUILTIN_PLUGIN_IDS.WRITING_STATS]: writingStatsModule,
  [BUILTIN_PLUGIN_IDS.QUICK_TEMPLATES]: quickTemplatesModule,
  [BUILTIN_PLUGIN_IDS.SMART_TYPOGRAPHY]: smartTypographyModule,
}
