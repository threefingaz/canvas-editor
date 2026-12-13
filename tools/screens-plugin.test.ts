import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { formatTokens } from '../src/tokens/format.ts'
import { readTokenList } from './screens-plugin.ts'

let root: string | null = null
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true })
  root = null
})

describe('readTokenList', () => {
  test('the tokens of a valid file; null for no file, a file that is not JSON, and a list that is not valid', () => {
    root = mkdtempSync(join(tmpdir(), 'canvas-tokens-'))
    const file = join(root, 'tokens.json')
    expect(readTokenList(file)).toBeNull()
    writeFileSync(file, formatTokens([]))
    expect(readTokenList(file)).toEqual([])
    writeFileSync(file, '{')
    expect(readTokenList(file)).toBeNull()
    writeFileSync(file, '[{ "id": 1 }]')
    expect(readTokenList(file)).toBeNull()
  })
})
