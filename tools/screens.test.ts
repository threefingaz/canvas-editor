import { parseSync } from 'vite'
import { describe, expect, test, vi } from 'vitest'
import { readFlows } from './flow.ts'
import { defaultSettings, type Settings } from './options.ts'
import {
  createScreenFileCache,
  folderPrefix,
  idInFolder,
  inFolder,
  metaRanges,
  readScreenMeta,
  relationProblems,
  screenEntry,
  screenIdOf,
  screenList,
  screensModuleCode,
  type ScreenEntry,
} from './screens.ts'

// Each parse of a file, for the test of the cache of `screenList`.
const parsed = vi.hoisted(() => [] as string[])
vi.mock('vite', async (original) => {
  const vite = await original<typeof import('vite')>()
  return { ...vite, parseSync: (file: string, ...rest: [string]) => (parsed.push(file), vite.parseSync(file, ...rest)) }
})

const file = 'src/screens/onboarding/welcome.tsx'
const widths = [1440, 1024, 390]

function screen(meta: string) {
  return `import Stack from '@mui/material/Stack'

${meta}

export default function Welcome() {
  return <Stack />
}
`
}

describe('readScreenMeta', () => {
  test('reads a correct meta', () => {
    const code = screen(`export const meta = { title: 'Welcome', width: 1440 }`)
    expect(readScreenMeta(code, file, widths)).toEqual({ title: 'Welcome', width: 1440 })
  })

  test('reads a meta with `as const` or `satisfies`', () => {
    const asConst = screen(`export const meta = { title: 'Welcome', width: 390 } as const`)
    expect(readScreenMeta(asConst, file, widths)).toEqual({ title: 'Welcome', width: 390 })
    const satisfies = screen(`export const meta = { width: 1024, title: 'Welcome' } satisfies object`)
    expect(readScreenMeta(satisfies, file, widths)).toEqual({ title: 'Welcome', width: 1024 })
  })

  test('gives an error with the file name when there is no meta', () => {
    expect(() => readScreenMeta(screen(''), file, widths)).toThrow(
      `${file}: the file does not export \`meta\``,
    )
  })

  test('gives an error when meta is declared but not exported', () => {
    const code = screen(`const meta = { title: 'Welcome', width: 1440 }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: the file does not export \`meta\``)
  })

  test('gives an error when meta is not an object literal', () => {
    const code = screen(`const base = { title: 'Welcome', width: 1440 }
export const meta = base`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta\` must be an object literal`)
  })

  test('gives an error for a spread in meta', () => {
    const code = screen(`const base = { width: 1440 }
export const meta = { title: 'Welcome', ...base }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta\` must be an object literal`)
  })

  test('gives an error for a width that is not in the widths', () => {
    const code = screen(`export const meta = { title: 'Welcome', width: 800 }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(
      `${file}: \`meta.width\` must be one of 1440, 1024, 390`,
    )
  })

  test('gives an error for a width that is not a number', () => {
    const code = screen(`export const meta = { title: 'Welcome', width: '1440' }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(
      `${file}: \`meta.width\` must be one of 1440, 1024, 390`,
    )
  })

  test('gives an error for a missing title', () => {
    const code = screen(`export const meta = { width: 1440 }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta.title\` must be a text`)
  })

  test('gives an error for a title that a later property of the same name computes', () => {
    const code = screen(`export const meta = { title: 'Welcome', width: 1440, title: name }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta.title\` must be a text`)
  })

  test('gives an error for an empty title', () => {
    const code = screen(`export const meta = { title: '', width: 1440 }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta.title\` must be a text`)
  })

  test('reads `optionOf`, and gives no field for a meta with none', () => {
    const option = screen(`export const meta = { title: 'Welcome, option 1', width: 1440, optionOf: 'onboarding/welcome' }`)
    expect(readScreenMeta(option, file, widths)).toEqual({ title: 'Welcome, option 1', width: 1440, optionOf: 'onboarding/welcome' })
    const code = screen(`export const meta = { title: 'Welcome', width: 1440 }`)
    expect(Object.keys(readScreenMeta(code, file, widths))).toEqual(['title', 'width'])
  })

  test('refuses `stateOf`: a state is a value of a control, not a file', () => {
    const code = screen(`export const meta = { title: 'Welcome, error', width: 1440, stateOf: 'onboarding/welcome' }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta\` has no \`stateOf\`: a state is a value of a control`)
  })

  test.each([
    ['an empty text', `''`],
    ['a number', '1'],
    ['a template literal', '`onboarding/welcome`'],
    ['a variable', 'base'],
    ['null', 'null'],
    ['a text with `as const`', `'onboarding/welcome' as const`],
  ])('gives an error for an `optionOf` that is %s', (_name, value) => {
    const code = screen(`const base = 'onboarding/welcome'
export const meta = { title: 'W', width: 1440, optionOf: ${value} }`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: \`meta.optionOf\` must be a screen id`)
  })

  test('gives an error with the file name for a syntax error', () => {
    const code = screen(`export const meta = { title: 'Welcome', width: 1440`)
    expect(() => readScreenMeta(code, file, widths)).toThrow(`${file}: `)
  })
})

