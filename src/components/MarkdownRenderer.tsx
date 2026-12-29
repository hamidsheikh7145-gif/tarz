import React from 'react'
import { motion } from 'framer-motion'
import { parseMarkdownBlocks, sanitizeUrl } from '../lib/markdown'
import { AnimatedCheckbox } from './AnimatedCheckbox'

interface MarkdownRendererProps {
  content: string
  onToggleCheckbox?: (lineIndex: number) => void
  haptics?: boolean
  style?: React.CSSProperties
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  // Tokenize: code, link, bold, highlight, italic, strikethrough
  const pattern =
    /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|==[^=]+==|~~[^~]+~~|\*[^*\n]+\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let tokenIdx = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const k = `${keyPrefix}_${tokenIdx++}`

    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={k}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={k}>{renderInline(token.slice(2, -2), `${k}_b`)}</strong>)
    } else if (token.startsWith('==') && token.endsWith('==')) {
      nodes.push(<mark key={k}>{renderInline(token.slice(2, -2), `${k}_m`)}</mark>)
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(<del key={k}>{renderInline(token.slice(2, -2), `${k}_d`)}</del>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={k}>{renderInline(token.slice(1, -1), `${k}_i`)}</em>)
    } else if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
      if (linkMatch) {
        const safe = sanitizeUrl(linkMatch[2])
        if (safe) {
          nodes.push(
            <a key={k} href={safe} target="_blank" rel="noopener noreferrer">
              {linkMatch[1]}
            </a>
          )
        } else {
          nodes.push(linkMatch[1])
        }
      } else {
        nodes.push(token)
      }
    } else {
      nodes.push(token)
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

export function MarkdownRenderer({
  content,
  onToggleCheckbox,
  haptics = true,
  style,
}: MarkdownRendererProps) {
  if (!content.trim()) {
    return (
      <p className="text-[15px] italic" style={{ color: 'var(--ink-tertiary)' }}>
        Nothing written yet. Switch to Edit to start capturing thoughts.
      </p>
    )
  }

  const blocks = parseMarkdownBlocks(content)

  return (
    <div className="markdown-body selectable-text" style={style}>
      {blocks.map((block) => {
        switch (block.type) {
          case 'blank':
            return <div key={block.key} className="h-2.5" />
          case 'hr':
            return <hr key={block.key} />
          case 'heading': {
            const Tag = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3'
            return <Tag key={block.key}>{renderInline(block.text, block.key)}</Tag>
          }
          case 'code':
            return (
              <pre key={block.key}>
                <code>{block.code}</code>
              </pre>
            )
          case 'quote':
            return (
              <blockquote key={block.key}>
                {block.text.split('\n').map((line, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <br />}
                    {renderInline(line, `${block.key}_${idx}`)}
                  </React.Fragment>
                ))}
              </blockquote>
            )
          case 'bullet':
            return (
              <div key={block.key} className="flex items-start gap-2.5 my-1 pl-1">
                <span
                  className="mt-[0.58em] h-[5px] w-[5px] shrink-0 rounded-full"
                  style={{ backgroundColor: 'var(--accent-coral)' }}
                />
                <span className="flex-1 min-w-0">{renderInline(block.text, block.key)}</span>
              </div>
            )
          case 'ordered':
            return (
              <div key={block.key} className="flex items-start gap-2 my-1 pl-0.5">
                <span
                  className="shrink-0 font-semibold tabular-nums"
                  style={{ color: 'var(--ink-secondary)', minWidth: '1.25em' }}
                >
                  {block.num}.
                </span>
                <span className="flex-1 min-w-0">{renderInline(block.text, block.key)}</span>
              </div>
            )
          case 'task':
            return (
              <div key={block.key} className="flex items-start my-0.5 -my-1.5">
                <AnimatedCheckbox
                  checked={block.checked}
                  size="sm"
                  haptics={haptics}
                  label={block.checked ? 'Mark task incomplete' : 'Mark task complete'}
                  onChange={() => onToggleCheckbox?.(block.lineIndex)}
                />
                <div
                  className="relative flex-1 min-w-0 pt-[10px] cursor-pointer"
                  onClick={() => onToggleCheckbox?.(block.lineIndex)}
                >
                  <span
                    className="relative inline-block transition-opacity duration-200"
                    style={{
                      opacity: block.checked ? 0.48 : 1,
                      color: block.checked ? 'var(--ink-secondary)' : 'var(--ink-primary)',
                    }}
                  >
                    {renderInline(block.text, block.key)}
                    {/* Animated left-to-right strikethrough */}
                    <motion.span
                      className="pointer-events-none absolute left-0 right-0 top-[52%] h-[1.5px] rounded-full"
                      style={{
                        backgroundColor: 'var(--ink-secondary)',
                        transformOrigin: 'left center',
                      }}
                      initial={false}
                      animate={{ scaleX: block.checked ? 1 : 0 }}
                      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </span>
                </div>
              </div>
            )
          case 'paragraph':
          default:
            return (
              <p key={block.key}>
                {block.text.split('\n').map((line, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <br />}
                    {renderInline(line, `${block.key}_${idx}`)}
                  </React.Fragment>
                ))}
              </p>
            )
        }
      })}
    </div>
  )
}
