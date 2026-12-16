import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, realpathSync } from 'node:fs'
import { request as httpRequest } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLogger, createServer, type InlineConfig, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { framesChangedEvent, requestChangedEvent } from '../src/requests/api.ts'
import { editorBase } from '../src/runtime/route.ts'
import { configCode, removeFolder, screenCode, temporaryApp, tokensCode, type TemporaryApp } from './app-fixtures.ts'
import { readDevServer } from './dev-record.ts'
import { editorConfig, editorHosts, editorRedirect, framesChange, ignoresFile, isEditorAddress, mountEditor } from './editor-server.ts'
import { defaultSettings, type CanvasOptions, type Settings } from './options.ts'
import { canvasPlugins } from './plugin.ts'
import { foldsCase, toolRoot } from './project.ts'
import { changedScreens } from './prototype-plugin.ts'
import { readScreenList } from './screen-files.ts'

// No server of these tests looks for packages to prepare while it runs: no test
// needs it, and a close of Vite does not wait for that work. It then writes into
// the folder of an app that is gone already, an error that no test can catch.
vi.mock('vite', async (original) => {
  const vite = await original<typeof import('vite')>()
  const createServer = (config: InlineConfig) => vite.createServer(vite.mergeConfig(config, { optimizeDeps: { noDiscovery: true } }))
  return { ...vite, createServer }
})

// Each read of the list of the screens from the disk, for the test of a save.
vi.mock('./screen-files.ts', async (original) => {
  const files = await original<typeof import('./screen-files.ts')>()
  return { ...files, readScreenList: vi.fn(files.readScreenList) }
})

describe('the addresses', () => {
  test('the editor has each address below `/__canvas/`', () => {
    for (const url of ['/__canvas/', '/__canvas/?screen=a', '/__canvas/src/editor/main.tsx', '/__canvas/requests/a']) {
      expect(isEditorAddress(url), url).toBe(true)
    }
    for (const url of ['/', '/__canvas', '/__canvases/', '/clients/__canvas/', '/?to=/__canvas/']) {
      expect(isEditorAddress(url), url).toBe(false)
    }
  })

  test('the address with no slash goes to the page, with its parameters', () => {
    expect(editorRedirect('/__canvas')).toBe('/__canvas/')
    expect(editorRedirect('/__canvas?screen=a')).toBe('/__canvas/?screen=a')
    for (const url of ['/__canvas/', '/__canvases', '/']) expect(editorRedirect(url), url).toBeNull()
  })
})

test('the config: the folder of the tool as the root, the caches in the app, and no config file of the app', () => {
  const upgrades = new EventEmitter()
  const config = editorConfig({ settings: defaultSettings, root: '/app', base: '/', editor: null }, [{ name: 'own' }], upgrades, '/app/dist')
  expect(config).toMatchObject({ configFile: false, root: toolRoot, base: editorBase, cacheDir: '/app/.canvas/vite-editor' })
  expect(config.resolve?.dedupe).toEqual(['react', 'react-dom'])
  expect(config.server).toMatchObject({ middlewareMode: true, ws: { server: upgrades }, fs: { allow: [toolRoot, '/app'] } })
  expect(config.plugins).toContainEqual({ name: 'own' })
})

test('the watcher of the editor sees the files of the editor only, also with an app in the folder of the tool', () => {
  const root = `${toolRoot}/sample`
  const settings = { ...defaultSettings, tokens: './src/theme/tokens.ts', library: ['./'] }
  const seen = (path: string, own: Settings = settings) => !ignoresFile({ root, settings: own }, `${root}/out`)(path)
  for (const path of [toolRoot, `${toolRoot}/index.html`, `${toolRoot}/src/editor/App.tsx`, `${root}/.canvas/requests/a/one.json`, `${root}/src/theme/base.css`]) {
    expect(seen(path), path).toBe(true)
  }
  for (const path of [`${root}/out/index.html`, `${root}/out/assets/index.css`, `${root}/other.html`, `${root}/.canvas/vite-editor/deps/a.js`, `${toolRoot}/README.md`]) {
    expect(seen(path), path).toBe(false)
  }
  // With no tokens, no code of the app.
  expect(seen(`${root}/src/theme/base.css`, defaultSettings)).toBe(false)
})

