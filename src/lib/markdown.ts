/**
 * Safe lightweight Markdown parsing & checklist helpers for Tarz.
 * Produces structured AST blocks rendered via React elements (zero dangerouslySetInnerHTML).
 */

export interface ChecklistItem {
  lineIndex: number
  text: string
  checked: boolean
}

export function extractChecklistItems(markdown: string): ChecklistItem[] {
  const lines = markdown.split(/\r?\n/)
  const items: ChecklistItem[] = []
  let inCodeBlock = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*```/.test(line)) {
      inCodeBlock = !inCodeBlock
      continue
    }
    if (inCodeBlock) continue
    const match = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/)
    if (match) {
      items.push({
        lineIndex: i,
        checked: match[1].toLowerCase() === 'x',
        text: match[2],
      })
    }
  }
  return items
}

export function getChecklistProgress(markdown: string): { total: number; done: number } {
  const items = extractChecklistItems(markdown)
  if (items.length === 0) return { total: 0, done: 0 }
  const done = items.filter((i) => i.checked).length
  return { total: items.length, done }
}

/**
 * Toggle a markdown checkbox line (`- [ ] ` <-> `- [x] `) at the given line index.
 */
export function toggleMarkdownCheckboxLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split(/\r?\n/)
  const line = lines[lineIndex]
  if (line === undefined) return markdown
  const match = line.match(/^(\s*[-*]\s+\[)([ xX])(\]\s*.*)$/)
  if (!match) return markdown
  const nextMark = match[2].toLowerCase() === 'x' ? ' ' : 'x'
  lines[lineIndex] = `${match[1]}${nextMark}${match[3]}`
  return lines.join('\n')
}

export function stripMarkdownForPreview(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '[Image]')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+\[[ xX]\]\s+/gm, '☐ ')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*>\s+/gm, '')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface OutlineHeading {
  level: 1 | 2 | 3
  text: string
  line: number // 1-indexed CM6 line number
}

export function extractHeadings(markdown: string): OutlineHeading[] {
  const lines = markdown.split(/\r?\n/)
  const out: OutlineHeading[] = []
  let inCode = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^\s*```/.test(line)) {
      inCode = !inCode
      continue
    }
    if (inCode) continue
    const m = line.match(/^(#{1,3})\s+(.+)$/)
    if (m) {
      out.push({
        level: m[1].length as 1 | 2 | 3,
        text: m[2].trim(),
        line: i + 1,
      })
    }
  }
  return out
}

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; key: string }
  | { type: 'code'; lang: string; code: string; key: string }
  | { type: 'quote'; text: string; key: string }
  | { type: 'hr'; key: string }
  | { type: 'task'; lineIndex: number; checked: boolean; text: string; key: string }
  | { type: 'bullet'; text: string; key: string }
  | { type: 'ordered'; num: string; text: string; key: string }
  | { type: 'paragraph'; text: string; key: string }
  | { type: 'blank'; key: string }

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.split(/\r?\n/)
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block
    const fenceMatch = line.match(/^\s*```(\w*)\s*$/)
    if (fenceMatch) {
      const lang = fenceMatch[1] || ''
      const codeLines: string[] = []
      const start = i
      i++
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i])
        i++
      }
      if (i < lines.length) i++
      blocks.push({ type: 'code', lang, code: codeLines.join('\n'), key: `code_${start}` })
      continue
    }

    // Blank line
    if (!line.trim()) {
      blocks.push({ type: 'blank', key: `blank_${i}` })
      i++
      continue
    }

    // Horizontal rule
    if (/^\s*([-*_]){3,}\s*$/.test(line)) {
      blocks.push({ type: 'hr', key: `hr_${i}` })
      i++
      continue
    }

    // Headings
    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/)
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3
      blocks.push({ type: 'heading', level, text: headingMatch[2], key: `h_${i}` })
      i++
      continue
    }

    // Task checkbox
    const taskMatch = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/)
    if (taskMatch) {
      blocks.push({
        type: 'task',
        lineIndex: i,
        checked: taskMatch[1].toLowerCase() === 'x',
        text: taskMatch[2],
        key: `task_${i}`,
      })
      i++
      continue
    }

    // Bullet item
    const bulletMatch = line.match(/^\s*[-*]\s+(.+)$/)
    if (bulletMatch) {
      blocks.push({ type: 'bullet', text: bulletMatch[1], key: `b_${i}` })
      i++
      continue
    }

    // Ordered item
    const orderedMatch = line.match(/^\s*(\d+)\.\s+(.+)$/)
    if (orderedMatch) {
      blocks.push({ type: 'ordered', num: orderedMatch[1], text: orderedMatch[2], key: `o_${i}` })
      i++
      continue
    }

    // Blockquote
    const quoteMatch = line.match(/^\s*>\s?(.*)$/)
    if (quoteMatch) {
      const start = i
      const quoteLines = [quoteMatch[1]]
      i++
      while (i < lines.length && /^\s*>\s?(.*)$/.test(lines[i])) {
        const m = lines[i].match(/^\s*>\s?(.*)$/)
        quoteLines.push(m ? m[1] : '')
        i++
      }
      blocks.push({ type: 'quote', text: quoteLines.join('\n'), key: `q_${start}` })
      continue
    }

    // Regular paragraph (group adjacent plain lines)
    const start = i
    const paraLines = [line]
    i++
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|```|\s*[-*]\s+|\s*\d+\.\s+|\s*>\s?|\s*([-*_]){3,}\s*$)/.test(lines[i])
    ) {
      paraLines.push(lines[i])
      i++
    }
    blocks.push({ type: 'paragraph', text: paraLines.join('\n'), key: `p_${start}` })
  }

  return blocks
}

export function sanitizeUrl(url: string): string | null {
  const trimmed = url.trim()
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return trimmed
  return null
}

/**
 * Simple YAML frontmatter parser used during .md / .zip import.
 */
export function parseFrontmatter(content: string): {
  meta: Record<string, string | string[] | boolean | number>
  body: string
} {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: content }
  const rawYaml = match[1]
  const body = match[2]
  const meta: Record<string, string | string[] | boolean | number> = {}

  for (const line of rawYaml.split(/\r?\n/)) {
    const colonIdx = line.indexOf(':')
    if (colonIdx === -1) continue
    const key = line.slice(0, colonIdx).trim()
    let val = line.slice(colonIdx + 1).trim()
    if (!key) continue

    if (val.startsWith('[') && val.endsWith(']')) {
      meta[key] = val
        .slice(1, -1)
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    } else if (val === 'true' || val === 'false') {
      meta[key] = val === 'true'
    } else if (/^\d+$/.test(val)) {
      meta[key] = Number(val)
    } else {
      val = val.replace(/^["']|["']$/g, '')
      meta[key] = val
    }
  }
  return { meta, body }
}
