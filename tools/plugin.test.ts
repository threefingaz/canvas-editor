import type { Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import { afterEach, describe, expect, test, vi } from 'vitest'
import canvas from '../vite-plugin.js'
import { screenCode, temporaryApp } from './app-fixtures.ts'
import { defaultSettings } from './options.ts'
import { canvasPluginName, canvasPlugins, type CanvasApi } from './plugin.ts'
import { prototypeModuleId } from './prototype-plugin.ts'

const editors = vi.hoisted(() => [] as string[])
vi.mock('./editor-server.ts', () => ({
  mountEditor: ({ name }: { name: string }) => Promise.resolve({ appChanged: () => {}, close: async () => void editors.push(name) }),
}))
afterEach(() => {
  editors.length = 0
  vi.unstubAllEnvs()
})

describe('canvasPlugins', () => {
  test('carries the settings for a command of the tool', () => {
    const plugin = canvasPlugins({ library: '@lib/core' }).find((entry) => entry.name === canvasPluginName) as Plugin<CanvasApi>
    expect(plugin.api).toEqual({ settings: { ...defaultSettings, library: ['@lib/core'] } })
  })

  test('the other plugins read the root and the base of the resolved config', () => {
    const app = temporaryApp({ 'src/screens/a/one.tsx': screenCode('One') })
    try {
      const plugins = canvasPlugins()
      const named = (name: string) => plugins.find((entry) => entry.name === name)!
      ;(named(canvasPluginName).configResolved as (config: ResolvedConfig) => void)({ root: app.root, base: '/app/' } as ResolvedConfig)
      const prototype = named('canvas-prototype')
      const id = (prototype.resolveId as unknown as (id: string) => string)(prototypeModuleId)
      const code = (prototype.load as unknown as (id: string) => string)(id)
      expect(code).toContain('export const base = "/app/"')
      expect(code).toContain(`import("${app.root}/src/screens/a/one.tsx")`)
    } finally {
      app.remove()
    }
  })

  test('stops with the problems of the options', () => {
    expect(() => canvasPlugins({ widths: [] })).toThrow('canvas options in the Vite config: `widths`')
  })
})

test('the plain JavaScript entry loads the plugin of the tool', async () => {
  const plugins = await canvas({ agent: 'clipboard' })
  expect(plugins.map((plugin: Plugin) => plugin.name)).toContain(canvasPluginName)
})

describe('the editor server closes with the server of the app', () => {
  // The parts of a server that the plugin uses.
  const serverOf = (name: string) => ({ name, httpServer: null, close: async () => void editors.push(`${name} app`) }) as unknown as ViteDevServer
  const started = () => {
    vi.stubEnv('VITEST', '')
    const plugin = canvasPlugins().find((entry) => entry.name === canvasPluginName)!
    return {
      start: (server: ViteDevServer) => (plugin.configureServer as (server: ViteDevServer) => Promise<void>)(server),
      // Vite 8 calls it at a restart and after a close.
      closeServer: plugin.closeServer as unknown as () => Promise<void>,
    }
  }

  test('at a restart the old one closes, also when the config is the same object, and the new one runs on', async () => {
    const { start, closeServer } = started()
    await start(serverOf('first'))
    await start(serverOf('second'))
    await closeServer()
    expect(editors).toEqual(['first'])
    await closeServer()
    expect(editors).toEqual(['first', 'second'])
  })

  test('a close closes the two one time', async () => {
    const { start, closeServer } = started()
    const server = serverOf('only')
    await start(server)
    await server.close()
    await closeServer()
    expect(editors).toEqual(['only', 'only app'])
  })
})