test('of the work folder, the watcher sees only the request files and the token file', () => {
  const root = '/elsewhere/app'
  const seen = (path: string) => !ignoresFile({ root, settings: defaultSettings }, `${root}/dist`)(path)
  // The folder itself, to go into it, and the parts that a listener reads.
  for (const path of [`${root}/.canvas`, `${root}/.canvas/requests`, `${root}/.canvas/requests/onboarding/welcome.json`, `${root}/.canvas/tokens.json`]) {
    expect(seen(path), path).toBe(true)
  }
  const others = [
    `${root}/.canvas/issues/onboarding/welcome.json`,
    `${root}/.canvas/trash/onboarding/welcome/welcome.tsx`,
    `${root}/.canvas/tmp/write-1.json`,
    `${root}/.canvas/dev.json`,
    `${root}/.canvas/vite-editor/deps/a.js`,
    `${root}/.canvas/openspec`,
    `${root}/.canvas/openspec/config/openspec/config.json`,
    // A name that only begins as a part that is seen.
    `${root}/.canvas/requests-old/a.json`,
    `${root}/.canvas/tokens.json.tmp`,
  ]
  for (const path of others) expect(seen(path), path).toBe(false)
})

test('the editor answers the hosts of the app, and each host of a server with HTTPS', () => {
  const allowed = ['app.test']
  const hosts = editorHosts({ allowedHosts: allowed })
  expect(hosts).toEqual(allowed)
  // Vite adds to the list of a server.
  expect(hosts).not.toBe(allowed)
  expect(editorHosts({})).toEqual([])
  expect(editorHosts({ allowedHosts: true })).toBe(true)
  expect(editorHosts({ allowedHosts: allowed, https: {} })).toBe(true)
})

test('a server of the app with no HTTP server of its own gets a warning: no message reaches the editor', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'canvas-middleware-')))
  const logger = createLogger('silent')
  const warn = vi.spyOn(logger, 'warn')
  const app = await createServer({ configFile: false, root, customLogger: logger, server: { middlewareMode: true, ws: false } })
  const link = await mountEditor(app, { settings: defaultSettings, root, base: '/', editor: null })
  expect(warn.mock.calls.map(([text]) => text)).toContainEqual(expect.stringContaining('the editor gets no message'))
  await link.close()
  await app.close()
  removeFolder(root)
}, 60_000)

test('a change of a file names the screens, or each one; a change of no screen is no message', () => {
  expect(framesChange(['a/one'], 'src/screens/a/one.tsx')).toEqual({ ids: ['a/one'], file: 'src/screens/a/one.tsx' })
  expect(framesChange(null, 'src/App.tsx')).toEqual({ ids: null, file: 'src/App.tsx' })
  expect(framesChange([], 'README.md')).toBeNull()
})

// A small app with the plugin, on a free port: the server of the app, and the
// editor server that the plugin joins with it.
type RunningApp = {
  app: TemporaryApp
  server: ViteDevServer
  origin: string
  get: (path: string, init?: RequestInit) => Promise<Response>
  close: () => Promise<void>
}

async function runningApp(options: CanvasOptions = {}, config: InlineConfig = {}, files: Record<string, string> = {}): Promise<RunningApp> {
  const app = temporaryApp({
    'index.html': '<!doctype html><html><head><title>The app</title></head><body><div id="root"></div></body></html>',
    'src/screens/a/one.tsx': screenCode('One'),
    ...files,
  })
  // The plugin starts no editor in a test runner.
  vi.stubEnv('VITEST', '')
  let server: ViteDevServer | undefined
  const close = async () => {
    try {
      await server?.close()
    } finally {
      app.remove()
    }
  }
  try {
    server = await createServer({
      configFile: false,
      root: app.root,
      logLevel: 'silent',
      plugins: [canvasPlugins(options)],
      ...config,
      server: { port: 0, host: '127.0.0.1', ...config.server },
    })
    await server.listen()
  } catch (error) {
    await close()
    throw error
  } finally {
    vi.unstubAllEnvs()
  }
  const origin = `http://127.0.0.1:${(server.httpServer!.address() as AddressInfo).port}`
  return { app, server, origin, close, get: (path, init) => fetch(`${origin}${path}`, { redirect: 'manual', ...init }) }
}