describe('metaRanges', () => {
  test('gives the range of each text literal of title and optionOf, with its quotes', () => {
    const code = screen(`export const meta = { title: "A \\"b\\"", width: 1440, 'optionOf': 'onboarding/x' } as const`)
    const ranges = metaRanges(code, file)
    expect(code.slice(ranges.title!.start, ranges.title!.end)).toBe('"A \\"b\\""')
    expect(code.slice(ranges.optionOf!.start, ranges.optionOf!.end)).toBe("'onboarding/x'")
  })

  test('gives no range for a field that is not a text literal', () => {
    expect(metaRanges(screen('export const meta = { title: `T`, width: 1440, optionOf: id }'), file)).toEqual({})
  })

  test('throws for a file with no meta', () => {
    expect(() => metaRanges('export default 1', file)).toThrow(file)
  })
})

describe('screenEntry', () => {
  const meta = { title: 'Welcome', width: 1440 }

  test('gives the id, the flow and the name from the path', () => {
    expect(screenEntry(file, meta, 'src/screens')).toEqual({
      id: 'onboarding/welcome',
      flow: 'onboarding',
      name: 'welcome',
      title: 'Welcome',
      width: 1440,
      file,
      links: [],
    })
  })

  test('copies the relation', () => {
    expect(screenEntry(file, { ...meta, optionOf: 'onboarding/start' }, 'src/screens')).toMatchObject({ optionOf: 'onboarding/start' })
  })

  test('gives the flow "" for a file directly in the screens folder', () => {
    expect(screenEntry('src/screens/home.tsx', meta, 'src/screens')).toMatchObject({ id: 'home', flow: '', name: 'home' })
  })

  test('keeps a flow with more than one folder', () => {
    expect(screenEntry('src/screens/settings/account/profile.tsx', meta, 'src/screens')).toMatchObject({
      id: 'settings/account/profile',
      flow: 'settings/account',
      name: 'profile',
    })
  })

  test('reads a path with backslashes', () => {
    expect(screenEntry('src\\screens\\onboarding\\welcome.tsx', meta, 'src/screens')).toMatchObject({
      id: 'onboarding/welcome',
      file,
    })
  })

  test('uses the screens folder that is given', () => {
    expect(screenEntry('app/screens/home.tsx', meta, 'app/screens')).toMatchObject({ id: 'home', flow: '' })
  })

  test('gives an error for a file outside the screens folder', () => {
    expect(() => screenEntry('src/home.tsx', meta, 'src/screens')).toThrow('src/home.tsx: the file is not in `src/screens/`')
  })
})

