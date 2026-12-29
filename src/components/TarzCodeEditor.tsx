import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  Compartment,
  EditorSelection,
  EditorState,
  type Extension,
} from '@codemirror/state'
import {
  EditorView,
  highlightActiveLine,
  keymap,
  placeholder as cmPlaceholder,
} from '@codemirror/view'
import {
  defaultKeymap,
  history,
  historyKeymap,
  redo,
  redoDepth,
  undo,
  undoDepth,
} from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { smartPairsExtension } from '../editor/smartPairs'
import { livePreviewExtension } from '../editor/livePreview'
import { tarzEditorTheme } from '../editor/theme'
import type { FormatAction } from './FormattingStrip'

export type EditorMode = 'live' | 'source' | 'read'

export interface TarzCodeEditorHandle {
  applyFormat: (action: FormatAction) => void
  insertText: (text: string) => void
  wrapSelection: (before: string, after?: string) => void
  undo: () => void
  redo: () => void
  focus: () => void
  getSelectionText: () => string
}

interface TarzCodeEditorProps {
  value: string
  noteKey: string
  mode: EditorMode
  autoPair: boolean
  pluginExtensions: Extension[]
  placeholder?: string
  style?: React.CSSProperties
  onChange: (next: string) => void
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void
  onCheckboxToggle?: () => void
}

