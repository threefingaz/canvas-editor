import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, test } from 'vitest'
import { connectSentence, tokensSentence } from '../src/library-setup.ts'
import { formatTokens, type Token } from '../src/tokens/format.ts'
import { writeDevRecord } from './dev-record.ts'
import { diskOf, type Disk } from './disk.ts'
import { canLock, plainDisk } from './disk-fixtures.ts'
import { applyInit, initPlan } from './init.ts'
import { openspecPackage } from './openspec.ts'
import { slashes, toolRoot } from './project.ts'
import { contextState, handoffState, nextStep, openspecState, readStatus, sourcesState, statusText, storiesState, type Status } from './status.ts'

const folders: string[] = []

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

// An app with the plugin and a library. The config names the plugin by the path
// of its module: the folder has no installed tool.
function initApp(options = "library: '@acme/ui'"): string {
  const app = slashes(mkdtempSync(join(tmpdir(), 'canvas-status-')))
  folders.push(app)
  write(join(app, 'package.json'), JSON.stringify({ name: 'app', dependencies: { '@acme/ui': '1', react: '19' } }))
  write(join(app, 'node_modules/@acme/ui/package.json'), JSON.stringify({ name: '@acme/ui', peerDependencies: { react: '*' } }))
  writeConfig(app, options)
  applyInit(initPlan({ disk: diskOf(), tool: toolRoot, project: app, library: null, app: { kind: 'no-plugin' } }))
  return app
}

function writeConfig(app: string, options: string): void {
  write(join(app, 'vite.config.js'), `import canvas from '${pathToFileURL(join(toolRoot, 'vite-plugin.js')).href}'\nexport default { plugins: [canvas({ ${options} })] }\n`)
}

const screen = (title: string) => `import { Button } from '@acme/ui'

export const meta = { title: '${title}', width: 1440 }

export default function Screen() {
  return <div><Button>Go</Button></div>
}
`

const token: Token = { id: 'c.primary', group: 'color', name: 'primary', value: '#000000', code: 'primary' }

// A disk with a folder that cannot be read.
function lockedDisk(disk: Disk, folder: string): Disk {
  return {
    ...disk,
    entries(path) {
      if (path === folder) throw new Error(`no permission: ${folder}`)
      return disk.entries(path)
    },
  }
}

describe('storiesState', () => {
  test('no story file', () => {
    expect(storiesState(plainDisk({}), '/p', ['a'])).toEqual({ kind: 'ok', drawn: [], undrawn: [], missing: ['a'] })
  })

  test('the flows with a story file, with a nested flow and the root flow', () => {
    const disk = plainDisk({ '/p/stories/a.md': '', '/p/stories/a/b.md': '', '/p/stories/_root.md': '', '/p/stories/old.md': '', '/p/stories/map.png': '', '/p/stories/.draft.md': '' })
    expect(storiesState(disk, '/p', ['', 'a', 'a', 'a/b', 'c'])).toEqual({ kind: 'ok', drawn: ['_root', 'a', 'a/b'], undrawn: ['old'], missing: ['c'] })
  })

  test('an error of a read, and a file in place of the folder', () => {
    const disk = plainDisk({ '/p/stories/a/b.md': '' })
    expect(storiesState(lockedDisk(disk, '/p/stories/a'), '/p', [])).toEqual({ kind: 'error', message: 'no permission: /p/stories/a' })
    expect(storiesState(plainDisk({ '/p/stories': 'text' }), '/p', [])).toEqual({ kind: 'error', message: '/p/stories is not a folder' })
  })
})

