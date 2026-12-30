import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Bold,
  CheckSquare,
  Clock,
  Code,
  Heading2,
  Highlighter,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  Italic,
  LayoutTemplate,
  List,
  Puzzle,
  Redo2,
  Sparkles,
  Undo2,
  Video,
  X,
} from 'lucide-react'
import type { CommandRecord, HighlightColorId } from '../db/database'
import { getCommandIcon } from '../lib/commandIcons'
import type { RegisteredToolbarButton } from '../plugins/types'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'

export type FormatAction =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'highlight'
  | 'task'
  | 'bullet'
  | 'indent'
  | 'outdent'
  | 'code'
  | 'image'
  | 'youtube'
  | 'undo'
  | 'redo'

const HIGHLIGHT_SWATCHES: { id: HighlightColorId; label: string; dot: string }[] = [
  { id: 'amber', label: 'Amber', dot: '#E8C94F' },
  { id: 'sage', label: 'Sage', dot: '#6CB886' },
  { id: 'coral', label: 'Coral', dot: '#F0836B' },
  { id: 'sky', label: 'Sky', dot: '#6AA8E4' },
  { id: 'lavender', label: 'Lavender', dot: '#A98BE0' },
  { id: 'sand', label: 'Sand', dot: '#C9AD82' },
]

interface FormattingStripProps {
  onAction: (action: FormatAction) => void
  lastHighlightColor?: HighlightColorId
  onSelectHighlight?: (color: HighlightColorId | 'clear') => void
  canUndo: boolean
  canRedo: boolean
  pluginButtons?: RegisteredToolbarButton[]
  onPluginButtonPress?: (btn: RegisteredToolbarButton) => void
  commandButtons?: CommandRecord[]
  onCommandPress?: (cmd: CommandRecord) => void
  haptics?: boolean
}

function renderPluginIcon(name: string) {
  switch (name) {
    case 'template':
      return <LayoutTemplate className="h-[17px] w-[17px]" strokeWidth={1.9} />
    case 'clock':
      return <Clock className="h-[17px] w-[17px]" strokeWidth={1.9} />
    case 'sparkles':
      return <Sparkles className="h-[17px] w-[17px]" strokeWidth={1.9} />
    default:
      return <Puzzle className="h-[17px] w-[17px]" strokeWidth={1.9} />
  }
}

/**
 * Android keyboard-aware formatting strip.
 * Tracks window.visualViewport so it stays pinned cleanly above the soft keyboard.
 */
