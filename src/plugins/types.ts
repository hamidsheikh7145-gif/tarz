import type { Extension } from '@codemirror/state'
import type { Note } from '../db/database'

export type PluginEventName = 'note:open' | 'note:save' | 'note:create'

export type PluginSettingValue = string | number | boolean

export interface PluginSettingField {
  key: string
  label: string
  description?: string
  type: 'toggle' | 'number' | 'text' | 'textarea'
  defaultValue: PluginSettingValue
  min?: number
  max?: number
  step?: number
  placeholder?: string
}

export interface PluginCommand {
  id: string
  label: string
  icon?: string
  run: (ctx: TarzPluginContext) => void | Promise<void>
}

export interface PluginToolbarButton {
  id: string
  label: string
  icon: string
  onPress: (ctx: TarzPluginContext) => void | Promise<void>
}

export interface RegisteredPluginCommand extends PluginCommand {
  pluginId: string
  fullId: string
}

export interface RegisteredToolbarButton extends PluginToolbarButton {
  pluginId: string
  fullId: string
}

export interface TarzPluginContext {
  pluginId: string
  registerCommand: (cmd: PluginCommand) => () => void
  registerToolbarButton: (btn: PluginToolbarButton) => () => void
  registerEditorExtension: (ext: Extension) => () => void
  onEvent: (event: PluginEventName, handler: (note: Note | null) => void) => () => void
  getActiveNote: () => Note | null
  insertText: (text: string) => void
  wrapSelection: (before: string, after?: string) => void
  showToast: (msg: string) => void
  defineSettings: (schema: PluginSettingField[]) => void
  getSetting: <T extends PluginSettingValue = PluginSettingValue>(
    key: string,
    fallback?: T
  ) => T
  setSetting: (key: string, value: PluginSettingValue) => Promise<void>
  addStyles: (css: string) => () => void
}

export interface TarzPluginModule {
  id: string
  name: string
  version: string
  author: string
  description: string
  activate: (ctx: TarzPluginContext) => void | (() => void) | Promise<void | (() => void)>
  deactivate?: () => void | Promise<void>
}

export interface PluginRuntimeSnapshot {
  extensions: Extension[]
  toolbarButtons: RegisteredToolbarButton[]
  commands: RegisteredPluginCommand[]
  settingSchemas: Record<string, PluginSettingField[]>
  errors: Record<string, string>
  activePluginIds: string[]
}

export const STARTER_PLUGIN_TEMPLATE = `// Tarz Custom Plugin Template
// Return an object with metadata and an activate(ctx) function.
return {
  id: 'my-custom-plugin',
  name: 'Timestamp Helper',
  version: '1.0.0',
  author: 'You',
  description: 'Adds a toolbar button to insert the current date & time.',
  activate(ctx) {
    ctx.defineSettings([
      {
        key: 'prefix',
        label: 'Insert Prefix',
        type: 'text',
        defaultValue: 'Updated: ',
        placeholder: 'Prefix text...'
      }
    ]);

    ctx.registerToolbarButton({
      id: 'insert-now',
      label: 'Time',
      icon: 'clock',
      onPress(c) {
        const prefix = c.getSetting('prefix', '');
        const stamp = new Date().toLocaleString([], {
          dateStyle: 'medium',
          timeStyle: 'short'
        });
        c.insertText(\`\${prefix}\${stamp}\`);
        c.showToast('Inserted timestamp');
      }
    });
  }
};`