describe('sourcesState', () => {
  test('no folder, one file, many files also in a sub folder, and no file that only keeps the folder', () => {
    expect(sourcesState(plainDisk({}), '/h')).toEqual({ kind: 'ok', files: 0 })
    expect(sourcesState(plainDisk({ '/h/sources/.gitkeep': '', '/h/sources/.DS_Store': '' }), '/h')).toEqual({ kind: 'ok', files: 0 })
    expect(sourcesState(plainDisk({ '/h/sources/talk.md': '' }), '/h')).toEqual({ kind: 'ok', files: 1 })
    const disk = plainDisk({ '/h/sources/talk.pdf': '', '/h/sources/talk.md': '', '/h/sources/2026/review.md': '', '/h/src/sources/a.md': '' })
    expect(sourcesState(disk, '/h')).toEqual({ kind: 'ok', files: 3 })
  })

  test('a file in place of the folder, and an error of a read', () => {
    expect(sourcesState(plainDisk({ '/h/sources': 'text' }), '/h')).toEqual({ kind: 'error', message: '/h/sources is not a folder' })
    expect(sourcesState(lockedDisk(plainDisk({}), '/h/sources'), '/h')).toEqual({ kind: 'error', message: 'no permission: /h/sources' })
  })
})

describe('contextState', () => {
  test('no file, a file, an empty file, and a folder in its place', () => {
    expect(contextState(plainDisk({ '/h/guide/context.md': '' }), '/h')).toEqual({ kind: 'ok', exists: false })
    expect(contextState(plainDisk({ '/h/context.md': '# Context' }), '/h')).toEqual({ kind: 'ok', exists: true })
    expect(contextState(plainDisk({ '/h/context.md': '' }), '/h')).toEqual({ kind: 'ok', exists: true })
    expect(contextState(plainDisk({ '/h/context.md/a.md': '' }), '/h')).toEqual({ kind: 'error', message: '/h/context.md is a folder' })
  })
  test('a context.md that its folder lists and that gives no text cannot be read', () => {
    const disk = plainDisk({ '/h/a.md': '' })
    const listed = { ...disk, entries: (path: string) => (path === '/h' ? ['a.md', 'context.md'] : disk.entries(path)) }
    expect(contextState(listed, '/h')).toEqual({ kind: 'error', message: '/h/context.md cannot be read' })
    const throwing = { ...disk, read: () => { throw new Error('no permission: /h/context.md') } }
    expect(contextState(throwing, '/h')).toEqual({ kind: 'error', message: 'no permission: /h/context.md' })
  })
})

describe('handoffState', () => {
  test('no folder, one document, and the newest of many', () => {
    expect(handoffState(plainDisk({}), '/h')).toEqual({ kind: 'ok', newest: null })
    expect(handoffState(plainDisk({ '/h/handoff/20261211.md': '' }), '/h')).toEqual({ kind: 'ok', newest: '20261211.md' })
    const names = ['20261210.md', '20261211.md', '20261211-2.md', '20261211-10.md', '20261209-11.md']
    const disk = plainDisk(Object.fromEntries(names.map((name) => [`/h/handoff/${name}`, ''])))
    expect(handoffState(disk, '/h')).toEqual({ kind: 'ok', newest: '20261211-10.md' })
  })

  test('a different file in the folder is no handoff', () => {
    expect(handoffState(plainDisk({ '/h/handoff/notes.md': '', '/h/handoff/20261211.pdf': '' }), '/h')).toEqual({ kind: 'ok', newest: null })
  })

  test('no number 1 or 0, no day that no calendar has, and no folder of that name', () => {
    const names = ['20261211-1.md', '20261211-0.md', '20261211-02.md', '99999999.md', '20261301.md', '20260230.md', '20261212.md/a.md']
    const disk = plainDisk({ '/h/handoff/20261210.md': '', ...Object.fromEntries(names.map((name) => [`/h/handoff/${name}`, ''])) })
    expect(handoffState(disk, '/h')).toEqual({ kind: 'ok', newest: '20261210.md' })
    expect(handoffState(plainDisk({ '/h/handoff/20240229.md': '' }), '/h')).toEqual({ kind: 'ok', newest: '20240229.md' })
  })

  test('a file in place of the folder, and an error of a read', () => {
    expect(handoffState(plainDisk({ '/h/handoff': 'text' }), '/h')).toEqual({ kind: 'error', message: '/h/handoff is not a folder' })
    expect(handoffState(lockedDisk(plainDisk({}), '/h/handoff'), '/h')).toEqual({ kind: 'error', message: 'no permission: /h/handoff' })
  })
})

