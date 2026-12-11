import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { commandOf, commands, dispatchOf, openspecCommand, openspecProcess, scriptOf, usage, type Command, type DispatchDeps } from './cli.ts'
import { serverOptions } from './dev.ts'
import { devRecordText } from './dev-record.ts'
import { diskOf } from './disk.ts'
import { canLock } from './disk-fixtures.ts'
import { configMark, openspecName, openspecPackage, openspecVersion } from './openspec.ts'
import { slashes, toolRoot } from './project.ts'

const root = fileURLToPath(new URL('..', import.meta.url))

function command(name: Command['name'], fields: Partial<Command> = {}): ReturnType<typeof commandOf> {
  return { kind: 'command', command: { name, project: null, port: null, library: null, yes: false, agents: [], args: [], ...fields } }
}

describe('commandOf', () => {
  test('each command with no argument', () => {
    for (const name of commands) expect(commandOf([name])).toEqual(command(name))
  })

  test('no command, and help, give the usage', () => {
    expect(commandOf([])).toEqual({ kind: 'help' })
    expect(commandOf(['help'])).toEqual({ kind: 'help' })
    expect(commandOf(['--help'])).toEqual({ kind: 'help' })
    expect(commandOf(['-h'])).toEqual({ kind: 'help' })
  })

  test('an unknown command is an error that lists the commands', () => {
    const parsed = commandOf(['serve'])
    expect(parsed.kind).toBe('error')
    if (parsed.kind === 'error') expect(parsed.message).toContain('dev, build, preview, check, tokens, status, init, sync, agents, openspec, restart, export')
  })

  test('--project, as two arguments and with =', () => {
    expect(commandOf(['dev', '--project', 'canvas'])).toEqual(command('dev', { project: 'canvas' }))
    expect(commandOf(['check', '--project=../app/canvas', 'a/b'])).toEqual(command('check', { project: '../app/canvas', args: ['a/b'] }))
    expect(commandOf(['tokens', '--project']).kind).toBe('error')
    expect(commandOf(['tokens', '--project=']).kind).toBe('error')
    for (const name of ['dev', 'build', 'preview', 'check', 'tokens', 'status', 'init', 'sync', 'agents', 'restart'] as const) {
      expect(commandOf([name, '--project', 'p'])).toEqual(command(name, { project: 'p' }))
    }
    // `export` works on the tool, not on a project.
    expect(commandOf(['export', '--project', 'p', 'out']).kind).toBe('error')
  })

  test('--library for init only', () => {
    expect(commandOf(['init', '--library', '@mui/material@^9'])).toEqual(command('init', { library: '@mui/material@^9' }))
    expect(commandOf(['init', '--library=./src/ui', '--project', 'canvas'])).toEqual(command('init', { library: './src/ui', project: 'canvas' }))
    expect(commandOf(['init', '--library']).kind).toBe('error')
    expect(commandOf(['sync', '--library', 'x']).kind).toBe('error')
    expect(commandOf(['init', 'x']).kind).toBe('error')
  })

  test('--agent for init only, one or more times', () => {
    expect(commandOf(['init', '--agent', 'claude', '--agent=.bot'])).toEqual(command('init', { agents: ['claude', '.bot'] }))
    expect(commandOf(['init', '--agent']).kind).toBe('error')
    expect(commandOf(['sync', '--agent', 'claude']).kind).toBe('error')
  })

  test('--port for dev and preview only, a number from 1 to 65535', () => {
    expect(commandOf(['dev', '--port', '5181'])).toEqual(command('dev', { port: 5181 }))
    expect(commandOf(['preview', '--port=4173'])).toEqual(command('preview', { port: 4173 }))
    for (const value of ['0', '65536', 'abc', '51.8', '-1']) expect(commandOf(['dev', '--port', value]).kind).toBe('error')
    expect(commandOf(['dev', '--port']).kind).toBe('error')
    expect(commandOf(['build', '--port', '5181']).kind).toBe('error')
    expect(commandOf(['check', '--port', '5181']).kind).toBe('error')
  })

  test('the arguments after --, and the same arguments with no --', () => {
    const expected = command('check', { args: ['onboarding/welcome', 'screens/onboarding/workspace.tsx'] })
    expect(commandOf(['check', 'onboarding/welcome', 'screens/onboarding/workspace.tsx'])).toEqual(expected)
    expect(commandOf(['check', '--', 'onboarding/welcome', 'screens/onboarding/workspace.tsx'])).toEqual(expected)
    // After -- an argument that starts with -- is an argument, not an option.
    expect(commandOf(['export', '--', '--port'])).toEqual(command('export', { args: ['--port'] }))
    expect(commandOf(['export', '--port', '1', '--', 'x']).kind).toBe('error')
    expect(commandOf(['check', '--project', 'p', '--', 'a'])).toEqual(command('check', { project: 'p', args: ['a'] }))
  })

  test('an unknown option, and arguments for a command that takes none, are errors', () => {
    expect(commandOf(['dev', '--strictPort']).kind).toBe('error')
    expect(commandOf(['dev', '--host']).kind).toBe('error')
    expect(commandOf(['build', 'dist']).kind).toBe('error')
    expect(commandOf(['tokens', '--', 'x']).kind).toBe('error')
    expect(commandOf(['agents', 'x']).kind).toBe('error')
    expect(commandOf(['restart', 'x']).kind).toBe('error')
    expect(commandOf(['restart', '--', '--yes']).kind).toBe('error')
  })

  test('--yes for restart only, with no value', () => {
    expect(commandOf(['restart', '--yes'])).toEqual(command('restart', { yes: true }))
    expect(commandOf(['restart', '--yes', '--project', 'p'])).toEqual(command('restart', { yes: true, project: 'p' }))
    expect(commandOf(['restart', '--yes=no']).kind).toBe('error')
    for (const name of commands) {
      if (name !== 'restart' && name !== 'openspec') expect(commandOf([name, '--yes']).kind, name).toBe('error')
    }
  })
})

