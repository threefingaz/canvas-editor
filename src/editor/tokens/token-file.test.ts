import { describe, expect, test } from 'vitest'
import { basename } from 'node:path'
import { tokensFile } from '../../../tools/project.ts'
import { readTokenFile } from './token-file.ts'

const token = { id: 'spacing.2', group: 'spacing', name: 'spacing.2', value: '16px', code: 2 }

describe('readTokenFile', () => {
  test('a correct file gives the tokens', () => {
    expect(readTokenFile(JSON.stringify({ tokens: [token] }))).toEqual({ tokens: [token], error: null })
  })

  test('no file tells the user to write it', () => {
    const file = readTokenFile(undefined)
    expect(file.tokens).toBeNull()
    expect(file.error).toContain('There is no tokens.json')
    expect(file.error).toContain('canvas tokens')
    expect(file.error).toContain('token entry')
  })

  test('a file that is not JSON gives a message', () => {
    const file = readTokenFile('{ "tokens": [')
    expect(file.tokens).toBeNull()
    expect(file.error).toMatch(/^tokens\.json is not correct JSON/)
    expect(file.error).toContain('canvas tokens')
  })

  test('a token that is not correct gives the message of the check', () => {
    const file = readTokenFile(JSON.stringify({ tokens: [{ ...token, group: 'size' }] }))
    expect(file.tokens).toBeNull()
    expect(file.error).toContain('token 1 "spacing.2" has an unknown group "size"')
    expect(file.error).toContain('canvas tokens')
  })
})

describe('the token file name', () => {
  // The guide and the messages of the editor name the file. Change them with
  // `tokensFile`.
  test('is the file that the tool writes', () => {
    expect(basename(tokensFile)).toBe('tokens.json')
  })
})