// The messages of the editor server to a page of the editor, or with the base
// `/` of the server of the app to a page of the app.
async function editorSocket({ origin, get }: RunningApp, base = editorBase) {
  const client = await (await get(`${base}@vite/client`)).text()
  const token = /wsToken = "([^"]+)"/.exec(client)![1]
  const socket = new WebSocket(`${origin.replace('http', 'ws')}${base}?token=${token}`, 'vite-hmr')
  const messages: { type: string; event?: string; data?: unknown }[] = []
  socket.addEventListener('message', ({ data }) => messages.push(JSON.parse(String(data))))
  // The data of the first message of an event.
  const first = (event: string) =>
    vi.waitFor(
      () => {
        const message = messages.find((entry) => entry.event === event)
        if (message === undefined) throw new Error(`the editor got no message ${event}`)
        return message.data
      },
      { timeout: 10_000, interval: 20 },
    )
  const closed = new Promise((resolve) => socket.addEventListener('close', resolve))
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve)
    socket.addEventListener('error', reject)
  })
  return { messages, first, closed }
}

describe('in the server of an app', () => {
  let running: RunningApp | undefined
  let root = ''
  let origin = ''
  let get: RunningApp['get']
  let server: ViteDevServer

  beforeAll(async () => {
    running = await runningApp({}, { server: { allowedHosts: ['app.test'] } })
    ;({ origin, get, server } = running)
    root = running.app.root
  }, 60_000)

  afterAll(async () => {
    await running?.close()
  })

  test('the app has its page, with the panel', async () => {
    const page = await get('/')
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('<title>The app</title>')
    // The module that adds the panel, as a script of the page.
    const script = /src="(\/index\.html\?html-proxy[^"]+)"/.exec(html)![1].replaceAll('&amp;', '&')
    const mount = await get(script)
    expect(mount.status).toBe(200)
    expect(await mount.text()).toContain('src/runtime/mount.ts')
  })

  test('the app serves the comment layer that the panel loads, and each module of the tool that it reaches', async () => {
    // The addresses that a module imports, as the dev server rewrote them.
    const importsOf = (code: string) => [...code.matchAll(/(?:from |import |import\()"([^"]+)"/g)].map((match) => match[1])
    // The script of the page that adds the panel (`virtual:canvas-mount`).
    const html = await (await get('/')).text()
    const script = /src="(\/index\.html\?html-proxy[^"]+)"/.exec(html)![1].replaceAll('&amp;', '&')
    const reached = new Map<string, number>()
    const queue = [script]
    while (queue.length > 0) {
      const address = queue.pop()!
      if (reached.has(address)) continue
      const answer = await get(address)
      reached.set(address, answer.status)
      const code = await answer.text()
      // The modules of the tool, not the client of Vite or a prepared package.
      queue.push(...importsOf(code).filter((next) => /\/src\/(runtime|editor|requests|related|tokens)\/|\/src\/words\.ts/.test(next)))
    }
    const paths = [...reached.keys()].map((address) => address.replace(/\?.*$/, ''))
    for (const end of ['src/runtime/panel.ts', 'src/runtime/comment/index.ts', 'src/runtime/comment/requests-client.ts', 'src/runtime/comment/agent-copy.ts', 'src/runtime/comment/layer.ts', 'src/editor/selection/pick.ts']) {
      expect(paths.some((path) => path.endsWith(end)), end).toBe(true)
    }
    expect([...reached].filter(([, status]) => status !== 200)).toEqual([])
  })

  test('the editor has its page and its modules below `/__canvas/`', async () => {
    const page = await get('/__canvas/', { headers: { accept: 'text/html' } })
    expect(page.status).toBe(200)
    const html = await page.text()
    expect(html).toContain('/__canvas/src/editor/main.tsx')
    expect(html).not.toContain('The app')
    expect((await get('/__canvas/src/editor/main.tsx')).status).toBe(200)
    const list = await get('/__canvas/@id/__x00__virtual:canvas-screens')
    expect(await list.text()).toContain('"a/one"')
    const bare = await get('/__canvas?screen=a')
    expect([bare.status, bare.headers.get('location')]).toEqual([302, '/__canvas/?screen=a'])
  })

  test('the editor answers a host name that the app allows, and no other one', async () => {
    const statusOf = (host: string, path: string) =>
      new Promise<number | undefined>((resolve, reject) => {
        httpRequest(`${origin}${path}`, { headers: { host } }, (response) => {
          response.resume()
          resolve(response.statusCode)
        })
          .on('error', reject)
          .end()
      })
    expect(await statusOf('app.test', '/__canvas/')).toBe(200)
    expect(await statusOf('other.test', '/__canvas/')).toBe(403)
  })

  test('the file API answers for the screens of the app', async () => {
    const request = await get('/__canvas/requests/a%2Fone')
    expect(request.status).toBe(200)
    expect(await request.json()).toEqual({ version: 1, screen: 'a/one', file: 'src/screens/a/one.tsx', edits: [] })
    expect((await get('/__canvas/requests/a%2Fgone')).status).toBe(404)
    expect((await get('/__canvas/trash', { headers: { origin: 'https://other.example' } })).status).toBe(403)
    // "Send to the agent" is gone, and its address with it.
    expect((await get('/__canvas/agent')).status).toBe(404)
    expect((await get('/__canvas/agent', { method: 'POST' })).status).toBe(404)
  })

  test('an address below the prefix that the editor does not have is 404, not the page of the app', async () => {
    for (const path of ['/__canvas/none', '/__canvas/none/deep.js']) {
      const answer = await get(path, { headers: { accept: 'text/html' } })
      expect(answer.status, path).toBe(404)
      expect(await answer.text()).not.toContain('The app')
    }
  })

  test('the record says where the server runs', () => {
    const record = JSON.parse(readFileSync(join(root, '.canvas/dev.json'), 'utf8'))
    expect(record).toEqual({ port: Number(new URL(origin).port), pid: process.pid, url: `${origin}/` })
  })

  test('a change of the page of the app goes to the editor as a change of each screen', async () => {
    // The page is loaded: the script of the plugin in it is a module of its file.
    const html = await (await get('/')).text()
    await get(/src="(\/index\.html\?html-proxy[^"]+)"/.exec(html)![1].replaceAll('&amp;', '&'))
    const module = [...(server.environments.client.moduleGraph.getModulesByFile(join(root, 'index.html')) ?? [])]
    expect(module).toHaveLength(1)
    expect(changedScreens(join(root, 'index.html'), module, join(root, 'src/screens'))).toBeNull()
  })
})