describe('commandOf for openspec', () => {
  test('each argument goes to OpenSpec as it is, also an option that the tool knows', () => {
    for (const args of [
      ['list', '--json'],
      ['init', '--tools', 'a,b', '--port', '1'],
      ['list', '--library', 'x', '--unknown'],
      ['--help'],
      ['list', '--project', 'p'],
      ['new', 'change', 'a', '--', '--b'],
    ]) {
      expect(commandOf(['openspec', ...args])).toEqual(command('openspec', { args }))
    }
  })

  test('--project directly after the name is the project of the tool', () => {
    expect(commandOf(['openspec', '--project', 'canvas', 'list'])).toEqual(command('openspec', { project: 'canvas', args: ['list'] }))
    expect(commandOf(['openspec', '--project=canvas', 'list', '--json'])).toEqual(command('openspec', { project: 'canvas', args: ['list', '--json'] }))
    expect(commandOf(['openspec', '--project', 'canvas', '--project', 'x'])).toEqual(command('openspec', { project: 'canvas', args: ['--project', 'x'] }))
    expect(commandOf(['openspec', '--project']).kind).toBe('error')
    expect(commandOf(['openspec', '--project=', 'list']).kind).toBe('error')
  })

  test('one -- before the arguments is of the tool', () => {
    expect(commandOf(['openspec', '--', 'list', '--json'])).toEqual(command('openspec', { args: ['list', '--json'] }))
    expect(commandOf(['openspec', '--project', 'p', '--', 'list'])).toEqual(command('openspec', { project: 'p', args: ['list'] }))
  })
})

describe('the scripts of the commands', () => {
  test('each script of a command exists', () => {
    for (const name of commands) {
      const script = scriptOf(name)
      if (script !== null) expect(existsSync(join(root, 'tools', script))).toBe(true)
    }
  })

  test('the usage names each command', () => {
    for (const name of commands) expect(usage).toMatch(new RegExp(`^  ${name}\\b`, 'm'))
  })
})

