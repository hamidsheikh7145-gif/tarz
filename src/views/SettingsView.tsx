import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArchiveRestore,
  CheckSquare,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileJson,
  HardDriveUpload,
  Lock,
  Palette,
  Puzzle,
  Share2,
  Smartphone,
  Sparkles,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  FONT_META,
  THEME_META,
  UI_SCALE_META,
  cleanUnusedMedia,
  getStorageStats,
  type AppSettings,
  type CommandRecord,
  type Folder,
  type FontId,
  type Note,
  type PluginRecord,
  type TaskItem,
  type ThemeId,
  type UiScaleId,
} from '../db/database'
import type { CommandHostBridge } from '../commands/runtime'
import type { PluginSettingField } from '../plugins/types'
import {
  exportAllNotesZip,
  exportFullJsonBackup,
  importBackupFile,
  saveBackupToPhoneDocuments,
  shareBackupToDrive,
} from '../lib/backup'
import { formatBytes } from '../lib/media'
import { formatRelativeTime } from '../lib/dates'
import { SPRINGS, TAP_SCALE, VIEW_TRANSITION } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { PinKeypadSheet, type PinSheetMode } from '../components/PinKeypadSheet'
import { PluginsView } from '../components/PluginsView'
import { CommandStudioView } from '../components/CommandStudioView'
import { GoogleDriveSection } from '../components/GoogleDriveSection'
import { BulkActionDock } from '../components/BulkActionDock'
import {
  ActionButton,
  IconButton,
  SegmentedControl,
  SubpageHeader,
  TactileToggle,
  TagChip,
} from '../components/ui'

type SettingsPage =
  | 'root'
  | 'appearance'
  | 'editor-plugins'
  | 'plugins-manager'
  | 'commands'
  | 'backup'
  | 'storage'
  | 'trash'

interface SettingsViewProps {
  notes: Note[]
  folders: Folder[]
  tasks: TaskItem[]
  plugins: PluginRecord[]
  commands: CommandRecord[]
  commandBridge: CommandHostBridge
  pluginSettingSchemas: Record<string, PluginSettingField[]>
  pluginErrors: Record<string, string>
  settings: AppSettings
  showTrashInitially?: boolean
  showPluginsInitially?: boolean
  showCommandsInitially?: boolean
  onBackFromTrash?: () => void
  onBackFromPlugins?: () => void
  onBackFromCommands?: () => void
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onRestoreNote: (id: string) => void
  onBulkRestoreNotes: (ids: string[]) => void
  onPermanentlyDeleteNote: (id: string) => void
  onBulkPermanentlyDeleteNotes: (ids: string[]) => void
  onEmptyTrash: () => void
  onSelectModeChange?: (active: boolean) => void
  onToast: (text: string) => void
}

const THEME_IDS: ThemeId[] = ['porcelain', 'warm-paper', 'soft-dark', 'pure-ink']
const FONT_IDS: FontId[] = ['plus-jakarta', 'newsreader', 'lora', 'jetbrains']
const UI_SCALE_OPTIONS = (['compact', 'snug', 'default', 'large'] as UiScaleId[]).map((id) => ({
  id,
  label: UI_SCALE_META[id].label,
}))

