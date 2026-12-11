import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { devNull, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import { devRecordText } from './dev-record.ts'
import { diskOf, filesBelow } from './disk.ts'
import { plainDisk } from './disk-fixtures.ts'
import { foldsCase, slashes } from './project.ts'
import { applyRestart, restartPlan, restartReport, stampOf, type RestartInput, type RestartPlan } from './restart.ts'

const stamp = '20261211-1405'
const host = '/host'
const project = '/host/canvas'
const archive = `${project}/archive/${stamp}`

const temporary: string[] = []

const hasGit = spawnSync('git', ['--version']).status === 0

afterEach(() => {
  for (const folder of temporary.splice(0)) rmSync(folder, { recursive: true, force: true })
})

// What a restart moves in a full project, and what it leaves, by the path
// from the project (`../` for the host root).
const content = {
  'screens/a/one.tsx': 'one',
  'screens/a/flow.json': '{}',
  'components/Meter.tsx': 'meter',
  'stories/a.md': 'stories',
  '.canvas/requests/a/one.json': 'request',
  '.canvas/issues/a/one.json': 'issues',
  '.canvas/trash/x/manifest.json': 'trash',
  '../openspec/specs/team/spec.md': 'spec',
  '../openspec/changes/add-team/proposal.md': 'proposal',
}
const hostLayers = { '../sources/talk.md': 'talk', '../context.md': 'context', '../handoff/20261210.md': 'handoff' }
const kept = {
  'packs/acme/pack.json': '{}',
  'tokens.json': '[]',
  'canvas.config.ts': 'config',
  'tsconfig.json': '{}',
  'AGENTS.md': 'guide',
  'guide/requests.md': 'guide',
  'dist/index.html': 'site',
  '.canvas/openspec/config.json': '{}',
  '../openspec/config.yaml': 'rules',
  '../.claude/skills/canvas-screen/SKILL.md': 'stub',
  '../.agents/skills/openspec-propose/SKILL.md': 'skill',
  '../src/app.tsx': 'host',
}

function below(root: string, files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(files).map(([path, text]) => [slashes(join(root, path)), text]))
}

function planOf(files: Record<string, string>, options: Partial<RestartInput> = {}): RestartPlan {
  return restartPlan({ disk: plainDisk(files), project, host, stamp, version: '0.2.13', alive: () => false, ...options })
}

const fullMoves = [
  { from: `${project}/screens`, to: `${archive}/screens` },
  { from: `${project}/components`, to: `${archive}/components` },
  { from: `${project}/stories`, to: `${archive}/stories` },
  { from: `${project}/.canvas/requests`, to: `${archive}/requests` },
  { from: `${project}/.canvas/issues`, to: `${archive}/issues` },
  { from: `${project}/.canvas/trash`, to: `${archive}/trash` },
  { from: `${host}/openspec/specs`, to: `${archive}/openspec/specs` },
  { from: `${host}/openspec/changes`, to: `${archive}/openspec/changes` },
]

describe('stampOf', () => {
  test('the local date and time, with two digits for each part', () => {
    expect(stampOf(new Date(2026, 11, 11, 14, 5))).toBe('20261211-1405')
    expect(stampOf(new Date(2027, 0, 2, 3, 4))).toBe('20270102-0304')
  })
})