describe('dispatchOf', () => {
  const tool = '/w/app/node_modules/canvas-editor'
  const clone = '/w/canvas-editor'
  const named = (name: Command['name'], fields: Partial<Command> = {}): Command => ({
    name,
    project: null,
    port: null,
    library: null,
    agents: [],
    yes: false,
    args: [],
    ...fields,
  })
  // A host `/w/app` with `canvas/` set up, and the home folder `/w`.
  const deps = (fields: Partial<DispatchDeps> = {}): DispatchDeps => ({
    env: {},
    cwd: '/w/app',
    tool,
    home: '/w',
    exists: (path) => ['/w/app/package.json', '/w/app/canvas/canvas.config.ts', '/w/.git'].includes(path),
    isFolder: (path) => path === '/w/app/canvas',
    ...fields,
  })

  test('a command finds the project of the host', () => {
    for (const name of ['dev', 'build', 'preview', 'check', 'tokens', 'status', 'sync', 'agents', 'openspec', 'restart'] as const) {
      expect(dispatchOf(named(name), deps())).toEqual({ kind: 'run', project: '/w/app/canvas' })
    }
  })

  test('init takes canvas/ of the host, also before it exists', () => {
    expect(dispatchOf(named('init'), deps({ exists: (path) => path === '/w/app/package.json' }))).toEqual({
      kind: 'run',
      project: '/w/app/canvas',
    })
  })

  test('a lookup that found no project is a refusal, but not for export', () => {
    const none = deps({ cwd: '/w/other', exists: () => false })
    expect(dispatchOf(named('dev'), none)).toMatchObject({ kind: 'fail', message: expect.stringContaining('No canvas project was found') })
    expect(dispatchOf(named('export'), none)).toEqual({ kind: 'run', project: tool })
    // A clone run from a host before init finds no project there either.
    expect(dispatchOf(named('status'), deps({ tool: clone, exists: () => false }))).toMatchObject({ kind: 'fail' })
    // In the folder of the clone, the clone is the project.
    expect(dispatchOf(named('status'), deps({ tool: clone, cwd: clone, exists: () => false }))).toEqual({ kind: 'run', project: clone })
  })

  test('a folder that the user named must be a folder; the lookup is not checked then', () => {
    expect(dispatchOf(named('dev', { project: 'canvas' }), deps())).toEqual({ kind: 'run', project: '/w/app/canvas' })
    expect(dispatchOf(named('dev', { project: 'none' }), deps())).toMatchObject({
      kind: 'fail',
      message: 'The project folder /w/app/none does not exist or is not a folder.',
    })
    expect(dispatchOf(named('tokens'), deps({ env: { CANVAS_PROJECT: '/w/x' } }))).toMatchObject({ kind: 'fail' })
    // The variable names the tool: no lookup, thus no refusal of the lookup.
    expect(dispatchOf(named('tokens'), deps({ tool: clone, env: { CANVAS_PROJECT: clone }, isFolder: () => true }))).toEqual({
      kind: 'run',
      project: clone,
    })
  })

  test('a command that writes into the host refuses a path that cannot go into a shell command', () => {
    for (const path of ['$work', 'a`b', 'a"b', 'a\rb']) {
      const at = deps({ isFolder: () => true, exists: (file) => file === '/w/app/package.json' })
      expect(dispatchOf(named('sync', { project: `${path}/canvas` }), at)).toMatchObject({ kind: 'fail', message: expect.stringContaining(path) })
      expect(dispatchOf(named('init'), deps({ tool: `/w/${path}/editor` }))).toMatchObject({ kind: 'fail', message: expect.stringContaining(path) })
      expect(dispatchOf(named('dev', { project: `${path}/canvas` }), at)).toMatchObject({ kind: 'run' })
    }
    // A folder above the host is not in the command.
    const above = deps({ cwd: '/w/$x/app', tool: '/w/$x/app/node_modules/canvas-editor', exists: (path) => path === '/w/$x/app/package.json' })
    expect(dispatchOf(named('init'), above)).toEqual({ kind: 'run', project: '/w/$x/app/canvas' })
  })

  test('init, sync, agents, openspec and restart refuse a host that is the home folder; dev does not write there', () => {
    const home = deps({ cwd: '/w/loose', exists: (path) => ['/w/.git', '/w/loose/canvas/canvas.config.ts'].includes(path) })
    for (const name of ['init', 'sync', 'agents', 'openspec', 'restart'] as const) {
      expect(dispatchOf(named(name), home)).toMatchObject({ kind: 'fail', message: expect.stringContaining('The host would be /w') })
    }
    expect(dispatchOf(named('dev'), home)).toEqual({ kind: 'run', project: '/w/loose/canvas' })
  })
})

