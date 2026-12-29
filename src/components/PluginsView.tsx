import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  AlertTriangle,
  ChevronLeft,
  Code2,
  Copy,
  FileCode2,
  Plus,
  Settings2,
  ShieldAlert,
  Trash2,
} from 'lucide-react'
import {
  createId,
  deletePlugin,
  updatePlugin,
  upsertPlugin,
  type AppSettings,
  type PluginRecord,
} from '../db/database'
import { compileCustomPlugin, isUrlSafeModeActive } from '../plugins/manager'
import {
  STARTER_PLUGIN_TEMPLATE,
  type PluginSettingField,
  type PluginSettingValue,
} from '../plugins/types'
import { SPRINGS, TAP_SCALE } from '../lib/motion'
import { triggerHaptic } from '../lib/haptics'
import { TactileToggle } from './TactileToggle'
import { SpringSheet } from './SpringSheet'
import { ConfirmSheet } from './ConfirmSheet'

interface PluginsViewProps {
  plugins: PluginRecord[]
  settingSchemas: Record<string, PluginSettingField[]>
  errors: Record<string, string>
  settings: AppSettings
  onBack: () => void
  onUpdateSettings: (changes: Partial<AppSettings>) => void
  onToast: (text: string) => void
}

export function PluginsView({
  plugins,
  settingSchemas,
  errors,
  settings,
  onBack,
  onUpdateSettings,
  onToast,
}: PluginsViewProps) {
  const [configPlugin, setConfigPlugin] = useState<PluginRecord | null>(null)
  const [installerOpen, setInstallerOpen] = useState(false)
  const [editingCustom, setEditingCustom] = useState<PluginRecord | null>(null)
  const [customCode, setCustomCode] = useState(STARTER_PLUGIN_TEMPLATE)
  const [installerError, setInstallerError] = useState<string | null>(null)
  const [pendingWarningAction, setPendingWarningAction] = useState<(() => void) | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<PluginRecord | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const urlSafeMode = isUrlSafeModeActive()
  const safeModeActive = Boolean(settings.safeMode) || urlSafeMode

  const builtIns = plugins.filter((p) => p.isBuiltIn)
  const customs = plugins.filter((p) => !p.isBuiltIn)

  const openAddCustom = () => {
    setEditingCustom(null)
    setCustomCode(STARTER_PLUGIN_TEMPLATE)
    setInstallerError(null)
    setInstallerOpen(true)
  }

  const openEditCustom = (plugin: PluginRecord) => {
    setEditingCustom(plugin)
    setCustomCode(plugin.code || STARTER_PLUGIN_TEMPLATE)
    setInstallerError(null)
    setInstallerOpen(true)
  }

  const validateAndInstall = (codeText: string) => {
    setInstallerError(null)
    try {
      const mod = compileCustomPlugin(codeText)
      setPendingWarningAction(() => async () => {
        const now = Date.now()
        const targetId = editingCustom ? editingCustom.id : mod.id || createId('plg')
        const existing = plugins.find((p) => p.id === targetId && !p.isBuiltIn)
        const record: PluginRecord = {
          id: existing ? existing.id : targetId,
          name: mod.name,
          version: mod.version,
          author: mod.author,
          description: mod.description,
          enabled: editingCustom ? editingCustom.enabled : true,
          isBuiltIn: false,
          code: codeText,
          settings: editingCustom ? editingCustom.settings : {},
          createdAt: editingCustom ? editingCustom.createdAt : now,
          updatedAt: now,
        }
        await upsertPlugin(record)
        triggerHaptic(10, settings.haptics)
        setInstallerOpen(false)
        onToast(editingCustom ? `Updated “${record.name}”` : `Installed “${record.name}”`)
      })
    } catch (err) {
      setInstallerError(err instanceof Error ? err.message : 'Invalid plugin code')
    }
  }

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text) as { code?: string }
        if (typeof parsed.code === 'string') {
          setCustomCode(parsed.code)
        } else {
          setInstallerError('JSON plugin file must contain a "code" string property.')
          return
        }
      } else {
        setCustomCode(text)
      }
      setEditingCustom(null)
      setInstallerError(null)
      setInstallerOpen(true)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not read plugin file')
    }
  }

  const handleSettingChange = async (
    plugin: PluginRecord,
    key: string,
    value: PluginSettingValue
  ) => {
    const nextSettings = { ...(plugin.settings || {}), [key]: value }
    await updatePlugin(plugin.id, { settings: nextSettings })
    setConfigPlugin((prev) =>
      prev && prev.id === plugin.id ? { ...prev, settings: nextSettings } : prev
    )
  }

  const renderPluginCard = (plugin: PluginRecord) => {
    const err = errors[plugin.id]
    const schema = settingSchemas[plugin.id] ?? []
    const disabledBySafe = safeModeActive && !plugin.isBuiltIn

    return (
      <div key={plugin.id} className="tarz-card px-4 py-3 flex flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className="text-[14.5px] font-semibold"
                style={{ color: 'var(--ink-primary)' }}
              >
                {plugin.name}
              </span>
              <span
                className="rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold tabular-nums"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-tertiary)' }}
              >
                v{plugin.version}
              </span>
              {disabledBySafe && (
                <span
                  className="rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold"
                  style={{ backgroundColor: 'var(--accent-coral-soft)', color: 'var(--accent-coral)' }}
                >
                  Paused (Safe)
                </span>
              )}
            </div>
            <p
              className="mt-1 text-[12.5px] leading-snug"
              style={{ color: 'var(--ink-secondary)' }}
            >
              {plugin.description}
            </p>
          </div>

          <TactileToggle
            checked={plugin.enabled}
            onChange={(next) => {
              void updatePlugin(plugin.id, { enabled: next })
              onToast(next ? `${plugin.name} enabled` : `${plugin.name} disabled`)
            }}
            label={`Toggle ${plugin.name}`}
            haptics={settings.haptics}
          />
        </div>

        {/* Inline error badge */}
        {err && (
          <div
            className="flex items-start gap-2 rounded-[12px] px-3 py-2 text-[11.5px]"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span className="break-words">{err}</span>
          </div>
        )}

        {/* Footer actions */}
        {(schema.length > 0 || !plugin.isBuiltIn) && (
          <div
            className="flex items-center justify-end gap-2 pt-1.5 border-t"
            style={{ borderColor: 'var(--border-hairline)' }}
          >
            {schema.length > 0 && (
              <button
                type="button"
                onClick={() => setConfigPlugin(plugin)}
                className="inline-flex h-[32px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
              >
                <Settings2 className="h-3.5 w-3.5" strokeWidth={2} />
                Configure
              </button>
            )}
            {!plugin.isBuiltIn && (
              <>
                <button
                  type="button"
                  onClick={() => openEditCustom(plugin)}
                  className="inline-flex h-[32px] items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
                >
                  <Code2 className="h-3.5 w-3.5" strokeWidth={2} />
                  Inspect / Edit
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${plugin.name}`}
                  onClick={() => setConfirmDelete(plugin)}
                  className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-full cursor-pointer"
                  style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 px-4 pt-[calc(14px+env(safe-area-inset-top))] tarz-bottom-pad">
      <header className="flex items-center justify-between px-0.5">
        <div className="flex items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: TAP_SCALE.pill }}
            transition={SPRINGS.tap}
            onClick={onBack}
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
            Plugins
          </h1>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: TAP_SCALE.pill }}
          transition={SPRINGS.tap}
          onClick={openAddCustom}
          className="tarz-lime-pill inline-flex h-[36px] items-center gap-1 rounded-full px-3 text-[12.5px] font-semibold cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2.3} />
          Add
        </motion.button>
      </header>

      {/* Safe Mode Card */}
      <div className="tarz-card flex items-center justify-between px-4 py-2">
        <div className="flex items-center gap-3 min-w-0 pr-2">
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
            style={{
              backgroundColor: safeModeActive ? 'var(--accent-coral-soft)' : 'var(--bg-recessed)',
              color: safeModeActive ? 'var(--accent-coral)' : 'var(--ink-secondary)',
            }}
          >
            <ShieldAlert className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </span>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              Safe Mode
            </div>
            <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
              {urlSafeMode
                ? 'Active via ?safeMode=1 URL parameter'
                : 'Pause all custom JS plugins safely'}
            </div>
          </div>
        </div>
        <TactileToggle
          checked={safeModeActive}
          disabled={urlSafeMode}
          onChange={(v) => {
            onUpdateSettings({ safeMode: v })
            onToast(v ? 'Safe Mode enabled' : 'Safe Mode turned off')
          }}
          label="Toggle safe mode"
          haptics={settings.haptics}
        />
      </div>

      {/* Built-in Plugins */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
            Built-in Plugins
          </h2>
          <span className="text-[11.5px] tabular-nums" style={{ color: 'var(--ink-tertiary)' }}>
            {builtIns.filter((p) => p.enabled).length}/{builtIns.length} active
          </span>
        </div>
        <div className="flex flex-col gap-2.5">{builtIns.map(renderPluginCard)}</div>
      </section>

      {/* Custom Plugins */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-[13px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
            Custom Plugins
          </h2>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-[12px] font-semibold cursor-pointer"
            style={{ color: 'var(--accent-coral)' }}
          >
            Import .js / .json
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".js,.json"
            className="hidden"
            onChange={handleFileImport}
          />
        </div>

        {customs.length === 0 ? (
          <div className="tarz-card px-5 py-6 text-center">
            <p className="text-[13.5px]" style={{ color: 'var(--ink-secondary)' }}>
              No custom plugins yet. Add one with JavaScript to extend your toolbar or editor.
            </p>
            <button
              type="button"
              onClick={openAddCustom}
              className="mt-3.5 inline-flex h-[38px] items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              <FileCode2 className="h-4 w-4" />
              + Add Custom Plugin
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">{customs.map(renderPluginCard)}</div>
        )}
      </section>

      {/* Plugin Settings Spring Sheet */}
      <SpringSheet
        open={configPlugin !== null}
        onClose={() => setConfigPlugin(null)}
        ariaLabel="Plugin settings"
      >
        {configPlugin && (
          <div className="flex flex-col gap-3 pb-2">
            <div className="px-1">
              <h3 className="text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
                {configPlugin.name} Settings
              </h3>
              <p className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                Changes apply immediately to active editors.
              </p>
            </div>

            <div className="tarz-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              {(settingSchemas[configPlugin.id] ?? []).map((field) => {
                const rawVal = configPlugin.settings?.[field.key] ?? field.defaultValue
                if (field.type === 'toggle') {
                  return (
                    <div
                      key={field.key}
                      className="flex items-center justify-between px-4 py-2"
                    >
                      <div className="pr-2">
                        <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                          {field.label}
                        </div>
                        {field.description && (
                          <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                            {field.description}
                          </div>
                        )}
                      </div>
                      <TactileToggle
                        checked={Boolean(rawVal)}
                        onChange={(v) => void handleSettingChange(configPlugin, field.key, v)}
                        label={field.label}
                        haptics={settings.haptics}
                      />
                    </div>
                  )
                }

                if (field.type === 'number') {
                  return (
                    <div key={field.key} className="flex flex-col gap-2 px-4 py-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                            {field.label}
                          </div>
                          {field.description && (
                            <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                              {field.description}
                            </div>
                          )}
                        </div>
                        <input
                          type="number"
                          min={field.min}
                          max={field.max}
                          step={field.step}
                          value={Number(rawVal)}
                          onChange={(e) => {
                            const n = parseFloat(e.target.value)
                            if (Number.isFinite(n)) {
                              void handleSettingChange(configPlugin, field.key, n)
                            }
                          }}
                          className="h-[36px] w-[86px] rounded-[12px] px-2.5 text-right text-[14px] font-semibold tabular-nums outline-none"
                          style={{
                            backgroundColor: 'var(--bg-recessed)',
                            color: 'var(--ink-primary)',
                            border: '1px solid var(--border-strong)',
                          }}
                        />
                      </div>
                    </div>
                  )
                }

                if (field.type === 'textarea') {
                  return (
                    <div key={field.key} className="flex flex-col gap-1.5 px-4 py-3">
                      <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                        {field.label}
                      </div>
                      {field.description && (
                        <div className="text-[11.5px]" style={{ color: 'var(--ink-secondary)' }}>
                          {field.description}
                        </div>
                      )}
                      <textarea
                        rows={4}
                        value={String(rawVal)}
                        placeholder={field.placeholder}
                        onChange={(e) =>
                          void handleSettingChange(configPlugin, field.key, e.target.value)
                        }
                        className="mt-1 w-full rounded-[14px] p-3 text-[13px] outline-none resize-none"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          backgroundColor: 'var(--bg-recessed)',
                          color: 'var(--ink-primary)',
                          border: '1px solid var(--border-strong)',
                        }}
                      />
                    </div>
                  )
                }

                return (
                  <div key={field.key} className="flex flex-col gap-1.5 px-4 py-3">
                    <div className="text-[14px] font-medium" style={{ color: 'var(--ink-primary)' }}>
                      {field.label}
                    </div>
                    <input
                      type="text"
                      value={String(rawVal)}
                      placeholder={field.placeholder}
                      onChange={(e) =>
                        void handleSettingChange(configPlugin, field.key, e.target.value)
                      }
                      className="h-[40px] w-full rounded-[12px] px-3 text-[14px] outline-none"
                      style={{
                        backgroundColor: 'var(--bg-recessed)',
                        color: 'var(--ink-primary)',
                        border: '1px solid var(--border-strong)',
                      }}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </SpringSheet>

      {/* Custom Plugin Installer / Editor Sheet */}
      <SpringSheet
        open={installerOpen}
        onClose={() => setInstallerOpen(false)}
        ariaLabel="Add or edit custom plugin"
      >
        <div className="flex flex-col gap-3 pb-2">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-[17px] font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {editingCustom ? `Edit ${editingCustom.name}` : 'Add Custom Plugin'}
            </h3>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(STARTER_PLUGIN_TEMPLATE)
                onToast('Copied starter template')
              }}
              className="inline-flex h-[32px] items-center gap-1 rounded-full px-3 text-[12px] font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--bg-recessed)', color: 'var(--ink-primary)' }}
            >
              <Copy className="h-3.5 w-3.5" />
              Template
            </button>
          </div>

          <textarea
            rows={11}
            value={customCode}
            onChange={(e) => setCustomCode(e.target.value)}
            spellCheck={false}
            className="selectable-text w-full rounded-[16px] p-3 text-[12.5px] leading-relaxed outline-none resize-none"
            style={{
              fontFamily: 'var(--font-mono)',
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              border: '1px solid var(--border-strong)',
            }}
          />

          {installerError && (
            <div
              className="flex items-start gap-2 rounded-[12px] px-3 py-2 text-[12px]"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{installerError}</span>
            </div>
          )}

          <motion.button
            type="button"
            whileTap={{ scale: TAP_SCALE.button }}
            transition={SPRINGS.tap}
            onClick={() => validateAndInstall(customCode)}
            className="h-[48px] w-full rounded-full text-[15px] font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ink-primary)', color: 'var(--ink-inverse)' }}
          >
            {editingCustom ? 'Validate & Update Plugin' : 'Validate & Install Plugin'}
          </motion.button>
        </div>
      </SpringSheet>

      {/* Security Warning Confirmation Sheet */}
      <ConfirmSheet
        open={pendingWarningAction !== null}
        title="Run custom JavaScript plugin?"
        description="Custom plugins execute locally in your browser with full access to Tarz notes, tasks, and settings. Only install code you trust. You can always recover using ?safeMode=1."
        confirmLabel="I trust it — Install"
        destructive
        onConfirm={() => {
          pendingWarningAction?.()
        }}
        onCancel={() => setPendingWarningAction(null)}
      />

      {/* Delete Custom Plugin Sheet */}
      <ConfirmSheet
        open={confirmDelete !== null}
        title={`Delete “${confirmDelete?.name ?? ''}”?`}
        description="This removes the custom plugin code and its settings from IndexedDB."
        confirmLabel="Delete plugin"
        destructive
        onConfirm={() => {
          if (confirmDelete) {
            void deletePlugin(confirmDelete.id)
            onToast(`Deleted “${confirmDelete.name}”`)
          }
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}
