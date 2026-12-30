import { RangeSetBuilder, type Extension } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { acquireMediaUrl, extractMediaId, releaseMediaUrl } from '../lib/media'
import { sanitizeUrl } from '../lib/markdown'
import { isYouTubeStandaloneLine, type ParsedYouTube } from '../lib/youtube'

export interface InlineImageClickPayload {
  src: string
  alt: string
  mediaId: string | null
  from: number
  to: number
}

interface LivePreviewOptions {
  onCheckboxToggle?: () => void
  onImageClick?: (payload: InlineImageClickPayload) => void
  onWikiLinkClick?: (title: string) => void
  readOnly?: boolean
  manuscriptMode?: boolean
  bookIndent?: boolean
  dropCap?: boolean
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

class ImageWidget extends WidgetType {
  readonly src: string
  readonly alt: string
  readonly from: number
  readonly to: number
  readonly onImageClick?: (payload: InlineImageClickPayload) => void
  private acquiredId: string | null = null

  constructor(
    src: string,
    alt: string,
    from: number,
    to: number,
    onImageClick?: (payload: InlineImageClickPayload) => void
  ) {
    super()
    this.src = src
    this.alt = alt
    this.from = from
    this.to = to
    this.onImageClick = onImageClick
  }

  eq(other: ImageWidget): boolean {
    return (
      other.src === this.src &&
      other.alt === this.alt &&
      other.from === this.from &&
      other.to === this.to
    )
  }

  toDOM(): HTMLElement {
    const card = document.createElement('span')
    card.className = 'tarz-cm-image-card'
    card.setAttribute('contenteditable', 'false')

    const img = document.createElement('img')
    img.className = 'tarz-cm-image-el'
    img.alt = this.alt || 'image'
    img.loading = 'lazy'

    const mediaId = extractMediaId(this.src)
    if (mediaId) {
      this.acquiredId = mediaId
      void acquireMediaUrl(mediaId).then((resolved) => {
        if (resolved) {
          img.src = resolved
        } else {
          card.textContent = `[Missing image: ${this.alt || mediaId}]`
          card.classList.add('tarz-cm-image-missing')
        }
      })
    } else if (/^https?:\/\//i.test(this.src)) {
      img.src = this.src
    } else {
      card.textContent = `[Invalid image: ${this.alt || this.src}]`
      card.classList.add('tarz-cm-image-missing')
    }

    card.appendChild(img)
    card.addEventListener('mousedown', (e) => e.preventDefault())
    card.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      this.onImageClick?.({
        src: this.src,
        alt: this.alt,
        mediaId,
        from: this.from,
        to: this.to,
      })
    })
    return card
  }

  destroy(): void {
    if (this.acquiredId) {
      releaseMediaUrl(this.acquiredId)
      this.acquiredId = null
    }
  }

  ignoreEvent(): boolean {
    return true
  }
}

class YouTubeWidget extends WidgetType {
  readonly info: ParsedYouTube
  readonly lineFrom: number
  readonly lineTo: number
  readonly readOnly: boolean

  constructor(info: ParsedYouTube, lineFrom: number, lineTo: number, readOnly: boolean) {
    super()
    this.info = info
    this.lineFrom = lineFrom
    this.lineTo = lineTo
    this.readOnly = readOnly
  }

