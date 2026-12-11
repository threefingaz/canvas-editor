import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { tokensSentence } from '../src/frame/library-setup.ts'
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

// A host with a library, set up by `canvas init`.
function initHost(): { host: string; project: string } {
  const host = slashes(mkdtempSync(join(tmpdir(), 'canvas-status-')))
  folders.push(host)
  write(join(host, 'package.json'), JSON.stringify({ name: 'host', dependencies: { '@acme/ui': '1', react: '19' } }))
  write(join(host, 'node_modules/@acme/ui/package.json'), JSON.stringify({ name: '@acme/ui', peerDependencies: { react: '*' } }))
  const project = posix.join(host, 'canvas')
  applyInit(initPlan({ disk: diskOf(), tool: toolRoot, host, project, library: null }))
  return { host, project }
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
    // A folder with the project in it is of the application.
    const app = plainDisk({ '/h/sources/app/canvas/canvas.config.ts': '', '/h/sources/app/main.ts': '' })
    expect(sourcesState(app, '/h', '/h/sources/app/canvas')).toEqual({ kind: 'ok', files: 0 })
    expect(sourcesState(app, '/h', '/h/sources')).toEqual({ kind: 'ok', files: 0 })
    expect(sourcesState(app, '/h', '/h/canvas')).toEqual({ kind: 'ok', files: 2 })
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
    expect(handoffState(plainDisk({ '/h/handoff/20261211.md': '' }), '/h', '/h/handoff')).toEqual({ kind: 'ok', newest: null })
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
  test('standalone the input material, the context and the handoff are in the root of the project', async () => {
    const root = slashes(mkdtempSync(join(tmpdir(), 'canvas-status-')))
    folders.push(root)
    write(join(root, 'sources/2026-12-11-talk.md'), 'A talk\n')
    write(join(root, 'context.md'), '# Context\n')
    write(join(root, 'handoff/20261211.md'), '# Handoff\n')
    expect(await readStatus(root, root)).toMatchObject({
      host: null,
      sources: { kind: 'ok', files: 1 },
      context: { kind: 'ok', exists: true },
      handoff: { kind: 'ok', newest: '20261211.md' },
    })
  })

  test('a host after init: the level connected, the screens and the findings, the guide up to date', async () => {
    const { host, project } = initHost()
    write(join(project, 'screens/start/welcome.tsx'), screen('Welcome'))
    const status = await readStatus(project, toolRoot)
    expect(status).toMatchObject({
      project,
      host,
      library: { name: 'acme', sources: ['@acme/ui'], folder: 'packs/acme' },
      packError: null,
      level: 'connected',
      provider: { path: 'packs/acme/library/provider.tsx', exists: true },
      tokens: { kind: 'ok', count: 0 },
      skill: null,
      packGuide: { path: 'packs/acme/AGENTS.md', exists: false },
      dev: null,
      screens: { count: 1, flows: 1 },
      check: { findings: 1, kinds: { 'not-library': 1 } },
      guide: { changes: 0 },
    })
    expect(status.guide?.version).toBe(status.tool)
    const text = statusText(status)
    expect(text).toContain('Library: @acme/ui, the pack packs/acme (level connected)')
    expect(text).toContain('Tokens: none yet')
    expect(text).toContain('Screens: 1 screen in 1 flow')
    expect(text).toContain('Check: 1 finding (not-library 1)')
    expect(text).toContain('Guide: written by canvas-editor')
    expect(text).toContain(tokensSentence)
    expect(text).toContain('Stories: no story file')
    const hasOpenspec = openspecPackage(diskOf(), toolRoot) !== null
    expect(text).toMatch(hasOpenspec ? /OpenSpec: .* is installed and not set up: canvas init/ : /OpenSpec: not installed/)
    expect(text).toContain('Dev server: no record of a running one (.canvas/dev.json)')

    // Story files and a set up OpenSpec: the names only are read.
    write(join(project, 'stories/start.md'), '# Stories: start\n')
    write(join(project, 'stories/old.md'), '# Stories: old\n')
    write(join(host, 'openspec/config.yaml'), 'schema: spec-driven\n')
    write(join(host, '.agents/skills/openspec/SKILL.md'), '# OpenSpec\n')
    write(join(host, 'openspec/changes/add-invites/proposal.md'), '# Why\n')
    expect(await readStatus(project, toolRoot)).toMatchObject({
      stories: { kind: 'ok', drawn: ['start'], undrawn: ['old'], missing: [] },
      openspec: hasOpenspec ? { kind: 'ready', changes: 1 } : { kind: 'missing' },
    })

    // The input material, the context and the handoff are in the host root.
    expect(text).toContain('Input material: no file in sources/')
    expect(text).toContain('Context: no context.md')
    expect(text).toContain('Handoff: no document in handoff/')
    // The same names in the project folder are not the layers.
    write(join(project, 'sources/2026-12-10-decoy.md'), 'decoy\n')
    write(join(project, 'sources/2026-12-10-decoy-2.md'), 'decoy\n')
    write(join(project, 'handoff/20991231.md'), 'decoy\n')
    write(join(host, 'sources/2026-12-11-talk.md'), 'A talk\n')
    write(join(host, 'context.md'), '# Context\n')
    write(join(host, 'handoff/20261211.md'), '# Handoff\n')
    expect(await readStatus(project, toolRoot)).toMatchObject({
      sources: { kind: 'ok', files: 1 },
      context: { kind: 'ok', exists: true },
      handoff: { kind: 'ok', newest: '20261211.md' },
    })

    // An error of a read is a line of the status, not a failure.
    rmSync(join(project, 'stories'), { recursive: true })
    write(join(project, 'stories'), 'a file')
    expect(statusText(await readStatus(project, toolRoot))).toContain('Stories: cannot be read: ')
    rmSync(join(project, 'stories'))

    // Tokens only: the level is ready, and the setup is not done.
    write(join(project, 'tokens.json'), formatTokens([token]))
    const tokensOnly = statusText(await readStatus(project, toolRoot))
    expect(tokensOnly).toContain('(level ready)')
    expect(tokensOnly).toContain('Library skill: none yet')
    expect(tokensOnly).toContain('Pack guide: none yet (packs/acme/AGENTS.md)')
    expect(tokensOnly).toContain('Next: Write the library skill packs/acme/skills/canvas-library-acme/SKILL.md (level 2, step 5')
    expect(tokensOnly).not.toContain('the setup is done')

    // A library skill and no AGENTS.md of the pack.
    write(join(project, 'packs/acme/skills/canvas-library-acme/SKILL.md'), '---\nname: canvas-library-acme\ndescription: x\n---\n')
    const withSkill = statusText(await readStatus(project, toolRoot))
    expect(withSkill).toContain('Next: Write packs/acme/AGENTS.md (level 2, step 6')
    expect(withSkill).not.toContain('the setup is done')

    // The AGENTS.md of the pack, an older guide, and a dev server of this process.
    write(join(project, 'packs/acme/AGENTS.md'), '# The library\n')
    write(join(project, 'guide/requests.md'), 'older\n')
    writeDevRecord(project, { port: 5199, pid: process.pid, url: 'http://localhost:5199/' })
    const ready = await readStatus(project, toolRoot)
    expect(ready).toMatchObject({
      level: 'ready',
      skill: 'packs/acme/skills/canvas-library-acme/SKILL.md',
      packGuide: { path: 'packs/acme/AGENTS.md', exists: true },
      dev: { url: 'http://localhost:5199/' },
      guide: { changes: 1 },
    })
    const readyText = statusText(ready)
    expect(readyText).toContain('Pack guide: packs/acme/AGENTS.md')
    expect(readyText).toContain('Dev server: http://localhost:5199/ (running)')
    expect(readyText).toContain('Tokens: 1 (color 1, spacing 0')
    expect(readyText).toContain('canvas sync writes 1 file')
    expect(readyText).toContain('Next: the setup is done.')
  })

  test.runIf(canLock)('a folder of stories that cannot be read is an error, not an empty one', async () => {
    const { project } = initHost()
    const locked = join(project, 'stories')
    mkdirSync(locked)
    chmodSync(locked, 0o000)
    try {
      expect((await readStatus(project, toolRoot)).stories).toMatchObject({ kind: 'error', message: expect.stringContaining('EACCES') })
    } finally {
      chmodSync(locked, 0o755)
    }
  })

  test('a pack error, a token file that is not valid, a config that is not valid, and a guide that cannot be planned', async () => {
    const { project } = initHost()
    write(join(project, 'packs/other/pack.json'), JSON.stringify({ name: 'other', sources: ['other'] }))
    write(join(project, 'tokens.json'), '{')
    write(join(project, 'canvas.config.ts'), "export const config = { widths: 'wide' }\n")
    const status = await readStatus(project, toolRoot)
    expect(status).toMatchObject({ level: 'none', tokens: { kind: 'error' } })
    expect(status.packError).toContain('more than one library pack')
    expect(status.settingsError).not.toBeNull()
    const text = statusText(status)
    expect(text).toContain('Library: the pack is not valid: ')
    expect(text).toContain('Tokens: tokens.json is not valid: ')
    expect(text).toContain('Config: canvas.config.ts is not valid: ')
    // A copy of the tool with no guide: the plan of sync throws, and the status says so.
    expect(statusText({ ...status, guide: { version: '1', changes: null, error: 'The AGENTS.md of the tool is missing.' } })).toContain(
      'canvas sync cannot run: The AGENTS.md of the tool is missing.',
    )
  })

  test('the tool itself: standalone, with the guide of the tool', async () => {
    const status = await readStatus(toolRoot, toolRoot)
    expect(status.host).toBeNull()
    expect(status.guide).toBeNull()
    expect(statusText(status)).toContain('(standalone)')
  })
})

