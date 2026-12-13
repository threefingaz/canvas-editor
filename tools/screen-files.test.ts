import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { defaultSettings, type Settings } from './options.ts'
import { isFlowName, readFlowFiles, readScreenFiles, readScreenList, screenIds, screenNames } from './screen-files.ts'

let root: string | null = null
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true })
  root = null
})

describe('readFlowFiles', () => {
  test('reads each flow.json with its flow, also in a sub folder and in the folder itself', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-flow-'))
    const folder = join(root, 'screens')
    mkdirSync(join(folder, 'a', 'forms'), { recursive: true })
    writeFileSync(join(folder, 'flow.json'), '{ "order": ["home"] }')
    writeFileSync(join(folder, 'a', 'flow.json'), '{ "order": ["one"] }')
    writeFileSync(join(folder, 'a', 'forms', 'flow.json'), 'x')
    writeFileSync(join(folder, 'a', 'other.json'), '{}')
    const files = readFlowFiles(root, folder).sort((x, y) => x.flow.localeCompare(y.flow))
    expect(files).toEqual([
      { flow: '', file: 'screens/flow.json', text: '{ "order": ["home"] }' },
      { flow: 'a', file: 'screens/a/flow.json', text: '{ "order": ["one"] }' },
      { flow: 'a/forms', file: 'screens/a/forms/flow.json', text: 'x' },
    ])
  })

  test('gives nothing for a folder that does not exist', () => {
    expect(readFlowFiles('/nowhere', '/nowhere/screens')).toEqual([])
  })

  test('leaves out a folder named flow.json, and screenNames a folder named like a screen', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-flow-'))
    const folder = join(root, 'screens')
    mkdirSync(join(folder, 'a', 'flow.json'), { recursive: true })
    mkdirSync(join(folder, 'b.tsx'), { recursive: true })
    writeFileSync(join(folder, 'a', 'one.tsx'), 'x')
    writeFileSync(join(folder, 'b.tsx', 'two.tsx'), 'x')
    expect(readFlowFiles(root, folder)).toEqual([])
    expect(screenNames(folder).sort()).toEqual(['a/one.tsx', 'b.tsx/two.tsx'])
  })
})

describe('isFlowName', () => {
  test('takes flow.json as a whole file name only', () => {
    expect(isFlowName('flow.json')).toBe(true)
    expect(isFlowName('/p/screens/a/flow.json')).toBe(true)
    expect(isFlowName('/p/screens/a/workflow.json')).toBe(false)
  })
})

describe('readScreenList', () => {
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root!, path)), { recursive: true })
    writeFileSync(join(root!, path), text)
  }
  const code = (title: string) => `export const meta = { title: '${title}', width: 1440 }\nexport default () => null\n`

  test('reads the screens folder of the settings with its flow files', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-list-'))
    write('src/screens/a/one.tsx', code('One'))
    write('src/screens/a/two.tsx', code('Two'))
    write('src/screens/a/data.ts', 'export const rows = []')
    write('src/screens/a/flow.json', '{ "order": ["two"] }')
    write('src/screens/b/flow.json', '{')
    const list = readScreenList(root, defaultSettings)
    expect(list.files.map((file) => file.file).sort()).toEqual(['src/screens/a/one.tsx', 'src/screens/a/two.tsx'])
    expect(list.screens.map((entry) => entry.id)).toEqual(['a/two', 'a/one'])
    expect(list.errors).toMatchObject([{ flow: 'b', file: 'src/screens/b/flow.json' }])
    expect([...screenIds(root, defaultSettings)].sort()).toEqual(['a/one', 'a/two'])
    expect(readScreenFiles(root, join(root, 'src/screens')).find((file) => file.file.endsWith('one.tsx'))?.code).toBe(code('One'))
  })

  test('an app with its own router: the list of the options, with the flow files of `canvas/flows`', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-list-'))
    const list = ['one', 'two'].map((name) => ({ id: `a/${name}`, title: name, path: `/${name}`, width: 1440 }))
    const settings: Settings = { ...defaultSettings, screens: { kind: 'list', list } }
    // A folder of screen files is not read.
    write('src/screens/a/three.tsx', code('Three'))
    write('canvas/flows/a/flow.json', '{ "order": ["two"] }')
    const result = readScreenList(root, settings)
    expect(result.files).toEqual([])
    expect(result.screens.map((entry) => entry.id)).toEqual(['a/two', 'a/one'])
    expect([...screenIds(root, settings)].sort()).toEqual(['a/one', 'a/two'])
  })

  test('an app with no screens folder has an empty list', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-list-'))
    expect(readScreenList(root, defaultSettings).screens).toEqual([])
  })
})