export const TarzCodeEditor = forwardRef<TarzCodeEditorHandle, TarzCodeEditorProps>(
  function TarzCodeEditor(
    {
      value,
      noteKey,
      mode,
      autoPair,
      pluginExtensions,
      placeholder = 'Start writing… use - [ ] for tasks, ==highlight==, or # headings',
      style,
      onChange,
      onHistoryChange,
      onCheckboxToggle,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)
    const onHistoryRef = useRef(onHistoryChange)
    const onCheckboxRef = useRef(onCheckboxToggle)
    const internalUpdateRef = useRef(false)

    onChangeRef.current = onChange
    onHistoryRef.current = onHistoryChange
    onCheckboxRef.current = onCheckboxToggle

    // Compartments for zero-reload dynamic reconfiguration
    const compartmentsRef = useRef<{
      smartPairs: Compartment
      livePreview: Compartment
      readOnly: Compartment
      plugins: Compartment
      placeholder: Compartment
    } | null>(null)

    if (!compartmentsRef.current) {
      compartmentsRef.current = {
        smartPairs: new Compartment(),
        livePreview: new Compartment(),
        readOnly: new Compartment(),
        plugins: new Compartment(),
        placeholder: new Compartment(),
      }
    }

    // Mount / reset editor whenever noteKey changes
    useEffect(() => {
      const host = hostRef.current
      const c = compartmentsRef.current!
      if (!host) return

      const state = EditorState.create({
        doc: value,
        extensions: [
          history({ minDepth: 100 }),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          markdown(),
          EditorView.lineWrapping,
          highlightActiveLine(),
          tarzEditorTheme,
          c.placeholder.of(cmPlaceholder(placeholder)),
          c.smartPairs.of(smartPairsExtension(autoPair && mode !== 'read')),
          c.livePreview.of(
            mode === 'source'
              ? []
              : livePreviewExtension({
                  readOnly: mode === 'read',
                  onCheckboxToggle: () => onCheckboxRef.current?.(),
                })
          ),
          c.readOnly.of([
            EditorState.readOnly.of(mode === 'read'),
            EditorView.editable.of(mode !== 'read'),
          ]),
          c.plugins.of(pluginExtensions),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const nextDoc = update.state.doc.toString()
              internalUpdateRef.current = true
              onChangeRef.current(nextDoc)
              internalUpdateRef.current = false
            }
            if (update.docChanged || update.selectionSet) {
              onHistoryRef.current?.(
                undoDepth(update.state) > 0,
                redoDepth(update.state) > 0
              )
            }
          }),
        ],
      })

      const view = new EditorView({ state, parent: host })
      viewRef.current = view
      onHistoryRef.current?.(undoDepth(state) > 0, redoDepth(state) > 0)

      return () => {
        view.destroy()
        viewRef.current = null
      }
    }, [noteKey]) // eslint-disable-line react-hooks/exhaustive-deps

    // Sync external value changes (e.g., task toggled from Tasks view while note open)
    useEffect(() => {
      const view = viewRef.current
      if (!view || internalUpdateRef.current) return
      const current = view.state.doc.toString()
      if (current === value) return
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      })
    }, [value])

    // Reconfigure mode, live preview, readOnly
    useEffect(() => {
      const view = viewRef.current
      const c = compartmentsRef.current!
      if (!view) return
      view.dispatch({
        effects: [
          c.livePreview.reconfigure(
            mode === 'source'
              ? []
              : livePreviewExtension({
                  readOnly: mode === 'read',
                  onCheckboxToggle: () => onCheckboxRef.current?.(),
                })
          ),
          c.readOnly.reconfigure([
            EditorState.readOnly.of(mode === 'read'),
            EditorView.editable.of(mode !== 'read'),
          ]),
          c.smartPairs.reconfigure(smartPairsExtension(autoPair && mode !== 'read')),
        ],
      })
    }, [mode, autoPair])

    // Dynamically reconfigure plugin extensions when plugins toggle ON/OFF
    useEffect(() => {
      const view = viewRef.current
      const c = compartmentsRef.current!
      if (!view) return
      view.dispatch({
        effects: c.plugins.reconfigure(pluginExtensions),
      })
    }, [pluginExtensions])

    const runWrap = (before: string, after = before) => {
      const view = viewRef.current
      if (!view || mode === 'read') return
      const { from, to } = view.state.selection.main
      const selected = view.state.sliceDoc(from, to)
      view.dispatch({
        changes: { from, to, insert: `${before}${selected}${after}` },
        selection: EditorSelection.range(
          from + before.length,
          from + before.length + selected.length
        ),
        userEvent: 'input.format',
      })
      view.focus()
    }

    const runInsert = (text: string) => {
      const view = viewRef.current
      if (!view || mode === 'read') return
      const { from, to } = view.state.selection.main
      view.dispatch({
        changes: { from, to, insert: text },
        selection: EditorSelection.cursor(from + text.length),
        userEvent: 'input.insert',
      })
      view.focus()
    }

    const runLinePrefix = (prefix: string) => {
      const view = viewRef.current
      if (!view || mode === 'read') return
      const { from } = view.state.selection.main
      const line = view.state.doc.lineAt(from)
      view.dispatch({
        changes: { from: line.from, to: line.from, insert: prefix },
        selection: EditorSelection.cursor(from + prefix.length),
        userEvent: 'input.format',
      })
      view.focus()
    }

    useImperativeHandle(
      ref,
      () => ({
        applyFormat(action: FormatAction) {
          const view = viewRef.current
          if (!view) return
          switch (action) {
            case 'undo':
              undo(view)
              view.focus()
              break
            case 'redo':
              redo(view)
              view.focus()
              break
            case 'heading':
              runLinePrefix('## ')
              break
            case 'bold':
              runWrap('**')
              break
            case 'italic':
              runWrap('*')
              break
            case 'highlight':
              runWrap('==')
              break
            case 'code':
              runWrap('`')
              break
            case 'task':
              runLinePrefix('- [ ] ')
              break
            case 'bullet':
              runLinePrefix('- ')
              break
          }
        },
        insertText: runInsert,
        wrapSelection: runWrap,
        undo() {
          if (viewRef.current) {
            undo(viewRef.current)
            viewRef.current.focus()
          }
        },
        redo() {
          if (viewRef.current) {
            redo(viewRef.current)
            viewRef.current.focus()
          }
        },
        focus() {
          viewRef.current?.focus()
        },
        getSelectionText() {
          const view = viewRef.current
          if (!view) return ''
          const { from, to } = view.state.selection.main
          return view.state.sliceDoc(from, to)
        },
      }),
      [mode] // eslint-disable-line react-hooks/exhaustive-deps
    )

    return (
      <div
        ref={hostRef}
        className="tarz-cm-host w-full selectable-text"
        style={style}
      />
    )
  }
)
