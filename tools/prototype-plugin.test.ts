import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseSync } from 'vite'
import { afterEach, describe, expect, test } from 'vitest'
import { defaultSettings, type Settings } from './options.ts'
import type { CanvasContext } from './plugin.ts'
import { changedScreens, mountModuleId, prototypeCode, prototypeModuleId, prototypePlugin, scanEntries } from './prototype-plugin.ts'
import type { GraphNode, ScreenEntry } from './screens.ts'

const listSettings: Settings = {
  ...defaultSettings,
  screens: { kind: 'list', list: [{ id: 'clients/card', title: 'Card', path: '/clients/42', width: 1440 }] },
}

function entry(id: string, more: Partial<ScreenEntry> = {}): ScreenEntry {
  const [flow, name] = id.split('/')
  return { id, flow, name, title: name, width: 1440, file: `src/screens/${id}.tsx`, links: [], ...more }
}

// The module text with each `import("…")` as the path of the file, evaluated.
function evaluated(code: string): { base: string; screens: Record<string, unknown>[]; modules: Record<string, () => string> } {
  const body = code.replaceAll('export const ', 'const ').replaceAll('import(', 'String(')
  return new Function(`${body}; return { base, screens, modules }`)()
}

describe('prototypeCode', () => {
  test('gives the base, the screens with no file and no width, and a loader of each file', () => {
    const code = prototypeCode([entry('a/one'), entry('a/one-option-1', { optionOf: 'a/one' })], '/app', '/base/')
    expect(parseSync('virtual.js', code).errors).toEqual([])
    const { base, screens, modules } = evaluated(code)
    expect(base).toBe('/base/')
    expect(screens).toEqual([
      { id: 'a/one', flow: 'a', title: 'one' },
      { id: 'a/one-option-1', flow: 'a', title: 'one-option-1', optionOf: 'a/one' },
    ])
    expect(Object.entries(modules).map(([id, load]) => [id, load()])).toEqual([
      ['a/one', '/app/src/screens/a/one.tsx'],
      ['a/one-option-1', '/app/src/screens/a/one-option-1.tsx'],
    ])
  })

  test('the dev server gives each screen its own width; a build does not', () => {
    const entries = [entry('a/one', { width: 390 }), entry('clients/card', { path: '/clients/42', file: '/clients/42' })]
    expect(evaluated(prototypeCode(entries, '/app', '/', true)).screens).toEqual([
      { id: 'a/one', flow: 'a', title: 'one', width: 390 },
      { id: 'clients/card', flow: 'clients', title: 'card', path: '/clients/42', width: 1440 },
    ])
    for (const screen of evaluated(prototypeCode(entries, '/app', '/')).screens) expect(screen).not.toHaveProperty('width')
  })

  test('a screen with an address in the app has no loader', () => {
    const { screens, modules } = evaluated(prototypeCode([entry('clients/card', { path: '/clients/42', file: '/clients/42' })], '/app', '/'))
    expect(screens).toEqual([{ id: 'clients/card', flow: 'clients', title: 'card', path: '/clients/42' }])
    expect(modules).toEqual({})
  })

  test('a file with an error is in the list: its module shows the error', () => {
    expect(Object.keys(evaluated(prototypeCode([entry('a/one', { error: 'broken' })], '/app', '/')).modules)).toEqual(['a/one'])
  })

  test('an id such as `__proto__` is an own key', () => {
    const { modules } = evaluated(prototypeCode([entry('__proto__', { flow: '' })], '/app', '/'))
    expect(Object.keys(modules)).toEqual(['__proto__'])
  })
})

describe('scanEntries', () => {
  test('the page of the app, and the screen files of a folder', () => {
    expect(scanEntries(defaultSettings)).toEqual(['index.html', 'src/screens/**/*.tsx'])
    expect(scanEntries(listSettings)).toEqual(['index.html'])
  })
})

