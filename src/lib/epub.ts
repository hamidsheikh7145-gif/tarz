import type { Note } from '../db/database'
import { triggerBlobDownload } from './backup'
import { parseMarkdownBlocks } from './markdown'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s-_]/g, '')
      .replace(/\s+/g, '-')
      .slice(0, 48) || 'tarz-book'
  )
}

function formatInlineXhtml(text: string): string {
  let out = escapeXml(text)
  // Named highlight marks: <mark data-hl="sage">...</mark>
  out = out.replace(
    /&lt;mark\s+data-hl=&quot;(amber|sage|coral|sky|lavender|sand)&quot;&gt;([\s\S]*?)&lt;\/mark&gt;/gi,
    '<mark class="hl-$1">$2</mark>'
  )
  // Default ==highlight==
  out = out.replace(/==([^=\n]+)==/g, '<mark class="hl-amber">$1</mark>')
  // Bold + italic
  out = out.replace(/\*\*\*([^*\n]+)\*\*\*/g, '<strong><em>$1</em></strong>')
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  out = out.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
  out = out.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>')
  return out
}

function markdownToChapterXhtml(body: string, bookIndent: boolean, dropCap: boolean): string {
  const blocks = parseMarkdownBlocks(body)
  const parts: string[] = []
  let afterBreakOrHeading = true

  for (const b of blocks) {
    if (b.type === 'heading') {
      const tag = `h${Math.min(3, Math.max(1, b.level))}`
      parts.push(`<${tag} class="chapter-h${b.level}">${formatInlineXhtml(b.text)}</${tag}>`)
      afterBreakOrHeading = true
    } else if (b.type === 'hr') {
      parts.push('<div class="scene-break">&#8226;&#160;&#160;&#8226;&#160;&#160;&#8226;</div>')
      afterBreakOrHeading = true
    } else if (b.type === 'quote') {
      parts.push(`<blockquote><p>${formatInlineXhtml(b.text)}</p></blockquote>`)
      afterBreakOrHeading = true
    } else if (b.type === 'code') {
      parts.push(`<pre><code>${escapeXml(b.code)}</code></pre>`)
      afterBreakOrHeading = true
    } else if (b.type === 'bullet') {
      parts.push(`<p class="list-item">&#8226; ${formatInlineXhtml(b.text)}</p>`)
      afterBreakOrHeading = false
    } else if (b.type === 'ordered') {
      parts.push(`<p class="list-item">${escapeXml(b.num)}. ${formatInlineXhtml(b.text)}</p>`)
      afterBreakOrHeading = false
    } else if (b.type === 'task') {
      parts.push(
        `<p class="list-item">${b.checked ? '&#9745;' : '&#9744;'} ${formatInlineXhtml(b.text)}</p>`
      )
      afterBreakOrHeading = false
    } else if (b.type === 'paragraph') {
      const cls: string[] = []
      if (bookIndent && !afterBreakOrHeading) cls.push('indent')
      if (dropCap && afterBreakOrHeading && parts.length <= 2) cls.push('drop-cap')
      const classAttr = cls.length ? ` class="${cls.join(' ')}"` : ''
      parts.push(`<p${classAttr}>${formatInlineXhtml(b.text)}</p>`)
      afterBreakOrHeading = false
    }
  }

  return parts.join('\n')
}

