// The settings of an app for a command of the tool: the options of the plugin
// in the Vite config of the app. The command loads that config as the dev
// server does, and reads the settings that the plugin carries.

import { resolveConfig } from 'vite'
import { messageOf } from '../src/tokens/format.ts'
import type { Settings } from './options.ts'
import { canvasPluginName, type CanvasApi } from './plugin.ts'

export type AppSettings = { kind: 'ok'; settings: Settings } | { kind: 'no-plugin' } | { kind: 'error'; message: string }

// What a command says when the config does not name the plugin.
export const noPluginText = "the Vite config of the app does not have the plugin of the canvas: add `canvas()` from 'canvas-editor/vite' to its `plugins`"

// `root` is the root of the app, with `/` between the parts.
export async function readAppSettings(root: string): Promise<AppSettings> {
  try {
    const config = await resolveConfig({ root, logLevel: 'silent' }, 'serve')
    const plugin = config.plugins.find((entry) => entry.name === canvasPluginName)
    return plugin === undefined ? { kind: 'no-plugin' } : { kind: 'ok', settings: (plugin.api as CanvasApi).settings }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The settings, or an error with the cause.
export async function appSettings(root: string): Promise<Settings> {
  const result = await readAppSettings(root)
  if (result.kind === 'ok') return result.settings
  throw new Error(result.kind === 'error' ? `the Vite config of the app cannot be read: ${result.message}` : noPluginText)
}
