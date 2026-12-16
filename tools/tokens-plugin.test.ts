import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { formatTokens } from '../src/tokens/format.ts'
import { temporaryApp, type TemporaryApp } from './app-fixtures.ts'
import { defaultSettings } from './options.ts'
import { tokensPlugin, type StartProcess } from './tokens-plugin.ts'

const publicId = 'virtual:canvas-tokens'

let app: TemporaryApp | null = null
afterEach(() => {
  app?.remove()
  app = null
})

// The plugin in a stand-in of a dev server, with processes that a test ends.
function setup({ tokens = './src/library/tokens.ts' as string | null } = {}) {
  app = temporaryApp({})
  const { root } = app
  const processes: ReturnType<typeof child>[] = []
  function child() {
    const events = new EventEmitter()
    const stdout = new EventEmitter()
    const stderr = new EventEmitter()
    return Object.assign(events, { stdout, stderr, kill: vi.fn(() => true) })
  }
  const start = vi.fn((() => {
    const next = child()
    processes.push(next)
    return next
  }) as unknown as StartProcess)
  const onTokens = vi.fn()
  const plugin = tokensPlugin({ settings: { ...defaultSettings, tokens }, root, base: '/', editor: null }, onTokens, start)
  const logger = { info: vi.fn(), error: vi.fn() }
  const watcher = Object.assign(new EventEmitter(), { add: vi.fn() })
  const serve = () => (plugin.configureServer as unknown as (server: unknown) => void)({ config: { logger }, watcher })
  const call = <T>(hook: unknown, ...values: unknown[]) => (hook as (...values: unknown[]) => T)(...values)
  return {
    app,
    root,
    processes,
    start,
    onTokens,
    logger,
    watcher,
    serve,
    change: (path: string, event = 'change') => watcher.emit('all', event, `${root}/${path}`),
    close: () => call<void>(plugin.closeBundle),
    text: () => call<string | undefined>(plugin.load, call<string>(plugin.resolveId, publicId)),
    update: (path: string, module: object | undefined, environment = 'client') => {
      const invalidateModule = vi.fn()
      const context = { environment: { name: environment, moduleGraph: { getModuleById: () => module, invalidateModule } } }
      const result = (plugin.hotUpdate as unknown as (this: unknown, options: unknown) => unknown).call(context, { file: `${root}/${path}` })
      return { result, invalidated: invalidateModule.mock.calls.flat() }
    },
  }
}

describe('a run of the token script', () => {
  test('starts with the server, as `canvas tokens` on the app in a new process', () => {
    const { serve, start, root, processes, logger } = setup()
    serve()
    expect(start).toHaveBeenCalledTimes(1)
    const [file, args, options] = start.mock.calls[0]
    expect([file, args.slice(1), options]).toEqual([process.execPath, ['tokens', '--project', root, '--', './src/library/tokens.ts'], { cwd: root }])
    expect(args[0]).toMatch(/\/bin\/canvas\.js$/)
    processes[0].stdout.emit('data', Buffer.from('first\n.canvas/tokens.json: 3 tokens\n'))
    processes[0].emit('close', 0, null)
    expect(logger.info.mock.calls[0][0]).toBe('canvas tokens: .canvas/tokens.json: 3 tokens')
  })

  test('starts after a change of the library, not of a test or of a different folder', () => {
    const { serve, start, processes, change } = setup()
    serve()
    processes[0].emit('close', 0, null)
    change('src/screens/a/one.tsx')
    change('src/library/theme.test.ts')
    change('src/library', 'addDir')
    expect(start).toHaveBeenCalledTimes(1)
    change('src/library/theme.ts')
    expect(start).toHaveBeenCalledTimes(2)
  })

  test('changes during a run start one more run after it', () => {
    const { serve, start, processes, change } = setup()
    serve()
    for (let count = 0; count < 3; count++) change('src/library/theme.ts')
    expect(start).toHaveBeenCalledTimes(1)
    processes[0].emit('close', 0, null)
    expect(start).toHaveBeenCalledTimes(2)
    processes[1].emit('close', 0, null)
    expect(start).toHaveBeenCalledTimes(2)
  })

  test('a run that fails gives its output, and the next change starts a new one', () => {
    const { serve, start, processes, change, logger } = setup()
    serve()
    processes[0].stderr.emit('data', Buffer.from('src/library/tokens.ts must export a function tokens()\n'))
    processes[0].emit('close', 1, null)
    expect(logger.error.mock.calls[0][0]).toBe('canvas tokens: the script failed (exit code 1)\nsrc/library/tokens.ts must export a function tokens()')
    change('src/library/tokens.ts')
    processes[1].emit('error', new Error('spawn ENOENT'))
    expect(logger.error.mock.calls[1][0]).toContain('spawn ENOENT')
    expect(start).toHaveBeenCalledTimes(2)
  })

  test('the close of the server stops the run, starts no queued one and says nothing', () => {
    const { serve, start, processes, change, close, logger } = setup()
    serve()
    change('src/library/theme.ts')
    close()
    expect(processes[0].kill).toHaveBeenCalledTimes(1)
    processes[0].emit('close', null, 'SIGTERM')
    change('src/library/theme.ts')
    expect(start).toHaveBeenCalledTimes(1)
    expect([logger.info.mock.calls, logger.error.mock.calls]).toEqual([[], []])
  })

  test('with no token entry nothing runs and nothing is watched', () => {
    const { serve, start, watcher, change } = setup({ tokens: null })
    serve()
    change('src/library/theme.ts')
    expect(start).not.toHaveBeenCalled()
    expect(watcher.add).not.toHaveBeenCalled()
  })
})

describe('the tokens in the editor', () => {
  const read = (text: string | undefined) => JSON.parse(text!.replace(/^export default /, '')) as string | null

  test('are the text of the token file, or null with no file', () => {
    const { app, text } = setup()
    expect(read(text())).toBeNull()
    app.write('.canvas/tokens.json', '{ "tokens": [] }')
    expect(read(text())).toBe('{ "tokens": [] }')
  })

  test('are an empty list with no token entry, whatever an older file says', () => {
    const { app, text } = setup({ tokens: null })
    app.write('.canvas/tokens.json', '{ "tokens": [1] }')
    expect(read(text())).toBe(formatTokens([]))
  })

  test('a change of the token file updates the module and the level of the library; a different file does not', () => {
    const { update, onTokens } = setup()
    const module = { id: 'tokens' }
    expect(update('src/library/tokens.ts', module)).toEqual({ result: undefined, invalidated: [] })
    expect(update('.canvas/tokens.json', module, 'ssr').result).toBeUndefined()
    expect(onTokens).not.toHaveBeenCalled()
    expect(update('.canvas/tokens.json', module)).toEqual({ result: [module], invalidated: [module] })
    // No page has the module yet.
    expect(update('.canvas/tokens.json', undefined).result).toEqual([])
    expect(onTokens).toHaveBeenCalledTimes(2)
  })
})