describe('screenList', () => {
  test('gives an entry for each file, sorted by flow and name', () => {
    const list = screenList(
      [
        { file: 'src/screens/onboarding/welcome.tsx', code: screen(`export const meta = { title: 'Welcome', width: 1440 }`) },
        { file: 'src/screens/home.tsx', code: screen(`export const meta = { title: 'Home', width: 390 }`) },
      ], defaultSettings,
    )
    expect(list).toEqual([
      { id: 'home', flow: '', name: 'home', title: 'Home', width: 390, file: 'src/screens/home.tsx', links: [] },
      {
        id: 'onboarding/welcome',
        flow: 'onboarding',
        name: 'welcome',
        title: 'Welcome',
        width: 1440,
        file: 'src/screens/onboarding/welcome.tsx',
        links: [],
      },
    ])
  })

  test('sorts each flow by its flow.json and keeps an option with its base', () => {
    const meta = (title: string, more = '') => screen(`export const meta = { title: '${title}', width: 1440${more} }`)
    const list = screenList(
      [
        { file: 'src/screens/a/alpha.tsx', code: meta('Alpha') },
        { file: 'src/screens/a/beta.tsx', code: meta('Beta') },
        { file: 'src/screens/a/beta-option-1.tsx', code: meta('Beta, option 1', ", optionOf: 'a/beta'") },
        { file: 'src/screens/b/one.tsx', code: meta('One') },
        { file: 'src/screens/b/two.tsx', code: meta('Two') },
      ],
      defaultSettings,
      readFlows([
        { flow: 'a', file: 'src/screens/a/flow.json', text: '{ "order": ["beta", "alpha"] }' },
        { flow: 'b', file: 'src/screens/b/flow.json', text: '{ "order": "two" }' },
      ]),
    )
    // The file of `b` is not valid: the row has the sequence by name.
    expect(list.map((entry) => entry.id)).toEqual(['a/beta', 'a/beta-option-1', 'a/alpha', 'b/one', 'b/two'])
  })

  test('parses a file again only when its text, the widths or the folder changed', () => {
    const meta = (title: string) => screen(`export const meta = { title: '${title}', width: 1440 }`)
    const one = { file: 'src/screens/cache/one.tsx', code: meta('One') }
    const two = { file: 'src/screens/cache/two.tsx', code: meta('Two') }
    const cache = createScreenFileCache()
    const parses = (files: { file: string; code: string }[], settings: Settings = defaultSettings) => {
      parsed.length = 0
      const list = screenList(files, settings, [], cache)
      return { list, files: [...new Set(parsed)].sort() }
    }
    const first = parses([one, two])
    expect(first.files).toEqual([one.file, two.file])
    // The same texts: nothing is parsed, and the list is the same.
    const again = parses([one, two])
    expect(again.files).toEqual([])
    expect(again.list).toEqual(first.list)
    // A new text of one file parses that file only.
    const changed = parses([{ ...one, code: meta('Uno') }, two])
    expect(changed.files).toEqual([one.file])
    expect(changed.list.map((entry) => entry.title)).toEqual(['Uno', 'Two'])
    // New widths read each file again: the width of a file can be wrong now.
    const narrow = parses([{ ...one, code: meta('Uno') }, two], { ...defaultSettings, widths: [390] })
    expect(narrow.files).toEqual([one.file, two.file])
    expect(narrow.list.every((entry) => entry.error !== undefined)).toBe(true)
    // A different folder reads each file again too.
    const folder = parses([{ ...one, code: meta('Uno') }, two], { ...defaultSettings, screens: { kind: 'folder', folder: 'src' } })
    expect(folder.files).toEqual([one.file, two.file])
    expect(folder.list.map((entry) => entry.id)).toEqual(['screens/cache/one', 'screens/cache/two'])
  })

  test('keeps a file with an error with its text, and forgets a file that left the list', () => {
    const cache = createScreenFileCache()
    const parses = (files: { file: string; code: string }[]) => {
      parsed.length = 0
      const list = screenList(files, defaultSettings, [], cache)
      return { list, files: [...new Set(parsed)].sort() }
    }
    const broken = { file: 'src/screens/cache/broken.tsx', code: screen('') }
    const kept = { file: 'src/screens/cache/kept.tsx', code: screen(`export const meta = { title: 'Kept', width: 1440 }`) }
    const first = parses([broken, kept])
    expect(first.files).toEqual([broken.file, kept.file])
    expect(first.list[0].error).toBeDefined()
    // The same text of the file with the error: it is not parsed again.
    const again = parses([broken, kept])
    expect(again.files).toEqual([])
    expect(again.list[0].error).toBe(first.list[0].error)
    // A file that left the list is forgotten: when it comes back with the
    // same text, it is parsed again.
    expect(parses([kept]).files).toEqual([])
    expect(parses([broken, kept]).files).toEqual([broken.file])
  })

  test('a list from the cache is a copy: a change of it changes no later list', () => {
    const files = [{ file: 'src/screens/copy.tsx', code: screen(`export const meta = { title: 'Copy', width: 1440 }`) }]
    const cache = createScreenFileCache()
    const first = screenList(files, defaultSettings, [], cache)
    first[0].links.push('changed')
    first[0].title = 'Changed'
    expect(screenList(files, defaultSettings, [], cache)[0]).toMatchObject({ title: 'Copy', links: [] })
  })

  test('gives the links of a file, each one time, in the order of the code', () => {
    const code = `export const meta = { title: 'A', width: 1440 }
export default () => <div><a href="#/b/two">x</a><a href="#/b/one">y</a><a href="#/b/two">z</a><a href="#top">t</a></div>`
    expect(screenList([{ file: 'src/screens/a.tsx', code }], defaultSettings)[0].links).toEqual(['b/two', 'b/one'])
  })

  test('keeps a valid relation in the entry', () => {
    const list = screenList(
      [
        { file: 'src/screens/a/base.tsx', code: screen(`export const meta = { title: 'Base', width: 1440 }`) },
        { file: 'src/screens/a/option-1.tsx', code: screen(`export const meta = { title: 'Option', width: 1440, optionOf: 'a/base' }`) },
      ], defaultSettings,
    )
    expect(list[1]).toMatchObject({ id: 'a/option-1', optionOf: 'a/base' })
    expect(list.some((entry) => 'relationError' in entry)).toBe(false)
  })

  test('gives an entry with a broken relation its cause and no relation fields, not an error', () => {
    const list = screenList(
      [{ file: 'src/screens/a/option-1.tsx', code: screen(`export const meta = { title: 'Option', width: 390, optionOf: 'a/gone' }`) }], defaultSettings,
    )
    expect(list).toEqual([
      {
        id: 'a/option-1',
        flow: 'a',
        name: 'option-1',
        title: 'Option',
        width: 390,
        file: 'src/screens/a/option-1.tsx',
        links: [],
        relationError: "`optionOf`: no screen has the id 'a/gone'",
      },
    ])
  })

  test('accepts a base whose file has an error', () => {
    const list = screenList(
      [
        { file: 'src/screens/a/base.tsx', code: screen('') },
        { file: 'src/screens/a/option-1.tsx', code: screen(`export const meta = { title: 'Option', width: 1440, optionOf: 'a/base' }`) },
      ], defaultSettings,
    )
    expect(list[0].error).toBeDefined()
    expect(list[1]).toMatchObject({ id: 'a/option-1', optionOf: 'a/base' })
    expect('relationError' in list[1]).toBe(false)
  })

  test('judges a base by its file in one pass, also when its own relation is broken', () => {
    const list = screenList([
      { file: 'src/screens/a/one.tsx', code: screen(`export const meta = { title: 'One', width: 1440, optionOf: 'a/gone' }`) },
      { file: 'src/screens/a/two.tsx', code: screen(`export const meta = { title: 'Two', width: 1440, optionOf: 'a/one' }`) },
    ], defaultSettings)
    const [one, two] = ['a/one', 'a/two'].map((id) => list.find((entry) => entry.id === id)!)
    // The broken option shows as a base screen with its cause.
    expect(one.relationError).toBe("`optionOf`: no screen has the id 'a/gone'")
    expect('optionOf' in one).toBe(false)
    // An option of it is refused, because its file says that it is an option.
    expect(two.relationError).toContain('an option has no options')
    expect('optionOf' in two).toBe(false)
  })

  test('gives each screen its pins from the flow.json of its flow', () => {
    const code = screen(`export const meta = { title: 'One', width: 1440 }`)
    const pin = { state: { rows: 'empty' }, width: 390 }
    const list = screenList(
      [
        { file: 'src/screens/a/one.tsx', code },
        { file: 'src/screens/a/two.tsx', code },
        { file: 'src/screens/b/one.tsx', code },
      ],
      defaultSettings,
      readFlows([{ flow: 'a', file: 'src/screens/a/flow.json', text: JSON.stringify({ pinned: { one: [pin], gone: [pin] } }) }]),
    )
    expect(list.map((entry) => [entry.id, entry.pins])).toEqual([['a/one', [pin]], ['a/two', undefined], ['b/one', undefined]])
  })

  test('takes the widths and the folder of the settings', () => {
    const settings: Settings = { ...defaultSettings, widths: [1280], screens: { kind: 'folder', folder: 'app/pages' } }
    const list = screenList([{ file: 'app/pages/a/one.tsx', code: screen(`export const meta = { title: 'One', width: 1280 }`) }], settings)
    expect(list).toMatchObject([{ id: 'a/one', width: 1280 }])
    expect('error' in list[0]).toBe(false)
  })

  test('an app with its own router: the screens of the options, with their address, the order and the pins of the flow file', () => {
    const settings: Settings = {
      ...defaultSettings,
      screens: {
        kind: 'list',
        list: [
          { id: 'clients/card', title: 'Card', path: '/clients/42', width: 1440 },
          { id: 'clients/list', title: 'Clients', path: '/clients', width: 390 },
        ],
      },
    }
    const pin = { state: {}, width: 1024 }
    const flow = { flow: 'clients', file: 'canvas/flows/clients/flow.json', text: JSON.stringify({ order: ['list'], pinned: { card: [pin] } }) }
    expect(screenList([], settings, readFlows([flow]))).toEqual([
      { id: 'clients/list', flow: 'clients', name: 'list', title: 'Clients', width: 390, file: '/clients', path: '/clients', links: [] },
      { id: 'clients/card', flow: 'clients', name: 'card', title: 'Card', width: 1440, file: '/clients/42', path: '/clients/42', links: [], pins: [pin] },
    ])
  })

  test('an option with the marker of its part gets the place of the block', () => {
    const marked = (meta: string) => screen(meta).replace('<Stack />', '(\n    /* canvas-part */\n    <Stack />\n  )')
    const list = screenList(
      [
        { file: 'src/screens/a/one.tsx', code: screen("export const meta = { title: 'A', width: 1440 }") },
        { file: 'src/screens/a/one-option-1.tsx', code: marked("export const meta = { title: 'A, option 1', width: 1440, optionOf: 'a/one' }") },
      ], defaultSettings,
    )
    expect('part' in list[0]).toBe(false)
    expect(list[1]).toMatchObject({ id: 'a/one-option-1', part: '8:5' })
    expect('partError' in list[1]).toBe(false)
  })

  test('a marker that breaks a rule gives the cause and no part', () => {
    const marked = (meta: string) => screen(meta).replace('<Stack />', '(\n    /* canvas-part */\n    <Stack />\n  )')
    const list = screenList(
      [
        { file: 'src/screens/a/one.tsx', code: marked("export const meta = { title: 'A', width: 1440 }") },
        // A broken relation is the one finding of its screen.
        { file: 'src/screens/a/two.tsx', code: marked("export const meta = { title: 'B', width: 1440, optionOf: 'a/gone' }") },
      ], defaultSettings,
    )
    expect('part' in list[0]).toBe(false)
    expect(list[0].partError).toContain('not an option')
    expect(list[1].relationError).toBeDefined()
    expect('part' in list[1]).toBe(false)
    expect('partError' in list[1]).toBe(false)
  })

  test('gives a file with an error an entry with the error text, not a failure', () => {
    const list = screenList([{ file: 'src/screens/onboarding/broken.tsx', code: screen('') }], defaultSettings)
    expect(list).toEqual([
      {
        id: 'onboarding/broken',
        flow: 'onboarding',
        name: 'broken',
        title: 'broken',
        width: 1440,
        file: 'src/screens/onboarding/broken.tsx',
        links: [],
        error: 'src/screens/onboarding/broken.tsx: the file does not export `meta`',
      },
    ])
  })
})