describe('restartPlan', () => {
  test('a full project in a host: each move, the README and the empty folders', () => {
    const plan = planOf(below(project, { ...content, ...kept }))
    expect(plan.refusals).toEqual([])
    expect(plan.moves).toEqual(fullMoves)
    expect(plan.folders).toEqual([`${project}/screens`, `${host}/openspec/specs`, `${host}/openspec/changes/archive`])
    expect(plan.writes.map((write) => write.path)).toEqual([`${archive}/README.md`])
    const readme = plan.writes[0].text
    expect(readme).toContain('2026-12-11 14:05')
    expect(readme).toContain('0.2.13')
    expect(readme).toContain('`canvas/screens/`')
    expect(readme).toContain('`openspec/specs/`')
    expect(readme).toContain('reference')
  })

  test('what stays is in no move and no write', () => {
    const plan = planOf(below(project, { ...content, ...kept }))
    const touched = [...plan.moves.flatMap((move) => [move.from, move.to]), ...plan.writes.map((write) => write.path)]
    for (const path of Object.keys(below(project, kept))) {
      expect(touched.filter((other) => path === other || path.startsWith(`${other}/`))).toEqual([])
    }
  })

  test('standalone: openspec/ is in the same root, and the kept file of the screens folder is written again', () => {
    const files = below('/tool', { 'screens/.gitkeep': '', 'screens/a/one.tsx': 'one', 'openspec/specs/team/spec.md': 'spec', 'openspec/config.yaml': 'rules' })
    const plan = planOf(files, { project: '/tool', host: '/tool' })
    expect(plan.moves).toEqual([
      { from: '/tool/screens', to: `/tool/archive/${stamp}/screens` },
      { from: '/tool/openspec/specs', to: `/tool/archive/${stamp}/openspec/specs` },
    ])
    expect(plan.writes.map((write) => write.path)).toEqual([`/tool/archive/${stamp}/README.md`, '/tool/screens/.gitkeep'])
    expect(plan.folders).toContain('/tool/openspec/changes/archive')
  })

  test('only screens: no folder of OpenSpec is made', () => {
    const plan = planOf(below(project, { 'screens/a/one.tsx': 'one' }))
    expect(plan.refusals).toEqual([])
    expect(plan.moves).toEqual([fullMoves[0]])
    expect(plan.folders).toEqual([`${project}/screens`])
  })

  test('no content is a refusal, also with only the files that keep an empty folder', () => {
    for (const files of [{}, kept, { ...kept, 'screens/.gitkeep': '', 'stories/.DS_Store': '', '../openspec/changes/archive/.gitkeep': '' }]) {
      const plan = planOf(below(project, files))
      expect(plan.moves).toEqual([])
      expect(plan.refusals).toEqual([expect.stringContaining('nothing to move')])
    }
  })

  test('an archive folder of that stamp is a refusal', () => {
    const plan = planOf(below(project, { ...content, [`archive/${stamp}/README.md`]: 'old' }))
    expect(plan.refusals).toEqual([expect.stringContaining(`canvas/archive/${stamp}`)])
    expect(planOf(below(project, { ...content, [`archive/${stamp}`]: 'a file' })).refusals).toEqual([expect.stringContaining(`canvas/archive/${stamp}`)])
    // An older restart is no refusal.
    expect(planOf(below(project, { ...content, 'archive/20260101-0000/README.md': 'old' })).refusals).toEqual([])
  })

  test('nothing to move is the only refusal, also with an archive folder of that stamp and a dev server', () => {
    const files = { ...kept, [`archive/${stamp}/README.md`]: 'old', '.canvas/dev.json': devRecordText({ port: 5173, pid: 42, url: 'http://localhost:5173/' }) }
    expect(planOf(below(project, files), { alive: () => true }).refusals).toEqual([expect.stringContaining('nothing to move')])
  })

  test('the file that keeps the archive of OpenSpec is written again, when the changes move', () => {
    const keep = '../openspec/changes/archive/.gitkeep'
    const path = `${host}/openspec/changes/archive/.gitkeep`
    const written = (files: Record<string, string>) => planOf(below(project, files)).writes.map((write) => write.path)
    expect(written({ ...content, [keep]: '' })).toContain(path)
    expect(written(content)).not.toContain(path)
    // The changes stay, and the file with them.
    expect(written({ 'screens/a/one.tsx': 'one', [keep]: '' })).not.toContain(path)
  })

  test('a dev server that runs is a refusal; a record of a dead process is not', () => {
    const files = below(project, { ...content, '.canvas/dev.json': devRecordText({ port: 5173, pid: 42, url: 'http://localhost:5173/' }) })
    expect(planOf(files, { alive: (pid) => pid === 42 }).refusals).toEqual([expect.stringMatching(/http:\/\/localhost:5173\/.*delete canvas\/\.canvas\/dev\.json/)])
    expect(planOf(files).refusals).toEqual([])
  })

  test('the notes: the open requests, and the specifications of the host', () => {
    const notes = planOf(below(project, content)).notes.join('\n')
    expect(notes).toContain('1 screen')
    expect(notes).toContain('openspec/')
    expect(planOf(below(project, { '../openspec/changes/a/proposal.md': 'x' })).notes).toEqual([expect.stringContaining('openspec/')])
    expect(planOf(below(project, { 'screens/a/one.tsx': 'one' })).notes).toEqual([])
  })
})