  eq(other: YouTubeWidget): boolean {
    return (
      other.info.id === this.info.id &&
      other.info.startSeconds === this.info.startSeconds &&
      other.lineFrom === this.lineFrom &&
      other.lineTo === this.lineTo &&
      other.readOnly === this.readOnly
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const card = document.createElement('span')
    card.className = 'tarz-cm-yt-card'
    card.setAttribute('contenteditable', 'false')

    const playBtn = document.createElement('button')
    playBtn.type = 'button'
    playBtn.className = 'tarz-cm-yt-btn'
    playBtn.setAttribute('aria-label', 'Play YouTube video')

    const img = document.createElement('img')
    img.className = 'tarz-cm-yt-thumb'
    img.src = this.info.thumbnailUrl
    img.alt = 'YouTube thumbnail'
    img.loading = 'lazy'
    playBtn.appendChild(img)

    const scrim = document.createElement('span')
    scrim.className = 'tarz-cm-yt-scrim'
    const playCircle = document.createElement('span')
    playCircle.className = 'tarz-cm-yt-play'
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('width', '20')
    svg.setAttribute('height', '20')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'currentColor')
    svg.style.marginLeft = '2px'
    const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon')
    polygon.setAttribute('points', '6 4 20 12 6 20 6 4')
    svg.appendChild(polygon)
    playCircle.appendChild(svg)
    scrim.appendChild(playCircle)
    playBtn.appendChild(scrim)

    playBtn.addEventListener('mousedown', (e) => e.preventDefault())
    playBtn.addEventListener('click', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const iframe = document.createElement('iframe')
      iframe.className = 'tarz-cm-yt-iframe'
      iframe.src = this.info.embedUrl
      iframe.title = 'YouTube video player'
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture'
      iframe.allowFullscreen = true
      iframe.loading = 'lazy'
      card.innerHTML = ''
      card.appendChild(iframe)
    })

    const actions = document.createElement('span')
    actions.className = 'tarz-cm-yt-actions'

    if (!this.readOnly) {
      const editBtn = document.createElement('button')
      editBtn.type = 'button'
      editBtn.className = 'tarz-cm-yt-pill'
      editBtn.textContent = 'Edit URL'
      editBtn.addEventListener('mousedown', (e) => e.preventDefault())
      editBtn.addEventListener('click', (e) => {
        e.preventDefault()
        e.stopPropagation()
        view.dispatch({
          selection: { anchor: this.lineTo },
          scrollIntoView: true,
        })
        view.focus()
      })
      actions.appendChild(editBtn)
    }

    const openLink = document.createElement('a')
    openLink.className = 'tarz-cm-yt-pill'
    openLink.href = this.info.canonicalUrl
    openLink.target = '_blank'
    openLink.rel = 'noopener noreferrer'
    openLink.textContent = 'Open'
    openLink.addEventListener('mousedown', (e) => e.stopPropagation())
    openLink.addEventListener('click', (e) => e.stopPropagation())
    actions.appendChild(openLink)

    card.appendChild(playBtn)
    card.appendChild(actions)
    return card
  }

  ignoreEvent(): boolean {
    return true
  }
}

class SceneBreakWidget extends WidgetType {
  eq(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'tarz-cm-scenebreak-glyph'
    span.textContent = '•  •  •'
    span.setAttribute('aria-hidden', 'true')
    return span
  }
}

class CalloutLabelWidget extends WidgetType {
  readonly label: string

  constructor(label: string) {
    super()
    this.label = label
  }

  eq(other: CalloutLabelWidget): boolean {
    return other.label === this.label
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.textContent = `${this.label.toUpperCase()}  `
    span.style.fontSize = '0.72em'
    span.style.fontWeight = '700'
    span.style.letterSpacing = '0.07em'
    span.style.opacity = '0.78'
    return span
  }
}

const headingLineDecos = {
  1: Decoration.line({ class: 'tarz-cm-h1' }),
  2: Decoration.line({ class: 'tarz-cm-h2' }),
  3: Decoration.line({ class: 'tarz-cm-h3' }),
} as const