describe('relationProblems', () => {
  function entry(id: string, relation: Partial<ScreenEntry> = {}): ScreenEntry {
    const slash = id.lastIndexOf('/')
    const flow = slash === -1 ? '' : id.slice(0, slash)
    return { id, flow, name: id.slice(slash + 1), title: id, width: 1440, file: `src/screens/${id}.tsx`, links: [], ...relation }
  }

  test('gives no problem for valid relations', () => {
    expect(relationProblems([entry('a/base'), entry('a/option-1', { optionOf: 'a/base' })]).size).toBe(0)
  })

  test('gives a problem for an unknown base', () => {
    expect([...relationProblems([entry('a/option-1', { optionOf: 'a/gone' })])]).toEqual([['a/option-1', "`optionOf`: no screen has the id 'a/gone'"]])
  })

  test('gives a problem for a base in a different flow', () => {
    const problems = relationProblems([entry('a/base'), entry('b/option-1', { optionOf: 'a/base' })])
    expect(problems.get('b/option-1')).toBe("`optionOf`: the screen 'a/base' is in a different flow")
  })

  test('gives a problem for a base that is the screen itself', () => {
    expect(relationProblems([entry('a/base', { optionOf: 'a/base' })]).get('a/base')).toBe('`optionOf` names the screen itself')
  })

  test('gives a problem for an option of an option', () => {
    const problems = relationProblems([
      entry('a/base'),
      entry('a/option-1', { optionOf: 'a/base' }),
      entry('a/option-2', { optionOf: 'a/option-1' }),
    ])
    expect([...problems]).toEqual([['a/option-2', "`optionOf`: the screen 'a/option-1' is an option; an option has no options"]])
  })

  test('accepts a base whose file has an error', () => {
    expect(relationProblems([entry('a/base', { error: 'broken' }), entry('a/option-1', { optionOf: 'a/base' })]).size).toBe(0)
  })
})