const BOOK_CSS = `
body {
  font-family: Georgia, "Times New Roman", serif;
  line-height: 1.68;
  color: #171B2A;
  margin: 0;
  padding: 5% 6%;
}
h1.chapter-title, h1.chapter-h1 {
  text-align: center;
  font-size: 1.65em;
  font-weight: 600;
  margin: 2.2em 0 1.4em;
  letter-spacing: -0.015em;
}
h2.chapter-h2 {
  text-align: center;
  font-size: 1.25em;
  font-weight: 600;
  margin: 1.6em 0 0.8em;
}
h3.chapter-h3 {
  font-size: 1.05em;
  font-weight: 600;
  margin: 1.2em 0 0.6em;
}
p {
  margin: 0 0 0.65em;
  text-align: justify;
  hyphens: auto;
}
p.indent {
  text-indent: 1.75em;
  margin-bottom: 0.2em;
}
p.drop-cap::first-letter {
  font-size: 2.8em;
  float: left;
  line-height: 0.86;
  padding-right: 0.14em;
  padding-top: 0.06em;
  font-weight: 600;
}
.scene-break {
  text-align: center;
  margin: 1.8em 0;
  color: #667085;
  letter-spacing: 0.2em;
}
blockquote {
  border-left: 3px solid #F06449;
  margin: 1em 0;
  padding: 0.2em 0 0.2em 1em;
  font-style: italic;
  color: #4A5568;
}
pre {
  background: #F2F5F9;
  padding: 0.8em 1em;
  border-radius: 6px;
  font-family: monospace;
  font-size: 0.86em;
  white-space: pre-wrap;
}
code {
  font-family: monospace;
  font-size: 0.88em;
}
p.list-item {
  text-align: left;
  margin-left: 1em;
}
mark.hl-amber { background: #F5EFA8; }
mark.hl-sage { background: #D7ECDC; }
mark.hl-coral { background: #FBD9D2; }
mark.hl-sky { background: #D6E9FA; }
mark.hl-lavender { background: #E6DDF7; }
mark.hl-sand { background: #EDE2CF; }
`

export async function exportEpubBook(options: {
  bookTitle: string
  notes: Note[]
  author?: string
  bookIndent?: boolean
  dropCap?: boolean
}): Promise<number> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()

  const bookTitle = options.bookTitle.trim() || 'Tarz Manuscript'
  const author = options.author?.trim() || 'Tarz Author'
  const bookId = `urn:uuid:tarz-${Date.now()}`
  const chapters = options.notes.length > 0 ? options.notes : []

  // mimetype MUST be stored uncompressed as the first entry
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`
  )

  zip.file('OEBPS/style.css', BOOK_CSS)

  const manifestItems: string[] = [
    '<item id="style" href="style.css" media-type="text/css"/>',
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
  ]
  const spineItems: string[] = []
  const navLinks: string[] = []

  chapters.forEach((ch, idx) => {
    const chNum = idx + 1
    const fileName = `chapter-${chNum}.xhtml`
    const chTitle = ch.title.trim() || `Chapter ${chNum}`
    const useIndent = options.bookIndent ?? ch.bookIndent ?? true
    const useDropCap = options.dropCap ?? ch.dropCap ?? false

    manifestItems.push(`<item id="ch${chNum}" href="${fileName}" media-type="application/xhtml+xml"/>`)
    spineItems.push(`<itemref idref="ch${chNum}"/>`)
    navLinks.push(`<li><a href="${fileName}">${escapeXml(chTitle)}</a></li>`)

    const bodyHtml = markdownToChapterXhtml(ch.body, useIndent, useDropCap)
    zip.file(
      `OEBPS/${fileName}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(chTitle)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1 class="chapter-title">${escapeXml(chTitle)}</h1>
  ${bodyHtml}
</body>
</html>`
    )
  })

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>Table of Contents</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1 class="chapter-title">${escapeXml(bookTitle)}</h1>
    <ol>
      ${navLinks.join('\n      ')}
    </ol>
  </nav>
</body>
</html>`
  )

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="pub-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="pub-id">${escapeXml(bookId)}</dc:identifier>
    <dc:title>${escapeXml(bookTitle)}</dc:title>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta>
  </metadata>
  <manifest>
    ${manifestItems.join('\n    ')}
  </manifest>
  <spine>
    ${spineItems.join('\n    ')}
  </spine>
</package>`
  )

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  })
  await triggerBlobDownload(blob, `${slugify(bookTitle)}.epub`)
  return chapters.length
}