describe('openspecState', () => {
  const installed = { '/t/node_modules/@fission-ai/openspec/package.json': JSON.stringify({ version: '2.3.0', bin: { openspec: 'bin/openspec.js' } }) }
  const setUp = { ...installed, '/h/openspec/config.yaml': '', '/h/.agents/skills/openspec/SKILL.md': '' }

  test('not installed, installed and not set up, an openspec/ of its own, set up', () => {
    expect(openspecState(plainDisk({}), '/t', '/h')).toEqual({ kind: 'missing', install: 'npm install in the folder of the tool, /t' })
    expect(openspecState(plainDisk(installed), '/t', '/h')).toEqual({ kind: 'installed', version: '2.3.0' })
    expect(openspecState(plainDisk({ ...installed, '/h/openspec/AGENTS.md': 'older' }), '/t', '/h')).toEqual({ kind: 'own', version: '2.3.0' })
    expect(openspecState(plainDisk(setUp), '/t', '/h')).toEqual({ kind: 'ready', version: '2.3.0', changes: 0 })
  })

  test('the open changes: no archive, no hidden folder, no file', () => {
    const disk = plainDisk({
      ...setUp,
      '/h/openspec/changes/add-invites/proposal.md': '',
      '/h/openspec/changes/fix-address/.openspec.yaml': '',
      '/h/openspec/changes/archive/2026-12-01-old/proposal.md': '',
      '/h/openspec/changes/.tmp/proposal.md': '',
      '/h/openspec/changes/README.md': '',
    })
    expect(openspecState(disk, '/t', '/h')).toMatchObject({ changes: 2 })
  })

  test('an error of a read', () => {
    expect(openspecState(lockedDisk(plainDisk(setUp), '/h/openspec/changes'), '/t', '/h')).toEqual({ kind: 'error', message: 'no permission: /h/openspec/changes' })
  })
})