describe('screensModuleCode', () => {
  const project = { widths: [1280, 375], base: '/app/' }
  const home: ScreenEntry = { id: 'home', flow: '', name: 'home', title: 'Home', width: 390, file: 'src/screens/home.tsx', links: [] }

  // The values of the module text, read back as data.
  function exportsOf(code: string): Record<string, unknown> {
    const values: Record<string, unknown> = {}
    for (const part of code.split(/^export const /m).filter((text) => text !== '')) {
      const match = /^(\w+) = ([\s\S]*)$/.exec(part.trim())
      if (match) values[match[1]] = JSON.parse(match[2])
    }
    return values
  }

  test('with a library, carries the screens and the name of the library', () => {
    const code = screensModuleCode([home], { name: 'kit', level: 'ready' }, [], project)
    expect(exportsOf(code)).toEqual({ screens: [home], library: { name: 'kit', level: 'ready' }, flowErrors: [], project })
    expect(code.endsWith('\n')).toBe(true)
  })

  test('with no library, carries the screens and a null library', () => {
    const code = screensModuleCode([home], null, [], project)
    expect(exportsOf(code)).toEqual({ screens: [home], library: null, flowErrors: [], project })
    expect(code).toContain('export const library = null\n')
  })

  test('with no screens, carries an empty list', () => {
    expect(exportsOf(screensModuleCode([], null, [], project))).toEqual({ screens: [], library: null, flowErrors: [], project })
  })

  test('carries the flow files that are not valid', () => {
    const error = { flow: 'onboarding', file: 'src/screens/onboarding/flow.json', error: 'the name "a" is two times in `order`' }
    expect(exportsOf(screensModuleCode([home], null, [error], project)).flowErrors).toEqual([error])
  })

  test('is valid module code', () => {
    const result = parseSync('virtual.js', screensModuleCode([home], { name: 'kit', level: 'ready' }, [], project))
    expect(result.errors).toEqual([])
  })
})