const quoteLineDeco = Decoration.line({ class: 'tarz-cm-quote' })
const sceneBreakLineDeco = Decoration.line({ class: 'tarz-cm-scenebreak' })
const indentedBlockLineDeco = Decoration.line({ class: 'tarz-cm-indented-block' })
const noIndentLineDeco = Decoration.line({ class: 'tarz-cm-no-indent' })
const dropCapLineDeco = Decoration.line({ class: 'tarz-cm-dropcap tarz-cm-no-indent' })
const calloutLineDecos: Record<string, Decoration> = {
  note: Decoration.line({ class: 'tarz-cm-callout tarz-cm-callout-note' }),
  tip: Decoration.line({ class: 'tarz-cm-callout tarz-cm-callout-tip' }),
  warning: Decoration.line({ class: 'tarz-cm-callout tarz-cm-callout-warning' }),
  quote: Decoration.line({ class: 'tarz-cm-callout tarz-cm-callout-quote' }),
}
const codeFenceLineDeco = Decoration.line({ class: 'tarz-cm-codeblock-fence' })
const codeBlockLineDeco = Decoration.line({ class: 'tarz-cm-codeblock-line' })
const taskCheckedTextDeco = Decoration.mark({ class: 'tarz-cm-task-done' })
const boldItalicDeco = Decoration.mark({ class: 'tarz-cm-bold-italic' })
const boldDeco = Decoration.mark({ class: 'tarz-cm-bold' })
const italicDeco = Decoration.mark({ class: 'tarz-cm-italic' })
const strikeDeco = Decoration.mark({ class: 'tarz-cm-strike' })
const highlightDecos: Record<string, Decoration> = {
  amber: Decoration.mark({ class: 'tarz-cm-hl-amber' }),
  sage: Decoration.mark({ class: 'tarz-cm-hl-sage' }),
  coral: Decoration.mark({ class: 'tarz-cm-hl-coral' }),
  sky: Decoration.mark({ class: 'tarz-cm-hl-sky' }),
  lavender: Decoration.mark({ class: 'tarz-cm-hl-lavender' }),
  sand: Decoration.mark({ class: 'tarz-cm-hl-sand' }),
}
const codeInlineDeco = Decoration.mark({ class: 'tarz-cm-inline-code' })
const mutedMarkerDeco = Decoration.mark({ class: 'tarz-cm-syntax-muted' })
const hideDeco = Decoration.replace({})

function rangeHasCursor(view: EditorView, from: number, to: number, readOnly?: boolean): boolean {
  if (readOnly) return false
  for (const range of view.state.selection.ranges) {
    if (range.from <= to && range.to >= from) {
      return true
    }
  }
  return false
}