describe('readStatus', () => {
  test('an app after init, from the level connected to the end of the setup', async () => {
    const app = initApp()
    write(join(app, 'src/screens/start/welcome.tsx'), screen('Welcome'))
    const status = await readStatus(app, toolRoot)
    expect(status).toMatchObject({
      project: app,
      plugin: 'ok',
      library: ['@acme/ui'],
      level: 'connected',
      tokenEntry: null,
      tokens: { kind: 'missing' },
      skills: [],
      libraryGuide: null,
      dev: null,
      screens: { count: 1, flows: 1 },
      check: { findings: 1, kinds: { 'not-library': 1 } },
      guide: { changes: 0, error: null },
    })
    expect(status.guide?.version).toBe(status.tool)
    const text = statusText(status)
    expect(text).toContain('Plugin: canvas() is in the Vite config')
    expect(text).toContain('Library: @acme/ui (level connected)')
    expect(text).toContain('Tokens: no .canvas/tokens.json (the plugin has no option `tokens`)')
    expect(text).toContain('Screens: 1 screen in 1 flow')
    expect(text).toContain('Check: 1 finding (not-library 1)')
    expect(text).toContain('Guide: canvas/AGENTS.md, written by canvas-editor')
    expect(text).toContain(tokensSentence)
    expect(text).toContain('Stories: no story file')
    expect(text).toContain('Input material: no file in sources/')
    expect(text).toContain('Context: no context.md')
    expect(text).toContain('Handoff: no document in handoff/')
    const hasOpenspec = openspecPackage(diskOf(), toolRoot) !== null
    expect(text).toMatch(hasOpenspec ? /OpenSpec: .* is installed and not set up: canvas init/ : /OpenSpec: not installed/)
    expect(text).toContain('Dev server: no record of a running one (.canvas/dev.json)')

    // The layers: the names only are read.
    write(join(app, 'stories/start.md'), '# Stories: start\n')
    write(join(app, 'stories/old.md'), '# Stories: old\n')
    write(join(app, 'openspec/config.yaml'), 'schema: spec-driven\n')
    write(join(app, '.agents/skills/openspec/SKILL.md'), '# OpenSpec\n')
    write(join(app, 'openspec/changes/add-invites/proposal.md'), '# Why\n')
    write(join(app, 'sources/2026-12-11-talk.md'), 'A talk\n')
    write(join(app, 'context.md'), '# Context\n')
    write(join(app, 'handoff/20261211.md'), '# Handoff\n')
    expect(await readStatus(app, toolRoot)).toMatchObject({
      stories: { kind: 'ok', drawn: ['start'], undrawn: ['old'], missing: [] },
      openspec: hasOpenspec ? { kind: 'ready', changes: 1 } : { kind: 'missing' },
      sources: { kind: 'ok', files: 1 },
      context: { kind: 'ok', exists: true },
      handoff: { kind: 'ok', newest: '20261211.md' },
    })

    // An error of a read is a line of the status, not a failure.
    rmSync(join(app, 'stories'), { recursive: true })
    write(join(app, 'stories'), 'a file')
    expect(statusText(await readStatus(app, toolRoot))).toContain('Stories: cannot be read: ')

    // The guidance of the library, an older guide, and a dev server of this process.
    write(join(app, '.canvas/tokens.json'), formatTokens([token]))
    write(join(app, 'canvas/library/skills/canvas-library-acme/SKILL.md'), '---\nname: canvas-library-acme\ndescription: x\n---\n')
    write(join(app, 'canvas/library/AGENTS.md'), '# The library\n')
    write(join(app, 'canvas/guide/requests.md'), 'older\n')
    writeDevRecord(app, { port: 5199, pid: process.pid, url: 'http://localhost:5199/' })
    const ready = await readStatus(app, toolRoot)
    expect(ready).toMatchObject({
      tokens: { kind: 'ok', count: 1 },
      skills: ['canvas/library/skills/canvas-library-acme/SKILL.md'],
      libraryGuide: 'canvas/library/AGENTS.md',
      dev: { url: 'http://localhost:5199/' },
      guide: { changes: 1 },
    })
    const readyText = statusText(ready)
    expect(readyText).toContain('Library guide: canvas/library/AGENTS.md')
    expect(readyText).toContain('Dev server: http://localhost:5199/ (running)')
    expect(readyText).toContain('Tokens: 1 (color 1, spacing 0')
    expect(readyText).toContain('canvas sync writes 1 file')
  })

  test('the token entry of the options makes the level ready', async () => {
    expect(await readStatus(initApp("library: '@acme/ui', tokens: 'src/tokens.ts'"), toolRoot)).toMatchObject({ level: 'ready', tokenEntry: 'src/tokens.ts' })
  })

  test.runIf(canLock)('a folder of stories that cannot be read is an error, not an empty one', async () => {
    const app = initApp()
    const locked = join(app, 'stories')
    mkdirSync(locked)
    chmodSync(locked, 0o000)
    try {
      expect((await readStatus(app, toolRoot)).stories).toMatchObject({ kind: 'error', message: expect.stringContaining('EACCES') })
    } finally {
      chmodSync(locked, 0o755)
    }
  })

  test('a config with no plugin, one that is not valid, a token file that is not valid, and a guide that cannot be planned', async () => {
    const app = initApp()
    write(join(app, '.canvas/tokens.json'), '{')
    write(join(app, 'vite.config.js'), 'export default {}\n')
    const status = await readStatus(app, toolRoot)
    expect(status).toMatchObject({ plugin: 'no-plugin', level: 'none', tokens: { kind: 'error' }, screens: { count: 1 } })
    expect(statusText(status)).toContain('Tokens: .canvas/tokens.json is not valid: ')
    const other = await readStatus(initApp("widths: 'wide'"), toolRoot)
    expect(other.plugin).toEqual({ error: expect.stringContaining('`widths`') })
    expect(statusText(other)).toContain('Plugin: the Vite config of the app cannot be read: ')
    // A copy of the tool with no guide: the plan of sync throws, and the status says so.
    expect(statusText({ ...status, guide: { version: '1', changes: 0, error: 'The AGENTS.md of the tool is missing.' } })).toContain(
      'canvas sync cannot run: The AGENTS.md of the tool is missing.',
    )
  })
})

