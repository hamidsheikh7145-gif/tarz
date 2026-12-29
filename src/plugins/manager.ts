import type { Extension } from '@codemirror/state'
import { db, updatePlugin, type Note, type PluginRecord } from '../db/database'
import { BUILTIN_PLUGIN_MODULES, getBuiltInPluginRecords } from './builtIn'
import type {
  PluginCommand,
  PluginEventName,
  PluginRuntimeSnapshot,
  PluginSettingField,
  PluginSettingValue,
  PluginToolbarButton,
  RegisteredPluginCommand,
  RegisteredToolbarButton,
  TarzPluginContext,
  TarzPluginModule,
} from './types'

export interface PluginHostBridge {
  getActiveNote: () => Note | null
  insertText: (text: string) => void
  wrapSelection: (before: string, after?: string) => void
  showToast: (msg: string) => void
}

export function isUrlSafeModeActive(): boolean {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  return params.get('safeMode') === '1'
}

export async function ensureBuiltInPluginsSeeded(): Promise<void> {
  await db.open()
  const defaults = getBuiltInPluginRecords()
  for (const def of defaults) {
    const existing = await db.plugins.get(def.id)
    if (!existing) {
      await db.plugins.put(def)
    }
  }
}

export function compileCustomPlugin(code: string): TarzPluginModule {
  const trimmed = code.trim()
  if (!trimmed) {
    throw new Error('Plugin code is empty.')
  }
  // Support `return { ... }` style modules cleanly
  const fn = new Function(trimmed) as () => unknown
  const mod = fn() as Partial<TarzPluginModule> | undefined
  if (!mod || typeof mod !== 'object' || typeof mod.activate !== 'function') {
    throw new Error('Plugin must return an object with an activate(ctx) function.')
  }
  return {
    id: typeof mod.id === 'string' && mod.id.trim() ? mod.id.trim() : `custom_${Date.now()}`,
    name: typeof mod.name === 'string' && mod.name.trim() ? mod.name.trim() : 'Custom Plugin',
    version: typeof mod.version === 'string' && mod.version.trim() ? mod.version.trim() : '1.0.0',
    author: typeof mod.author === 'string' && mod.author.trim() ? mod.author.trim() : 'Custom',
    description:
      typeof mod.description === 'string' ? mod.description.trim() : 'Custom JavaScript plugin.',
    activate: mod.activate,
    deactivate: typeof mod.deactivate === 'function' ? mod.deactivate : undefined,
  }
}

type EventEntry = { pluginId: string; event: PluginEventName; handler: (note: Note | null) => void }

class TarzPluginManager {
  private cleanups: (() => void)[] = []
  private styleEls: HTMLStyleElement[] = []
  private eventHandlers: EventEntry[] = []
  private snapshot: PluginRuntimeSnapshot = {
    extensions: [],
    toolbarButtons: [],
    commands: [],
    settingSchemas: {},
    errors: {},
    activePluginIds: [],
  }
  private bridge: PluginHostBridge = {
    getActiveNote: () => null,
    insertText: () => {},
    wrapSelection: () => {},
    showToast: () => {},
  }
  private deactivateHooks: (() => void | Promise<void>)[] = []

  setBridge(next: PluginHostBridge): void {
    this.bridge = next
  }

  getActiveNote(): Note | null {
    return this.bridge.getActiveNote()
  }

  insertTextToActiveEditor(text: string): void {
    this.bridge.insertText(text)
  }

  getSnapshot(): PluginRuntimeSnapshot {
    return this.snapshot
  }

  emitEvent(event: PluginEventName, note: Note | null): void {
    for (const entry of this.eventHandlers) {
      if (entry.event !== event) continue
      try {
        entry.handler(note)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        this.snapshot.errors[entry.pluginId] = `Event ${event} error: ${msg}`
      }
    }
  }

  private teardownAll(): void {
    for (const hook of this.deactivateHooks) {
      try {
        void hook()
      } catch {
        // Isolate teardown errors
      }
    }
    this.deactivateHooks = []

    for (const fn of this.cleanups) {
      try {
        fn()
      } catch {
        // Ignore
      }
    }
    this.cleanups = []

    for (const el of this.styleEls) {
      el.remove()
    }
    this.styleEls = []
    this.eventHandlers = []
  }

