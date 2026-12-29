import { RangeSetBuilder, type Extension } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { sanitizeUrl } from '../lib/markdown'

interface LivePreviewOptions {
  onCheckboxToggle?: () => void
  readOnly?: boolean
}

class CheckboxWidget extends WidgetType {
  readonly checked: boolean
  readonly bracketStart: number
  readonly bracketEnd: number
  readonly onToggle?: () => void

  constructor(
    checked: boolean,
    bracketStart: number,
    bracketEnd: number,
    onToggle?: () => void
  ) {
    super()
    this.checked = checked
    this.bracketStart = bracketStart
    this.bracketEnd = bracketEnd
    this.onToggle = onToggle
  }

  eq(other: CheckboxWidget): boolean {
    return (
      other.checked === this.checked &&
      other.bracketStart === this.bracketStart &&
      other.bracketEnd === this.bracketEnd
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('button')
    wrapper.type = 'button'
    wrapper.className = `tarz-cm-checkbox ${this.checked ? 'is-checked' : ''}`
    wrapper.setAttribute('role', 'checkbox')
    wrapper.setAttribute('aria-checked', String(this.checked))
    wrapper.setAttribute('aria-label', this.checked ? 'Mark incomplete' : 'Mark complete')
    wrapper.setAttribute('contenteditable', 'false')

    const circle = document.createElement('span')
    circle.className = 'tarz-cm-checkbox-circle'

    if (this.checked) {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
      svg.setAttribute('width', '11')
      svg.setAttribute('height', '11')
      svg.setAttribute('viewBox', '0 0 12 12')
      svg.setAttribute('fill', 'none')
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', 'M2.4 6.2L4.9 8.7L9.6 3.5')
      path.setAttribute('stroke', 'var(--ink-inverse)')
      path.setAttribute('stroke-width', '2')
      path.setAttribute('stroke-linecap', 'round')
      path.setAttribute('stroke-linejoin', 'round')
      svg.appendChild(path)
      circle.appendChild(svg)
    }

    wrapper.appendChild(circle)

    const toggle = (e: Event) => {
      e.preventDefault()
      e.stopPropagation()
      const next = this.checked ? '- [ ]' : '- [x]'
      view.dispatch({
        changes: { from: this.bracketStart, to: this.bracketEnd, insert: next },
        userEvent: 'input.checkbox',
      })
      this.onToggle?.()
    }

    wrapper.addEventListener('mousedown', (e) => {
      e.preventDefault()
    })
    wrapper.addEventListener('click', toggle)
    return wrapper
  }

  ignoreEvent(): boolean {
    return true
  }
}

class BulletWidget extends WidgetType {
  eq(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'tarz-cm-bullet-dot'
    span.setAttribute('aria-hidden', 'true')
    return span
  }
}

const headingLineDecos = {
  1: Decoration.line({ class: 'tarz-cm-h1' }),
  2: Decoration.line({ class: 'tarz-cm-h2' }),
  3: Decoration.line({ class: 'tarz-cm-h3' }),
} as const

const quoteLineDeco = Decoration.line({ class: 'tarz-cm-quote' })
const codeFenceLineDeco = Decoration.line({ class: 'tarz-cm-codeblock-fence' })
const codeBlockLineDeco = Decoration.line({ class: 'tarz-cm-codeblock-line' })
const taskCheckedTextDeco = Decoration.mark({ class: 'tarz-cm-task-done' })
const boldItalicDeco = Decoration.mark({ class: 'tarz-cm-bold-italic' })
const boldDeco = Decoration.mark({ class: 'tarz-cm-bold' })
const italicDeco = Decoration.mark({ class: 'tarz-cm-italic' })
const strikeDeco = Decoration.mark({ class: 'tarz-cm-strike' })
const highlightDeco = Decoration.mark({ class: 'tarz-cm-highlight' })
const codeInlineDeco = Decoration.mark({ class: 'tarz-cm-inline-code' })
const mutedMarkerDeco = Decoration.mark({ class: 'tarz-cm-syntax-muted' })
const hideDeco = Decoration.replace({})

function lineHasCursor(view: EditorView, lineFrom: number, lineTo: number, readOnly?: boolean): boolean {
  if (readOnly) return false
  for (const range of view.state.selection.ranges) {
    if (range.from <= lineTo && range.to >= lineFrom) {
      return true
    }
  }
  return false
}

function buildDecorations(view: EditorView, opts: LivePreviewOptions): DecorationSet {
  const { doc } = view.state
  const entries: { from: number; to: number; deco: Decoration; priority: number }[] = []
  let inCodeBlock = false

  for (const { from: vpFrom, to: vpTo } of view.visibleRanges) {
    // Determine if we're inside a fenced code block before vpFrom
    let lineNo = doc.lineAt(vpFrom).number
    let checkLine = 1
    inCodeBlock = false
    while (checkLine < lineNo) {
      if (/^\s*```/.test(doc.line(checkLine).text)) {
        inCodeBlock = !inCodeBlock
      }
      checkLine++
    }

    const endLineNo = doc.lineAt(vpTo).number

    while (lineNo <= endLineNo) {
      const line = doc.line(lineNo)
      const text = line.text
      const isFocused = lineHasCursor(view, line.from, line.to, opts.readOnly)

      // Fenced code blocks
      if (/^\s*```/.test(text)) {
        entries.push({ from: line.from, to: line.from, deco: codeFenceLineDeco, priority: 0 })
        if (!isFocused) {
          entries.push({ from: line.from, to: line.to, deco: mutedMarkerDeco, priority: 2 })
        }
        inCodeBlock = !inCodeBlock
        lineNo++
        continue
      }

      if (inCodeBlock) {
        entries.push({ from: line.from, to: line.from, deco: codeBlockLineDeco, priority: 0 })
        lineNo++
        continue
      }

      // Headings (#, ##, ###)
      const hMatch = text.match(/^(#{1,3})(\s+)/)
      if (hMatch) {
        const level = hMatch[1].length as 1 | 2 | 3
        entries.push({
          from: line.from,
          to: line.from,
          deco: headingLineDecos[level],
          priority: 0,
        })
        const markerEnd = line.from + hMatch[0].length
        entries.push({
          from: line.from,
          to: markerEnd,
          deco: isFocused ? mutedMarkerDeco : hideDeco,
          priority: 1,
        })
      }

      // Blockquote (> )
      const qMatch = text.match(/^(\s*>\s?)/)
      if (qMatch) {
        entries.push({ from: line.from, to: line.from, deco: quoteLineDeco, priority: 0 })
        const markerEnd = line.from + qMatch[1].length
        entries.push({
          from: line.from,
          to: markerEnd,
          deco: isFocused ? mutedMarkerDeco : hideDeco,
          priority: 1,
        })
      }

      // Task checkboxes (- [ ] / - [x])
      const taskMatch = text.match(/^(\s*)([-*]\s+\[([ xX])\])(\s*)/)
      if (taskMatch) {
        const indentLen = taskMatch[1].length
        const bracketLen = taskMatch[2].length
        const checked = taskMatch[3].toLowerCase() === 'x'
        const bracketStart = line.from + indentLen
        const bracketEnd = bracketStart + bracketLen
        // Always show interactive circular checkbox inline (in Live AND Read mode)
        entries.push({
          from: bracketStart,
          to: bracketEnd,
          deco: Decoration.replace({
            widget: new CheckboxWidget(checked, bracketStart, bracketEnd, opts.onCheckboxToggle),
          }),
          priority: 1,
        })
        if (checked) {
          const textStart = bracketEnd + taskMatch[4].length
          if (textStart < line.to) {
            entries.push({
              from: textStart,
              to: line.to,
              deco: taskCheckedTextDeco,
              priority: 1,
            })
          }
        }
      } else {
        // Bullet list (-  or * )
        const bulletMatch = text.match(/^(\s*)([-*])(\s+)/)
        if (bulletMatch) {
          const start = line.from + bulletMatch[1].length
          const end = start + bulletMatch[2].length
          entries.push({
            from: start,
            to: end,
            deco: isFocused
              ? mutedMarkerDeco
              : Decoration.replace({ widget: new BulletWidget() }),
            priority: 1,
          })
        }
      }

      // Horizontal rule
      if (/^\s*([-*_]){3,}\s*$/.test(text) && !isFocused) {
        entries.push({
          from: line.from,
          to: line.to,
          deco: mutedMarkerDeco,
          priority: 1,
        })
      }

      // Inline formatting regex pass (handles nested cleanly via priority sorting)
      // Track occupied ranges so we don't overlap inline code internals with bold/italic
      const codeRanges: [number, number][] = []

      // 1) Inline code `...`
      const codeRe = /`([^`\n]+)`/g
      let cm: RegExpExecArray | null
      while ((cm = codeRe.exec(text)) !== null) {
        const start = line.from + cm.index
        const end = start + cm[0].length
        codeRanges.push([start, end])
        entries.push({ from: start + 1, to: end - 1, deco: codeInlineDeco, priority: 2 })
        if (isFocused) {
          entries.push({ from: start, to: start + 1, deco: mutedMarkerDeco, priority: 3 })
          entries.push({ from: end - 1, to: end, deco: mutedMarkerDeco, priority: 3 })
        } else {
          entries.push({ from: start, to: start + 1, deco: hideDeco, priority: 3 })
          entries.push({ from: end - 1, to: end, deco: hideDeco, priority: 3 })
        }
      }

      const overlapsCode = (s: number, e: number) =>
        codeRanges.some(([cs, ce]) => s < ce && e > cs)

      // 2) Links [text](url)
      const linkRe = /\[([^\]\n]+)\]\(([^)\n]+)\)/g
      let lm: RegExpExecArray | null
      while ((lm = linkRe.exec(text)) !== null) {
        const start = line.from + lm.index
        const end = start + lm[0].length
        if (overlapsCode(start, end)) continue
        const textStart = start + 1
        const textEnd = textStart + lm[1].length
        const safeUrl = sanitizeUrl(lm[2])
        entries.push({
          from: textStart,
          to: textEnd,
          deco: Decoration.mark({
            class: 'tarz-cm-link',
            attributes: safeUrl ? { 'data-href': safeUrl, title: safeUrl } : {},
          }),
          priority: 2,
        })
        if (isFocused) {
          entries.push({ from: start, to: textStart, deco: mutedMarkerDeco, priority: 3 })
          entries.push({ from: textEnd, to: end, deco: mutedMarkerDeco, priority: 3 })
        } else {
          entries.push({ from: start, to: textStart, deco: hideDeco, priority: 3 })
          entries.push({ from: textEnd, to: end, deco: hideDeco, priority: 3 })
        }
      }

      // 3) Symmetric inline spans
      const symPatterns: { re: RegExp; mark: number; deco: Decoration }[] = [
        { re: /\*\*\*([^\n*]+)\*\*\*/g, mark: 3, deco: boldItalicDeco },
        { re: /(?<!\*)\*\*([^\n*]+)\*\*(?!\*)/g, mark: 2, deco: boldDeco },
        { re: /(?<!\*)\*([^\n*\s][^\n*]*?[^\n*\s]|[^\n*\s])\*(?!\*)/g, mark: 1, deco: italicDeco },
        { re: /~~([^\n~]+)~~/g, mark: 2, deco: strikeDeco },
        { re: /==([^\n=]+)==/g, mark: 2, deco: highlightDeco },
      ]

      const matchedSpanRanges: [number, number][] = [...codeRanges]

      for (const { re, mark, deco } of symPatterns) {
        let m: RegExpExecArray | null
        while ((m = re.exec(text)) !== null) {
          const start = line.from + m.index
          const end = start + m[0].length
          // Skip overlapping bold/bold-italic or inline-code ranges
          if (
            matchedSpanRanges.some(
              ([rs, re2]) =>
                (start >= rs && end <= re2) || (mark === 1 && start < re2 && end > rs)
            )
          ) {
            continue
          }
          matchedSpanRanges.push([start, end])
          entries.push({ from: start + mark, to: end - mark, deco, priority: 2 })
          if (isFocused) {
            entries.push({ from: start, to: start + mark, deco: mutedMarkerDeco, priority: 3 })
            entries.push({ from: end - mark, to: end, deco: mutedMarkerDeco, priority: 3 })
          } else {
            entries.push({ from: start, to: start + mark, deco: hideDeco, priority: 3 })
            entries.push({ from: end - mark, to: end, deco: hideDeco, priority: 3 })
          }
        }
      }

      lineNo++
    }
  }

  // Sort strictly as required by RangeSetBuilder: by from asc, then startSide / priority
  entries.sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from
    if (a.priority !== b.priority) return a.priority - b.priority
    return a.to - b.to
  })

  const builder = new RangeSetBuilder<Decoration>()
  for (const e of entries) {
    // Guard against invalid ranges or duplicate replace conflicts
    if (e.from < 0 || e.to > doc.length || e.to < e.from) continue
    try {
      builder.add(e.from, e.to, e.deco)
    } catch {
      // Skip any overlapping replace conflict gracefully
    }
  }
  return builder.finish()
}

export function livePreviewExtension(opts: LivePreviewOptions = {}): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, opts)
      }
      update(update: ViewUpdate) {
        if (update.docChanged || update.selectionSet || update.viewportChanged) {
          this.decorations = buildDecorations(update.view, opts)
        }
      }
    },
    { decorations: (v) => v.decorations }
  )

  const linkClickHandler = EditorView.domEventHandlers({
    click(event) {
      const target = event.target as HTMLElement | null
      const linkEl = target?.closest?.('.tarz-cm-link') as HTMLElement | null
      if (!linkEl) return false
      const href = linkEl.getAttribute('data-href')
      if (href && (opts.readOnly || event.metaKey || event.ctrlKey || event.detail === 1)) {
        // In Read mode always open; in Live mode open when tapping link cleanly
        if (opts.readOnly) {
          event.preventDefault()
          window.open(href, '_blank', 'noopener,noreferrer')
          return true
        }
      }
      return false
    },
  })

  return [plugin, linkClickHandler]
}