test('a config with the option `agent`, which is gone, starts, and the server says so in one line', async () => {
  const warned: string[] = []
  const customLogger = { ...createLogger('silent'), warn: (message: string) => void warned.push(message) }
  const running = await runningApp({ agent: 'clipboard' }, { customLogger })
  try {
    expect((await running.get('/')).status).toBe(200)
    expect(warned).toEqual([expect.stringMatching(/^canvas: the option `agent` does nothing since version 0\.5\.0/)])
  } finally {
    await running.close()
  }
}, 60_000)

test('a change of a screen goes to the editor over the port of the app, and the close of the app closes the two', async () => {
  const running = await runningApp()
  try {
    const { app, server, get } = running
    const { first, closed } = await editorSocket(running)
    app.write('src/screens/a/one.tsx', screenCode('Uno'))
    expect(await first(framesChangedEvent)).toEqual({ ids: ['a/one'], file: 'src/screens/a/one.tsx' })
    const list = await get('/__canvas/@id/__x00__virtual:canvas-screens')
    expect(await list.text()).toContain('"Uno"')

    await server.close()
    await closed
    await expect(get('/__canvas/')).rejects.toThrow()
    await expect(get('/')).rejects.toThrow()
    expect(existsSync(join(app.root, '.canvas/dev.json'))).toBe(false)
  } finally {
    await running.close()
  }
}, 60_000)