describe('folderPrefix', () => {
  test('ends the folder with one slash', () => {
    expect(folderPrefix('src/screens')).toBe('src/screens/')
    expect(folderPrefix('src/screens/')).toBe('src/screens/')
    expect(folderPrefix('/project/screens//')).toBe('/project/screens/')
  })
})

describe('screenIdOf and inFolder', () => {
  const folder = '/project/screens'

  test('a .tsx file in the folder or a sub folder is a screen', () => {
    expect(screenIdOf('/project/screens/home.tsx', folder)).toBe('home')
    expect(screenIdOf('/project/screens/onboarding/welcome.tsx', '/project/screens/')).toBe('onboarding/welcome')
  })

  test('a .tsx part in a sub folder is a screen too: shared parts with JSX go outside the folder', () => {
    expect(screenIdOf('/project/screens/parts/Header.tsx', folder)).toBe('parts/Header')
  })

  test('a .ts part, or a file outside the folder, is not a screen', () => {
    expect(screenIdOf('/project/screens/parts/brand.ts', folder)).toBeNull()
    expect(screenIdOf('/project/screens-old/home.tsx', folder)).toBeNull()
    expect(screenIdOf('/project/src/library/theme.ts', folder)).toBeNull()
  })

  test('a file of the folder of any kind is in the folder', () => {
    expect(inFolder('/project/screens/parts/brand.ts', folder)).toBe(true)
    expect(inFolder('/project/screens-old/home.tsx', folder)).toBe(false)
    expect(inFolder('/project/screens', folder)).toBe(false)
  })
})

describe('idInFolder', () => {
  test('is the path in the folder with no extension', () => {
    expect(idInFolder('/work/.canvas/requests/onboarding/welcome.json', '/work/.canvas/requests', '.json')).toBe(
      'onboarding/welcome',
    )
    expect(idInFolder('/project/screens/home.tsx', '/project/screens/', '.tsx')).toBe('home')
  })

  test('a path outside the folder or with a different extension gives null', () => {
    expect(idInFolder('/project/screens-old/home.tsx', '/project/screens', '.tsx')).toBeNull()
    expect(idInFolder('/project/screens/home.ts', '/project/screens', '.tsx')).toBeNull()
  })
})
