import { describe, expect, test } from 'vitest'
import { appPath, defaultSettings, optionNotes, optionsErrorText, optionsOf } from './options.ts'

const settings = (options: unknown) => {
  const result = optionsOf(options)
  if ('problems' in result) throw new Error(result.problems.join('; '))
  return result.settings
}
const problems = (options: unknown) => {
  const result = optionsOf(options)
  return 'problems' in result ? result.problems : []
}

describe('optionsOf', () => {
  test('gives the defaults with no options', () => {
    expect(settings(undefined)).toEqual(defaultSettings)
    expect(settings({})).toEqual(defaultSettings)
    expect(settings({ library: undefined, widths: undefined })).toEqual(defaultSettings)
  })

  test('takes each option', () => {
    expect(
      settings({
        library: ['@lib/core', './src/ui'],
        tokens: './src/tokens.ts',
        scaleKeys: ['gap'],
        screens: './src/pages/',
        widths: [1280, 390],
        singleFile: true,
      }),
    ).toEqual({
      library: ['@lib/core', './src/ui'],
      tokens: 'src/tokens.ts',
      scaleKeys: ['gap'],
      screens: { kind: 'folder', folder: 'src/pages' },
      widths: [1280, 390],
      singleFile: true,
    })
  })

  test('takes one name of a library', () => {
    expect(settings({ library: '@lib/core' }).library).toEqual(['@lib/core'])
  })

  test('reads the option `agent`, which is gone, and does nothing with it', () => {
    for (const agent of ['auto', 'clipboard', 'vscode', { command: 'my-agent', args: ['--now'] }, 'other']) {
      expect(settings({ agent })).toEqual(defaultSettings)
    }
    expect(settings({ agent: 'clipboard', widths: [390] }).widths).toEqual([390])
    expect(defaultSettings).not.toHaveProperty('agent')
  })

  test('gives each screen of a list the first width', () => {
    const list = [
      { id: 'orders/list', title: 'Orders', path: '/orders' },
      { id: 'orders/phone', title: 'Orders, phone', path: '/orders', width: 390 },
    ]
    expect(settings({ screens: list, widths: [1280] }).screens).toEqual({
      kind: 'list',
      list: [{ ...list[0], width: 1280 }, list[1]],
    })
  })

  test('names each wrong value, and all of them at once', () => {
    expect(problems({ library: 3 })).toHaveLength(1)
    expect(problems({ tokens: '../tokens.ts' })).toHaveLength(1)
    expect(problems({ scaleKeys: 'gap' })).toHaveLength(1)
    expect(problems({ widths: [] })).toHaveLength(1)
    expect(problems({ widths: [390.5] })).toHaveLength(1)
    expect(problems({ singleFile: 'yes' })).toHaveLength(1)
    expect(problems({ screens: '/etc' })).toHaveLength(1)
    expect(problems({ screens: 4, singleFile: 1 })).toHaveLength(2)
    expect(problems('library')).toEqual(['the options must be an object'])
  })

  test('names an option that does not exist', () => {
    expect(problems({ pack: 'x' })[0]).toContain('there is no option `pack`')
    expect(problems({ pack: 'x' })[0]).not.toContain('agent')
    // A name of the prototype of an object is no option either.
    for (const name of ['constructor', 'toString', 'hasOwnProperty']) expect(problems({ [name]: 1 })[0]).toContain(`there is no option \`${name}\``)
  })

  test('refuses an entry of the list that cannot be a screen', () => {
    const entry = { id: 'a/b', title: 'B', path: '/b' }
    expect(problems({ screens: [{ ...entry, title: '' }] })[0]).toContain('screens[0]')
    expect(problems({ screens: [{ ...entry, id: '../b' }] })).toHaveLength(1)
    expect(problems({ screens: [{ ...entry, path: 'b' }] })).toHaveLength(1)
    expect(problems({ screens: [{ ...entry, path: '//host/b' }] })).toHaveLength(1)
    expect(problems({ screens: [{ ...entry, width: 0 }] })).toHaveLength(1)
    expect(problems({ screens: [entry, { ...entry, id: 'A/b' }] })[0]).toContain('two times')
  })
})

describe('appPath', () => {
  test('gives a path from the root of the app', () => {
    expect(appPath('./src//tokens.ts')).toBe('src/tokens.ts')
    expect(appPath('src\\tokens.ts')).toBe('src/tokens.ts')
  })

  test('gives null for a path that leaves the app', () => {
    for (const path of ['../a.ts', 'src/../../a.ts', '/a.ts', 'C:/a.ts', '.', '']) expect(appPath(path)).toBeNull()
  })
})

test('the text of the problems names the place', () => {
  expect(optionsErrorText(['a', 'b'])).toBe('canvas options in the Vite config: a; b')
})

describe('optionNotes', () => {
  test('one line for the option `agent`, which is gone', () => {
    const notes = optionNotes({ agent: 'auto', widths: [390] })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatch(/^canvas: the option `agent` does nothing since version 0\.5\.0/)
    expect(notes[0]).toContain('Take the option out of the Vite config.')
  })

  test('no line with no such option, with no options, and for options that are not an object', () => {
    expect(optionNotes({ widths: [390] })).toEqual([])
    expect(optionNotes({ agent: undefined })).toEqual([])
    expect(optionNotes(undefined)).toEqual([])
    expect(optionNotes('agent')).toEqual([])
  })
})
