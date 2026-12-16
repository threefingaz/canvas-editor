import { describe, expect, test } from 'vitest'
import { defaultSettings, type Settings } from './options.ts'
import { entryTokens, tokenEntry, unknownField, watchedFolders } from './token-state.ts'

describe('watchedFolders', () => {
  const settings = (fields: Partial<Settings>): Settings => ({ ...defaultSettings, ...fields })

  test('the folder of the entry, and each folder of the library in the app', () => {
    expect(watchedFolders(settings({ tokens: 'src/library/tokens.ts' }), '/app')).toEqual(['/app/src/library'])
    const library = ['sample-ui', './src/ui', '/abs/theme']
    expect(watchedFolders(settings({ tokens: 'src/library/tokens.ts', library }), '/app')).toEqual(['/app/src/library', '/app/src/ui', '/abs/theme'])
  })

  test('an entry in the root or in `src` is watched by its own path, not with each file of the app', () => {
    expect(watchedFolders(settings({ tokens: 'src/tokens.ts' }), '/app')).toEqual(['/app/src/tokens.ts'])
    expect(watchedFolders(settings({ tokens: 'tokens.ts' }), '/app')).toEqual(['/app/tokens.ts'])
  })

  test('a folder on a different drive of Windows stays absolute', () => {
    const windows = settings({ tokens: 'src/library/tokens.ts', library: ['./src/ui', 'D:/theme'] })
    expect(watchedFolders(windows, 'C:/app')).toEqual(['C:/app/src/library', 'C:/app/src/ui', 'D:/theme'])
  })

  test('no entry gives no folder', () => {
    expect(watchedFolders(settings({ library: ['./src/ui'] }), '/app')).toEqual([])
  })
})

describe('tokenEntry', () => {
  // A reader of the config that counts its calls.
  const reader = (tokens: string | null) => {
    const read = { calls: 0, settings: async () => (read.calls++, { tokens }) }
    return read
  }

  test('an entry given as the argument does not read the config', async () => {
    const read = reader('./src/other.ts')
    expect(await tokenEntry(['./src/library/tokens.ts'], read.settings)).toBe('./src/library/tokens.ts')
    expect(read.calls).toBe(0)
  })

  test('with no argument, the entry of the config, or null with none', async () => {
    const read = reader('./src/library/tokens.ts')
    expect(await tokenEntry([], read.settings)).toBe('./src/library/tokens.ts')
    expect(read.calls).toBe(1)
    expect(await tokenEntry([], reader(null).settings)).toBeNull()
  })

  test('two entries, or an empty one, are an error, and the config is not read', async () => {
    const read = reader('./src/library/tokens.ts')
    await expect(tokenEntry(['a.ts', 'b.ts'], read.settings)).rejects.toThrow('one token entry at most')
    await expect(tokenEntry([''], read.settings)).rejects.toThrow('is empty')
    expect(read.calls).toBe(0)
  })
})

describe('entryTokens', () => {
  const path = 'src/library/tokens.ts'

  test('gives the result of the function tokens of the module', async () => {
    const list = [{ id: 'a' }]
    expect(await entryTokens({ tokens: () => list }, path)).toBe(list)
  })

  test('waits for a function tokens that gives a promise', async () => {
    const list = [{ id: 'a' }]
    expect(await entryTokens({ tokens: async () => list }, path)).toBe(list)
  })

  test('a module with no function tokens is an error that names the entry', async () => {
    const error = `${path} must export a function tokens()`
    await expect(entryTokens({}, path)).rejects.toThrow(error)
    await expect(entryTokens({ tokens: [] }, path)).rejects.toThrow(error)
    await expect(entryTokens(null, path)).rejects.toThrow(error)
  })
})

describe('unknownField', () => {
  const token = { id: 'c.primary', group: 'color', name: 'primary', value: '#000', code: 'primary' }

  test('null for the fields of the format', () => {
    expect(unknownField([token, { ...token, id: 'b', cssVar: '--b', media: [{ query: '(min-width: 1px)', value: '#fff' }] }])).toBeNull()
  })

  test('names the first field that the format does not have', () => {
    expect(unknownField([token, { ...token, id: 'b', note: 'x' }])).toBe('token 2 "b" has the field "note", which the token format does not have')
    expect(unknownField([{ ...token, media: [{ query: 'q', value: 'v', when: 1 }] }])).toContain('a media value with the field "when"')
    const style = { fontFamily: 'a', fontSize: '1px', fontWeight: '400', lineHeight: '1', letterSpacing: '0' }
    const text = { ...token, group: 'textStyle', value: style, media: [{ query: 'q', value: style }] }
    expect(unknownField([text])).toBeNull()
    expect(unknownField([{ ...text, value: { ...style, color: 'red' } }])).toContain('a text style with the part "color"')
    expect(unknownField([{ ...text, media: [{ query: 'q', value: { ...style, color: 'red' } }] }])).toContain('a media value whose text style has the part "color"')
  })
})