describe('changedScreens', () => {
  const folder = '/app/src/screens'
  // A module and the modules that import it.
  function node(file: string | null, importers: GraphNode[] = []): GraphNode {
    return { file, importers: new Set(importers) }
  }
  // What imports each screen: the list, then the page of the app.
  const main = node('/app/src/main.tsx')
  const list = node('\0virtual:canvas-prototype', [main])
  const welcome = node(`${folder}/onboarding/welcome.tsx`, [list])
  const mobile = node(`${folder}/onboarding/welcome-mobile.tsx`, [list])

  test('a changed screen is its own id only', () => {
    expect(changedScreens(welcome.file!, [welcome], folder)).toEqual(['onboarding/welcome'])
  })

  test('a changed screen that no page has loaded yet', () => {
    expect(changedScreens(`${folder}/home.tsx`, [], folder)).toEqual(['home'])
  })

  test('a shared component changes the screens that import it, also through other files', () => {
    const badge = node('/app/src/components/Badge.tsx', [welcome])
    const ring = node('/app/src/components/Ring.tsx', [badge, mobile])
    expect(changedScreens(ring.file!, [ring], folder)?.sort()).toEqual(['onboarding/welcome', 'onboarding/welcome-mobile'])
  })

  test('a part in the screens folder changes itself and the screens that import it', () => {
    const data = node(`${folder}/parts/data.ts`, [welcome])
    const header = node(`${folder}/parts/Header.tsx`, [list, data, mobile])
    expect(changedScreens(header.file!, [header], folder)?.sort()).toEqual(['onboarding/welcome', 'onboarding/welcome-mobile', 'parts/Header'])
  })

  test('a file that reaches the app outside the screens changes each screen', () => {
    const theme = node('/app/src/theme.ts', [main, welcome])
    expect(changedScreens(theme.file!, [theme], folder)).toBeNull()
    expect(changedScreens(main.file!, [main], folder)).toBeNull()
  })

  test('a file that no page has loaded changes nothing', () => {
    expect(changedScreens('/app/README.md', [], folder)).toEqual([])
  })

  test('an app with its own router has no screen files: each change changes each screen', () => {
    expect(changedScreens('/app/src/pages/Client.tsx', [node('/app/src/pages/Client.tsx', [main])], null)).toBeNull()
  })

  test('ends on a cycle of imports', () => {
    const a = node(`${folder}/a.tsx`)
    const b = node(`${folder}/b.tsx`, [a])
    a.importers = new Set([b])
    expect(changedScreens(a.file!, [a], folder)?.sort()).toEqual(['a', 'b'])
  })
})