describe('statusText and nextStep', () => {
  const base: Status = {
    project: '/p',
    host: null,
    library: null,
    packError: null,
    level: 'none',
    provider: null,
    tokens: { kind: 'missing' },
    skill: null,
    packGuide: null,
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
    guide: null,
    settingsError: null,
  }

  test('no library: the next step is init', () => {
    const text = statusText(base)
    expect(text).toContain('Library: none is connected')
    expect(text).toContain('Tokens: no tokens.json')
    expect(text).toContain('Screens: 0 screens in 0 flows')
    expect(text).toContain('Check: no finding')
    expect(text).toContain("Agent: the clipboard: Copy for the agent copies the sentence (agent 'clipboard')")
    expect(text).toContain('Next: Connect a library: canvas init')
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
    const pack = {
      library: { name: 'a', sources: ['a'], folder: 'packs/a' },
      provider: { path: 'packs/a/library/provider.tsx', exists: true },
      packGuide: { path: 'packs/a/AGENTS.md', exists: false },
    }
    const tokens = { kind: 'ok' as const, groups: { color: 1 }, count: 1 }
    expect(nextStep({ ...base, packError: 'two packs' })).toContain('Fix the pack')
    expect(nextStep({ ...base, ...pack, level: 'ready', provider: { path: 'x', exists: false } })).toContain('Write the provider x')
    expect(nextStep({ ...base, ...pack, level: 'ready' })).toContain('canvas tokens')
    expect(nextStep({ ...base, ...pack, level: 'ready', tokens: { kind: 'error', message: 'bad' } })).toContain('canvas tokens')
    expect(nextStep({ ...base, ...pack, level: 'connected', tokens: { kind: 'ok', groups: {}, count: 0 } })).toContain('level 2')
    // The level ready is not the end: the library skill, then the AGENTS.md of the pack.
    expect(nextStep({ ...base, ...pack, level: 'ready', tokens })).toBe(
      'Write the library skill packs/a/skills/canvas-library-a/SKILL.md (level 2, step 5 of the skill canvas-library-setup). The tokens are set up; the agent has no library skill yet.',
    )
    expect(nextStep({ ...base, ...pack, level: 'ready', tokens, skill: 's' })).toBe(
      'Write packs/a/AGENTS.md (level 2, step 6 of the skill canvas-library-setup): the instructions of the library for the agent, with the link to the library skill.',
    )
    const done = { ...base, ...pack, level: 'ready' as const, tokens, skill: 's', packGuide: { path: 'packs/a/AGENTS.md', exists: true } }
    expect(nextStep(done)).toBeNull()
    // The input material, the context and the handoff are no step of the
    // setup: `done` and `base` have none of them, and to have them changes nothing.
    const layers: Partial<Status> = { sources: { kind: 'ok', files: 3 }, context: { kind: 'ok', exists: true }, handoff: { kind: 'ok', newest: '20261211.md' } }
    expect(nextStep({ ...done, ...layers })).toBeNull()
    expect(nextStep({ ...base, ...layers })).toBe(nextStep(base))
    expect(nextStep(base)).toContain('Connect a library')
    const text = statusText(done)
    expect(text).toContain('Pack guide: packs/a/AGENTS.md')
    expect(text).toContain('Next: the setup is done.')
    expect(statusText({ ...done, skill: null })).not.toContain('the setup is done')
    expect(statusText({ ...done, packGuide: pack.packGuide })).toContain('Pack guide: none yet (packs/a/AGENTS.md)')
  })

  test('the dev server: its address when it runs', () => {
    expect(statusText(base)).toContain('Dev server: no record of a running one (.canvas/dev.json)')
    expect(statusText({ ...base, dev: { url: 'http://localhost:5173/' } })).toContain('Dev server: http://localhost:5173/ (running)')
  })

  test('the agent command, and a guide with no copy or no version line', () => {
    const line = { command: 'code', args: ['chat'] }
    const text = statusText({ ...base, host: '/h', agent: { setting: line, way: { kind: 'command', line, preset: null } }, guide: { version: null, changes: null, error: null } })
    expect(text).toContain('Project: /p, in the host /h')
    expect(text).toContain('Agent: the command code chat (agent { command, args })')
    expect(text).toContain('Guide: the copy has no version line; no copy: run canvas init')
  })

  test('agent auto names the way and says where it is decided', () => {
    const way = { kind: 'command' as const, line: { command: 'code', args: ['chat'] }, preset: 'vscode' as const }
    expect(statusText({ ...base, agent: { setting: 'auto', way } })).toContain(
      "Agent: the preset vscode, code chat (agent 'auto', in this terminal; the dev server decides it in its own)",
    )
  })
})