describe('restartPlan: the input material, the context and the handoff', () => {
  const layerMoves = [
    { from: `${host}/sources`, to: `${archive}/sources` },
    { from: `${host}/handoff`, to: `${archive}/handoff` },
    { from: `${host}/context.md`, to: `${archive}/context.md`, file: true },
  ]

  test('in a host they move from its root, after the other moves', () => {
    const plan = planOf(below(project, { ...content, ...hostLayers }))
    expect(plan.refusals).toEqual([])
    expect(plan.moves).toEqual([...fullMoves, ...layerMoves])
  })

  test('each one alone is something to move', () => {
    for (const [path, text] of Object.entries(hostLayers)) {
      const plan = planOf(below(project, { ...kept, [path]: text }))
      const from = `${host}/${path.replace('../', '').split('/')[0]}`
      expect(plan.refusals).toEqual([])
      expect(plan.moves).toEqual([layerMoves.find((move) => move.from === from)])
    }
  })

  test('an empty context.md moves, and so does one that gives no text but its folder lists', () => {
    expect(planOf(below(project, { '../context.md': '' })).moves).toEqual([layerMoves[2]])
    const disk = plainDisk(below(project, { ...kept }))
    const locked = { ...disk, entries: (path: string) => (path === host ? [...(disk.entries(path) ?? []), 'context.md'] : disk.entries(path)) }
    expect(planOf({}, { disk: locked }).moves).toEqual([layerMoves[2]])
  })

  test('only the handoff documents of a handoff/ with other files move, with a note', () => {
    const files = { '../handoff/20261210.md': 'a', '../handoff/20261211-2.md': 'b', '../handoff/app.ts': 'code', '../handoff/20261399.md': 'no day' }
    const plan = planOf(below(project, files))
    expect(plan.moves).toEqual(['20261210.md', '20261211-2.md'].map((name) => ({ from: `${host}/handoff/${name}`, to: `${archive}/handoff/${name}`, file: true })))
    expect(plan.notes).toEqual([expect.stringContaining('its 2 other files and folders stay')])
    expect(planOf(below(project, { '../handoff/app.ts': 'code' })).refusals).toEqual([expect.stringContaining('nothing to move')])
  })

  test('a sub folder of handoff/ stays, also one with no content', () => {
    const files = { '../handoff/20261210.md': 'a', '../handoff/templates/.gitkeep': '' }
    const single = [{ from: `${host}/handoff/20261210.md`, to: `${archive}/handoff/20261210.md`, file: true }]
    expect(planOf(below(project, files)).moves).toEqual(single)
    const disk = plainDisk(below(project, { '../handoff/20261210.md': 'a' }))
    const empty = { ...disk, entries: (path: string) => (path === `${host}/handoff` ? ['20261210.md', 'sub'] : path === `${host}/handoff/sub` ? [] : disk.entries(path)) }
    expect(planOf({}, { disk: empty }).moves).toEqual(single)
    expect(planOf(below(project, { '../handoff/20261210.md': 'a', '../handoff/.gitkeep': '' })).moves).toEqual([
      { from: `${host}/handoff`, to: `${archive}/handoff` },
    ])
  })

  test('a folder that cannot be read is a refusal, not an empty folder', () => {
    for (const folder of [`${host}/sources`, `${host}/handoff`, `${project}/screens`]) {
      const disk = plainDisk(below(project, content))
      const closed = { ...disk, entries: (path: string) => (path === folder ? null : disk.entries(path)), folder: (path: string) => path === folder || disk.entries(path) !== null }
      expect(planOf({}, { disk: closed }).refusals, folder).toEqual([expect.stringContaining(`cannot read ${folder.replace(`${host}/`, '')}/`)])
    }
  })

  test('the .gitignore of the host: no line about sources/ is a note, and a tracked sources/ stays tracked in the archive', () => {
    const material = { '../sources/talk.md': 'talk' }
    const notes = (gitignore: Record<string, string>) => planOf(below(project, { ...material, ...gitignore })).notes.join('\n')
    expect(notes({})).toContain('names no sources/')
    expect(notes({ '../.gitignore': '/sources/\n' })).not.toContain('names no sources/')
    const tracked = planOf(below(project, { ...material, '../.gitignore': '/sources/\n!/sources/\n' }))
    // A line of the host with no `/` at its start names the folder in the
    // archive too: the archive takes it back.
    expect(tracked.writes.slice(1)).toEqual([{ path: `${archive}/.gitignore`, text: '!/sources/\n!/sources/**\n' }])
    for (const lines of ['sources/\n!/sources/\n', 'sources\n!/sources/\n', '**/sources/**\n!/sources/**\n!/sources/\n']) {
      const plan = planOf(below(project, { ...material, '../.gitignore': lines }))
      expect(plan.notes.join('\n')).toContain('in the archive it stays tracked')
      expect(plan.writes.slice(1)).toEqual([{ path: `${archive}/.gitignore`, text: '!/sources/\n!/sources/**\n' }])
    }
    expect(tracked.notes.join('\n')).toContain('in the archive it stays tracked')
    expect(tracked.notes.join('\n')).not.toContain('names no sources/')
  })

  test('standalone they move from the root of the project', () => {
    const plan = planOf({ '/tool/sources/talk.md': 'talk', '/tool/context.md': 'context', '/tool/handoff/20261210.md': 'handoff' }, { project: '/tool', host: '/tool' })
    expect(plan.moves.map((move) => move.to)).toEqual(['sources', 'handoff', 'context.md'].map((name) => `/tool/archive/${stamp}/${name}`))
  })

  test('the archive has a .gitignore with the line of the material, with no change of the one of the project', () => {
    const own = { '../.gitignore': 'node_modules\n', '.gitignore': '.canvas/\ndist/\n' }
    const plan = planOf(below(project, { ...hostLayers, ...own }))
    expect(plan.writes.slice(1)).toEqual([{ path: `${archive}/.gitignore`, text: '/sources/\n' }])
    const { '../sources/talk.md': _, ...others } = hostLayers
    expect(planOf(below(project, { ...others, ...own })).writes.map((write) => write.path)).toEqual([`${archive}/README.md`])
  })

  test('none of them, or empty ones: the plan has no sign of them', () => {
    const empty = planOf(below(project, { ...content, '../sources/.gitkeep': '', '../handoff/.DS_Store': '' }))
    for (const plan of [planOf(below(project, content)), empty]) {
      expect(plan.moves).toEqual(fullMoves)
      expect(plan.writes.map((write) => write.path)).toEqual([`${archive}/README.md`])
      expect(plan.notes.join('\n')).not.toMatch(/sources|handoff|context/)
    }
  })

  test('a context.md that is a folder does not move', () => {
    expect(planOf(below(project, { ...content, '../context.md/a.md': 'x' })).moves).toEqual(fullMoves)
  })

  test('a folder of that name with the project in it stays', () => {
    for (const folder of ['sources', 'handoff']) {
      const place = `/host/${folder}/app/canvas`
      const plan = planOf({ [`${place}/screens/a/one.tsx`]: 'one', [`/host/${folder}/20261211.md`]: 'x' }, { project: place })
      expect(plan.moves.map((move) => move.from)).toEqual([`${place}/screens`])
    }
  })

  test.runIf(foldsCase)('a folder of that name in a different case with the project in it stays too', () => {
    for (const folder of ['Sources', 'Handoff']) {
      const place = `/host/${folder}/app/canvas`
      const files = { [`${place}/screens/a/one.tsx`]: 'one', [`/host/${folder.toLowerCase()}/20261211.md`]: 'x' }
      expect(planOf(files, { project: place }).moves.map((move) => move.from)).toEqual([`${place}/screens`])
    }
  })

  test('no file that keeps an empty folder is written again', () => {
    const plan = planOf(below(project, { ...hostLayers, '../sources/.gitkeep': '', '../handoff/.gitkeep': '' }))
    expect(plan.writes.map((write) => write.path)).toEqual([`${archive}/README.md`, `${archive}/.gitignore`])
    expect(plan.folders).toEqual([`${project}/screens`])
  })

  test('the README, the report and the notes name them, the file with no slash', () => {
    const plan = planOf(below(project, hostLayers))
    const readme = plan.writes[0].text
    expect(readme).toContain('these folders and files')
    expect(readme).toContain('- `sources/` to `sources/`')
    expect(readme).toContain('- `handoff/` to `handoff/`')
    expect(readme).toContain('- `context.md` to `context.md`\n')
    const report = restartReport(plan, false)
    expect(report).toContain(`would move sources/ to canvas/archive/${stamp}/sources/`)
    expect(report).toContain(`would move context.md to canvas/archive/${stamp}/context.md\n`)
    expect(report).toContain('All of sources/, handoff/, context.md goes into the archive')
    expect(report).toContain('Git does not track sources/')
  })
})