describe('statusText and nextStep', () => {
  const base: Status = {
    project: '/p',
    plugin: 'ok',
    library: [],
    level: 'none',
    tokenEntry: null,
    tokens: { kind: 'missing' },
    skills: [],
    libraryGuide: null,
    sources: { kind: 'ok', files: 0 },
    context: { kind: 'ok', exists: false },
    screens: { count: 0, flows: 0 },
    stories: { kind: 'ok', drawn: [], undrawn: [], missing: [] },
    openspec: { kind: 'missing', install: 'npm install x' },
    handoff: { kind: 'ok', newest: null },
    check: { findings: 0, kinds: {} },
    agent: { setting: 'clipboard', way: { kind: 'clipboard' } },
    dev: null,
    tool: '1.0.0',
    guide: { version: '1.0.0', changes: 0, error: null },
  }

  test('no library: the next step is to connect one', () => {
    const text = statusText(base)
    expect(text).toContain('Library: none is connected')
    expect(text).not.toContain('Library skill')
    expect(text).toContain('Screens: 0 screens in 0 flows')
    expect(text).toContain('Check: no finding')
    expect(text).toContain("Agent: the clipboard: Copy for the agent copies the sentence (agent 'clipboard')")
    expect(text).toContain('Guide: canvas/AGENTS.md, written by canvas-editor 1.0.0; up to date')
    expect(text).toContain(connectSentence)
  })

  test('the stories', () => {
    const line = (stories: Status['stories']) => statusText({ ...base, stories }).split('\n').find((text) => text.startsWith('Stories: '))
    // No stories: the layer is optional, thus the status asks for no file.
    expect(line({ kind: 'ok', drawn: [], undrawn: [], missing: ['a'] })).toBe('Stories: no story file (the stories are optional)')
    expect(line({ kind: 'ok', drawn: ['_root', 'a/b'], undrawn: [], missing: [] })).toBe('Stories: _root, a/b')
    expect(line({ kind: 'ok', drawn: ['a'], undrawn: ['old'], missing: ['c', 'd'] })).toBe(
      'Stories: a; with a story file and no screens: old (not drawn yet, or the flow has a new name); with screens and no story file: c, d',
    )
    expect(line({ kind: 'ok', drawn: [], undrawn: ['old'], missing: [] })).toBe('Stories: with a story file and no screens: old (not drawn yet, or the flow has a new name)')
    expect(line({ kind: 'error', message: 'no permission' })).toBe('Stories: cannot be read: no permission')
  })

  test('the input material, the context and the handoff', () => {
    const line = (name: string, part: Partial<Status>) => statusText({ ...base, ...part }).split('\n').find((text) => text.startsWith(`${name}: `))
    expect(line('Input material', {})).toBe('Input material: no file in sources/ (the input material is optional)')
    expect(line('Input material', { sources: { kind: 'ok', files: 1 } })).toBe('Input material: 1 file in sources/')
    expect(line('Input material', { sources: { kind: 'ok', files: 3 } })).toBe('Input material: 3 files in sources/')
    expect(line('Input material', { sources: { kind: 'error', message: 'bad' } })).toBe('Input material: cannot be read: bad')
    expect(line('Context', {})).toBe('Context: no context.md (the context is optional)')
    expect(line('Context', { context: { kind: 'ok', exists: true } })).toBe('Context: context.md')
    expect(line('Context', { context: { kind: 'error', message: 'bad' } })).toBe('Context: cannot be read: bad')
    expect(line('Handoff', {})).toBe('Handoff: no document in handoff/ (the handoff is optional)')
    expect(line('Handoff', { handoff: { kind: 'ok', newest: '20261211.md' } })).toBe('Handoff: handoff/20261211.md')
    expect(line('Handoff', { handoff: { kind: 'error', message: 'bad' } })).toBe('Handoff: cannot be read: bad')
  })

  test('OpenSpec', () => {
    const line = (openspec: Status['openspec']) => statusText({ ...base, openspec }).split('\n').find((text) => text.startsWith('OpenSpec: '))
    expect(line({ kind: 'missing', install: 'npm install x' })).toBe('OpenSpec: not installed (optional); to add it: npm install x, then canvas init')
    expect(line({ kind: 'installed', version: '2.3.0' })).toBe('OpenSpec: 2.3.0 is installed and not set up: canvas init')
    expect(line({ kind: 'own', version: '2.3.0' })).toBe('OpenSpec: 2.3.0 is installed; openspec/ is there already, and canvas init does not set it up: canvas openspec init in a terminal')
    expect(line({ kind: 'ready', version: '2.3.0', changes: 1 })).toBe('OpenSpec: 2.3.0, 1 open change')
    expect(line({ kind: 'ready', version: null, changes: 0 })).toBe('OpenSpec: unknown version, 0 open changes')
    expect(line({ kind: 'error', message: 'no permission' })).toBe('OpenSpec: cannot be read: no permission')
  })

  test('the order of the next steps', () => {
    const library = { library: ['a'], level: 'ready' as const, tokenEntry: 'src/tokens.ts' }
    const tokens = { kind: 'ok' as const, groups: { color: 1 }, count: 1 }
    expect(nextStep({ ...base, plugin: { error: 'bad' }, guide: null })).toContain('Fix the Vite config')
    expect(nextStep({ ...base, plugin: 'no-plugin', guide: null })).toContain('Add the plugin')
    expect(nextStep({ ...base, guide: null })).toContain('canvas init')
    expect(nextStep(base)).toContain(connectSentence)
    expect(nextStep({ ...base, ...library, level: 'connected', tokenEntry: null })).toContain(tokensSentence)
    expect(nextStep({ ...base, ...library, level: 'connected', tokens: { kind: 'ok', groups: {}, count: 0 } })).toContain(tokensSentence)
    expect(nextStep({ ...base, ...library })).toContain('canvas tokens')
    expect(nextStep({ ...base, ...library, tokens: { kind: 'error', message: 'bad' } })).toContain('canvas tokens')
    // The level ready is not the end: the library skill, then its AGENTS.md.
    expect(nextStep({ ...base, ...library, tokens })).toContain('Write the library skill canvas/library/skills/canvas-library-<name>/SKILL.md')
    expect(nextStep({ ...base, ...library, tokens, skills: ['s'] })).toContain('Write canvas/library/AGENTS.md')
    const done = { ...base, ...library, tokens, skills: ['s'], libraryGuide: 'canvas/library/AGENTS.md' }
    expect(nextStep(done)).toBeNull()
    expect(statusText(done)).toContain('Next: the setup is done.')
    // The input material, the context and the handoff are no step of the setup.
    const layers: Partial<Status> = { sources: { kind: 'ok', files: 3 }, context: { kind: 'ok', exists: true }, handoff: { kind: 'ok', newest: '20261211.md' } }
    expect(nextStep({ ...done, ...layers })).toBeNull()
    expect(nextStep({ ...base, ...layers })).toBe(nextStep(base))
  })

  test('the dev server: its address when it runs', () => {
    expect(statusText(base)).toContain('Dev server: no record of a running one (.canvas/dev.json)')
    expect(statusText({ ...base, dev: { url: 'http://localhost:5173/' } })).toContain('Dev server: http://localhost:5173/ (running)')
  })

  test('the agent command, and no copy of the guide', () => {
    const line = { command: 'code', args: ['chat'] }
    const text = statusText({ ...base, agent: { setting: line, way: { kind: 'command', line, preset: null } }, guide: null })
    expect(text).toContain('Agent: the command code chat (agent { command, args })')
    expect(text).toContain('Guide: no copy: run canvas init')
  })

  test('agent auto names the way and says where it is decided', () => {
    const way = { kind: 'command' as const, line: { command: 'code', args: ['chat'] }, preset: 'vscode' as const }
    expect(statusText({ ...base, agent: { setting: 'auto', way } })).toContain(
      "Agent: the preset vscode, code chat (agent 'auto', in this terminal; the dev server decides it in its own)",
    )
  })
})
