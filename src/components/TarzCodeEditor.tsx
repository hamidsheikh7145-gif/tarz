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
import {
  livePreviewExtension,
  type InlineImageClickPayload,
} from '../editor/livePreview'
import { tarzEditorTheme } from '../editor/theme'
import { isDirectImageUrl } from '../lib/media'
import type { FormatAction } from './FormattingStrip'

export type EditorMode = 'live' | 'source' | 'read'

export interface WikiTriggerState {
  query: string
  from: number
  to: number
}

export interface TarzCodeEditorHandle {
  applyFormat: (action: FormatAction) => void
  insertText: (text: string) => void
  wrapSelection: (before: string, after?: string) => void
  replaceRange: (from: number, to: number, insert: string) => void
  deleteRange: (from: number, to: number) => void
  scrollToLine: (lineNumber: number) => void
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
  onImageClick?: (payload: InlineImageClickPayload) => void
  onWikiLinkClick?: (title: string) => void
  onPasteImage?: (blob: Blob) => void
  onPasteImageUrl?: (url: string) => void
  onWikiTrigger?: (trigger: WikiTriggerState | null) => void
}

export const TarzCodeEditor = forwardRef<TarzCodeEditorHandle, TarzCodeEditorProps>(
  function TarzCodeEditor(
    {
      value,
      noteKey,
      mode,
      autoPair,
      pluginExtensions,
      placeholder = 'Start writing… use - [ ] for tasks, ==highlight==, [[links]], or paste images',
      style,
      onChange,
      onHistoryChange,
      onCheckboxToggle,
      onImageClick,
      onWikiLinkClick,
      onPasteImage,
      onPasteImageUrl,
      onWikiTrigger,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement>(null)
    const viewRef = useRef<EditorView | null>(null)
    const onChangeRef = useRef(onChange)
    const onHistoryRef = useRef(onHistoryChange)
    const onCheckboxRef = useRef(onCheckboxToggle)
    const onImageClickRef = useRef(onImageClick)
    const onWikiClickRef = useRef(onWikiLinkClick)
    const onPasteImageRef = useRef(onPasteImage)
    const onPasteImageUrlRef = useRef(onPasteImageUrl)
    const onWikiTriggerRef = useRef(onWikiTrigger)
    const internalUpdateRef = useRef(false)

    onChangeRef.current = onChange
    onHistoryRef.current = onHistoryChange
    onCheckboxRef.current = onCheckboxToggle
    onImageClickRef.current = onImageClick
    onWikiClickRef.current = onWikiLinkClick
    onPasteImageRef.current = onPasteImage
    onPasteImageUrlRef.current = onPasteImageUrl
    onWikiTriggerRef.current = onWikiTrigger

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

    const buildLiveExt = (m: EditorMode) =>
      m === 'source'
        ? []
        : livePreviewExtension({
            readOnly: m === 'read',
            onCheckboxToggle: () => onCheckboxRef.current?.(),
            onImageClick: (p) => onImageClickRef.current?.(p),
            onWikiLinkClick: (t) => onWikiClickRef.current?.(t),
          })

    const checkWikiAutocomplete = (state: EditorState) => {
      if (!onWikiTriggerRef.current) return
      const sel = state.selection.main
      if (!sel.empty) {
        onWikiTriggerRef.current(null)
        return
      }
      const line = state.doc.lineAt(sel.head)
      const before = line.text.slice(0, sel.head - line.from)
      const match = before.match(/\[\[([^\]\[]*)$/)
      if (match) {
        onWikiTriggerRef.current({
          query: match[1],
          from: sel.head - match[1].length - 2,
          to: sel.head,
        })
      } else {
        onWikiTriggerRef.current(null)
      }
    }

    // Mount / reset editor whenever noteKey changes
    useEffect(() => {
      const host = hostRef.current
      const c = compartmentsRef.current!
      if (!host) return

      const pasteHandler = EditorView.domEventHandlers({
        paste(event) {
          const dt = event.clipboardData
          if (!dt) return false

          // Intercept pasted images -> compress & save locally
          for (const item of Array.from(dt.items)) {
            if (item.type.startsWith('image/')) {
              const file = item.getAsFile()
              if (file && onPasteImageRef.current) {
                event.preventDefault()
                onPasteImageRef.current(file)
                return true
              }
            }
          }

          // Detect pasted direct image URL -> offer subtle Embed Image toast action
          const text = dt.getData('text/plain')?.trim() || ''
          if (text && isDirectImageUrl(text) && onPasteImageUrlRef.current) {
            onPasteImageUrlRef.current(text)
          }
          return false
        },
      })

      const state = EditorState.create({
        doc: value,
        extensions: [
          history({ minDepth: 100 }),
          keymap.of([...historyKeymap, ...defaultKeymap]),
          markdown(),
          EditorView.lineWrapping,
          highlightActiveLine(),
          tarzEditorTheme,
          pasteHandler,
          c.placeholder.of(cmPlaceholder(placeholder)),
          c.smartPairs.of(smartPairsExtension(autoPair && mode !== 'read')),
          c.livePreview.of(buildLiveExt(mode)),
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
              checkWikiAutocomplete(update.state)
            }
          }),
        ],
      })

      const view = new EditorView({ state, parent: host })
      viewRef.current = view
      onHistoryRef.current?.(undoDepth(state) > 0, redoDepth(state) > 0)

      return () => {
        onWikiTriggerRef.current?.(null)
        view.destroy()
        viewRef.current = null
      }
    }, [noteKey]) // eslint-disable-line react-hooks/exhaustive-deps

    // Sync external value changes (e.g., task toggled from Vault view)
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
          c.livePreview.reconfigure(buildLiveExt(mode)),
          c.readOnly.reconfigure([
            EditorState.readOnly.of(mode === 'read'),
            EditorView.editable.of(mode !== 'read'),
          ]),
          c.smartPairs.reconfigure(smartPairsExtension(autoPair && mode !== 'read')),
        ],
      })
    }, [mode, autoPair]) // eslint-disable-line react-hooks/exhaustive-deps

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
            case 'image':
              break
          }
        },
        insertText: runInsert,
        wrapSelection: runWrap,
        replaceRange(from: number, to: number, insert: string) {
          const view = viewRef.current
          if (!view) return
          let end = to
          if (insert.endsWith(']]')) {
            const after2 = view.state.sliceDoc(to, to + 2)
            if (after2 === ']]') {
              end = to + 2
            } else if (after2.startsWith(']')) {
              end = to + 1
            }
          }
          view.dispatch({
            changes: { from, to: end, insert },
            selection: EditorSelection.cursor(from + insert.length),
            userEvent: 'input.complete',
          })
          view.focus()
        },
        deleteRange(from: number, to: number) {
          const view = viewRef.current
          if (!view) return
          view.dispatch({
            changes: { from, to, insert: '' },
            userEvent: 'delete.backward',
          })
        },
        scrollToLine(lineNumber: number) {
          const view = viewRef.current
          if (!view) return
          const safeLine = Math.max(1, Math.min(view.state.doc.lines, lineNumber))
          const line = view.state.doc.line(safeLine)
          view.dispatch({
            selection: EditorSelection.cursor(line.from),
            effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 72 }),
          })
          view.focus()
        },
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
