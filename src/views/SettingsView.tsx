import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  ArchiveRestore,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileJson,
  HardDriveUpload,
  Puzzle,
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
} from '../lib/backup'
import { formatBytes } from '../lib/media'
import { formatRelativeTime } from '../lib/dates'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { TactileToggle } from '../components/TactileToggle'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { PluginsView } from '../components/PluginsView'
import { CommandStudioView } from '../components/CommandStudioView'
import { GoogleDriveSection } from '../components/GoogleDriveSection'
import { BulkActionDock } from '../components/BulkActionDock'
import { AnimatePresence } from 'framer-motion'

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
const UI_SCALE_IDS: UiScaleId[] = ['compact', 'snug', 'default', 'large']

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
  const [inTrash, setInTrash] = useState(showTrashInitially)
  const [inPlugins, setInPlugins] = useState(showPluginsInitially)
  const [inCommands, setInCommands] = useState(showCommandsInitially)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmPermanent, setConfirmPermanent] = useState<Note | null>(null)
  const [confirmBulkPermanent, setConfirmBulkPermanent] = useState(false)
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false)
  const [trashSelectMode, setTrashSelectMode] = useState(false)
  const [trashSelectedIds, setTrashSelectedIds] = useState<Set<string>>(new Set())
  const [storageStats, setStorageStats] = useState({ dataBytes: 0, mediaBytes: 0, mediaCount: 0 })
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!inTrash && !inPlugins && !inCommands) return
    const onNativeBack = (e: Event) => {
      if (e.defaultPrevented) return
      e.preventDefault()
      if (inCommands) {
        setInCommands(false)
        onBackFromCommands?.()
      } else if (inPlugins) {
        setInPlugins(false)
        onBackFromPlugins?.()
      } else if (inTrash) {
        if (trashSelectMode) {
          setTrashSelectMode(false)
          setTrashSelectedIds(new Set())
          onSelectModeChange?.(false)
        } else {
          setInTrash(false)
          onBackFromTrash?.()
        }
      }
    }
    window.addEventListener('tarz:back', onNativeBack)
    return () => window.removeEventListener('tarz:back', onNativeBack)
  }, [inTrash, inPlugins, inCommands, trashSelectMode, onBackFromCommands, onBackFromPlugins, onBackFromTrash, onSelectModeChange])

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

  if (inCommands) {
    return (
      <CommandStudioView
        commands={commands}
        settings={settings}
        bridge={commandBridge}
        onUpdateSettings={onUpdateSettings}
        onBack={() => {
          setInCommands(false)
          onBackFromCommands?.()
        }}
        onToast={onToast}
      />
    )
  }

  if (inPlugins) {
    return (
      <PluginsView
        plugins={plugins}
        settingSchemas={pluginSettingSchemas}
        errors={pluginErrors}
        settings={settings}
        onBack={() => {
          setInPlugins(false)
          onBackFromPlugins?.()
        }}
        onUpdateSettings={onUpdateSettings}
        onToast={onToast}
      />
    )
  }

  if (inTrash) {
    const allTrashSelected =
      trashedNotes.length > 0 && trashedNotes.every((n) => trashSelectedIds.has(n.id))
    return (
      <div className="flex flex-col px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
        <header className="mb-4 flex items-center justify-between px-0.5 gap-2">
          {trashSelectMode ? (
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-[16px] font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                {trashSelectedIds.size} selected
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (allTrashSelected) setTrashSelectedIds(new Set())
                    else setTrashSelectedIds(new Set(trashedNotes.map((n) => n.id)))
                  }}
                  className="h-[34px] rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  {allTrashSelected ? 'Deselect All' : 'Select All'}
                </button>
                <button
                  type="button"
                  onClick={() => setTrashSelect(false)}
                  className="h-[34px] rounded-full px-3.5 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: TAP_SCALE.pill }}
                  transition={SPRINGS.tap}
                  onClick={() => {
                    setInTrash(false)
                    onBackFromTrash?.()
                  }}
                  className="inline-flex h-[36px] items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2.2} />
                  Back
                </motion.button>
                <h1
                  className="text-[21px] font-semibold tracking-[-0.02em]"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  Trash
                </h1>
              </div>

              {trashedNotes.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Select multiple trashed notes"
                    onClick={() => setTrashSelect(true)}
                    className="flex h-[36px] w-[36px] items-center justify-center rounded-full cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      boxShadow: 'var(--shadow-card)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    <CheckSquare className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEmptyTrash(true)}
                    className="h-[36px] rounded-full px-3 text-[12.5px] font-semibold cursor-pointer"
                    style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                  >
                    Empty Trash
                  </button>
                </div>
              )}
            </>
          )}
        </header>

        {trashedNotes.length === 0 ? (
          <div className="tarz-card px-5 py-10 text-center">
            <p className="text-[14px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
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
                  className={`tarz-card flex items-center justify-between gap-3 px-4 py-3.5 ${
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
                    <div
                      className="text-[14.5px] font-semibold truncate"
                      style={{ color: 'var(--ink-primary)' }}
                    >
                      {note.title.trim() || 'Untitled note'}
                    </div>
                    <div className="mt-0.5 text-[11.5px]" style={{ color: 'var(--ink-tertiary)' }}>
                      Deleted {formatRelativeTime(note.deletedAt ?? note.updatedAt)}
                    </div>
                  </div>
                  {!trashSelectMode && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Restore note"
                        onClick={() => {
                          triggerHaptic(7, settings.haptics)
                          onRestoreNote(note.id)
                        }}
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                      >
                        <ArchiveRestore className="h-4 w-4" strokeWidth={1.9} />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete permanently"
                        onClick={() => setConfirmPermanent(note)}
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-full cursor-pointer"
                        style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.9} />
                      </button>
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
                  label: 'Restore Selected',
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
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      <header className="px-0.5">
        <h1
          className="text-[23px] font-semibold tracking-[-0.025em] leading-none"
          style={{ color: 'var(--ink-primary)' }}
        >
          Settings
        </h1>
      </header>

      {/* Theme Selector */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          Theme
        </h2>
        <div
          className="tarz-card flex items-center justify-between p-2.5"
        >
          {THEME_IDS.map((id) => {
            const meta = THEME_META[id]
            const active = settings.theme === id
            return (
              <motion.button
                key={id}
                type="button"
                whileTap={{ scale: 0.92 }}
                transition={SPRINGS.tap}
                onClick={() => {
                  triggerHaptic(7, settings.haptics)
                  onUpdateSettings({ theme: id })
                }}
                className="flex flex-1 flex-col items-center gap-1.5 py-1 cursor-pointer"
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
                    className="h-[32px] w-[32px] rounded-full flex items-center justify-center text-[11px] font-semibold"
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
                  style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
                >
                  {meta.label}
                </span>
              </motion.button>
            )
          })}
        </div>
      </section>

      {/* Default Font */}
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
                className="tarz-card flex items-center justify-between px-3.5 py-2.5 text-left cursor-pointer"
                style={{
                  border: active
                    ? '2px solid var(--ink-primary)'
                    : '1px solid var(--border-hairline)',
                }}
              >
                <span
                  className="text-[13.5px] font-semibold truncate"
                  style={{ fontFamily: meta.cssVar, color: 'var(--ink-primary)' }}
                >
                  {meta.shortLabel}
                </span>
                <span
                  className="text-[14px] opacity-65"
                  style={{ fontFamily: meta.cssVar, color: 'var(--ink-primary)' }}
                >
                  Aa
                </span>
              </motion.button>
            )
          })}
        </div>
      </section>

      {/* Global Interface Scale */}
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
            Interface Scale
          </h2>
          <span className="text-[11.5px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
            {UI_SCALE_META[settings.uiScale ?? 'default'].pct}
          </span>
        </div>
        <div
          className="relative flex items-center rounded-full p-1"
          style={{
            backgroundColor: 'var(--bg-recessed)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {UI_SCALE_IDS.map((scaleId) => {
            const active = (settings.uiScale ?? 'default') === scaleId
            const meta = UI_SCALE_META[scaleId]
            return (
              <button
                key={scaleId}
                type="button"
                onClick={() => {
                  triggerHaptic(5, settings.haptics)
                  onUpdateSettings({ uiScale: scaleId })
                }}
                className="relative flex h-[34px] flex-1 items-center justify-center rounded-full text-[11.5px] font-semibold cursor-pointer"
                style={{ color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)' }}
              >
                {active && (
                  <motion.span
                    layoutId="ui-scale-pill"
                    transition={SPRINGS.pill}
                    className="absolute inset-0 rounded-full"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-thumb)',
                    }}
                  />
                )}
                <span className="relative z-10">{meta.label}</span>
              </button>
            )
          })}
        </div>
      </section>

      {/* Tactile Preferences */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          Preferences
        </h2>
        <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          <div className="flex items-center justify-between px-4 py-1.5">
            <div>
              <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                Haptics
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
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

          <div className="flex items-center justify-between px-4 py-1.5">
            <div>
              <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                Compact Note Cards
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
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

          <div className="flex items-center justify-between px-4 py-1.5">
            <div>
              <div className="text-[14.5px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                Auto-Archive Empty Drafts
              </div>
              <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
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
        </div>
      </section>

      {/* Extensions / Plugins & Commands */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          Extensions
        </h2>
        <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(6, settings.haptics)
              setInPlugins(true)
            }}
            className="flex h-[58px] w-full items-center justify-between px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
              >
                <Puzzle className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div>
                <div className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Plugins
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  {plugins.filter((p) => p.enabled).length} active · Built-in & custom JS
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(6, settings.haptics)
              setInCommands(true)
            }}
            className="flex h-[58px] w-full items-center justify-between px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)]"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                <Terminal className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div>
                <div className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Commands
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  {commands.filter((c) => c.enabled).length} active · Scraper & script studio
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} />
          </button>
        </div>
      </section>

      {/* Google Drive Cloud Backup */}
      <GoogleDriveSection
        settings={settings}
        onUpdateSettings={onUpdateSettings}
        onToast={onToast}
      />

      {/* Data Backup & Safety */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          Data & Backup
        </h2>

        <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleExportZip}
            className="flex h-[56px] w-full items-center justify-between px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
              >
                <Download className="h-[18px] w-[18px]" strokeWidth={2} />
              </span>
              <div>
                <div className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Export All Notes (.zip)
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  Markdown, Vault, commands, plugins & images
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} />
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleExportJson}
            className="flex h-[56px] w-full items-center justify-between px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                <FileJson className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div>
                <div className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Export Full JSON Backup
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  Lossless notes, Vault, commands, tasks & settings
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} />
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => fileInputRef.current?.click()}
            className="flex h-[56px] w-full items-center justify-between px-4 text-left cursor-pointer active:bg-[var(--bg-recessed)] disabled:opacity-50"
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-9 w-9 items-center justify-center rounded-[12px]"
                style={{ backgroundColor: 'var(--success-soft)', color: 'var(--success)' }}
              >
                <HardDriveUpload className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </span>
              <div>
                <div className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  Import Backup (.zip / .json / .md)
                </div>
                <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                  Safely merges without wiping existing notes
                </div>
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: 'var(--ink-tertiary)' }} />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,.md,.markdown,.txt"
            className="hidden"
            onChange={handleImport}
          />
        </div>

        {/* Trash row */}
        <motion.button
          type="button"
          whileTap={{ scale: TAP_SCALE.card }}
          transition={SPRINGS.tap}
          onClick={() => setInTrash(true)}
          className="tarz-card flex h-[54px] w-full items-center justify-between px-4 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <span
              className="flex h-8 w-8 items-center justify-center rounded-[11px]"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              <Trash2 className="h-4 w-4" strokeWidth={1.9} />
            </span>
            <span className="text-[14.5px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Trash
            </span>
          </div>
          <span
            className="rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold tabular-nums"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-secondary)' }}
          >
            {trashedNotes.length}
          </span>
        </motion.button>
      </section>

      {/* Storage Breakdown & Image Cleanup */}
      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          Storage
        </h2>
        <div className="tarz-card flex flex-col gap-2.5 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4" style={{ color: 'var(--ink-secondary)' }} strokeWidth={1.85} />
              <span className="text-[13px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                IndexedDB Usage
              </span>
            </div>
            <span className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
              {liveNotesCount} notes · {folders.length} folders · {tasks.length} tasks
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div
              className="rounded-[14px] px-3 py-2.5"
              style={{ backgroundColor: 'var(--bg-recessed)' }}
            >
              <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Notes & Data
              </div>
              <div
                className="mt-0.5 text-[14px] font-semibold tabular-nums"
                style={{ color: 'var(--ink-primary)' }}
              >
                {formatBytes(storageStats.dataBytes)}
              </div>
            </div>
            <div
              className="rounded-[14px] px-3 py-2.5"
              style={{ backgroundColor: 'var(--bg-recessed)' }}
            >
              <div className="text-[11px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                Images ({storageStats.mediaCount})
              </div>
              <div
                className="mt-0.5 text-[14px] font-semibold tabular-nums"
                style={{ color: 'var(--ink-primary)' }}
              >
                {formatBytes(storageStats.mediaBytes)}
              </div>
            </div>
          </div>

          <motion.button
            type="button"
            disabled={busy !== null}
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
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
            className="inline-flex h-[40px] w-full items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent-coral)' }} />
            Clean Unused Images
          </motion.button>
        </div>
      </section>
    </div>
  )
}

export default SettingsView