test('a save of a component of the app reads no list; a save of a screen reads it', async () => {
  const running = await runningApp()
  try {
    const { app, get } = running
    const { first } = await editorSocket(running)
    // The editor has loaded its list: a refresh reloads it.
    expect(await (await get('/__canvas/@id/__x00__virtual:canvas-screens')).text()).toContain('"One"')
    const reads = vi.mocked(readScreenList)
    reads.mockClear()
    // A file that no screen imports gives no event: the test lets the
    // watcher settle. A late event of it would read no list either.
    app.write('src/parts/Card.tsx', 'export const Card = () => null\n')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(reads).not.toHaveBeenCalled()
    app.write('src/screens/a/one.tsx', screenCode('Uno'))
    expect(await first(framesChangedEvent)).toEqual({ ids: ['a/one'], file: 'src/screens/a/one.tsx' })
    // The watcher of the system can send an event twice: at least one read.
    expect(reads).toHaveBeenCalled()
    expect(await (await get('/__canvas/@id/__x00__virtual:canvas-screens')).text()).toContain('"Uno"')
  } finally {
    await running.close()
  }
}, 60_000)

test('a change of a request file goes to the editor and to the page of the app; the list of the page has the widths', async () => {
  const running = await runningApp()
  try {
    const { app, get } = running
    const editor = await editorSocket(running)
    const page = await editorSocket(running, '/')
    app.write('.canvas/requests/a/one.json', '{}')
    expect(await editor.first(requestChangedEvent)).toEqual({ id: 'a/one' })
    expect(await page.first(requestChangedEvent)).toEqual({ id: 'a/one' })
    // The page gets no reload for it.
    expect(page.messages.filter(({ type }) => type === 'full-reload')).toEqual([])
    expect(await (await get('/@id/__x00__virtual:canvas-prototype')).text()).toContain('"width": 1440')
    expect(await (await get('/__canvas/requests')).json()).toEqual({ changes: 0, replied: 0 })
  } finally {
    await running.close()
  }
}, 60_000)

test('an app with a base of its own: the canvas stays at `/__canvas/`, and knows the base', async () => {
  const running = await runningApp({}, { base: '/app/' })
  try {
    const { get, app, origin } = running
    expect(await (await get('/app/')).text()).toContain('<title>The app</title>')
    expect((await get('/__canvas/', { headers: { accept: 'text/html' } })).status).toBe(200)
    expect(await (await get('/__canvas/@id/__x00__virtual:canvas-screens')).text()).toContain('"base":"/app/"')
    expect((await get('/__canvas/requests/a%2Fone')).status).toBe(200)
    expect(JSON.parse(readFileSync(join(app.root, '.canvas/dev.json'), 'utf8')).url).toBe(`${origin}/app/`)
  } finally {
    await running.close()
  }
}, 60_000)

