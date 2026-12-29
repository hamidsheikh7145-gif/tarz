import {
  EditorSelection,
  EditorState,
  Prec,
  type Extension,
  type SelectionRange,
} from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'

const SINGLE_PAIRS: Record<string, string> = {
  '(': ')',
  '[': ']',
  '{': '}',
  '"': '"',
  "'": "'",
  '`': '`',
  '*': '*',
  '_': '_',
  '~': '~',
}

const UPGRADEABLE_MARKERS = new Set(['*', '_', '~'])
const CLOSING_CHARS = new Set([')', ']', '}', '"', "'", '`', '*', '_', '~', '='])

const DOUBLE_EMPTY_PAIRS = ['==', '**', '__', '~~'] as const
const SINGLE_EMPTY_PAIRS: [string, string][] = [
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
  ['"', '"'],
  ["'", "'"],
  ['`', '`'],
  ['*', '*'],
  ['_', '_'],
  ['~', '~'],
]

function hasClosingDoubleAhead(state: EditorState, pos: number, marker: string): boolean {
  const line = state.doc.lineAt(pos)
  const after = line.text.slice(pos - line.from)
  return after.includes(marker)
}

function getPairedInsertion(
  state: EditorState,
  from: number,
  to: number,
  text: string
): { changes: { from: number; to: number; insert: string }; selection: SelectionRange } | null {
  if (text.length !== 1) return null

  // ── 1. Selection Wrapping ──────────────────────────────────────────
  if (from !== to) {
    if (text === '=') {
      const selected = state.sliceDoc(from, to)
      return {
        changes: { from, to, insert: `==${selected}==` },
        selection: EditorSelection.range(from + 2, to + 2),
      }
    }
    const close = SINGLE_PAIRS[text]
    if (close) {
      const selected = state.sliceDoc(from, to)
      return {
        changes: { from, to, insert: `${text}${selected}${close}` },
        selection: EditorSelection.range(from + 1, to + 1),
      }
    }
    return null
  }

  // Collapsed cursor
  const prevChar = from > 0 ? state.sliceDoc(from - 1, from) : ''
  const nextChar = from < state.doc.length ? state.sliceDoc(from, from + 1) : ''

  // ── 2. Double-char Smart Pairing (`*|*` → `**|**`, `_|_` → `__|__`, `~|~` → `~~|~~`) ──
  if (UPGRADEABLE_MARKERS.has(text) && prevChar === text && nextChar === text) {
    return {
      changes: { from, to: from, insert: text + text },
      selection: EditorSelection.cursor(from + 1),
    }
  }

  // ── 3. Double-equals Highlight Pairing (`=` right after `=` → `==|==`) ──
  if (text === '=' && prevChar === '=') {
    // If cursor is already inside `==|==`, overtype past the closing `=`
    if (nextChar === '=' && state.sliceDoc(from, from + 2) === '==') {
      return {
        changes: { from, to: from, insert: '' },
        selection: EditorSelection.cursor(from + 1),
      }
    }
    // Only auto-insert closing `==` when there's no matching `==` ahead on the line
    if (!hasClosingDoubleAhead(state, from, '==')) {
      return {
        changes: { from, to: from, insert: '===' },
        selection: EditorSelection.cursor(from + 1),
      }
    }
    return null
  }

  // ── 4. Overtype / Skip-over closing characters ──────────────────────
  if (CLOSING_CHARS.has(text) && nextChar === text) {
    return {
      changes: { from, to: from, insert: '' },
      selection: EditorSelection.cursor(from + 1),
    }
  }

  // ── 5. Single-char Auto-Pair ────────────────────────────────────────
  const close = SINGLE_PAIRS[text]
  if (!close) return null

  // Don't auto-pair apostrophes mid-word (e.g., don't, it's)
  if (text === "'" && /[A-Za-z0-9]/.test(prevChar)) {
    return null
  }

  // Avoid pairing symmetric markers immediately after word characters for `_` (snake_case)
  if (text === '_' && /[A-Za-z0-9]/.test(prevChar)) {
    return null
  }

  return {
    changes: { from, to: from, insert: `${text}${close}` },
    selection: EditorSelection.cursor(from + 1),
  }
}

/**
 * Returns deletion range `{ from, to }` if cursor sits inside an empty single or double pair.
 */
function findEmptyPairAroundCursor(
  state: EditorState,
  pos: number
): { from: number; to: number } | null {
  // Check double pairs FIRST (`==|==`, `**|**`, `__|__`, `~~|~~`)
  if (pos >= 2 && pos + 2 <= state.doc.length) {
    const before2 = state.sliceDoc(pos - 2, pos)
    const after2 = state.sliceDoc(pos, pos + 2)
    if (
      before2 === after2 &&
      (DOUBLE_EMPTY_PAIRS as readonly string[]).includes(before2)
    ) {
      return { from: pos - 2, to: pos + 2 }
    }
  }

  // Check single pairs (`(|)`, `[|]`, `{|}`, `"|"`, `'|'`, `` `|` ``, `*|*`, `_|_`, `~|~`)
  if (pos >= 1 && pos + 1 <= state.doc.length) {
    const before1 = state.sliceDoc(pos - 1, pos)
    const after1 = state.sliceDoc(pos, pos + 1)
    for (const [open, close] of SINGLE_EMPTY_PAIRS) {
      if (before1 === open && after1 === close) {
        return { from: pos - 1, to: pos + 1 }
      }
    }
  }

  return null
}

function handlePairedBackspace(view: EditorView): boolean {
  const sel = view.state.selection.main
  if (!sel.empty) return false
  const pair = findEmptyPairAroundCursor(view.state, sel.head)
  if (!pair) return false
  view.dispatch({
    changes: { from: pair.from, to: pair.to, insert: '' },
    selection: EditorSelection.cursor(pair.from),
    userEvent: 'delete.backward',
  })
  return true
}

