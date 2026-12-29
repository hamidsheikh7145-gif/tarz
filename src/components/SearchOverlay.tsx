import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FileText, Hash, Search, X } from 'lucide-react'
import type { Folder, Note } from '../db/database'
import { stripMarkdownForPreview } from '../lib/markdown'
import { formatRelativeTime } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'

interface SearchOverlayProps {
  open: boolean
  notes: Note[]
  folders: Folder[]
  onClose: () => void
  onSelectNote: (id: string) => void
}

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'))
  return parts.map((part, idx) =>
    part.toLowerCase() === query.trim().toLowerCase() ? (
      <mark
        key={idx}
        className="rounded px-0.5"
        style={{ backgroundColor: 'var(--highlight-mark)', color: 'var(--ink-primary)' }}
      >
        {part}
      </mark>
    ) : (
      part
    )
  )
}

export function SearchOverlay({
  open,
  notes,
  folders,
  onClose,
  onSelectNote,
}: SearchOverlayProps) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders])

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 60)
    } else {
      setQuery('')
    }
  }, [open])

  const allTags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of notes) {
      if (n.deletedAt !== null) continue
      for (const t of n.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1)
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
  }, [notes])

  const results = useMemo(() => {
    const active = notes.filter((n) => n.deletedAt === null)
    const q = query.trim().toLowerCase()
    if (!q) return active.slice(0, 6)

    return active
      .map((note) => {
        const folderName = note.folderId ? folderMap.get(note.folderId)?.name ?? '' : ''
        const bodyPlain = stripMarkdownForPreview(note.body)
        const titleMatch = note.title.toLowerCase().includes(q)
        const bodyIdx = bodyPlain.toLowerCase().indexOf(q)
        const tagMatch = note.tags.some((t) => `#${t}`.toLowerCase().includes(q) || t.toLowerCase().includes(q))
        const folderMatch = folderName.toLowerCase().includes(q)

        if (!titleMatch && bodyIdx === -1 && !tagMatch && !folderMatch) return null

        let snippet = bodyPlain.slice(0, 110)
        if (bodyIdx > 32) {
          snippet = '…' + bodyPlain.slice(bodyIdx - 24, bodyIdx + 84)
        }
        return {
          note,
          folderName,
          snippet,
          score: (titleMatch ? 3 : 0) + (tagMatch ? 2 : 0) + (folderMatch ? 1 : 0) + (bodyIdx !== -1 ? 1 : 0),
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.score - a.score || b.note.updatedAt - a.note.updatedAt)
      .map((x) => x)
  }, [notes, query, folderMap])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex justify-center"
          style={{ backgroundColor: 'var(--bg-canvas)' }}
        >
          <div className="flex w-full max-w-[440px] flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] pb-6">
            {/* Search input header */}
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-[46px] flex-1 items-center gap-2.5 rounded-full px-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--shadow-card)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <Search className="h-[18px] w-[18px] shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search titles, body, #tags, folders"
                  className="w-full bg-transparent text-[16px] outline-none placeholder:text-[var(--ink-tertiary)]"
                  style={{ color: 'var(--ink-primary)' }}
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2.2} />
                  </button>
                )}
              </div>

              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onClick={onClose}
                className="h-[46px] rounded-full px-3.5 text-[14px] font-semibold cursor-pointer shrink-0"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Cancel
              </motion.button>
            </div>

            {/* Quick tag chips */}
            {!query && allTags.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {allTags.map(([tag, count]) => (
                  <motion.button
                    key={tag}
                    type="button"
                    whileTap={{ scale: TAP_SCALE.pill }}
                    transition={SPRINGS.tap}
                    onClick={() => setQuery(`#${tag}`)}
                    className="inline-flex h-[32px] items-center gap-1 rounded-full px-3 text-[12px] font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-secondary)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <Hash className="h-3 w-3 opacity-60" />
                    {tag}
                    <span className="ml-0.5 text-[11px] opacity-60 tabular-nums">{count}</span>
                  </motion.button>
                ))}
              </div>
            )}

            {/* Results stream */}
            <div className="mt-4 flex-1 overflow-y-auto no-scrollbar flex flex-col gap-2.5 pb-6">
              <div
                className="px-1 text-[12px] font-semibold"
                style={{ color: 'var(--ink-tertiary)' }}
              >
                {query.trim()
                  ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}`
                  : 'Recent notes'}
              </div>

              {results.length === 0 ? (
                <div className="tarz-card mt-2 px-5 py-8 text-center">
                  <p className="text-[14px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    No notes match “{query}”
                  </p>
                </div>
              ) : (
                results.map((item) => {
                  const isWrapped = 'note' in item
                  const note = isWrapped ? item.note : item
                  const snippet = isWrapped
                    ? item.snippet
                    : stripMarkdownForPreview(note.body).slice(0, 100)
                  const folderName = isWrapped
                    ? item.folderName
                    : note.folderId
                    ? folderMap.get(note.folderId)?.name ?? ''
                    : ''

                  return (
                    <motion.button
                      key={note.id}
                      type="button"
                      whileTap={{ scale: TAP_SCALE.card }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        onSelectNote(note.id)
                        onClose()
                      }}
                      className="tarz-card flex w-full items-start gap-3 px-4 py-3.5 text-left cursor-pointer"
                    >
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                        style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
                      >
                        <FileText className="h-4 w-4" strokeWidth={1.9} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-[15px] font-semibold truncate"
                            style={{ color: 'var(--ink-primary)' }}
                          >
                            {highlightMatch(note.title || 'Untitled note', query.replace(/^#/, ''))}
                          </span>
                          <span
                            className="text-[11px] shrink-0 tabular-nums"
                            style={{ color: 'var(--ink-tertiary)' }}
                          >
                            {formatRelativeTime(note.updatedAt)}
                          </span>
                        </div>
                        {snippet && (
                          <p
                            className="mt-1 text-[13px] line-clamp-2 leading-snug"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            {highlightMatch(snippet, query.replace(/^#/, ''))}
                          </p>
                        )}
                        {(folderName || note.tags.length > 0) && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {folderName && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-recessed)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                {highlightMatch(folderName, query)}
                              </span>
                            )}
                            {note.tags.slice(0, 3).map((t) => (
                              <span
                                key={t}
                                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-recessed)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                #{highlightMatch(t, query.replace(/^#/, ''))}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </motion.button>
                  )
                })
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