test('after a restart of the server of the app, the new editor answers and gets the changes, and the record stays', async () => {
  // The plugin starts no editor in a test runner, also at the restart.
  const running = await runningApp()
  const record = () => readDevServer(running.app.root)
  try {
    const { server, origin } = running
    const address = { port: Number(new URL(origin).port), pid: process.pid, url: `${origin}/` }
    expect(record()).toEqual(address)
    const before = server.httpServer!
    const upgrades = before.listenerCount('upgrade')
    vi.stubEnv('VITEST', '')
    // Two times: the second one closes a server that a restart made.
    await server.restart()
    expect(record()).toEqual(address)
    await server.restart()
    vi.unstubAllEnvs()
    expect(record()).toEqual(address)
    // Vite makes a new HTTP server at a restart: no listener of the plugin
    // stays from the one before.
    expect(server.httpServer).not.toBe(before)
    expect([before.listening, server.httpServer!.listening]).toEqual([false, true])
    expect(server.httpServer!.listenerCount('upgrade')).toBe(upgrades)
    const { first } = await editorSocket(running)
    running.app.write('src/screens/a/one.tsx', screenCode('Uno'))
    expect(await first(framesChangedEvent)).toEqual({ ids: ['a/one'], file: 'src/screens/a/one.tsx' })
    await server.close()
    expect(existsSync(join(running.app.root, '.canvas/dev.json'))).toBe(false)
  } finally {
    vi.unstubAllEnvs()
    await running.close()
  }
}, 60_000)

test('a build of the app while the server runs reloads neither the editor nor the app', async () => {
  // The whole app is the library: the editor watches its folder for the tokens.
  const running = await runningApp({ tokens: './src/tokens.ts', library: './' }, { build: { outDir: 'out' } })
  try {
    const { app, server } = running
    const toApp = vi.spyOn(server.environments.client.hot, 'send')
    const { messages, first } = await editorSocket(running)
    app.write('out/index.html', '<p>The build</p>')
    app.write('out/assets/index.css', 'p { color: red }')
    // The same watcher sees this file after them.
    app.write('.canvas/requests/a/one.json', '{}')
    await first(requestChangedEvent)
    app.write('src/screens/a/one.tsx', screenCode('Uno'))
    await first(framesChangedEvent)
    expect(messages.filter(({ type }) => type === 'full-reload')).toEqual([])
    // The disk can report the page of the app, written just before the start,
    // only now: that reload is not of the build.
    const reloads = toApp.mock.calls.map(([message]) => message as { type?: string; path?: string }).filter(({ type }) => type === 'full-reload')
    expect(reloads.filter(({ path }) => path !== '/index.html')).toEqual([])
  } finally {
    await running.close()
  }
}, 60_000)

// Vite takes the root in the case of the disk, as the plugin does (`diskCase`).
test.runIf(foldsCase)('an app that was started in a folder of a different case has the places in its code and its changes', async () => {
  const real = temporaryApp({ 'index.html': '<!doctype html><body></body>', 'src/screens/a/one.tsx': screenCode('One') }, ['react'])
  const running = await runningApp({}, { root: real.root.replace('canvas-app-', 'CANVAS-app-') })
  try {
    const module = await running.server.transformRequest('/src/screens/a/one.tsx')
    expect(module?.code).toContain('src/screens/a/one.tsx:')
    const { first } = await editorSocket(running)
    real.write('src/screens/a/one.tsx', screenCode('Uno'))
    expect(await first(framesChangedEvent)).toEqual({ ids: ['a/one'], file: 'src/screens/a/one.tsx' })
  } finally {
    await running.close()
    real.remove()
  }
}, 60_000)

test('the tokens of the entry of the app are in the editor', async () => {
  const tokens = './src/tokens.ts'
  // The plugin runs the command `canvas tokens`, which reads the config file.
  const running = await runningApp({ tokens }, {}, { 'vite.config.js': configCode(JSON.stringify({ tokens })), [tokens]: tokensCode('space-1') })
  try {
    const shown = async () => (await running.get('/__canvas/@id/__x00__virtual:canvas-tokens')).text()
    const wait = { timeout: 20_000, interval: 100 }
    await vi.waitFor(async () => expect(await shown()).toContain('space-1'), wait)
    running.app.write(tokens, tokensCode('space-2'))
    await vi.waitFor(async () => expect(await shown()).toContain('space-2'), wait)
  } finally {
    await running.close()
  }
}, 60_000)
