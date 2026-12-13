import { describe, expect, test } from 'vitest'
import { isAppFile, moduleFile } from './app-files.ts'
import { defaultSettings, type Settings } from './options.ts'

const settings: Settings = { ...defaultSettings, library: ['@lib/core', './src/ui', '../shared/ui'] }

describe('isAppFile', () => {
  test('takes each file with JSX of the app', () => {
    for (const path of ['src/screens/a/one.tsx', 'src/Shell.tsx', 'src/parts/Ring.jsx', 'app/page.tsx', 'App.tsx', 'src/ui-kit/Card.tsx']) {
      expect(isAppFile(path, settings, '/work/app'), path).toBe(true)
    }
  })

  test('leaves out the packages, the tool, a build, the library in the app and code with no JSX', () => {
    for (const path of [
      'node_modules/lib/a.tsx',
      'src/vendor/node_modules/lib/a.tsx',
      '.canvas/tmp/a.tsx',
      'canvas/guide/a.tsx',
      'archive/20261213/a.tsx',
      'dist/a.tsx',
      'src/ui/Button.tsx',
      'src/data.ts',
      '../other/a.tsx',
      '/abs/a.tsx',
    ]) {
      expect(isAppFile(path, settings, '/work/app'), path).toBe(false)
    }
  })
})

describe('isAppFile, each form of a folder of the library', () => {
  const taken = (library: string, root = '/work/app') =>
    ['src/ui/Button.tsx', 'src/ui-kit/Card.tsx'].map((path) => isAppFile(path, { ...defaultSettings, library: [library] }, root))

  test('an absolute folder and one with `..` in it are read from the root of the app', () => {
    for (const library of ['./src/ui', './src/ui/', '/work/app/src/ui', './lib/../src/ui', '../app/src/ui', '.\\src\\ui']) {
      expect(taken(library), library).toEqual([false, true])
    }
    expect(taken('C:\\work\\src\\ui', 'C:/work')).toEqual([false, true])
  })

  test('a folder out of the app and a package leave out nothing', () => {
    for (const library of ['/src/ui', '../src/ui', '@lib/ui', 'src', './']) expect(taken(library), library).toEqual([true, true])
  })
})

describe('moduleFile', () => {
  test('gives the path in the app, and null for a different place and for a query', () => {
    expect(moduleFile('/work/app/src/a.tsx', '/work/app')).toBe('src/a.tsx')
    expect(moduleFile('C:\\work\\src\\a.tsx', 'C:/work')).toBe('src/a.tsx')
    expect(moduleFile('/work/app-old/src/a.tsx', '/work/app')).toBeNull()
    expect(moduleFile('/work/app/src/a.tsx?raw', '/work/app')).toBeNull()
  })
})