export function SettingsView({
  notes,
  folders,
  tasks,
  plugins,
  commands,
  commandBridge,
  pluginSettingSchemas,
  pluginErrors,
  settings,
  showTrashInitially = false,
  showPluginsInitially = false,
  showCommandsInitially = false,
  onBackFromTrash,
  onBackFromPlugins,
  onBackFromCommands,
  onUpdateSettings,
  onRestoreNote,
  onBulkRestoreNotes,
  onPermanentlyDeleteNote,
  onBulkPermanentlyDeleteNotes,
  onEmptyTrash,
  onSelectModeChange,
  onToast,
}: SettingsViewProps) {
  const initialPage: SettingsPage = showTrashInitially
    ? 'trash'
    : showPluginsInitially
    ? 'plugins-manager'
    : showCommandsInitially
    ? 'commands'
    : 'root'

  const [page, setPage] = useState<SettingsPage>(initialPage)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmPermanent, setConfirmPermanent] = useState<Note | null>(null)
  const [confirmBulkPermanent, setConfirmBulkPermanent] = useState(false)
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false)
  const [trashSelectMode, setTrashSelectMode] = useState(false)
  const [trashSelectedIds, setTrashSelectedIds] = useState<Set<string>>(new Set())
  const [storageStats, setStorageStats] = useState({ dataBytes: 0, mediaBytes: 0, mediaCount: 0 })
  const [pinSheetMode, setPinSheetMode] = useState<PinSheetMode | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const setTrashSelect = (active: boolean) => {
    setTrashSelectMode(active)
    if (!active) setTrashSelectedIds(new Set())
    onSelectModeChange?.(active)
  }

  const toggleTrashSelect = (id: string) => {
    triggerHaptic(5, settings.haptics)
    setTrashSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  useEffect(() => {
    void getStorageStats().then(setStorageStats)
  }, [notes.length, tasks.length, plugins.length, commands.length])

  // Native Android back button pops Settings sub-pages cleanly
  useEffect(() => {
    if (page === 'root') return
    const onNativeBack = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      if (page === 'trash') {
        if (trashSelectMode) {
          setTrashSelect(false)
        } else {
          setPage('storage')
          onBackFromTrash?.()
        }
      } else if (page === 'plugins-manager') {
        setPage('editor-plugins')
        onBackFromPlugins?.()
      } else if (page === 'commands') {
        setPage('root')
        onBackFromCommands?.()
      } else {
        setPage('root')
      }
    }
    window.addEventListener('tarz:back', onNativeBack)
    return () => window.removeEventListener('tarz:back', onNativeBack)
  }, [page, trashSelectMode, onBackFromCommands, onBackFromPlugins, onBackFromTrash]) // eslint-disable-line react-hooks/exhaustive-deps

  const liveNotesCount = notes.filter((n) => n.deletedAt === null).length
  const trashedNotes = notes
    .filter((n) => n.deletedAt !== null)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))

  const handleExportZip = async () => {
    setBusy('zip')
    try {
      const { noteCount } = await exportAllNotesZip()
      triggerHaptic(10, settings.haptics)
      onToast(`Exported ${noteCount} ${noteCount === 1 ? 'note' : 'notes'} as .zip`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed')
    } finally {
      setBusy(null)
    }
  }

  const handleExportJson = async () => {
    setBusy('json')
    try {
      const { noteCount } = await exportFullJsonBackup()
      triggerHaptic(10, settings.haptics)
      onToast(`Saved full JSON backup (${noteCount} notes)`)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Backup failed')
    } finally {
      setBusy(null)
    }
  }

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy('import')
    try {
      const summary = await importBackupFile(file)
      triggerHaptic(10, settings.haptics)
      const parts: string[] = []
      if (summary.notesAdded > 0) parts.push(`${summary.notesAdded} added`)
      if (summary.notesUpdated > 0) parts.push(`${summary.notesUpdated} updated`)
      if (summary.tasksAdded > 0) parts.push(`${summary.tasksAdded} tasks`)
      onToast(parts.length ? `Imported: ${parts.join(', ')}` : 'Backup merged (already up to date)')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not import file')
    } finally {
      setBusy(null)
    }
  }

  // Full sub-views (Plugins manager & Command Studio)
  if (page === 'commands') {
    return (
      <CommandStudioView
        commands={commands}
        settings={settings}
        bridge={commandBridge}
        onUpdateSettings={onUpdateSettings}
        onBack={() => {
          setPage('root')
          onBackFromCommands?.()
        }}
        onToast={onToast}
      />
    )
  }

  if (page === 'plugins-manager') {
    return (
      <PluginsView
        plugins={plugins}
        settingSchemas={pluginSettingSchemas}
        errors={pluginErrors}
        settings={settings}
        onBack={() => {
          setPage('editor-plugins')
          onBackFromPlugins?.()
        }}
        onUpdateSettings={onUpdateSettings}
        onToast={onToast}
      />
    )
  }

  const activePluginsCount = plugins.filter((p) => p.enabled).length
  const activeCommandsCount = commands.filter((c) => c.enabled).length

  const menuRow = (
    key: string,
    icon: React.ReactNode,
    iconBg: string,
    iconColor: string,
    title: string,
    subtitle: string,
    target: SettingsPage,
    trailing?: React.ReactNode
  ) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        triggerHaptic(5, settings.haptics)
        setPage(target)
      }}
      className="flex min-h-[62px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
          style={{ backgroundColor: iconBg, color: iconColor }}
        >
          {icon}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
            {title}
          </div>
          <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
            {subtitle}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {trailing}
        <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
      </div>
    </button>
  )

  return (
    <div className="flex w-full flex-col px-4 tarz-bottom-pad">
      <AnimatePresence mode="wait" initial={false}>
        {/* ── ROOT MENU ───────────────────────────────────────────── */}
        {page === 'root' && (
          <motion.div
            key="settings-root"
            {...VIEW_TRANSITION}
            className="flex flex-col gap-4 pt-[calc(14px+env(safe-area-inset-top))]"
          >
            <header className="px-0.5">
              <h1
                className="text-[22px] font-semibold tracking-[-0.025em] leading-none"
                style={{ color: 'var(--ink-primary)' }}
              >
                Settings
              </h1>
            </header>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--ink-tertiary)' }}>
                Personalize
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                {menuRow(
                  'appearance',
                  <Palette className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--accent-coral-soft)',
                  'var(--accent-coral)',
                  'Appearance & Scale',
                  `${THEME_META[settings.theme].label} · ${UI_SCALE_META[settings.uiScale ?? 'default'].pct}`,
                  'appearance'
                )}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--ink-tertiary)' }}>
                Writing & Automation
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                {menuRow(
                  'editor-plugins',
                  <Puzzle className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--bg-recessed)',
                  'var(--ink-primary)',
                  'Editor & Plugins',
                  `${activePluginsCount} active · Auto-pair, Safe Mode`,
                  'editor-plugins'
                )}
                {menuRow(
                  'commands',
                  <Terminal className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--bg-recessed)',
                  'var(--ink-primary)',
                  'Command Studio',
                  `${activeCommandsCount} active · Scripts & bridge`,
                  'commands'
                )}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[12px] font-semibold uppercase tracking-[0.04em]" style={{ color: 'var(--ink-tertiary)' }}>
                Data & Safety
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                {menuRow(
                  'backup',
                  <Cloud className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--success-soft)',
                  'var(--success)',
                  'Backup & Google Drive',
                  (() => {
                    const last = Math.max(settings.lastBackupAt ?? 0, settings.gdriveLastBackupAt ?? 0)
                    return last > 0 ? `Last backup ${formatRelativeTime(last)}` : 'Save to phone or send to Drive'
                  })(),
                  'backup'
                )}
                {menuRow(
                  'storage',
                  <Database className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--bg-recessed)',
                  'var(--ink-secondary)',
                  'Storage & Trash',
                  `${formatBytes(storageStats.dataBytes + storageStats.mediaBytes)} used`,
                  'storage',
                  trashedNotes.length > 0 ? <TagChip>{trashedNotes.length}</TagChip> : undefined
                )}
              </div>
            </section>
          </motion.div>
        )}

        {/* ── 1. APPEARANCE & SCALE ───────────────────────────────── */}
        {page === 'appearance' && (
          <motion.div key="settings-appearance" {...VIEW_TRANSITION} className="flex flex-col gap-4">
            <SubpageHeader title="Appearance & Scale" onBack={() => setPage('root')} />

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Theme
              </h2>
              <div className="tarz-card flex items-center justify-between gap-1 p-2.5">
                {THEME_IDS.map((id) => {
                  const meta = THEME_META[id]
                  const active = settings.theme === id
                  return (
                    <motion.button
                      key={id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      transition={SPRINGS.tap}
                      onClick={() => {
                        triggerHaptic(7, settings.haptics)
                        onUpdateSettings({ theme: id })
                      }}
                      className="flex min-w-0 flex-1 flex-col items-center gap-1.5 py-1 cursor-pointer"
                    >
                      <div className="relative flex h-[44px] w-[44px] items-center justify-center rounded-full">
                        {active && (
                          <motion.span
                            layoutId="settings-theme-ring"
                            transition={SPRINGS.pill}
                            className="absolute inset-0 rounded-full"
                            style={{ border: `2.5px solid ${meta.ring}` }}
                          />
                        )}
                        <span
                          className="flex h-[32px] w-[32px] items-center justify-center rounded-full text-[11px] font-semibold"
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
                        className="truncate max-w-full text-[11px] font-medium"
                        style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
                      >
                        {meta.label}
                      </span>
                    </motion.button>
                  )
                })}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Global Interface Scale
                </h2>
                <span className="shrink-0 text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
                  {UI_SCALE_META[settings.uiScale ?? 'default'].pct}
                </span>
              </div>
              <SegmentedControl
                groupId="settings-ui-scale"
                ariaLabel="Global interface scale"
                options={UI_SCALE_OPTIONS}
                value={settings.uiScale ?? 'default'}
                haptics={settings.haptics}
                onChange={(uiScale) => onUpdateSettings({ uiScale })}
              />
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Default Font
              </h2>
              <div className="grid grid-cols-2 gap-2">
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
                        triggerHaptic(5, settings.haptics)
                        onUpdateSettings({ fontFamily: fid })
                      }}
                      className="tarz-card flex min-w-0 items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
                      style={{
                        border: active
                          ? '2px solid var(--ink-primary)'
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      <span
                        className="min-w-0 flex-1 truncate text-[13.5px] font-semibold"
                        style={{ fontFamily: meta.cssVar, color: 'var(--ink-primary)' }}
                      >
                        {meta.shortLabel}
                      </span>
                      <span
                        className="shrink-0 text-[14px] opacity-65"
                        style={{ fontFamily: meta.cssVar, color: 'var(--ink-primary)' }}
                      >
                        Aa
                      </span>
                    </motion.button>
                  )
                })}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Feel & Layout
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Compact Note Cards
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Hide body previews to fit more titles
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-compact"
                    checked={settings.compactCards}
                    onChange={(v) => onUpdateSettings({ compactCards: v })}
                    label="Toggle compact cards"
                    haptics={settings.haptics}
                  />
                </div>

                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Haptics
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Subtle tap ticks on supported phones
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-haptics"
                    checked={settings.haptics}
                    onChange={(v) => onUpdateSettings({ haptics: v })}
                    label="Toggle haptics"
                    haptics={settings.haptics}
                  />
                </div>

                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Fluid Boost (120Hz)
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Swap blur & heavy shadows for crisp 120Hz scroll
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-fluid-boost"
                    checked={Boolean(settings.fluidBoost)}
                    onChange={(v) => onUpdateSettings({ fluidBoost: v })}
                    label="Toggle fluid boost"
                    haptics={settings.haptics}
                  />
                </div>
              </div>
            </section>
          </motion.div>
        )}

        {/* ── 2. EDITOR & PLUGINS ─────────────────────────────────── */}
        {page === 'editor-plugins' && (
          <motion.div key="settings-editor-plugins" {...VIEW_TRANSITION} className="flex flex-col gap-4">
            <SubpageHeader title="Editor & Plugins" onBack={() => setPage('root')} />

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Editor Behavior
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Auto-pair Markdown
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Close brackets, ==, **, and paired deletes
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-autopair-settings"
                    checked={settings.autoPairMarkdown}
                    onChange={(v) => onUpdateSettings({ autoPairMarkdown: v })}
                    label="Toggle auto-pair markdown"
                    haptics={settings.haptics}
                  />
                </div>

                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Auto-Archive Empty Drafts
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Keep blank notes out of the main feed
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-auto-archive"
                    checked={settings.autoArchiveEmpty}
                    onChange={(v) => onUpdateSettings({ autoArchiveEmpty: v })}
                    label="Toggle auto-archive empty drafts"
                    haptics={settings.haptics}
                  />
                </div>

                <div className="flex w-full items-center justify-between gap-3 px-4 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      Safe Mode
                    </div>
                    <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      Pause custom JS plugins without losing notes
                    </div>
                  </div>
                  <TactileToggle
                    id="toggle-safe-mode-settings"
                    checked={Boolean(settings.safeMode)}
                    onChange={(v) => onUpdateSettings({ safeMode: v })}
                    label="Toggle safe mode"
                    haptics={settings.haptics}
                  />
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Plugins
              </h2>
              <div className="tarz-card overflow-hidden">
                {menuRow(
                  'plugins-manager',
                  <Puzzle className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                  'var(--accent-coral-soft)',
                  'var(--accent-coral)',
                  'Manage Plugins',
                  `${activePluginsCount} active · Built-in & custom JS`,
                  'plugins-manager'
                )}
              </div>
            </section>
          </motion.div>
        )}

        {/* ── 4. BACKUP & GOOGLE DRIVE ────────────────────────────── */}
        {page === 'backup' && (
          <motion.div key="settings-backup" {...VIEW_TRANSITION} className="flex flex-col gap-4">
            <SubpageHeader title="Backup & Google Drive" onBack={() => setPage('root')} />

            {/* Frictionless 1-Tap Native Backups (Zero OAuth Wall) */}
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Quick Backup
                </h2>
                <span className="text-[11px] font-medium" style={{ color: 'var(--ink-tertiary)' }}>
                  {(() => {
                    const last = Math.max(settings.lastBackupAt ?? 0, settings.gdriveLastBackupAt ?? 0)
                    return last > 0 ? `Last backup: ${formatRelativeTime(last)}` : 'No backup yet'
                  })()}
                </span>
              </div>

              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy('phone')
                    try {
                      const res = await saveBackupToPhoneDocuments()
                      triggerHaptic(10, settings.haptics)
                      onToast(`Saved ${res.noteCount} notes to ${res.location}`)
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Backup failed')
                    } finally {
                      setBusy(null)
                    }
                  }}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
                    >
                      <Smartphone className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        Save Backup to Phone
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        {busy === 'phone' ? 'Creating archive...' : 'Documents/Tarz-Backups/ (.zip)'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy('drive-share')
                    try {
                      const res = await shareBackupToDrive()
                      triggerHaptic(10, settings.haptics)
                      onToast(`Ready to send ${res.noteCount} notes to Google Drive`)
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Share failed')
                    } finally {
                      setBusy(null)
                    }
                  }}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                    >
                      <Share2 className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        Send Backup to Google Drive
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        {busy === 'drive-share' ? 'Preparing .zip...' : 'Open share sheet → pick Google Drive'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>
              </div>
            </section>

            <GoogleDriveSection
              settings={settings}
              onUpdateSettings={onUpdateSettings}
              onToast={onToast}
            />

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Local Backup & Import
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleExportZip}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                    >
                      <Download className="h-[18px] w-[18px]" strokeWidth={2} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        Export All Notes (.zip)
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        Markdown, Vault, commands, plugins & images
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleExportJson}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                    >
                      <FileJson className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        Export Full JSON Backup
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        Lossless notes, Vault, commands, tasks & settings
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>

                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
                    >
                      <HardDriveUpload className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        Import Backup (.zip / .json / .md)
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        Safely merges without wiping existing notes
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,.json,.md,.markdown,.txt"
                  className="hidden"
                  onChange={handleImport}
                />
              </div>
            </section>
          </motion.div>
        )}

        {/* ── 5. STORAGE & TRASH ──────────────────────────────────── */}
        {page === 'storage' && (
          <motion.div key="settings-storage" {...VIEW_TRANSITION} className="flex flex-col gap-4">
            <SubpageHeader title="Storage & Trash" onBack={() => setPage('root')} />

            <div className="tarz-card flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} strokeWidth={1.85} />
                  <span className="text-[13.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                    IndexedDB Usage
                  </span>
                </div>
                <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
                  {liveNotesCount} notes · {folders.length} folders · {tasks.length} tasks
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[14px] px-3 py-2.5" style={{ backgroundColor: 'var(--bg-recessed)' }}>
                  <div className="text-[11.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Notes & Data
                  </div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                    {formatBytes(storageStats.dataBytes)}
                  </div>
                </div>
                <div className="rounded-[14px] px-3 py-2.5" style={{ backgroundColor: 'var(--bg-recessed)' }}>
                  <div className="text-[11.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Images ({storageStats.mediaCount})
                  </div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                    {formatBytes(storageStats.mediaBytes)}
                  </div>
                </div>
              </div>

              <ActionButton
                variant="recessed"
                fullWidth
                disabled={busy !== null}
                onClick={async () => {
                  setBusy('clean')
                  try {
                    const { removed, freedBytes } = await cleanUnusedMedia()
                    const refreshed = await getStorageStats()
                    setStorageStats(refreshed)
                    triggerHaptic(8, settings.haptics)
                    onToast(
                      removed > 0
                        ? `Cleaned ${removed} unused image${removed === 1 ? '' : 's'} (${formatBytes(freedBytes)})`
                        : 'No unused images found'
                    )
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                <Sparkles className="h-4 w-4" style={{ color: 'var(--accent-coral)' }} />
                Clean Unused Images
              </ActionButton>
            </div>

            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                Privacy & Lock
              </h2>
              <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(6, settings.haptics)
                    setPinSheetMode('setup')
                  }}
                  className="flex min-h-[58px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{
                        backgroundColor: settings.pinHash ? 'var(--accent-coral-soft)' : 'var(--bg-recessed)',
                        color: settings.pinHash ? 'var(--accent-coral)' : 'var(--ink-primary)',
                      }}
                    >
                      <Lock className="h-[18px] w-[18px]" strokeWidth={1.9} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        {settings.pinHash ? 'Change 4-Digit PIN' : 'Set 4-Digit Privacy PIN'}
                      </div>
                      <div className="truncate text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                        {settings.pinHash
                          ? 'Active · auto-locks in background'
                          : 'Lock individual notes, folders & shelves'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ink-tertiary)' }} />
                </button>

                {settings.pinHash && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(6, settings.haptics)
                      setPinSheetMode('disable')
                    }}
                    className="flex h-[48px] w-full items-center justify-between gap-3 px-4 text-left text-[13.5px] font-semibold cursor-pointer active:bg-[var(--bg-recessed)]"
                    style={{ color: 'var(--danger)' }}
                  >
                    <span>Remove Privacy PIN</span>
                  </button>
                )}
              </div>
            </section>

            <div className="tarz-card overflow-hidden">
              {menuRow(
                'trash',
                <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                'var(--danger-soft)',
                'var(--danger)',
                'Trash',
                trashedNotes.length === 0 ? 'Empty' : `${trashedNotes.length} deleted note${trashedNotes.length === 1 ? '' : 's'}`,
                'trash',
                <TagChip>{trashedNotes.length}</TagChip>
              )}
            </div>
          </motion.div>
        )}

        {/* ── TRASH SUB-PAGE ──────────────────────────────────────── */}
        {page === 'trash' && (
          <motion.div key="settings-trash" {...VIEW_TRANSITION} className="flex flex-col gap-3">
            {trashSelectMode ? (
              <header className="sticky top-0 z-20 -mx-4 flex min-h-[56px] items-center justify-between gap-2 px-4 pt-[calc(10px+env(safe-area-inset-top))] pb-2" style={{ backgroundColor: 'var(--bg-canvas)', borderBottom: '1px solid var(--border-hairline)' }}>
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate text-[16px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                    {trashSelectedIds.size} selected
                  </span>
                  <TagChip
                    onClick={() => {
                      const allSel = trashedNotes.length > 0 && trashedNotes.every((n) => trashSelectedIds.has(n.id))
                      if (allSel) setTrashSelectedIds(new Set())
                      else setTrashSelectedIds(new Set(trashedNotes.map((n) => n.id)))
                    }}
                  >
                    {trashedNotes.length > 0 && trashedNotes.every((n) => trashSelectedIds.has(n.id)) ? 'Clear' : 'All'}
                  </TagChip>
                </div>
                <ActionButton variant="primary" size="sm" onClick={() => setTrashSelect(false)}>
                  Done
                </ActionButton>
              </header>
            ) : (
              <SubpageHeader
                title="Trash"
                onBack={() => {
                  setPage('storage')
                  onBackFromTrash?.()
                }}
                right={
                  trashedNotes.length > 0 ? (
                    <>
                      <IconButton
                        ariaLabel="Select multiple trashed notes"
                        variant="surface"
                        onClick={() => setTrashSelect(true)}
                      >
                        <CheckSquare className="h-[17px] w-[17px]" strokeWidth={1.9} />
                      </IconButton>
                      <ActionButton variant="danger" size="sm" onClick={() => setConfirmEmptyTrash(true)}>
                        Empty
                      </ActionButton>
                    </>
                  ) : undefined
                }
              />
            )}

            {trashedNotes.length === 0 ? (
              <div className="tarz-card px-5 py-10 text-center">
                <p className="text-[13.5px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                  Trash is clean. Deleted notes stay here until you remove them.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {trashedNotes.map((note) => {
                  const selected = trashSelectedIds.has(note.id)
                  return (
                    <div
                      key={note.id}
                      onClick={() => {
                        if (trashSelectMode) toggleTrashSelect(note.id)
                      }}
                      className={`tarz-card flex w-full items-center justify-between gap-3 px-4 py-3.5 ${
                        trashSelectMode ? 'cursor-pointer' : ''
                      }`}
                      style={selected ? { boxShadow: '0 0 0 2px var(--ink-primary)' } : undefined}
                    >
                      {trashSelectMode && (
                        <span
                          className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                          style={{
                            backgroundColor: selected ? 'var(--ink-primary)' : 'var(--bg-recessed)',
                            color: 'var(--ink-inverse)',
                            border: selected ? 'none' : '1.5px solid var(--border-strong)',
                          }}
                        >
                          {selected ? '✓' : ''}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                          {note.title.trim() || 'Untitled note'}
                        </div>
                        <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--ink-tertiary)' }}>
                          Deleted {formatRelativeTime(note.deletedAt ?? note.updatedAt)}
                        </div>
                      </div>
                      {!trashSelectMode && (
                        <div className="flex shrink-0 items-center gap-1">
                          <IconButton
                            ariaLabel="Restore note"
                            variant="recessed"
                            onClick={() => {
                              triggerHaptic(7, settings.haptics)
                              onRestoreNote(note.id)
                            }}
                          >
                            <ArchiveRestore className="h-[17px] w-[17px]" strokeWidth={1.9} />
                          </IconButton>
                          <IconButton
                            ariaLabel="Delete permanently"
                            variant="danger"
                            onClick={() => setConfirmPermanent(note)}
                          >
                            <Trash2 className="h-[17px] w-[17px]" strokeWidth={1.9} />
                          </IconButton>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            <ConfirmSheet
              open={confirmPermanent !== null}
              title="Delete permanently?"
              description="This note cannot be restored after permanent deletion."
              confirmLabel="Delete forever"
              destructive
              onConfirm={() => {
                if (confirmPermanent) onPermanentlyDeleteNote(confirmPermanent.id)
              }}
              onCancel={() => setConfirmPermanent(null)}
            />

            <ConfirmSheet
              open={confirmBulkPermanent}
              title={`Delete ${trashSelectedIds.size} permanently?`}
              description="Selected notes cannot be restored after permanent deletion."
              confirmLabel="Delete forever"
              destructive
              onConfirm={() => {
                onBulkPermanentlyDeleteNotes(Array.from(trashSelectedIds))
                setTrashSelect(false)
              }}
              onCancel={() => setConfirmBulkPermanent(false)}
            />

            <ConfirmSheet
              open={confirmEmptyTrash}
              title="Empty Trash?"
              description={`Permanently delete all ${trashedNotes.length} notes in Trash?`}
              confirmLabel="Empty Trash"
              destructive
              onConfirm={() => {
                onEmptyTrash()
                setTrashSelect(false)
              }}
              onCancel={() => setConfirmEmptyTrash(false)}
            />

            <AnimatePresence>
              {trashSelectMode && trashSelectedIds.size > 0 && (
                <BulkActionDock
                  actions={[
                    {
                      id: 'restore',
                      label: 'Restore',
                      icon: <ArchiveRestore className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                      onClick: () => {
                        onBulkRestoreNotes(Array.from(trashSelectedIds))
                        setTrashSelect(false)
                      },
                    },
                    {
                      id: 'delete-forever',
                      label: 'Delete Forever',
                      destructive: true,
                      icon: <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.9} />,
                      onClick: () => setConfirmBulkPermanent(true),
                    },
                  ]}
                />
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      <PinKeypadSheet
        open={pinSheetMode !== null}
        mode={pinSheetMode ?? 'setup'}
        expectedHash={settings.pinHash}
        haptics={settings.haptics}
        onSuccess={(newHash) => {
          if (pinSheetMode === 'setup' && newHash) {
            onUpdateSettings({ pinHash: newHash })
            onToast('Privacy PIN saved')
          } else if (pinSheetMode === 'disable') {
            onUpdateSettings({ pinHash: undefined })
            onToast('Privacy PIN removed')
          }
        }}
        onClose={() => setPinSheetMode(null)}
      />
    </div>
  )
}

export default SettingsView
