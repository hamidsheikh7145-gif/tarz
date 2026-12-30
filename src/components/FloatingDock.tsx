import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  FilePlus2,
  FolderClosed,
  Home,
  Layers,
  ListChecks,
  Plus,
  Search,
  Settings,
} from 'lucide-react'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'

export type DockTab = 'home' | 'folders' | 'vault' | 'settings'

interface FloatingDockProps {
  activeTab: DockTab
  onTabChange: (tab: DockTab) => void
  onQuickNewNote: () => void
  onQuickNewChecklist: () => void
  onOpenSearch: () => void
  showSearchBar: boolean
  haptics?: boolean
}

/**
 * Signature floating rounded pill dock with optional integrated search pill above
 * and center soft matcha-lime "+" action pill (tap = New Note, hold = Quick menu).
 */
export function FloatingDock({
  activeTab,
  onTabChange,
  onQuickNewNote,
  onQuickNewChecklist,
  onOpenSearch,
  showSearchBar,
  haptics = true,
}: FloatingDockProps) {
  const [quickMenuOpen, setQuickMenuOpen] = useState(false)
  const holdTimerRef = useRef<number | null>(null)
  const heldRef = useRef(false)

  const startHold = () => {
    heldRef.current = false
    holdTimerRef.current = window.setTimeout(() => {
      heldRef.current = true
      triggerHaptic(14, haptics)
      setQuickMenuOpen(true)
    }, 380)
  }

  const endHold = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
  }

  const handlePlusClick = () => {
    if (heldRef.current) {
      heldRef.current = false
      return
    }
    if (quickMenuOpen) {
      setQuickMenuOpen(false)
      return
    }
    triggerHaptic(10, haptics)
    onQuickNewNote()
  }

  const navItems: { id: DockTab; label: string; icon: typeof Home }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'folders', label: 'Folders', icon: FolderClosed },
    { id: 'vault', label: 'Vault', icon: Layers },
    { id: 'settings', label: 'Settings', icon: Settings },
  ]

  const renderNavItem = (item: (typeof navItems)[number]) => {
    const active = activeTab === item.id
    const Icon = item.icon
    return (
      <motion.button
        key={item.id}
        type="button"
        whileTap={{ scale: TAP_SCALE.button }}
        transition={SPRINGS.tap}
        onClick={() => {
          triggerHaptic(6, haptics)
          setQuickMenuOpen(false)
          onTabChange(item.id)
        }}
        aria-label={item.label}
        aria-current={active ? 'page' : undefined}
        className="relative flex h-[48px] flex-1 items-center justify-center rounded-full cursor-pointer focus:outline-none"
      >
        {active && (
          <motion.span
            layoutId="dock-active-pill"
            transition={SPRINGS.pill}
            className="absolute inset-x-1 inset-y-1 rounded-full"
            style={{ backgroundColor: 'var(--bg-recessed)' }}
          />
        )}
        <Icon
          className="relative z-10 h-[20px] w-[20px] transition-colors"
          style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-tertiary)' }}
          strokeWidth={active ? 2.15 : 1.75}
          fill={active && item.id !== 'vault' && item.id !== 'settings' ? 'currentColor' : 'none'}
        />
        {active && (
          <motion.span
            layoutId="dock-active-dot"
            transition={SPRINGS.pill}
            className="pointer-events-none absolute bottom-[5px] z-10 h-[3px] w-[10px] rounded-full"
            style={{ backgroundColor: 'var(--accent-coral)' }}
          />
        )}
      </motion.button>
    )
  }

  return (
    <>
      {/* Quick-add hold scrim */}
      <AnimatePresence>
        {quickMenuOpen && (
          <motion.button
            type="button"
            aria-label="Close quick add menu"
            onClick={() => setQuickMenuOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-30 border-0 cursor-default"
            style={{ backgroundColor: 'var(--bg-backdrop)' }}
          />
        )}
      </AnimatePresence>

      <div
        className="pointer-events-none fixed left-0 right-0 bottom-0 z-30 h-[116px]"
        style={{
          background:
            'linear-gradient(to top, var(--edge-fade) 0%, color-mix(in srgb, var(--edge-fade) 72%, transparent) 55%, transparent 100%)',
        }}
      />

      <div
        className="pointer-events-none fixed left-0 right-0 z-40 flex flex-col items-center px-3.5"
        style={{ bottom: 'calc(12px + env(safe-area-inset-bottom))' }}
      >
        <div className="w-full max-w-[412px] flex flex-col items-center gap-2">
          {/* Quick-add tap-hold menu */}
          <AnimatePresence>
            {quickMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.94 }}
                transition={SPRINGS.toast}
                className="pointer-events-auto flex items-center gap-2 rounded-full p-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--shadow-dock)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    setQuickMenuOpen(false)
                    triggerHaptic(8, haptics)
                    onQuickNewNote()
                  }}
                  className="inline-flex h-[42px] items-center gap-2 rounded-full px-4 text-[13px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-recessed)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  <FilePlus2 className="h-4 w-4" strokeWidth={1.9} />
                  New Note
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    setQuickMenuOpen(false)
                    triggerHaptic(8, haptics)
                    onQuickNewChecklist()
                  }}
                  className="inline-flex h-[42px] items-center gap-2 rounded-full px-4 text-[13px] font-semibold cursor-pointer tarz-lime-pill"
                >
                  <ListChecks className="h-4 w-4" strokeWidth={2} />
                  Quick Checklist
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Integrated compact search bar pill (shown on Home) */}
          <AnimatePresence initial={false}>
            {showSearchBar && !quickMenuOpen && (
              <motion.button
                key="dock-search-pill"
                type="button"
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                whileTap={{ scale: 0.97 }}
                transition={SPRINGS.pill}
                onClick={() => {
                  triggerHaptic(5, haptics)
                  onOpenSearch()
                }}
                aria-label="Search notes, tags, and folders"
                className="pointer-events-auto tarz-dock flex h-[40px] w-full max-w-[270px] items-center gap-2 rounded-full px-4 text-left cursor-pointer"
                style={{ border: '1px solid var(--border-hairline)' }}
              >
                <Search
                  className="h-4 w-4 shrink-0"
                  style={{ color: 'var(--ink-tertiary)' }}
                  strokeWidth={2}
                />
                <span
                  className="text-[13px] font-medium truncate"
                  style={{ color: 'var(--ink-tertiary)' }}
                >
                  Search notes, #tags, folders...
                </span>
              </motion.button>
            )}
          </AnimatePresence>

          {/* Main 5-item floating dock pill */}
          <nav
            aria-label="Primary navigation"
            className="pointer-events-auto tarz-dock flex h-[62px] w-full items-center gap-1 rounded-[28px] px-2"
            style={{ border: '1px solid var(--border-hairline)' }}
          >
            {renderNavItem(navItems[0])}
            {renderNavItem(navItems[1])}

            {/* Center soft matcha-lime Quick-Add "+" pill */}
            <motion.button
              type="button"
              aria-label="Create new note (hold for quick menu)"
              whileTap={{ scale: TAP_SCALE.fab }}
              transition={SPRINGS.tap}
              onPointerDown={startHold}
              onPointerUp={endHold}
              onPointerLeave={endHold}
              onPointerCancel={endHold}
              onContextMenu={(e) => {
                e.preventDefault()
                triggerHaptic(12, haptics)
                setQuickMenuOpen((prev) => !prev)
              }}
              onClick={handlePlusClick}
              className="tarz-lime-pill relative mx-1 flex h-[48px] w-[58px] shrink-0 items-center justify-center rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink-primary)]"
            >
              <motion.span
                animate={{ rotate: quickMenuOpen ? 45 : 0 }}
                transition={SPRINGS.toggleThumb}
                className="inline-flex items-center justify-center"
              >
                <Plus className="h-[23px] w-[23px]" strokeWidth={2.4} />
              </motion.span>
            </motion.button>

            {renderNavItem(navItems[2])}
            {renderNavItem(navItems[3])}
          </nav>
        </div>
      </div>
    </>
  )
}
