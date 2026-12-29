import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Bold,
  CheckSquare,
  Clock,
  Code,
  Heading2,
  Highlighter,
  Image as ImageIcon,
  Italic,
  LayoutTemplate,
  List,
  Puzzle,
  Redo2,
  Sparkles,
  Undo2,
  Video,
} from 'lucide-react'
import type { CommandRecord } from '../db/database'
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
  | 'code'
  | 'image'
  | 'youtube'
  | 'undo'
  | 'redo'

interface FormattingStripProps {
  onAction: (action: FormatAction) => void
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
  canUndo,
  canRedo,
  pluginButtons = [],
  onPluginButtonPress,
  commandButtons = [],
  onCommandPress,
  haptics = true,
}: FormattingStripProps) {
  const [bottomOffset, setBottomOffset] = useState(0)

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

  const items: { id: FormatAction; label: string; icon: React.ReactNode; disabled?: boolean }[] = [
    { id: 'heading', label: 'Heading', icon: <Heading2 className="h-[17px] w-[17px]" strokeWidth={2} /> },
    { id: 'bold', label: 'Bold', icon: <Bold className="h-[17px] w-[17px]" strokeWidth={2.2} /> },
    { id: 'italic', label: 'Italic', icon: <Italic className="h-[17px] w-[17px]" strokeWidth={2} /> },
    {
      id: 'highlight',
      label: 'Highlight',
      icon: <Highlighter className="h-[17px] w-[17px]" strokeWidth={1.9} />,
    },
    {
      id: 'task',
      label: 'Task',
      icon: <CheckSquare className="h-[17px] w-[17px]" strokeWidth={1.9} />,
    },
    { id: 'bullet', label: 'Bullet', icon: <List className="h-[17px] w-[17px]" strokeWidth={2} /> },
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

  return (
    <div
      className="fixed left-0 right-0 z-30 flex justify-center px-3 transition-[bottom] duration-150 ease-out"
      style={{
        bottom:
          bottomOffset > 0
            ? `${bottomOffset + 6}px`
            : 'calc(10px + env(safe-area-inset-bottom))',
      }}
    >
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
              // Keep CM6 selection / focus intact
              e.preventDefault()
            }}
            onClick={() => {
              triggerHaptic(5, haptics)
              onAction(item.id)
            }}
            className="flex h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-full cursor-pointer disabled:opacity-30"
            style={{ color: 'var(--ink-primary)' }}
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
