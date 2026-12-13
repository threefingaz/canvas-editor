import { describe, expect, test } from 'vitest'
import { isFolderSource, levelOf, libraryFolders, libraryInfo, librarySources, sourceFolder } from './library-info.ts'
import { defaultSettings, type Settings } from './options.ts'

const settings = (fields: Partial<Settings>): Settings => ({ ...defaultSettings, ...fields })

describe('librarySources', () => {
  test('tells the packages from the folders, each folder from the root of the app', () => {
    const library = ['@lib/core', 'lib', './src/ui/', '../shared/ui', '/work/app/kit', '.\\src\\old']
    expect(librarySources(settings({ library }), '/work/app')).toEqual({
      packages: ['@lib/core', 'lib'],
      folders: ['src/ui', '../shared/ui', 'kit', 'src/old'],
    })
    expect(libraryFolders(settings({ library }), '/work/app')).toEqual(['/work/app/src/ui', '/work/shared/ui', '/work/app/kit', '/work/app/src/old'])
  })

  test('the root of the app is a folder too, and no library gives null', () => {
    expect(librarySources(settings({ library: ['./'] }), '/work/app')?.folders).toEqual(['.'])
    expect(librarySources(defaultSettings, '/work/app')).toBeNull()
  })

  test('keeps a drive of Windows', () => {
    expect(isFolderSource('D:\\kit')).toBe(true)
    expect(sourceFolder('..\\..\\..\\kit', 'C:/work')).toBe('C:/kit')
    expect(librarySources(settings({ library: ['D:\\kit'] }), 'C:/work')?.folders).toEqual(['D:/kit'])
  })
})

describe('levelOf', () => {
  const library = ['@lib/core']
  test('each level', () => {
    expect(levelOf(defaultSettings, 3)).toBe('none')
    expect(levelOf(settings({ library }), null)).toBe('connected')
    expect(levelOf(settings({ library, tokens: 'src/tokens.ts' }), 0)).toBe('connected')
    expect(levelOf(settings({ library, tokens: 'src/tokens.ts' }), 3)).toBe('ready')
  })

  test('an entry with no file yet, or a file that is not valid, is ready: the editor shows the error', () => {
    expect(levelOf(settings({ library, tokens: 'src/tokens.ts' }), null)).toBe('ready')
  })

  test('libraryInfo names the sources', () => {
    expect(libraryInfo(settings({ library: ['a', './b'] }), null)).toEqual({ name: 'a, ./b', level: 'connected' })
    expect(libraryInfo(defaultSettings, null)).toBeNull()
  })
})