function buildDecorations(view: EditorView, opts: LivePreviewOptions): DecorationSet {
  const { doc } = view.state
  const entries: { from: number; to: number; deco: Decoration; priority: number }[] = []

  // Quick check whether the document even contains a code fence before scanning backward
  const hasFences =
    view.visibleRanges.some((r) => doc.sliceString(r.from, r.to).includes('```')) ||
    doc.sliceString(0, view.visibleRanges[0]?.from ?? 0).includes('```')

  for (const { from: vpFrom, to: vpTo } of view.visibleRanges) {
    let lineNo = doc.lineAt(vpFrom).number
    let inCodeBlock = false
    let afterBreakOrHeading = lineNo === 1
    let allowDropCap = lineNo === 1

    if (hasFences && lineNo > 1) {
      for (let i = 1; i < lineNo; i++) {
        if (/^\s*```/.test(doc.line(i).text)) {
          inCodeBlock = !inCodeBlock
        }
      }
    }

    const endLineNo = doc.lineAt(vpTo).number

    while (lineNo <= endLineNo) {
      const line = doc.line(lineNo)
      const text = line.text
      const isLineFocused = rangeHasCursor(view, line.from, line.to, opts.readOnly)

      // Fenced code blocks
      if (/^\s*```/.test(text)) {
        entries.push({ from: line.from, to: line.from, deco: codeFenceLineDeco, priority: 0 })
        if (!isLineFocused) {
          entries.push({ from: line.from, to: line.to, deco: mutedMarkerDeco, priority: 2 })
        }
        inCodeBlock = !inCodeBlock
        afterBreakOrHeading = true
        allowDropCap = false
        lineNo++
        continue
      }

      if (inCodeBlock) {
        entries.push({ from: line.from, to: line.from, deco: codeBlockLineDeco, priority: 0 })
        lineNo++
        continue
      }

      // Empty line keeps break/heading flag for manuscript mode
      if (!text.trim()) {
        lineNo++
        continue
      }

      // Standalone YouTube URL or ![yt](url) facade
      const ytInfo = isYouTubeStandaloneLine(text)
      if (ytInfo) {
        if (!isLineFocused) {
          entries.push({
            from: line.from,
            to: line.to,
            deco: Decoration.replace({
              widget: new YouTubeWidget(ytInfo, line.from, line.to, Boolean(opts.readOnly)),
            }),
            priority: 2,
          })
          afterBreakOrHeading = true
          allowDropCap = false
          lineNo++
          continue
        } else {
          entries.push({ from: line.from, to: line.to, deco: mutedMarkerDeco, priority: 2 })
        }
      }

      // Ornamental Scene Break (***, ---, ___)
      if (/^\s*([-*_]){3,}\s*$/.test(text)) {
        entries.push({ from: line.from, to: line.from, deco: sceneBreakLineDeco, priority: 0 })
        if (!isLineFocused) {
          entries.push({
            from: line.from,
            to: line.to,
            deco: Decoration.replace({ widget: new SceneBreakWidget() }),
            priority: 2,
          })
        } else {
          entries.push({ from: line.from, to: line.to, deco: mutedMarkerDeco, priority: 1 })
        }
        afterBreakOrHeading = true
        allowDropCap = Boolean(opts.dropCap)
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
          deco: isLineFocused ? mutedMarkerDeco : hideDeco,
          priority: 1,
        })
        afterBreakOrHeading = true
        allowDropCap = level === 1 && Boolean(opts.dropCap)
        lineNo++
        continue
      }

      // Obsidian Callouts (> [!note] / [!tip] / [!quote] / [!warning])
      const calloutMatch = text.match(/^(\s*>\s*)\[!(note|tip|quote|warning)\]\s*/i)
      if (calloutMatch) {
        const kind = calloutMatch[2].toLowerCase()
        entries.push({
          from: line.from,
          to: line.from,
          deco: calloutLineDecos[kind] ?? calloutLineDecos.note,
          priority: 0,
        })
        const markerEnd = line.from + calloutMatch[0].length
        entries.push({
          from: line.from,
          to: markerEnd,
          deco: isLineFocused
            ? mutedMarkerDeco
            : Decoration.replace({ widget: new CalloutLabelWidget(kind) }),
          priority: 1,
        })
        afterBreakOrHeading = true
        allowDropCap = false
      } else {
        // Blockquote (> )
        const qMatch = text.match(/^(\s*>\s?)/)
        if (qMatch) {
          entries.push({ from: line.from, to: line.from, deco: quoteLineDeco, priority: 0 })
          const markerEnd = line.from + qMatch[1].length
          entries.push({
            from: line.from,
            to: markerEnd,
            deco: isLineFocused ? mutedMarkerDeco : hideDeco,
            priority: 1,
          })
          afterBreakOrHeading = true
          allowDropCap = false
        }
      }

      // 4-space indented standalone block (NOT a list or task item)
      const isListOrTask = /^\s*([-*]\s+|\d+\.\s+)/.test(text)
      const indentSpacesMatch = text.match(/^( {4,})/)
      if (indentSpacesMatch && !isListOrTask && !text.trimStart().startsWith('>')) {
        entries.push({ from: line.from, to: line.from, deco: indentedBlockLineDeco, priority: 0 })
        if (!isLineFocused) {
          entries.push({
            from: line.from,
            to: line.from + indentSpacesMatch[1].length,
            deco: hideDeco,
            priority: 1,
          })
        } else {
          entries.push({
            from: line.from,
            to: line.from + indentSpacesMatch[1].length,
            deco: mutedMarkerDeco,
            priority: 1,
          })
        }
        afterBreakOrHeading = true
        allowDropCap = false
      } else if (isListOrTask && indentSpacesMatch) {
        // Visually nest 4-space indented lists / tasks
        const levels = Math.min(4, Math.floor(indentSpacesMatch[1].length / 4))
        entries.push({
          from: line.from,
          to: line.from,
          deco: Decoration.line({
            class: 'tarz-cm-no-indent',
            attributes: { style: `padding-left: ${levels * 1.5}em` },
          }),
          priority: 0,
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
        entries.push({
          from: line.from,
          to: line.from,
          deco: noIndentLineDeco,
          priority: 0,
        })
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
        afterBreakOrHeading = false
        allowDropCap = false
      } else {
        // Bullet list (- or * )
        const bulletMatch = text.match(/^(\s*)([-*])(\s+)/)
        if (bulletMatch) {
          entries.push({ from: line.from, to: line.from, deco: noIndentLineDeco, priority: 0 })
          const start = line.from + bulletMatch[1].length
          const end = start + bulletMatch[2].length
          entries.push({
            from: start,
            to: end,
            deco: isLineFocused
              ? mutedMarkerDeco
              : Decoration.replace({ widget: new BulletWidget() }),
            priority: 1,
          })
          afterBreakOrHeading = false
          allowDropCap = false
        } else if (opts.manuscriptMode && !calloutMatch && !indentSpacesMatch && !text.trimStart().startsWith('>')) {
          // Regular paragraph in Manuscript Mode
          if (afterBreakOrHeading) {
            entries.push({
              from: line.from,
              to: line.from,
              deco: allowDropCap && opts.dropCap ? dropCapLineDeco : noIndentLineDeco,
              priority: 0,
            })
            afterBreakOrHeading = false
            allowDropCap = false
          }
        } else {
          afterBreakOrHeading = false
          allowDropCap = false
        }
      }

      const occupiedRanges: [number, number][] = []
      const overlaps = (s: number, e: number) =>
        occupiedRanges.some(([cs, ce]) => s < ce && e > cs)

      // 1) Inline images ![alt](tarz-media://id or https://...)
      const imgRe = /!\[([^\]]*)\]\(([^)\s]+)\)/g
      let im: RegExpExecArray | null
      while ((im = imgRe.exec(text)) !== null) {
        const start = line.from + im.index
        const end = start + im[0].length
        const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
        occupiedRanges.push([start, end])
        if (!spanFocused) {
          entries.push({
            from: start,
            to: end,
            deco: Decoration.replace({
              widget: new ImageWidget(im[2], im[1], start, end, opts.onImageClick),
            }),
            priority: 2,
          })
        } else {
          entries.push({ from: start, to: end, deco: mutedMarkerDeco, priority: 2 })
        }
      }

      // 2) Inline code `...`
      const codeRe = /`([^`\n]+)`/g
      let cm: RegExpExecArray | null
      while ((cm = codeRe.exec(text)) !== null) {
        const start = line.from + cm.index
        const end = start + cm[0].length
        if (overlaps(start, end)) continue
        const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
        occupiedRanges.push([start, end])
        entries.push({ from: start + 1, to: end - 1, deco: codeInlineDeco, priority: 2 })
        const mDeco = spanFocused ? mutedMarkerDeco : hideDeco
        entries.push({ from: start, to: start + 1, deco: mDeco, priority: 3 })
        entries.push({ from: end - 1, to: end, deco: mDeco, priority: 3 })
      }

      // 3) Theme-adaptive <mark data-hl="color">text</mark> highlights
      const markTagRe = /<mark\s+data-hl="(amber|sage|coral|sky|lavender|sand)">([^<\n]+)<\/mark>/gi
      let mk: RegExpExecArray | null
      while ((mk = markTagRe.exec(text)) !== null) {
        const start = line.from + mk.index
        const end = start + mk[0].length
        if (overlaps(start, end)) continue
        const colorKey = mk[1].toLowerCase()
        const openTagLen = `<mark data-hl="${mk[1]}">`.length
        const closeTagLen = '</mark>'.length
        const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
        occupiedRanges.push([start, end])
        entries.push({
          from: start + openTagLen,
          to: end - closeTagLen,
          deco: highlightDecos[colorKey] ?? highlightDecos.amber,
          priority: 2,
        })
        const mDeco = spanFocused ? mutedMarkerDeco : hideDeco
        entries.push({ from: start, to: start + openTagLen, deco: mDeco, priority: 3 })
        entries.push({ from: end - closeTagLen, to: end, deco: mDeco, priority: 3 })
      }

      // 4) [[Wiki-Links]]
      const wikiRe = /\[\[([^\]\n]+)\]\]/g
      let wm: RegExpExecArray | null
      while ((wm = wikiRe.exec(text)) !== null) {
        const start = line.from + wm.index
        const end = start + wm[0].length
        if (overlaps(start, end)) continue
        const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
        occupiedRanges.push([start, end])
        const innerStart = start + 2
        const innerEnd = end - 2
        entries.push({
          from: innerStart,
          to: innerEnd,
          deco: Decoration.mark({
            class: 'tarz-cm-wikilink',
            attributes: { 'data-wiki': wm[1].trim() },
          }),
          priority: 2,
        })
        const mDeco = spanFocused ? mutedMarkerDeco : hideDeco
        entries.push({ from: start, to: innerStart, deco: mDeco, priority: 3 })
        entries.push({ from: innerEnd, to: end, deco: mDeco, priority: 3 })
      }

      // 5) Links [text](url)
      const linkRe = /(?<!!)\[([^\]\n]+)\]\(([^)\n]+)\)/g
      let lm: RegExpExecArray | null
      while ((lm = linkRe.exec(text)) !== null) {
        const start = line.from + lm.index
        const end = start + lm[0].length
        if (overlaps(start, end)) continue
        const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
        occupiedRanges.push([start, end])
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
        const mDeco = spanFocused ? mutedMarkerDeco : hideDeco
        entries.push({ from: start, to: textStart, deco: mDeco, priority: 3 })
        entries.push({ from: textEnd, to: end, deco: mDeco, priority: 3 })
      }

      // 6) Symmetric inline spans (==highlight== defaults to Amber)
      const symPatterns: { re: RegExp; mark: number; deco: Decoration }[] = [
        { re: /\*\*\*([^\n*]+)\*\*\*/g, mark: 3, deco: boldItalicDeco },
        { re: /(?<!\*)\*\*([^\n*]+)\*\*(?!\*)/g, mark: 2, deco: boldDeco },
        { re: /(?<!\*)\*([^\n*\s][^\n*]*?[^\n*\s]|[^\n*\s])\*(?!\*)/g, mark: 1, deco: italicDeco },
        { re: /~~([^\n~]+)~~/g, mark: 2, deco: strikeDeco },
        { re: /==([^\n=]+)==/g, mark: 2, deco: highlightDecos.amber },
      ]

      const matchedSpanRanges: [number, number][] = [...occupiedRanges]

      for (const { re, mark, deco } of symPatterns) {
        let m: RegExpExecArray | null
        while ((m = re.exec(text)) !== null) {
          const start = line.from + m.index
          const end = start + m[0].length
          if (
            matchedSpanRanges.some(
              ([rs, re2]) =>
                (start >= rs && end <= re2) || (mark === 1 && start < re2 && end > rs)
            )
          ) {
            continue
          }
          const spanFocused = rangeHasCursor(view, start, end, opts.readOnly)
          matchedSpanRanges.push([start, end])
          entries.push({ from: start + mark, to: end - mark, deco, priority: 2 })
          const mDeco = spanFocused ? mutedMarkerDeco : hideDeco
          entries.push({ from: start, to: start + mark, deco: mDeco, priority: 3 })
          entries.push({ from: end - mark, to: end, deco: mDeco, priority: 3 })
        }
      }

      lineNo++
    }
  }

  entries.sort((a, b) => {
    if (a.from !== b.from) return a.from - b.from
    if (a.priority !== b.priority) return a.priority - b.priority
    return a.to - b.to
  })

  const builder = new RangeSetBuilder<Decoration>()
  for (const e of entries) {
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

  const clickHandler = EditorView.domEventHandlers({
    click(event) {
      const target = event.target as HTMLElement | null
      const wikiEl = target?.closest?.('.tarz-cm-wikilink') as HTMLElement | null
      if (wikiEl) {
        const title = wikiEl.getAttribute('data-wiki')
        if (title) {
          event.preventDefault()
          opts.onWikiLinkClick?.(title)
          return true
        }
      }
      const linkEl = target?.closest?.('.tarz-cm-link') as HTMLElement | null
      if (linkEl) {
        const href = linkEl.getAttribute('data-href')
        if (href && (opts.readOnly || event.metaKey || event.ctrlKey)) {
          event.preventDefault()
          window.open(href, '_blank', 'noopener,noreferrer')
          return true
        }
      }
      return false
    },
  })

  return [plugin, clickHandler]
}