describe('the npm scripts and the bin', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))

  test('each npm script of a command runs it through bin/canvas.js, with no flag for the types', () => {
    expect(pkg.bin).toEqual({ canvas: 'bin/canvas.js' })
    for (const name of commands) expect(pkg.scripts[name]).toBe(`node bin/canvas.js ${name}`)
    expect(JSON.stringify(pkg.scripts)).not.toContain('strip-types')
  })

  test('bin/canvas.js runs the command: --help gives the usage', () => {
    const text = readFileSync(join(root, 'bin', 'canvas.js'), 'utf8')
    expect(text.startsWith('#!/usr/bin/env node\n')).toBe(true)
    const result = spawnSync(process.execPath, [join(root, 'bin', 'canvas.js'), '--help'], { encoding: 'utf8', timeout: 60_000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(usage.trim())
  })

  test('bin/canvas.js exits with 1 for an unknown command, with the message', () => {
    const result = spawnSync(process.execPath, [join(root, 'bin', 'canvas.js'), 'nope'], { encoding: 'utf8', timeout: 60_000 })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toContain("Unknown command 'nope'")
  })
})

describe('openspecCommand', () => {
  let host = ''

  // A host whose tool has a package of OpenSpec.
  beforeEach(() => {
    host = slashes(mkdtempSync(join(tmpdir(), 'canvas-openspec-')))
    const folder = join(host, 'node_modules', openspecName)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ bin: { openspec: 'bin/openspec.js' } }))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    rmSync(host, { recursive: true, force: true })
  })

  const place = () => ({ disk: diskOf(), env: {}, project: `${host}/canvas`, host, tool: `${host}/node_modules/canvas-editor` })
  const skill = () => join(host, '.agents', 'skills', 'openspec', 'SKILL.md')

  // A process that writes a skill, as `init` does, and ends with a code.
  const ended = (code: number | null, mode = 0o644) => async () => {
    mkdirSync(join(host, '.agents', 'skills', 'openspec'), { recursive: true })
    writeFileSync(skill(), '`openspec list`\n')
    chmodSync(skill(), mode)
    return code
  }

  test('gives the code of the process, and 1 for one that a signal ended', async () => {
    expect(await openspecCommand(place(), ['list'], ended(0))).toBe(0)
    expect(await openspecCommand(place(), ['list'], ended(3))).toBe(3)
    expect(await openspecCommand(place(), ['list'], ended(null))).toBe(1)
  })

  test('puts the command of the tool into the skills also after an init that failed', async () => {
    expect(await openspecCommand(place(), ['init'], ended(2))).toBe(2)
    expect(readFileSync(skill(), 'utf8')).toBe('`npx canvas openspec list`\n')
  })

  test('each call writes the stubs in the folders of the other agents', async () => {
    mkdirSync(join(host, '.bot', 'skills'), { recursive: true })
    const text = '---\nname: openspec\ndescription: D.\n---\n`openspec list`\n'
    expect(
      await openspecCommand(place(), ['init'], async () => {
        mkdirSync(join(skill(), '..'), { recursive: true })
        writeFileSync(skill(), text)
        return 0
      }),
    ).toBe(0)
    expect(readFileSync(join(host, '.bot/skills/openspec/SKILL.md'), 'utf8')).toContain('](../../../.agents/skills/openspec/SKILL.md)')
  })

  test('each call puts the command of the tool into the skills that the tool set up', async () => {
    mkdirSync(join(host, 'openspec'))
    writeFileSync(join(host, 'openspec', 'config.yaml'), `# ${configMark}\n`)
    for (const args of [['config', '--scope', 'global', 'profile'], ['list']]) {
      expect(await openspecCommand(place(), args, ended(0))).toBe(0)
      expect(readFileSync(skill(), 'utf8')).toBe('`npx canvas openspec list`\n')
    }
  })

  // Skills that the host set up itself, written a while ago.
  const hostSkills = ['openspec', 'openspec-propose'].map((name) => () => join(host, '.agents', 'skills', name, 'SKILL.md'))
  function writeHostSkills() {
    for (const path of hostSkills) {
      mkdirSync(join(path(), '..'), { recursive: true })
      writeFileSync(path(), '`openspec list`\n')
      utimesSync(path(), 1, 1)
    }
  }

  test('a call that writes no skill leaves the skills that the host set up itself, whatever its arguments', async () => {
    writeHostSkills()
    for (const args of [['list'], ['init', '../other'], ['update']]) {
      expect(await openspecCommand(place(), args, async () => 0)).toBe(0)
      for (const path of hostSkills) expect(readFileSync(path(), 'utf8')).toBe('`openspec list`\n')
    }
  })

  test('a call that wrote a skill of the host, also with the same text, puts the command of the tool into that file only', async () => {
    writeHostSkills()
    expect(await openspecCommand(place(), ['config', 'profile'], ended(0))).toBe(0)
    const texts = ['`npx canvas openspec list`\n', '`openspec list`\n']
    expect(hostSkills.map((path) => readFileSync(path(), 'utf8'))).toEqual(texts)
    // The file of the tool does not make the others files of the tool.
    expect(await openspecCommand(place(), ['list'], async () => 0)).toBe(0)
    expect(hostSkills.map((path) => readFileSync(path(), 'utf8'))).toEqual(texts)
  })

  test.runIf(process.platform !== 'win32')('a new link to a skill of the host is not a write of it', async () => {
    writeHostSkills()
    const linked = async () => {
      mkdirSync(join(host, '.claude', 'skills'), { recursive: true })
      symlinkSync(join(host, '.agents', 'skills', 'openspec'), join(host, '.claude', 'skills', 'openspec'))
      return 0
    }
    expect(await openspecCommand(place(), ['update'], linked)).toBe(0)
    expect(readFileSync(skill(), 'utf8')).toBe('`openspec list`\n')
  })

  test('Ctrl+C does not end the command while OpenSpec runs', async () => {
    const before = process.listenerCount('SIGINT')
    const run = openspecProcess({ kind: 'run', file: process.execPath, args: ['-e', 'process.exit(3)'], cwd: host, env: process.env })
    expect(process.listenerCount('SIGINT')).toBe(before + 1)
    expect(await run).toBe(3)
    expect(process.listenerCount('SIGINT')).toBe(before)
  })

  test.runIf(canLock)('a skill that cannot be written does not hide the code', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await openspecCommand(place(), ['update'], ended(0, 0o444))).toBe(0)
    expect(error.mock.calls.flat().join('\n')).toContain('SKILL.md')
  })
})