// A full project on the disk, and its plan.
function onDisk(): { root: string; place: string; plan: RestartPlan } {
  const root = slashes(mkdtempSync(join(tmpdir(), 'canvas-restart-')))
  temporary.push(root)
  const place = `${root}/canvas`
  for (const [path, text] of Object.entries(below(place, { ...content, ...hostLayers, ...kept, 'screens/.gitkeep': '' }))) {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  return { root, place, plan: restartPlan({ disk: diskOf(), project: place, host: root, stamp, version: '0.2.13', alive: () => false }) }
}

describe('applyRestart', () => {
  test('moves the content, and leaves the rest', () => {
    const { root, place, plan } = onDisk()
    applyRestart(plan, renameSync)
    const to = `${place}/archive/${stamp}`
    for (const [path, text] of Object.entries({ ...content, ...hostLayers })) {
      const moved = path.replace('../', '').replace('.canvas/', '')
      expect(readFileSync(`${to}/${moved}`, 'utf8')).toBe(text)
    }
    for (const [path, text] of Object.entries(below(place, kept))) expect(readFileSync(path, 'utf8')).toBe(text)
    expect(existsSync(`${to}/README.md`)).toBe(true)
    expect(filesBelow(diskOf(), `${place}/screens`)).toEqual(['.gitkeep'])
    expect(existsSync(`${root}/openspec/specs`)).toBe(true)
    expect(existsSync(`${root}/openspec/changes/archive`)).toBe(true)
    expect(existsSync(`${place}/stories`)).toBe(false)
    // A second restart has nothing to move.
    const again = restartPlan({ disk: diskOf(), project: place, host: root, stamp: '20261211-1406', version: '0.2.13', alive: () => false })
    expect(again.refusals).toEqual([expect.stringContaining('nothing to move')])
  })

  test.skipIf(!hasGit)('Git ignores the input material in the archive, and only it', () => {
    const { root, place, plan } = onDisk()
    // No config of the user: a global list of ignored files changes nothing.
    const env = { ...process.env, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1' }
    execFileSync('git', ['init', '-q'], { cwd: root, env })
    applyRestart(plan, renameSync)
    const ignored = (path: string) => spawnSync('git', ['check-ignore', '-q', path], { cwd: root, env }).status === 0
    const to = `${place}/archive/${stamp}`
    expect(ignored(`${to}/sources/talk.md`)).toBe(true)
    expect(ignored(`${to}/README.md`)).toBe(false)
    expect(ignored(`${to}/context.md`)).toBe(false)
    expect(ignored(`${to}/stories/a.md`)).toBe(false)
  })

  test('a move that fails puts back each move before it', () => {
    const { root, place, plan } = onDisk()
    const before = filesBelow(diskOf(), root)
    let calls = 0
    const rename = (from: string, to: string) => {
      calls += 1
      if (calls === 3) throw new Error('no permission')
      renameSync(from, to)
    }
    expect(() => applyRestart(plan, rename)).toThrow(/no permission.*put back/s)
    expect(filesBelow(diskOf(), root)).toEqual(before)
    expect(existsSync(`${place}/archive`)).toBe(false)
  })

  test('a step that fails after each move puts the context back too', () => {
    const { root, place, plan } = onDisk()
    const broken = { ...plan, writes: [...plan.writes, { path: `${root}/src/app.tsx/x`, text: 'new' }] }
    expect(plan.moves.at(-1)?.from).toBe(`${root}/context.md`)
    expect(() => applyRestart(broken, renameSync)).toThrow('Each step was put back.')
    expect(readFileSync(`${root}/context.md`, 'utf8')).toBe('context')
    expect(existsSync(`${place}/archive`)).toBe(false)
  })

  test('the move of the context that fails puts back the folders before it', () => {
    const { root, plan } = onDisk()
    const before = filesBelow(diskOf(), root)
    const rename = (from: string, to: string) => {
      if (from.endsWith('/context.md')) throw new Error('no permission')
      renameSync(from, to)
    }
    expect(() => applyRestart(plan, rename)).toThrow(/no permission.*put back/s)
    expect(filesBelow(diskOf(), root)).toEqual(before)
  })

  test('a folder that cannot be made after the moves puts each move back', () => {
    const { root, plan } = onDisk()
    const before = filesBelow(diskOf(), root)
    const broken = { ...plan, folders: [...plan.folders, `${root}/src/app.tsx/x`] }
    expect(() => applyRestart(broken, renameSync)).toThrow(/put back/)
    expect(filesBelow(diskOf(), root)).toEqual(before)
  })

  test('a file that cannot be written puts back each file, folder and move', () => {
    const write = (path: string) => ({ path, text: 'new' })
    for (const last of ['src/app.tsx', 'src/app.tsx/x']) {
      const { root, place, plan } = onDisk()
      const before = filesBelow(diskOf(), root)
      const broken = { ...plan, writes: [...plan.writes, write(`${place}/screens/new.md`), write(`${root}/${last}`)] }
      expect(() => applyRestart(broken, renameSync)).toThrow('Each step was put back.')
      expect(filesBelow(diskOf(), root)).toEqual(before)
      expect(existsSync(`${place}/archive`)).toBe(false)
      expect(readFileSync(`${root}/src/app.tsx`, 'utf8')).toBe('host')
    }
  })

  test('a move that cannot be put back is in the message', () => {
    const { plan } = onDisk()
    let calls = 0
    const rename = (from: string, to: string) => {
      calls += 1
      if (calls >= 3) throw new Error('no permission')
      renameSync(from, to)
    }
    expect(() => applyRestart(plan, rename)).toThrow(`could not be put back: ${plan.moves[1].to}`)
  })

  test('a plan with a refusal changes nothing, and an archive that came meanwhile stops it', () => {
    const { root, place, plan } = onDisk()
    expect(() => applyRestart({ ...plan, refusals: ['no'] }, renameSync)).toThrow('no')
    mkdirSync(`${place}/archive/${stamp}`, { recursive: true })
    const before = filesBelow(diskOf(), root)
    expect(() => applyRestart(plan, renameSync)).toThrow('exists')
    expect(filesBelow(diskOf(), root)).toEqual(before)
    expect(existsSync(`${place}/archive/${stamp}`)).toBe(true)
  })
})

describe('restartReport', () => {
  const plan = planOf(below(project, { ...content, ...kept }))

  test('the dry run: each move from the host root, and that nothing changed', () => {
    const text = restartReport(plan, false)
    expect(text).toContain(`would move canvas/screens/ to canvas/archive/${stamp}/screens/`)
    expect(text).toContain(`would move openspec/specs/ to canvas/archive/${stamp}/openspec/specs/`)
    expect(text).toContain('Nothing changed')
    expect(text).toContain('--yes')
  })

  test('the dry run in the folder of the tool names the npm script', () => {
    expect(restartReport(plan, false, true)).toContain('npm run restart -- --yes')
    expect(restartReport(plan, false)).not.toContain('npm run')
  })

  test('the result: each move, and the next step', () => {
    const text = restartReport(plan, true)
    expect(text).toContain(`moved canvas/screens/ to canvas/archive/${stamp}/screens/`)
    expect(text).toContain('Next:')
    expect(text).not.toContain('would move')
    expect(text).not.toContain('--yes')
  })
})