export function FormattingStrip({
  onAction,
  lastHighlightColor = 'amber',
  onSelectHighlight,
  canUndo,
  canRedo,
  pluginButtons = [],
  onPluginButtonPress,
  commandButtons = [],
  onCommandPress,
  haptics = true,
}: FormattingStripProps) {
  const [bottomOffset, setBottomOffset] = useState(0)
  const [hlOpen, setHlOpen] = useState(false)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
      setBottomOffset(offset > 40 ? offset : 0)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])

  const activeSwatch =
    HIGHLIGHT_SWATCHES.find((s) => s.id === lastHighlightColor) ?? HIGHLIGHT_SWATCHES[0]

  const items: { id: FormatAction; label: string; icon: React.ReactNode; disabled?: boolean }[] = [
    { id: 'heading', label: 'Heading', icon: <Heading2 className="h-[17px] w-[17px]" strokeWidth={2} /> },
    { id: 'bold', label: 'Bold', icon: <Bold className="h-[17px] w-[17px]" strokeWidth={2.2} /> },
    { id: 'italic', label: 'Italic', icon: <Italic className="h-[17px] w-[17px]" strokeWidth={2} /> },
    {
      id: 'highlight',
      label: 'Highlight color',
      icon: (
        <span className="relative inline-flex items-center justify-center">
          <Highlighter className="h-[17px] w-[17px]" strokeWidth={1.9} />
          <span
            className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full"
            style={{
              backgroundColor: activeSwatch.dot,
              boxShadow: '0 0 0 1.5px var(--bg-surface)',
            }}
          />
        </span>
      ),
    },
    {
      id: 'task',
      label: 'Task',
      icon: <CheckSquare className="h-[17px] w-[17px]" strokeWidth={1.9} />,
    },
    { id: 'bullet', label: 'Bullet', icon: <List className="h-[17px] w-[17px]" strokeWidth={2} /> },
    { id: 'indent', label: 'Indent', icon: <IndentIncrease className="h-[17px] w-[17px]" strokeWidth={1.9} /> },
    { id: 'outdent', label: 'Outdent', icon: <IndentDecrease className="h-[17px] w-[17px]" strokeWidth={1.9} /> },
    { id: 'code', label: 'Code', icon: <Code className="h-[17px] w-[17px]" strokeWidth={2} /> },
    { id: 'image', label: 'Image', icon: <ImageIcon className="h-[17px] w-[17px]" strokeWidth={1.9} /> },
    { id: 'youtube', label: 'YouTube', icon: <Video className="h-[17px] w-[17px]" strokeWidth={1.9} /> },
    {
      id: 'undo',
      label: 'Undo',
      icon: <Undo2 className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      disabled: !canUndo,
    },
    {
      id: 'redo',
      label: 'Redo',
      icon: <Redo2 className="h-[17px] w-[17px]" strokeWidth={1.9} />,
      disabled: !canRedo,
    },
  ]

  const baseBottom =
    bottomOffset > 0
      ? `${bottomOffset + 6}px`
      : 'calc(10px + env(safe-area-inset-bottom))'

  return (
    <div
      className="fixed left-0 right-0 z-30 flex flex-col items-center gap-2 px-3 transition-[bottom] duration-150 ease-out"
      style={{ bottom: baseBottom }}
    >
      {/* Compact spring Highlight Color Swatch Popover */}
      <AnimatePresence>
        {hlOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.94 }}
            transition={SPRINGS.toast}
            className="tarz-dock inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5"
            style={{ border: '1px solid var(--border-hairline)' }}
          >
            {HIGHLIGHT_SWATCHES.map((swatch) => {
              const active = swatch.id === lastHighlightColor
              return (
                <motion.button
                  key={swatch.id}
                  type="button"
                  aria-label={`Highlight ${swatch.label}`}
                  whileTap={{ scale: 0.88 }}
                  transition={SPRINGS.tap}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    triggerHaptic(6, haptics)
                    setHlOpen(false)
                    if (onSelectHighlight) onSelectHighlight(swatch.id)
                    else onAction('highlight')
                  }}
                  className="flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                  style={{
                    border: active ? '2px solid var(--ink-primary)' : '2px solid transparent',
                  }}
                >
                  <span
                    className="h-[22px] w-[22px] rounded-full"
                    style={{ backgroundColor: swatch.dot }}
                  />
                </motion.button>
              )
            })}
            <span className="mx-0.5 h-4 w-px" style={{ backgroundColor: 'var(--border-strong)' }} />
            <motion.button
              type="button"
              aria-label="Clear highlight"
              title="Clear highlight"
              whileTap={{ scale: 0.88 }}
              transition={SPRINGS.tap}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                triggerHaptic(5, haptics)
                setHlOpen(false)
                onSelectHighlight?.('clear')
              }}
              className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
            >
              <X className="h-3.5 w-3.5" strokeWidth={2.2} />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className="tarz-dock flex h-[48px] w-full max-w-[420px] items-center gap-0.5 overflow-x-auto no-scrollbar rounded-full px-1.5"
        style={{ border: '1px solid var(--border-hairline)' }}
      >
        {items.map((item) => (
          <motion.button
            key={item.id}
            type="button"
            aria-label={item.label}
            disabled={item.disabled}
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            onMouseDown={(e) => {
              e.preventDefault()
            }}
            onClick={() => {
              triggerHaptic(5, haptics)
              if (item.id === 'highlight' && onSelectHighlight) {
                setHlOpen((v) => !v)
                return
              }
              setHlOpen(false)
              onAction(item.id)
            }}
            className="flex h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer disabled:opacity-30"
            style={{
              color: 'var(--ink-primary)',
              backgroundColor: item.id === 'highlight' && hlOpen ? 'var(--bg-recessed)' : 'transparent',
            }}
          >
            {item.icon}
          </motion.button>
        ))}

        {commandButtons.length > 0 && (
          <>
            <span
              className="mx-0.5 h-5 w-px shrink-0"
              style={{ backgroundColor: 'var(--border-strong)' }}
            />
            {commandButtons.map((cmd) => {
              const Icon = getCommandIcon(cmd.icon)
              return (
                <motion.button
                  key={cmd.id}
                  type="button"
                  aria-label={cmd.name}
                  title={cmd.name}
                  whileTap={{ scale: TAP_SCALE.button }}
                  transition={SPRINGS.tap}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    triggerHaptic(6, haptics)
                    onCommandPress?.(cmd)
                  }}
                  className="flex h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-full cursor-pointer mx-0.5"
                  style={{
                    backgroundColor: `${cmd.color}22`,
                    color: cmd.color,
                  }}
                >
                  <Icon className="h-[16px] w-[16px]" strokeWidth={2} />
                </motion.button>
              )
            })}
          </>
        )}

        {pluginButtons.length > 0 && (
          <>
            <span
              className="mx-0.5 h-5 w-px shrink-0"
              style={{ backgroundColor: 'var(--border-strong)' }}
            />
            {pluginButtons.map((btn) => (
              <motion.button
                key={btn.fullId}
                type="button"
                aria-label={btn.label}
                title={btn.label}
                whileTap={{ scale: TAP_SCALE.button }}
                transition={SPRINGS.tap}
                onMouseDown={(e) => {
                  e.preventDefault()
                }}
                onClick={() => {
                  triggerHaptic(6, haptics)
                  onPluginButtonPress?.(btn)
                }}
                className="flex h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-full cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-recessed)',
                  color: 'var(--accent-coral)',
                }}
              >
                {renderPluginIcon(btn.icon)}
              </motion.button>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
