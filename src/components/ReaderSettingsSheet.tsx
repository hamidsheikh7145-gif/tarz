import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlignJustify,
  AlignLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FolderInput,
  ListTree,
  MoveVertical,
  Puzzle,
  Type,
} from 'lucide-react'
import {
  FONT_META,
  THEME_META,
  type AppSettings,
  type FontId,
  type ThemeId,
} from '../db/database'
import { getReadingStats } from '../lib/dates'
import { extractHeadings } from '../lib/markdown'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { SpringSheet } from './SpringSheet'
import { VerticalSlider } from './VerticalSlider'
import { TactileToggle } from './TactileToggle'

interface ReaderSettingsSheetProps {
  open: boolean
  onClose: () => void
  settings: AppSettings
  noteBody: string
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onExportMarkdown: () => void
  onDuplicate: () => void
  onOpenMoveFolder: () => void
  onJumpToLine?: (line: number) => void
  onOpenPlugins?: () => void
}

const THEME_IDS: ThemeId[] = ['porcelain', 'warm-paper', 'soft-dark', 'pure-ink']
const FONT_IDS: FontId[] = ['plus-jakarta', 'newsreader', 'lora', 'jetbrains']

export function ReaderSettingsSheet({
  open,
  onClose,
  settings,
  noteBody,
  onUpdateSettings,
  onExportMarkdown,
  onDuplicate,
  onOpenMoveFolder,
  onJumpToLine,
  onOpenPlugins,
}: ReaderSettingsSheetProps) {
  const [subView, setSubView] = useState<'main' | 'typography'>('main')
  const stats = useMemo(() => getReadingStats(noteBody), [noteBody])
  const headings = useMemo(() => extractHeadings(noteBody), [noteBody])

  const handleClose = () => {
    onClose()
    setTimeout(() => setSubView('main'), 240)
  }

  return (
    <SpringSheet open={open} onClose={handleClose} ariaLabel="Reader and appearance settings">
      <div className="relative overflow-hidden min-h-[380px]">
        <AnimatePresence mode="wait" initial={false}>
          {subView === 'main' ? (
            <motion.div
              key="main"
              initial={{ x: -24, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -24, opacity: 0 }}
              transition={SPRINGS.pill}
              className="flex flex-col gap-3.5 pb-2"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-1">
                <h3
                  className="text-[17px] font-semibold tracking-[-0.015em]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  Appearance & Tools
                </h3>
                <span
                  className="text-[12px] font-medium"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  {THEME_META[settings.theme].label}
                </span>
              </div>

              {/* 4-Circle Theme Switcher Track with sliding ring */}
              <div
                className="flex items-center justify-between rounded-[22px] p-2.5"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {THEME_IDS.map((themeId) => {
                  const meta = THEME_META[themeId]
                  const active = settings.theme === themeId
                  return (
                    <motion.button
                      key={themeId}
                      type="button"
                      whileTap={{ scale: 0.92 }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(8, settings.haptics)
                        onUpdateSettings({ theme: themeId })
                      }}
                      aria-label={`${meta.label} theme`}
                      className="relative flex flex-1 flex-col items-center gap-1.5 py-1 cursor-pointer focus:outline-none"
                    >
                      <div className="relative flex h-[46px] w-[46px] items-center justify-center rounded-full">
                        {active && (
                          <motion.span
                            layoutId="theme-active-ring"
                            transition={SPRINGS.pill}
                            className="absolute inset-0 rounded-full"
                            style={{
                              border: `2.5px solid ${meta.ring}`,
                              boxShadow: '0 4px 12px -4px rgba(23, 27, 42, 0.2)',
                            }}
                          />
                        )}
                        <span
                          className="h-[34px] w-[34px] rounded-full flex items-center justify-center text-[12px] font-semibold"
                          style={{
                            backgroundColor: meta.canvas,
                            color: meta.ink,
                            boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.22)',
                          }}
                        >
                          Aa
                        </span>
                      </div>
                      <span
                        className="text-[11px] font-medium"
                        style={{
                          color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                        }}
                      >
                        {meta.label}
                      </span>
                    </motion.button>
                  )
                })}
              </div>

              {/* Bento Quick Tiles */}
              <div className="grid grid-cols-2 gap-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.card }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    triggerHaptic(7, settings.haptics)
                    onExportMarkdown()
                  }}
                  className="tarz-card flex items-center gap-2.5 px-3.5 py-3 text-left cursor-pointer"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <Download className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      Export .md
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Markdown file
                    </div>
                  </div>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.card }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    triggerHaptic(7, settings.haptics)
                    onDuplicate()
                    handleClose()
                  }}
                  className="tarz-card flex items-center gap-2.5 px-3.5 py-3 text-left cursor-pointer"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <Copy className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      Duplicate
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Make a copy
                    </div>
                  </div>
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.card }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    triggerHaptic(7, settings.haptics)
                    handleClose()
                    setTimeout(() => onOpenMoveFolder(), 160)
                  }}
                  className="tarz-card flex items-center gap-2.5 px-3.5 py-3 text-left cursor-pointer"
                >
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    <FolderInput className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      Move
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Change folder
                    </div>
                  </div>
                </motion.button>

                <div className="tarz-card flex items-center gap-2.5 px-3.5 py-3">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[11px]"
                    style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                  >
                    <Clock className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-[13px] font-semibold tabular-nums"
                      style={{ color: 'var(--ink-primary)' }}
                    >
                      {stats.words} words
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      ~{stats.readMinutes} min read
                    </div>
                  </div>
                </div>
              </div>

              {/* 2 Vertical Tactile Pill Sliders */}
              <div
                className="flex items-stretch justify-around gap-4 rounded-[24px] px-5 py-4"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <VerticalSlider
                  label="Text Size"
                  value={settings.fontSize}
                  min={12}
                  max={22}
                  step={1}
                  formatValue={(v) => `${Math.round(v)}px`}
                  onChange={(v) => onUpdateSettings({ fontSize: v })}
                  haptics={settings.haptics}
                  icon={<Type className="h-4 w-4" strokeWidth={2} />}
                />
                <VerticalSlider
                  label="Line Spacing"
                  value={settings.lineHeight}
                  min={1.35}
                  max={2.0}
                  step={0.05}
                  formatValue={(v) => v.toFixed(2)}
                  onChange={(v) => onUpdateSettings({ lineHeight: v })}
                  haptics={settings.haptics}
                  icon={<MoveVertical className="h-4 w-4" strokeWidth={2} />}
                />
              </div>

              {/* Note Outline (Table of Contents) */}
              {headings.length > 0 && onJumpToLine && (
                <div className="tarz-card overflow-hidden">
                  <div
                    className="flex items-center gap-2 px-4 py-2.5 border-b"
                    style={{ borderColor: 'var(--border-hairline)' }}
                  >
                    <ListTree className="h-3.5 w-3.5" style={{ color: 'var(--accent-coral)' }} />
                    <span
                      className="text-[12px] font-semibold"
                      style={{ color: 'var(--ink-secondary)' }}
                    >
                      Outline
                    </span>
                    <span
                      className="text-[11px] tabular-nums ml-auto"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      {headings.length}
                    </span>
                  </div>
                  <div className="max-h-[148px] overflow-y-auto no-scrollbar divide-y divide-[var(--border-hairline)]">
                    {headings.map((h) => (
                      <button
                        key={`${h.line}-${h.text}`}
                        type="button"
                        onClick={() => {
                          triggerHaptic(5, settings.haptics)
                          handleClose()
                          setTimeout(() => onJumpToLine(h.line), 140)
                        }}
                        className="flex w-full items-center gap-2 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
                        style={{ paddingLeft: `${16 + (h.level - 1) * 14}px` }}
                      >
                        <span
                          className="text-[10.5px] font-bold shrink-0"
                          style={{ color: 'var(--ink-tertiary)' }}
                        >
                          H{h.level}
                        </span>
                        <span
                          className="text-[13px] font-medium truncate"
                          style={{ color: 'var(--ink-primary)' }}
                        >
                          {h.text}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Push-transition trigger for Advanced Typography */}
              <motion.button
                type="button"
                whileTap={{ scale: TAP_SCALE.card }}
                transition={SPRINGS.tap}
                onClick={() => {
                  triggerHaptic(6, settings.haptics)
                  setSubView('typography')
                }}
                className="tarz-card flex h-[54px] w-full items-center justify-between px-4 cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold"
                    style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                  >
                    Aa
                  </span>
                  <div className="text-left">
                    <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      Advanced Typography
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      {FONT_META[settings.fontFamily].label} · {settings.fontWeight}
                    </div>
                  </div>
                </div>
                <ChevronRight
                  className="h-4 w-4"
                  style={{ color: 'var(--ink-tertiary)' }}
                  strokeWidth={2}
                />
              </motion.button>

              {/* Quick entry to Plugins */}
              {onOpenPlugins && (
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.card }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    triggerHaptic(6, settings.haptics)
                    handleClose()
                    setTimeout(() => onOpenPlugins(), 160)
                  }}
                  className="tarz-card flex h-[48px] w-full items-center justify-between px-4 cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full"
                      style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                    >
                      <Puzzle className="h-3.5 w-3.5" strokeWidth={2} />
                    </span>
                    <span className="text-[13.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      Manage Plugins
                    </span>
                  </div>
                  <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} strokeWidth={2} />
                </motion.button>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="typography"
              initial={{ x: 28, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 28, opacity: 0 }}
              transition={SPRINGS.pill}
              className="flex flex-col gap-3.5 pb-2"
            >
              {/* Floating < Back pill header */}
              <div className="flex items-center justify-between px-0.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    triggerHaptic(5, settings.haptics)
                    setSubView('main')
                  }}
                  className="inline-flex h-[36px] items-center gap-1 rounded-full pl-2 pr-3 text-[13px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2.1} />
                  Back
                </motion.button>
                <h3
                  className="text-[16px] font-semibold tracking-[-0.015em]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  Typography
                </h3>
                <div className="w-[64px]" />
              </div>

              {/* Live preview sentence card */}
              <div className="tarz-card px-4 py-3.5">
                <div
                  className="text-[11px] font-medium uppercase tracking-[0.06em] mb-1.5"
                  style={{ color: 'var(--ink-tertiary)' }}
                >
                  Live Preview
                </div>
                <p
                  style={{
                    fontFamily: FONT_META[settings.fontFamily].cssVar,
                    fontSize: `${settings.fontSize}px`,
                    lineHeight: settings.lineHeight,
                    fontWeight: settings.fontWeight,
                    textAlign: settings.textAlign,
                    fontVariantLigatures: settings.ligatures ? 'common-ligatures' : 'none',
                    color: 'var(--ink-primary)',
                    margin: 0,
                  }}
                >
                  Quiet tools make space for clear thinking. Every note stays private, tactile,
                  and ready offline — fi fl ff.
                </p>
              </div>

              {/* Horizontal 4-card Font Selector */}
              <div>
                <div
                  className="px-1 pb-2 text-[12px] font-semibold"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  Typeface
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {FONT_IDS.map((fid) => {
                    const meta = FONT_META[fid]
                    const active = settings.fontFamily === fid
                    return (
                      <motion.button
                        key={fid}
                        type="button"
                        whileTap={{ scale: TAP_SCALE.card }}
                        transition={SPRINGS.tap}
                        onClick={() => {
                          triggerHaptic(6, settings.haptics)
                          onUpdateSettings({ fontFamily: fid })
                        }}
                        className="flex min-w-[104px] flex-1 flex-col items-start rounded-[18px] px-3 py-2.5 text-left cursor-pointer shrink-0"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          border: active
                            ? '2px solid var(--ink-primary)'
                            : '1px solid var(--border-hairline)',
                        }}
                      >
                        <span
                          className="text-[20px] leading-tight"
                          style={{
                            fontFamily: meta.cssVar,
                            fontWeight: 600,
                            color: 'var(--ink-primary)',
                          }}
                        >
                          Aa
                        </span>
                        <span
                          className="mt-1.5 text-[11.5px] font-semibold leading-tight"
                          style={{ color: 'var(--ink-primary)' }}
                        >
                          {meta.shortLabel}
                        </span>
                      </motion.button>
                    )
                  })}
                </div>
              </div>

              {/* Weight & Alignment segmented toggles */}
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  className="flex flex-col gap-1.5 rounded-[18px] p-2.5"
                  style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
                >
                  <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Font Weight
                  </span>
                  <div
                    className="relative flex rounded-full p-1"
                    style={{ backgroundColor: 'var(--bg-recessed)' }}
                  >
                    {([400, 500] as const).map((w) => {
                      const active = settings.fontWeight === w
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => {
                            triggerHaptic(5, settings.haptics)
                            onUpdateSettings({ fontWeight: w })
                          }}
                          className="relative flex-1 h-[32px] rounded-full text-[12px] font-semibold cursor-pointer"
                          style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
                        >
                          {active && (
                            <motion.span
                              layoutId="font-weight-pill"
                              transition={SPRINGS.pill}
                              className="absolute inset-0 rounded-full"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                boxShadow: 'var(--shadow-thumb)',
                              }}
                            />
                          )}
                          <span className="relative z-10">{w}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div
                  className="flex flex-col gap-1.5 rounded-[18px] p-2.5"
                  style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-hairline)' }}
                >
                  <span className="px-1 text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Alignment
                  </span>
                  <div
                    className="relative flex rounded-full p-1"
                    style={{ backgroundColor: 'var(--bg-recessed)' }}
                  >
                    {(
                      [
                        { id: 'left', icon: AlignLeft, label: 'Default align' },
                        { id: 'justify', icon: AlignJustify, label: 'Justify align' },
                      ] as const
                    ).map((opt) => {
                      const active = settings.textAlign === opt.id
                      const Icon = opt.icon
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-label={opt.label}
                          onClick={() => {
                            triggerHaptic(5, settings.haptics)
                            onUpdateSettings({ textAlign: opt.id })
                          }}
                          className="relative flex flex-1 h-[32px] items-center justify-center rounded-full cursor-pointer"
                          style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
                        >
                          {active && (
                            <motion.span
                              layoutId="text-align-pill"
                              transition={SPRINGS.pill}
                              className="absolute inset-0 rounded-full"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                boxShadow: 'var(--shadow-thumb)',
                              }}
                            />
                          )}
                          <Icon className="relative z-10 h-4 w-4" strokeWidth={2} />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* TactileToggle switches */}
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-1.5">
                  <div>
                    <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Ligatures
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Joined serif & mono glyphs
                    </div>
                  </div>
                  <TactileToggle
                    checked={settings.ligatures}
                    onChange={(v) => onUpdateSettings({ ligatures: v })}
                    label="Toggle ligatures"
                    haptics={settings.haptics}
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-1.5">
                  <div>
                    <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Auto-pair Markdown
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Close brackets, quotes & asterisks
                    </div>
                  </div>
                  <TactileToggle
                    checked={settings.autoPairMarkdown}
                    onChange={(v) => onUpdateSettings({ autoPairMarkdown: v })}
                    label="Toggle auto-pair markdown"
                    haptics={settings.haptics}
                  />
                </div>
                <div className="flex items-center justify-between px-4 py-1.5">
                  <div>
                    <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Show Reading Stats
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
                      Word count & read time bar
                    </div>
                  </div>
                  <TactileToggle
                    checked={settings.showReadingStats}
                    onChange={(v) => onUpdateSettings({ showReadingStats: v })}
                    label="Toggle reading stats"
                    haptics={settings.haptics}
                  />
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </SpringSheet>
  )
}
