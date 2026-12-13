import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

// The dev server refreshes a module that imports the values of the list of
// screens at each change of the list, and runs each effect of its components
// again. A module with an effect that owns work that must live on gets the list
// as a prop (docs/development.md, "Conventions").

const editor = fileURLToPath(new URL('../src/editor', import.meta.url))
const importsList = /import \{[^}]*\} from 'virtual:canvas-screens'/
const lasting = /\b(usePreview|useMeasureRects|useIssues|useRequestSync|watchControls)\(/

const modules = readdirSync(editor, { recursive: true, encoding: 'utf8' })
  .filter((path) => /\.tsx?$/.test(path) && !path.endsWith('.test.ts'))
  .map((path) => ({ path: path.replaceAll('\\', '/'), code: readFileSync(join(editor, path), 'utf8') }))
const ofList = modules.filter(({ code }) => importsList.test(code))

describe('the modules that import the list of the screens', () => {
  test('are modules of components', () => {
    expect(ofList.some(({ path }) => path === 'App.tsx')).toBe(true)
    expect(ofList.filter(({ path }) => !path.endsWith('.tsx'))).toEqual([])
  })

  test('have no effect that owns work that must live on', () => {
    expect(modules.some(({ path, code }) => path === 'canvas/Frame.tsx' && lasting.test(code))).toBe(true)
    expect(ofList.filter(({ code }) => lasting.test(code)).map(({ path }) => path)).toEqual([])
  })
})
