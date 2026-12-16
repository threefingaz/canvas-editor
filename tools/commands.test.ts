import { spawnSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { configCode, screenCode, temporaryApp, tokensCode, type TemporaryApp } from './app-fixtures.ts'
import { noPluginText } from './app-config.ts'
import { toolRoot } from './project.ts'

// The commands as a person and an agent run them: `bin/canvas.js` in a new
// process. The exit code says whether the work is done.

let app: TemporaryApp | null = null
afterEach(() => {
  app?.remove()
  app = null
})

function canvas(...args: string[]) {
  return run([...args, '--project', app!.root])
}

function run(args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(toolRoot, 'bin/canvas.js'), ...args], {
    cwd: app!.root,
    encoding: 'utf8',
    timeout: 60_000,
  })
  return { status, stdout: stdout.trim(), stderr: stderr.trim() }
}

const entry = 'src/tokens.ts'
const withEntry = { 'vite.config.js': configCode(`{ tokens: './${entry}' }`) }

describe('canvas tokens', () => {
  test('writes the token file, and leaves a file with the same tokens as it is', () => {
    app = temporaryApp({ ...withEntry, [entry]: tokensCode('space-1') })
    const file = join(app.root, '.canvas/tokens.json')
    expect(canvas('tokens')).toEqual({ status: 0, stdout: '.canvas/tokens.json: 1 tokens', stderr: '' })
    const { mtimeMs } = statSync(file)
    expect(canvas('tokens')).toEqual({ status: 0, stdout: '.canvas/tokens.json: 1 tokens, no change', stderr: '' })
    expect(statSync(file).mtimeMs).toBe(mtimeMs)
  }, 120_000)

  test('takes the entry as its argument, as the dev server starts it, with no option in the config', () => {
    // The arguments of `tokens-plugin.ts`: the config of the app is not read.
    app = temporaryApp({ 'vite.config.js': configCode('{}'), [entry]: tokensCode('space-2') })
    expect(run(['tokens', '--project', app.root, '--', `./${entry}`])).toEqual({
      status: 0,
      stdout: '.canvas/tokens.json: 1 tokens',
      stderr: '',
    })
    expect(readFileSync(join(app.root, '.canvas/tokens.json'), 'utf8')).toContain('space-2')
  }, 60_000)

  test('with no token entry it says so and is no failure', () => {
    app = temporaryApp({ 'vite.config.js': configCode('{}') })
    expect(canvas('tokens')).toEqual({ status: 0, stdout: 'the plugin has no option `tokens`: no token file is written', stderr: '' })
  }, 60_000)

  test('an entry that throws, and one that is not valid, fail with the cause', () => {
    app = temporaryApp({ ...withEntry, [entry]: "export const tokens = () => {\n  throw new Error('no theme')\n}\n" })
    expect(canvas('tokens')).toMatchObject({ status: 1, stderr: 'no theme' })
    app.write(entry, 'export const tokens = []\n')
    expect(canvas('tokens')).toMatchObject({ status: 1, stderr: expect.stringContaining('must export a function tokens()') })
  }, 120_000)
})

describe('canvas requests', () => {
  test('lists a request that Git ignores, also with a Vite config that cannot be read', () => {
    const file = '.canvas/requests/a/one.json'
    const change = { kind: 'comment', text: 'Shorter' }
    const request = { version: 1, screen: 'a/one', file: 'src/screens/a/one.tsx', edits: [{ id: 'c', target: null, width: 1440, change }] }
    app = temporaryApp({ 'vite.config.js': 'throw new Error()\n', '.gitignore': '.canvas/\n', [file]: JSON.stringify(request) })
    const result = canvas('requests')
    expect(result).toMatchObject({ status: 0, stderr: '' })
    expect(result.stdout).toContain(`${file}: 1 change`)
  }, 60_000)
})

describe('canvas check', () => {
  test('fails with a finding, and not with none', () => {
    app = temporaryApp({ 'vite.config.js': configCode('{}'), 'src/screens/a/one.tsx': screenCode('One') })
    expect(canvas('check').status).toBe(0)
    app.write('src/screens/a/two.tsx', 'export default () => null\n')
    const result = canvas('check')
    expect(result.status).toBe(1)
    expect(result.stdout).toContain('src/screens/a/two.tsx')
    // Only the named screen counts.
    expect(canvas('check', 'a/one').status).toBe(0)
    expect(canvas('check', 'a/gone')).toMatchObject({ status: 1, stderr: "No screen has the id or the file 'a/gone'." })
  }, 120_000)

  test('a config with no plugin fails with what to add, with no stack', () => {
    app = temporaryApp({ 'vite.config.js': 'export default {}\n' })
    expect(canvas('check')).toMatchObject({ status: 1, stderr: noPluginText })
  }, 60_000)
})