describe.runIf(openspecPackage(diskOf(), toolRoot) !== null)('canvas openspec with the installed package', () => {
  let home = ''

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), 'canvas-openspec-home-'))
  })
  // OpenSpec and the tool write nothing into the home folder.
  afterEach(() => {
    const left = readdirSync(home)
    rmSync(home, { recursive: true, force: true })
    expect(left).toEqual([])
  })

  function start(project: string, args: readonly string[]) {
    const line = [join(root, 'bin', 'canvas.js'), 'openspec', '--project', project, ...args]
    return spawnSync(process.execPath, line, { encoding: 'utf8', timeout: 60_000, env: { ...process.env, HOME: home, USERPROFILE: home } })
  }

  // Runs the command for a project of its own in a temporary folder.
  function run(...args: string[]) {
    const project = mkdtempSync(join(tmpdir(), 'canvas-openspec-'))
    try {
      writeFileSync(join(project, 'package.json'), '{}')
      return start(project, args)
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  }

  test('gives the output of OpenSpec and nothing else', () => {
    const result = run('--version')
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe(openspecVersion)
  }, 60_000)

  test('exits with the code of OpenSpec', () => {
    const result = run('no-such-command')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('no-such-command')
  }, 60_000)

  test('puts the command of the tool into the skills after init and after update', () => {
    const project = mkdtempSync(join(tmpdir(), 'canvas-openspec-'))
    try {
      writeFileSync(join(project, 'package.json'), '{}')
      const skill = join(project, '.agents', 'skills', 'openspec', 'SKILL.md')
      for (const args of [['init', '--tools', 'agents,claude'], ['update']]) {
        expect(start(project, args).status).toBe(0)
        const text = readFileSync(skill, 'utf8')
        expect(text).toContain('bin/canvas.js openspec list --json')
        expect(text).not.toContain('`openspec list')
        expect(text).not.toContain('Bash(openspec')
      }
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  }, 60_000)

  test('the global scope does not reach the home folder', () => {
    expect(run('init', '--tools', 'agents', '--scope', 'global').status).toBe(0)
  }, 60_000)
})