  reload(records: PluginRecord[], safeMode: boolean): PluginRuntimeSnapshot {
    this.teardownAll()

    const extensions: Extension[] = []
    const toolbarButtons: RegisteredToolbarButton[] = []
    const commands: RegisteredPluginCommand[] = []
    const settingSchemas: Record<string, PluginSettingField[]> = {}
    const errors: Record<string, string> = {}
    const activePluginIds: string[] = []

    const urlSafe = isUrlSafeModeActive()
    const effectiveSafeMode = safeMode || urlSafe

    for (const record of records) {
      // Built-in schemas are always readable when inspecting plugin settings
      if (!record.enabled) {
        if (record.isBuiltIn) {
          const builtIn = BUILTIN_PLUGIN_MODULES[record.id]
          if (builtIn) {
            const schemaProbe: TarzPluginContext = {
              pluginId: record.id,
              registerCommand: () => () => {},
              registerToolbarButton: () => () => {},
              registerEditorExtension: () => () => {},
              onEvent: () => () => {},
              getActiveNote: () => null,
              insertText: () => {},
              wrapSelection: () => {},
              showToast: () => {},
              defineSettings: (s) => {
                settingSchemas[record.id] = s
              },
              getSetting: <T extends PluginSettingValue>(k: string, fb?: T) =>
                (record.settings?.[k] ?? fb) as T,
              setSetting: async () => {},
              addStyles: () => () => {},
            }
            try {
              void builtIn.activate(schemaProbe)
            } catch {
              // Ignore probe error
            }
          }
        }
        continue
      }

      // In Safe Mode, skip custom plugins completely (built-ins also stay quiet if URL safeMode)
      if (effectiveSafeMode && !record.isBuiltIn) {
        continue
      }

      try {
        const mod = record.isBuiltIn
          ? BUILTIN_PLUGIN_MODULES[record.id]
          : compileCustomPlugin(record.code || '')

        if (!mod) {
          throw new Error('Plugin module definition not found.')
        }

        const pluginSettings = { ...(record.settings || {}) }

        const ctx: TarzPluginContext = {
          pluginId: record.id,
          registerCommand: (cmd: PluginCommand) => {
            const fullId = `${record.id}:${cmd.id}`
            commands.push({ ...cmd, pluginId: record.id, fullId })
            return () => {
              const idx = commands.findIndex((c) => c.fullId === fullId)
              if (idx >= 0) commands.splice(idx, 1)
            }
          },
          registerToolbarButton: (btn: PluginToolbarButton) => {
            const fullId = `${record.id}:${btn.id}`
            toolbarButtons.push({ ...btn, pluginId: record.id, fullId })
            return () => {
              const idx = toolbarButtons.findIndex((b) => b.fullId === fullId)
              if (idx >= 0) toolbarButtons.splice(idx, 1)
            }
          },
          registerEditorExtension: (ext: Extension) => {
            extensions.push(ext)
            return () => {
              const idx = extensions.indexOf(ext)
              if (idx >= 0) extensions.splice(idx, 1)
            }
          },
          onEvent: (event: PluginEventName, handler: (note: Note | null) => void) => {
            const entry: EventEntry = { pluginId: record.id, event, handler }
            this.eventHandlers.push(entry)
            return () => {
              const idx = this.eventHandlers.indexOf(entry)
              if (idx >= 0) this.eventHandlers.splice(idx, 1)
            }
          },
          getActiveNote: () => this.bridge.getActiveNote(),
          insertText: (text: string) => this.bridge.insertText(text),
          wrapSelection: (before: string, after?: string) =>
            this.bridge.wrapSelection(before, after),
          showToast: (msg: string) => this.bridge.showToast(msg),
          defineSettings: (schema: PluginSettingField[]) => {
            settingSchemas[record.id] = schema
          },
          getSetting: <T extends PluginSettingValue>(key: string, fallback?: T): T => {
            if (key in pluginSettings) return pluginSettings[key] as T
            const schemaDef = settingSchemas[record.id]?.find((f) => f.key === key)
            return (schemaDef ? schemaDef.defaultValue : fallback) as T
          },
          setSetting: async (key: string, value: PluginSettingValue) => {
            pluginSettings[key] = value
            await updatePlugin(record.id, { settings: { ...pluginSettings } })
          },
          addStyles: (css: string) => {
            const el = document.createElement('style')
            el.setAttribute('data-tarz-plugin', record.id)
            el.textContent = css
            document.head.appendChild(el)
            this.styleEls.push(el)
            return () => el.remove()
          },
        }

        const maybeCleanup = mod.activate(ctx)
        if (typeof maybeCleanup === 'function') {
          this.cleanups.push(maybeCleanup)
        }
        if (mod.deactivate) {
          this.deactivateHooks.push(mod.deactivate)
        }
        activePluginIds.push(record.id)
      } catch (err) {
        errors[record.id] = err instanceof Error ? err.message : String(err)
      }
    }

    this.snapshot = {
      extensions,
      toolbarButtons,
      commands,
      settingSchemas,
      errors,
      activePluginIds,
    }
    return this.snapshot
  }
}

export const pluginManager = new TarzPluginManager()