describe('prototypePlugin', () => {
  let root = ''
  afterEach(() => {
    if (root !== '') rmSync(root, { recursive: true, force: true })
    root = ''
  })
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const code = (title: string) => `export const meta = { title: '${title}', width: 1440 }\nexport default () => null\n`

  // The plugin on a temporary app, with the messages that it gives to the
  // editor, and its hot update with a stand-in of the module graph.
  function setup(settings: Settings = defaultSettings) {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'canvas-prototype-')))
    write('src/screens/a/one.tsx', code('One'))
    const changes: (string[] | null)[] = []
    const files: string[] = []
    const lists: boolean[] = []
    const context: CanvasContext = {
      settings,
      root,
      base: '/base/',
      editor: {
        appChanged: (ids, file, inList) => {
          changes.push(ids)
          files.push(file)
          lists.push(inList)
        },
        close: () => Promise.resolve(),
      },
    }
    const plugin = prototypePlugin(context)
    const load = plugin.load as unknown as (id: string) => string | undefined
    const resolve = plugin.resolveId as unknown as (id: string) => string | undefined
    const listModule = { file: null, importers: new Set() }
    const invalidated: unknown[] = []
    const { handler } = plugin.hotUpdate as unknown as { handler: (this: unknown, options: unknown) => unknown }
    const update = (path: string, modules: unknown[] = [], environment = 'client') =>
      handler.call(
        {
          environment: {
            name: environment,
            moduleGraph: { getModuleById: () => listModule, invalidateModule: (module: unknown) => invalidated.push(module) },
          },
        },
        { file: join(root, path), modules, timestamp: 1 },
      )
    return { plugin, changes, files, lists, load, resolve, listModule, invalidated, update }
  }

  test('serves the list of the app with its base, and the module of the panel', () => {
    const { load, resolve } = setup()
    const { base, screens } = evaluated(load(resolve(prototypeModuleId)!)!)
    expect(base).toBe('/base/')
    expect(screens).toEqual([{ id: 'a/one', flow: 'a', title: 'One' }])
    expect(resolve(mountModuleId)).toMatch(/src\/runtime\/mount\.ts$/)
    expect(resolve('react')).toBeUndefined()
    expect(load('\0other')).toBeUndefined()
  })

  test('the list has the width of each screen in the dev server, and none in a build', () => {
    const { plugin, load, resolve } = setup()
    const resolved = plugin.configResolved as unknown as (config: { command: string }) => void
    resolved({ command: 'serve' })
    expect(evaluated(load(resolve(prototypeModuleId)!)!).screens).toEqual([{ id: 'a/one', flow: 'a', title: 'One', width: 1440 }])
    resolved({ command: 'build' })
    expect(evaluated(load(resolve(prototypeModuleId)!)!).screens).toEqual([{ id: 'a/one', flow: 'a', title: 'One' }])
  })

  test('a change of the body of a screen tells the editor, and keeps the list', () => {
    const { load, resolve, update, changes, files, invalidated, listModule } = setup()
    load(resolve(prototypeModuleId)!)
    const module = { file: join(root, 'src/screens/a/one.tsx'), importers: new Set() }
    write('src/screens/a/one.tsx', `${code('One')}// changed\n`)
    // No result: the page of the prototype has the usual hot update.
    expect(update('src/screens/a/one.tsx', [module])).toBeUndefined()
    expect(changes).toEqual([['a/one']])
    expect(files).toEqual([join(root, 'src/screens/a/one.tsx')])
    // The frames load again at once: the old code is out of the graph.
    expect(invalidated).toEqual([module])
    expect(invalidated).not.toContain(listModule)
  })

  test('the editor learns whether the file is one of the list: a screen file and a `flow.json`, not a component', () => {
    const { update, lists } = setup()
    update('src/screens/a/one.tsx')
    update('src/screens/a/flow.json')
    update('src/parts/Card.tsx')
    update('src/theme.css')
    expect(lists).toEqual([true, true, false, false])
  })

  test('a new title and a new screen update the list too', () => {
    const { load, resolve, update, listModule } = setup()
    load(resolve(prototypeModuleId)!)
    write('src/screens/a/one.tsx', code('Uno'))
    expect(update('src/screens/a/one.tsx')).toEqual([listModule])
    load(resolve(prototypeModuleId)!)
    write('src/screens/a/two.tsx', code('Two'))
    expect(update('src/screens/a/two.tsx')).toEqual([listModule])
  })

  test('the sequence of a row and a screen that is gone update the list too', () => {
    const { load, resolve, update, listModule } = setup()
    write('src/screens/a/two.tsx', code('Two'))
    const ids = () => evaluated(load(resolve(prototypeModuleId)!)!).screens.map((entry) => entry.id)
    expect(ids()).toEqual(['a/one', 'a/two'])
    write('src/screens/a/flow.json', '{ "order": ["two"] }')
    expect(update('src/screens/a/flow.json')).toEqual([listModule])
    expect(ids()).toEqual(['a/two', 'a/one'])
    rmSync(join(root, 'src/screens/a/one.tsx'))
    expect(update('src/screens/a/one.tsx')).toEqual([listModule])
    expect(ids()).toEqual(['a/two'])
  })

  test('the sequence of a row of an app with its own router is in a folder of its own', () => {
    const paths = ['card', 'list'].map((name) => ({ id: `clients/${name}`, title: name, path: `/clients/${name}`, width: 1440 }))
    const { load, resolve, update, listModule } = setup({ ...defaultSettings, screens: { kind: 'list', list: paths } })
    const ids = () => evaluated(load(resolve(prototypeModuleId)!)!).screens.map((entry) => entry.id)
    expect(ids()).toEqual(['clients/card', 'clients/list'])
    write('canvas/flows/clients/flow.json', '{ "order": ["list"] }')
    expect(update('canvas/flows/clients/flow.json')).toEqual([listModule])
    expect(ids()).toEqual(['clients/list', 'clients/card'])
    // A pin is not in the list.
    write('canvas/flows/clients/flow.json', '{ "order": ["list"], "pinned": { "list": [{ "state": {}, "width": 390 }] } }')
    expect(update('canvas/flows/clients/flow.json')).toBeUndefined()
    expect(update('src/pages/Card.tsx')).toBeUndefined()
  })

  test('the app has one copy of React, the runtime as its own code, and no watch of the work files', () => {
    const { plugin } = setup()
    expect((plugin.config as unknown as () => unknown)()).toEqual({
      resolve: { dedupe: ['react', 'react-dom'] },
      optimizeDeps: { entries: scanEntries(defaultSettings), exclude: ['canvas-editor'] },
      server: { watch: { ignored: ['**/.canvas/**'] } },
    })
  })

  test('a change of the work files is no change of the app', () => {
    const { update, changes } = setup()
    expect(update('.canvas/requests/a/one.json')).toEqual([])
    expect(changes).toEqual([])
  })

  test('only the environment of the page gives the change, thus one time', () => {
    const { update, changes } = setup()
    expect(update('src/screens/a/one.tsx', [], 'ssr')).toBeUndefined()
    expect(changes).toEqual([])
  })
})