describe('canvas restart', () => {
  test('a dry run changes nothing; --yes moves the content; a refusal exits with 1', () => {
    const project = mkdtempSync(join(tmpdir(), 'canvas-restart-'))
    const screen = join(project, 'screens', 'a', 'one.tsx')
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [join(root, 'bin', 'canvas.js'), 'restart', '--project', project, ...args], { encoding: 'utf8', timeout: 60_000 })
    try {
      writeFileSync(join(project, 'package.json'), '{}')
      mkdirSync(join(project, 'screens', 'a'), { recursive: true })
      writeFileSync(screen, 'one')

      // A dev server that runs: this process.
      mkdirSync(join(project, '.canvas'))
      writeFileSync(join(project, '.canvas', 'dev.json'), devRecordText({ port: 5199, pid: process.pid, url: 'http://localhost:5199/' }))
      const live = run('--yes')
      expect(live.status).toBe(1)
      expect(live.stderr).toContain('http://localhost:5199/')
      expect(existsSync(screen)).toBe(true)
      rmSync(join(project, '.canvas'), { recursive: true })

      const dry = run()
      expect(dry.status).toBe(0)
      expect(dry.stdout).toContain('run the command again with --yes')
      expect(dry.stdout).toContain('would move screens/')
      expect(existsSync(screen)).toBe(true)
      expect(existsSync(join(project, 'archive'))).toBe(false)

      const done = run('--yes')
      expect(done.status).toBe(0)
      expect(done.stdout).toContain('Next:')
      expect(existsSync(screen)).toBe(false)
      const [stamp] = readdirSync(join(project, 'archive'))
      const archive = join(project, 'archive', stamp)
      expect(readFileSync(join(archive, 'screens', 'a', 'one.tsx'), 'utf8')).toBe('one')
      const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      expect(readFileSync(join(archive, 'README.md'), 'utf8')).toContain(version)

      for (const args of [[], ['--yes']]) {
        const refused = run(...args)
        expect(refused.status).toBe(1)
        expect(refused.stderr).toContain('nothing to move')
      }
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  }, 60_000)
})

describe('serverOptions', () => {
  test('a port is strict; no port leaves the default of Vite', () => {
    expect(serverOptions({ port: 5181 })).toEqual({ port: 5181, strictPort: true })
    expect(serverOptions({ port: null })).toEqual({})
  })
})