function handleSmartEnter(view: EditorView): boolean {
  const sel = view.state.selection.main
  if (!sel.empty) return false
  const line = view.state.doc.lineAt(sel.head)
  const beforeCursor = line.text.slice(0, sel.head - line.from)

  // Task checklist `- [ ] ` or `- [x] ` (also `* [ ] `)
  const taskMatch = beforeCursor.match(/^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/)
  if (taskMatch) {
    const restAfterCursor = line.text.slice(sel.head - line.from)
    if (!taskMatch[2].trim() && !restAfterCursor.trim()) {
      view.dispatch({
        changes: { from: line.from, to: sel.head, insert: '' },
        selection: EditorSelection.cursor(line.from),
        userEvent: 'input.complete',
      })
      return true
    }
    const marker = taskMatch[1].replace(/\[[xX]\]/, '[ ]')
    const insert = `\n${marker}`
    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: EditorSelection.cursor(sel.head + insert.length),
      userEvent: 'input.type',
    })
    return true
  }

  // Ordered list `1. `
  const orderedMatch = beforeCursor.match(/^(\s*)(\d+)(\.\s+)(.*)$/)
  if (orderedMatch) {
    const restAfterCursor = line.text.slice(sel.head - line.from)
    if (!orderedMatch[4].trim() && !restAfterCursor.trim()) {
      view.dispatch({
        changes: { from: line.from, to: sel.head, insert: '' },
        selection: EditorSelection.cursor(line.from),
        userEvent: 'input.complete',
      })
      return true
    }
    const nextNum = parseInt(orderedMatch[2], 10) + 1
    const insert = `\n${orderedMatch[1]}${nextNum}${orderedMatch[3]}`
    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: EditorSelection.cursor(sel.head + insert.length),
      userEvent: 'input.type',
    })
    return true
  }

  // Bullet list `- ` or `* `
  const bulletMatch = beforeCursor.match(/^(\s*[-*]\s+)(.*)$/)
  if (bulletMatch) {
    const restAfterCursor = line.text.slice(sel.head - line.from)
    if (!bulletMatch[2].trim() && !restAfterCursor.trim()) {
      view.dispatch({
        changes: { from: line.from, to: sel.head, insert: '' },
        selection: EditorSelection.cursor(line.from),
        userEvent: 'input.complete',
      })
      return true
    }
    const insert = `\n${bulletMatch[1]}`
    view.dispatch({
      changes: { from: sel.head, to: sel.head, insert },
      selection: EditorSelection.cursor(sel.head + insert.length),
      userEvent: 'input.type',
    })
    return true
  }

  return false
}

// Guard so synthetic transactions don't recurse
const PAIR_ANNOTATION = 'tarz-smart-pair'

/**
 * Android Gboard / IME-safe smart pairing extension.
 * Intercepts BOTH `inputHandler` AND `transactionFilter` (catching IME deletions & single-char edits
 * that don't fire standard desktop `keydown` events).
 */
export function smartPairsExtension(enabled: boolean): Extension {
  const listKeymap = Prec.high(
    keymap.of([
      { key: 'Enter', run: handleSmartEnter },
      ...(enabled ? [{ key: 'Backspace', run: handlePairedBackspace }] : []),
    ])
  )

  if (!enabled) {
    return [listKeymap]
  }

  const inputHandler = EditorView.inputHandler.of((view, from, to, text) => {
    if (text.length !== 1) return false
    const result = getPairedInsertion(view.state, from, to, text)
    if (!result) return false
    view.dispatch({
      changes: result.changes,
      selection: result.selection,
      userEvent: PAIR_ANNOTATION,
    })
    return true
  })

  // Fallback for Android IMEs that bypass inputHandler or send single-char delete via composition
  const txFilter = EditorState.transactionFilter.of((tr) => {
    if (!tr.docChanged || tr.isUserEvent(PAIR_ANNOTATION) || tr.isUserEvent('undo') || tr.isUserEvent('redo')) {
      return tr
    }
    // Only handle simple single-change transactions
    let count = 0
    let changeFrom = 0
    let changeTo = 0
    let insertStr = ''
    tr.changes.iterChanges((fA, tA, _fB, _tB, inserted) => {
      count++
      changeFrom = fA
      changeTo = tA
      insertStr = inserted.toString()
    })
    if (count !== 1) return tr

    // Case A: Android IME single-char deletion inside an empty pair
    if (insertStr === '' && changeTo - changeFrom === 1) {
      const origCursor = tr.startState.selection.main
      if (origCursor.empty && changeTo === origCursor.head) {
        const pair = findEmptyPairAroundCursor(tr.startState, origCursor.head)
        if (pair) {
          return [
            {
              changes: { from: pair.from, to: pair.to, insert: '' },
              selection: EditorSelection.cursor(pair.from),
              userEvent: PAIR_ANNOTATION,
            },
          ]
        }
      }
      return tr
    }

    // Case B: Android IME single-char insertion that bypassed inputHandler
    if (insertStr.length === 1 && !tr.isUserEvent('input.type')) {
      return tr
    }

    if (insertStr.length === 1 && tr.isUserEvent('input.type')) {
      const result = getPairedInsertion(tr.startState, changeFrom, changeTo, insertStr)
      if (!result) return tr
      return [
        {
          changes: result.changes,
          selection: result.selection,
          userEvent: PAIR_ANNOTATION,
        },
      ]
    }

    return tr
  })

  return [listKeymap, inputHandler, txFilter]
}
