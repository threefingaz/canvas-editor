import { afterEach, describe, expect, test } from 'vitest'
import { configCode, temporaryApp, type TemporaryApp } from './app-fixtures.ts'
import { appSettings, noPluginText, readAppSettings } from './app-config.ts'
import { defaultSettings } from './options.ts'

let app: TemporaryApp | null = null
afterEach(() => {
  app?.remove()
  app = null
})

const rootWith = (files: Record<string, string>) => (app = temporaryApp(files)).root

describe('the settings of an app', () => {
  test('are the ones of the plugin in its Vite config', async () => {
    const root = rootWith({ 'vite.config.js': configCode("{ library: '@acme/ui' }") })
    expect(await appSettings(root)).toEqual({ ...defaultSettings, library: ['@acme/ui'] })
  })

  test('a config with no plugin, and no config at all, say what to add', async () => {
    for (const files of [{ 'vite.config.js': 'export default {}\n' }, {}] as Record<string, string>[]) {
      const root = rootWith(files)
      expect(await readAppSettings(root)).toEqual({ kind: 'no-plugin' })
      await expect(appSettings(root)).rejects.toThrow(noPluginText)
      app!.remove()
    }
  })

  test('a config that throws, and a wrong option, give their cause, not the default settings', async () => {
    const throws = rootWith({ 'vite.config.js': "throw new Error('no such key')\n" })
    await expect(appSettings(throws)).rejects.toThrow(/^the Vite config of the app cannot be read: .*no such key/)
    app!.remove()
    const wrong = rootWith({ 'vite.config.js': configCode('{ widths: [] }') })
    await expect(appSettings(wrong)).rejects.toThrow('`widths`')
  })
})
