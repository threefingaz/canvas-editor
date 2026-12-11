import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { formatTokens } from '../src/tokens/format.ts'
import { blockStart } from './adapters.ts'
import { diskOf, filesBelow, findInstalled, type Disk } from './disk.ts'
import { canLock, plainDisk } from './disk-fixtures.ts'
import {
  applyInit,
  commandLinePrefix,
  developerLinePrefix,
  guideVersion,
  initCommand,
  initPlan,
  initProject,
  inputOf,
  layerLines,
  libraryCandidates,
  packNameOf,
  parseLibrary,
  planReport,
  projectGuide,
  runOf,
  stylesheetOf,
  syncCommand,
  syncPlan,
  agentsPlan,
  toolFolderRow,
  toolVersionOf,
  withSourcesIgnored,
  workspaceOf,
  type InitInput,
} from './init.ts'
import { missingText, openspecName, type OpenspecRunner } from './openspec.ts'
import { foldsCase, slashes, sourcesIgnoreLine, sourcesRule, toolRoot } from './project.ts'
import { fill } from './template.ts'

const folders: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
})

function tempFolder(): string {
  const folder = slashes(mkdtempSync(join(tmpdir(), 'canvas-init-')))
  folders.push(folder)
  return folder
}

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function writeJson(path: string, data: unknown): void {
  write(path, `${JSON.stringify(data, null, 2)}\n`)
}

// A host with React, a library with React as a peer dependency and a
// stylesheet, and a package that is no library.
function makeHost(dependencies: Record<string, string> = { '@acme/ui': '^1.0.0', react: '^19.0.0', 'react-dom': '^19.0.0', 'left-pad': '^1.0.0' }): string {
  const host = tempFolder()
  writeJson(join(host, 'package.json'), { name: 'host', dependencies, devDependencies: { '@acme/test-kit': '^1.0.0' } })
  writeJson(join(host, 'node_modules/@acme/ui/package.json'), {
    name: '@acme/ui',
    peerDependencies: { react: '>=18' },
    exports: { '.': './index.js', './styles.css': './dist/styles.css' },
  })
  writeJson(join(host, 'node_modules/@acme/test-kit/package.json'), { name: '@acme/test-kit', peerDependencies: { react: '>=18' } })
  writeJson(join(host, 'node_modules/react-dom/package.json'), { name: 'react-dom', peerDependencies: { react: '^19.0.0' } })
  writeJson(join(host, 'node_modules/left-pad/package.json'), { name: 'left-pad' })
  return host
}

// The host mode reads the real tool (the guide, the templates) and writes
// only into the temporary host.
function hostInput(host: string, library: string | null = null, project = posix.join(host, 'canvas')): InitInput {
  return { disk: diskOf(), tool: toolRoot, host, project, library }
}

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

// A small copy of the tool for the standalone mode: its project is the tool,
// thus a test never writes into the tool repository.
function makeTool(): string {
  const tool = tempFolder()
  for (const file of ['AGENTS.md', 'package.json', 'canvas.config.ts']) cpSync(join(toolRoot, file), join(tool, file))
  cpSync(join(toolRoot, 'tools/templates'), join(tool, 'tools/templates'), { recursive: true })
  cpSync(join(toolRoot, 'guide'), join(tool, 'guide'), { recursive: true })
  return tool
}

describe('the pure parts', () => {
  test('toolVersionOf: the version of the package, or unknown', () => {
    expect(toolVersionOf('{ "version": "0.2.5" }')).toBe('0.2.5')
    expect(toolVersionOf(null)).toBe('unknown')
    expect(toolVersionOf('{ "name": "x" }')).toBe('unknown')
    expect(toolVersionOf('{ "version": 3 }')).toBe('unknown')
    expect(toolVersionOf('not json')).toBe('unknown')
  })

  test('workspaceOf: the nearest package from the folder up to the host, or the host', () => {
    const files = new Set(['/repo/package.json', '/repo/apps/web/package.json'])
    const exists = (path: string) => files.has(path)
    expect(workspaceOf('/repo/apps/web/src', '/repo', exists)).toBe('/repo/apps/web')
    expect(workspaceOf('/repo/docs', '/repo', exists)).toBe('/repo')
    // A folder outside the host gives the host.
    expect(workspaceOf('/elsewhere/app', '/repo', exists)).toBe('/repo')
  })

  test.runIf(foldsCase)('workspaceOf and initProject fold the case of the letters where the file system has none', () => {
    const exists = (path: string) => path === '/Repo/apps/web/package.json' || path === '/T/package.json'
    expect(workspaceOf('/Repo/apps/web/src', '/repo', exists)).toBe('/Repo/apps/web')
    expect(workspaceOf('/Repo/docs', '/repo', exists)).toBe('/repo')
    expect(initProject(null, {}, '/T/src', '/t', exists)).toBe('/t')
  })

  test('initProject in a package of a clone of the tool is the tool; an installed tool is not', () => {
    const exists = (path: string) => path === '/t/package.json' || path === '/t/packs/mui/package.json'
    expect(initProject(null, {}, '/t/packs/mui', '/t', exists)).toBe('/t')
    expect(initProject(null, {}, '/h/node_modules/canvas-editor/x', '/h/node_modules/canvas-editor', () => false)).toBe(
      '/h/node_modules/canvas-editor/x/canvas',
    )
  })

  test('workspaceOf and findInstalled stop at the root of a drive of Windows', () => {
    expect(workspaceOf('C:/app/src', 'C:/', () => false)).toBe('C:/')
    expect(workspaceOf('C:/app/src', 'C:/', (path) => path === 'C:/app/package.json')).toBe('C:/app')
    const read: string[] = []
    const disk = {
      read: (path: string) => {
        read.push(path)
        return path === 'D:/node_modules/kit/package.json' ? '{ "name": "kit" }' : null
      },
      entries: () => null,
    }
    expect(findInstalled(disk, 'D:/work/canvas', 'kit')?.packageJson).toEqual({ name: 'kit' })
    expect(findInstalled(disk, 'D:/work/canvas', 'other')).toBeNull()
    expect(read.every((path) => path.startsWith('D:/'))).toBe(true)
  })

  test('packNameOf: the scope, the name, or the folder, as a pack name', () => {
    expect(packNameOf('@mui/material')).toBe('mui')
    expect(packNameOf('@chakra-ui/react')).toBe('chakra-ui')
    expect(packNameOf('antd')).toBe('antd')
    expect(packNameOf('My_Lib.js')).toBe('my-lib-js')
    expect(packNameOf('./src/design-system/')).toBe('design-system')
    expect(packNameOf('C:\\work\\ui')).toBe('ui')
    expect(packNameOf('@/x')).toBe('library')
  })

  test('parseLibrary: a package with or without a range, and a folder', () => {
    expect(parseLibrary('@mui/material@^9')).toEqual({ source: '@mui/material', range: '^9' })
    expect(parseLibrary('@mui/material')).toEqual({ source: '@mui/material', range: null })
    expect(parseLibrary('antd@5.1.0')).toEqual({ source: 'antd', range: '5.1.0' })
    expect(parseLibrary('antd@')).toEqual({ source: 'antd', range: null })
    expect(parseLibrary('./src/ui')).toEqual({ source: './src/ui', range: null })
    expect(parseLibrary('.\\src\\ui@x')).toEqual({ source: '.\\src\\ui@x', range: null })
    expect(packNameOf('..\\shared\\ui')).toBe('ui')
  })

  test('libraryCandidates: the dependencies with React as a peer, not React itself and not the development ones', () => {
    const packages: Record<string, unknown> = {
      '@acme/ui': { peerDependencies: { react: '>=18' } },
      'react-dom': { peerDependencies: { react: '^19' } },
      router: { peerDependencies: { react: '>=17', 'react-dom': '>=17' } },
      'left-pad': {},
      '@acme/test-kit': { peerDependencies: { react: '>=18' } },
      '@acme/styled': { peerDependencies: { react: '>=18' } },
    }
    const host = { dependencies: { router: '1', '@acme/ui': '1', react: '19', 'react-dom': '19', 'left-pad': '1', missing: '1' }, devDependencies: { '@acme/test-kit': '1' } }
    expect(libraryCandidates(host, (name) => packages[name] ?? null)).toEqual(['@acme/ui', 'router'])
    // A peer dependency of a different candidate is a part of that library.
    packages['@acme/ui'] = { peerDependencies: { react: '>=18', '@acme/styled': '1' } }
    const withStyled = { dependencies: { '@acme/ui': '1', '@acme/styled': '1', react: '19' } }
    expect(libraryCandidates(withStyled, (name) => packages[name] ?? null)).toEqual(['@acme/ui'])
    expect(libraryCandidates(null, () => null)).toEqual([])
  })

  test('stylesheetOf: a path of exports that ends with .css, else the field style', () => {
    expect(stylesheetOf('@acme/ui', { exports: { '.': './i.js', './styles.css': './dist/s.css', './theme.css': './t.css' } })).toBe('@acme/ui/styles.css')
    expect(stylesheetOf('lib', { exports: { '.': './i.js' }, style: 'dist/lib.css' })).toBeNull()
    expect(stylesheetOf('lib', { exports: './i.js', style: 'dist/lib.css' })).toBeNull()
    expect(stylesheetOf('lib', { exports: ['./i.js'], style: 'dist/lib.css' })).toBeNull()
    expect(stylesheetOf('lib', { exports: null, style: 'dist/lib.css' })).toBe('lib/dist/lib.css')
    expect(stylesheetOf('lib', { exports: { '.': './i.js', './*': './*' }, style: './dist/lib.css' })).toBe('lib/dist/lib.css')
    expect(stylesheetOf('lib', { exports: { '.': './i.js', './*': null }, style: './dist/lib.css' })).toBeNull()
    expect(stylesheetOf('lib', { style: 'dist/lib.css' })).toBe('lib/dist/lib.css')
    expect(stylesheetOf('lib', { exports: { './*.css': './css/*.css' } })).toBeNull()
    // A blocked path is no stylesheet.
    expect(stylesheetOf('lib', { exports: { './internal.css': null, './styles.css': './s.css' } })).toBe('lib/styles.css')
    expect(stylesheetOf('lib', { main: 'i.js' })).toBeNull()
    expect(stylesheetOf('lib', null)).toBeNull()
  })

  test('runOf: npx below node_modules, else the script of the clone from the project', () => {
    const run = (tool: string, project: string, host: string, files: Record<string, string> = {}) => runOf({ disk: plainDisk(files), tool, project, host })
    expect(run('/h/node_modules/canvas-editor', '/h/canvas', '/h')).toEqual({ command: 'npx canvas', where: '' })
    expect(run('/w/canvas-editor', '/w/app/canvas', '/w/app')).toEqual({ command: 'node ../../canvas-editor/bin/canvas.js', where: ', in the folder of this file' })
    // A clone on a different drive of Windows: its full path.
    expect(run('/w/my tools', '/w/app/canvas', '/w/app').command).toBe('node "../../my tools/bin/canvas.js"')
    expect(run('D:/canvas-editor', 'C:/app/canvas', 'C:/app').command).toBe('node "D:/canvas-editor/bin/canvas.js"')
    // A project in a different folder than canvas/: the lookup finds it only
    // from its own folder.
    expect(run('/h/node_modules/canvas-editor', '/h/canvas-proto', '/h')).toEqual({ command: 'npx canvas', where: ', in the folder of this file' })
    // A tool that only a package of a repository with workspaces has: npx
    // finds it from a project in that package, and not from the root.
    const tool = '/r/packages/app/node_modules/canvas-editor'
    const files = { [`${tool}/package.json`]: '{}' }
    expect(run(tool, '/r/canvas', '/r', files)).toEqual({ command: 'node packages/app/node_modules/canvas-editor/bin/canvas.js', where: '' })
    expect(run(tool, '/r/packages/app/canvas', '/r', files)).toEqual({ command: 'npx canvas', where: ', in the folder of this file' })
    expect(run(tool, '/r/packages/web/canvas', '/r', files)).toEqual({ command: 'node ../../app/node_modules/canvas-editor/bin/canvas.js', where: ', in the folder of this file' })
  })

  test('fill: each part, and a part with no value throws', () => {
    expect(fill('a {{x}} b {{y}}', { x: '1', y: '' })).toBe('a 1 b ')
    expect(() => fill('{{z}}', {})).toThrow('no value for z')
  })

  test('projectGuide: the version line, the command line, and no line about the code of the tool', () => {
    const agents = read(join(toolRoot, 'AGENTS.md'))
    expect(agents).toContain(toolFolderRow)
    const text = projectGuide(agents, '1.2.3', { command: 'npx canvas', where: '' }, 'canvas/AGENTS.md')
    // The fixed sentence names the guide as the editor gives it in the host.
    expect(text).toContain('`Apply the canvas requests as canvas/AGENTS.md says.`')
    expect(text).not.toContain('`Apply the canvas requests as AGENTS.md says.`')
    expect(guideVersion(text)).toBe('1.2.3')
    expect(guideVersion(agents)).toBeNull()
    expect(text).not.toContain(toolFolderRow)
    expect(text).not.toContain(developerLinePrefix)
    expect(text).not.toContain('docs/development.md')
    expect(text).not.toContain('npm run')
    const line = text.split('\n').find((item) => item.startsWith(commandLinePrefix))
    expect(line).toBe(`${commandLinePrefix} \`canvas <command>\` runs as \`npx canvas <command>\`: \`canvas check -- onboarding/welcome\` is \`npx canvas check -- onboarding/welcome\`.`)
    expect(text).not.toMatch(/\n\n\n/)
    expect(text.endsWith('\n')).toBe(true)
    // Each relative link of the copy leads to a file of the copy.
    for (const [, target] of text.matchAll(/\]\(([^)#]+)\)/g)) {
      if (/^[a-z]+:/.test(target)) continue
      expect(existsSync(join(toolRoot, target)), target).toBe(true)
      expect(target.startsWith('guide/'), target).toBe(true)
    }
    expect(() => projectGuide('# Other\n', '1', { command: 'x', where: '' }, 'AGENTS.md')).toThrow('has no title')
  })

  test('projectGuide: the rows of the layers in the root of the host and of their skills stay in the copy', () => {
    const text = projectGuide(read(join(toolRoot, 'AGENTS.md')), '1.2.3', { command: 'npx canvas', where: '' }, 'canvas/AGENTS.md')
    const rows = text.split('\n').filter((line) => line.startsWith('| '))
    for (const path of ['`sources/`', '`context.md`', '`handoff/<yyyymmdd>.md`']) {
      const row = rows.find((line) => line.startsWith(`| ${path} |`))
      expect(row, path).toContain('In a project in a host, it is in the root of the host.')
    }
    for (const skill of ['canvas-context', 'canvas-feedback', 'canvas-page', 'canvas-handoff']) {
      expect(rows.some((line) => line.includes(`(guide/skills/${skill}/SKILL.md)`)), skill).toBe(true)
    }
  })

  test('layerLines: each layer with its place from the host root', () => {
    const lines = layerLines({ disk: plainDisk({}), tool: '/t', host: '/h', project: '/h/canvas' }, false).join('\n')
    for (const place of ['sources/', 'context.md', 'canvas/stories/', 'canvas/screens/', 'OpenSpec is not set up', 'handoff/']) expect(lines).toContain(place)
  })
})

describe('initPlan in a host', () => {
  test('the project, the pack of level 1, the copy of the guide, the stubs and the block; a second run changes nothing', () => {
    const host = makeHost(Object.fromEntries([['@acme/ui', '^1.0.0'], ['react', '^19.0.0'], ['react-dom', '^19.0.0'], ['left-pad', '1']]))
    const plan = initPlan(hostInput(host))
    expect(plan.refusals).toEqual([])
    applyInit(plan)
    const project = posix.join(host, 'canvas')
    expect(read(join(project, 'canvas.config.ts'))).toContain('widths: [1440, 1024, 390]')
    expect(read(join(project, 'canvas.config.ts'))).toContain("agent: 'auto'")
    const tsconfig = JSON.parse(read(join(project, 'tsconfig.json')))
    expect(posix.resolve(project, tsconfig.compilerOptions.paths['canvas-editor/tokens'][0])).toBe(posix.join(toolRoot, 'src/tokens/index.ts'))
    expect(read(join(project, '.gitignore'))).toContain('.canvas/')
    expect(JSON.parse(read(join(project, 'packs/acme/pack.json')))).toEqual({ name: 'acme', sources: ['@acme/ui'] })
    expect(existsSync(join(project, 'packs/acme/package.json'))).toBe(false)
    const provider = read(join(project, 'packs/acme/library/provider.tsx'))
    expect(provider).toContain("import '@acme/ui/styles.css'\n")
    expect(provider).toContain('export function LibraryProvider')
    expect(read(join(project, 'packs/acme/library/tokens.ts'))).toContain("from 'canvas-editor/tokens'")
    expect(read(join(project, 'tokens.json'))).toBe(formatTokens([]))
    // The copy of the guide.
    expect(guideVersion(read(join(project, 'AGENTS.md')))).toBe(JSON.parse(read(join(toolRoot, 'package.json'))).version)
    const guide = filesBelow(diskOf(), posix.join(toolRoot, 'guide'))
    expect(guide).toEqual(expect.arrayContaining(['stories.md', 'specs.md']))
    expect(filesBelow(diskOf(), posix.join(project, 'guide'))).toEqual(guide)
    for (const file of guide) expect(read(join(project, 'guide', file))).toBe(read(join(toolRoot, 'guide', file)))
    // The stubs: only `.agents/skills/`, because the host has no `.github/` and no `.claude/`.
    const stub = read(join(host, '.agents/skills/canvas-apply/SKILL.md'))
    expect(stub).toContain('canvas/guide/skills/canvas-apply/SKILL.md')
    expect(stub).toContain('](../../../canvas/guide/skills/canvas-apply/SKILL.md)')
    expect(existsSync(join(host, '.github'))).toBe(false)
    expect(existsSync(join(host, '.claude'))).toBe(false)
    // The block: `AGENTS.md` is made, `CLAUDE.md` is not.
    expect(read(join(host, 'AGENTS.md'))).toContain('read `canvas/AGENTS.md` and follow it')
    expect(existsSync(join(host, 'CLAUDE.md'))).toBe(false)
    expect(plan.notes.join('\n')).toContain('the one dependency of the host with React as a peer dependency')
    expect(plan.next.join('\n')).toMatch(/canvas(\.js)? dev/)

    const again = initPlan(hostInput(host))
    expect(again).toMatchObject({ writes: [], removes: [], refusals: [] })
  })

  test('the instruction files and the skill folders that the host has get the block and the stubs', () => {
    const host = makeHost({ '@acme/ui': '1' })
    write(join(host, 'AGENTS.md'), '# Host\n\nThe rules of the host.\n')
    write(join(host, 'CLAUDE.md'), '@AGENTS.md\n')
    mkdirSync(join(host, '.github'))
    applyInit(initPlan(hostInput(host)))
    const agents = read(join(host, 'AGENTS.md'))
    expect(agents.startsWith('# Host\n\nThe rules of the host.\n\n')).toBe(true)
    expect(agents).toContain(blockStart)
    expect(read(join(host, 'CLAUDE.md'))).toContain(blockStart)
    expect(existsSync(join(host, '.github/copilot-instructions.md'))).toBe(false)
    expect(existsSync(join(host, '.github/skills/canvas-screen/SKILL.md'))).toBe(true)
    expect(existsSync(join(host, '.claude/skills'))).toBe(false)
  })

  test('a folder that is not empty and is no project is a refusal, and so is the host root', () => {
    const host = makeHost()
    write(join(host, 'canvas/notes.txt'), 'mine')
    const plan = initPlan(hostInput(host, '@acme/ui'))
    expect(plan.refusals[0]).toContain('is not empty and is no canvas project')
    expect(plan.writes).toEqual([])
    expect(initPlan(hostInput(host, '@acme/ui', host)).refusals[0]).toContain('is the root of the host')
  })

  test('more than one candidate: a refusal with the commands; --library chooses', () => {
    const host = makeHost()
    writeJson(join(host, 'node_modules/left-pad/package.json'), { name: 'left-pad', peerDependencies: { react: '*' } })
    const plan = initPlan(hostInput(host))
    expect(plan.refusals[0]).toContain('canvas init --library @acme/ui')
    expect(plan.refusals[0]).toContain('canvas init --library left-pad')
    expect(plan.writes).toEqual([])
    const chosen = initPlan(hostInput(host, '@acme/ui@^2'))
    expect(chosen.refusals).toEqual([])
    expect(chosen.notes[0]).toContain('The range ^2 is left out')
  })

  test('no candidate, and a library that the host does not have, are refusals', () => {
    const host = makeHost({ react: '19', 'left-pad': '1' })
    expect(initPlan(hostInput(host)).refusals[0]).toContain('is installed with React as a peer dependency')
    expect(initPlan(hostInput(host, '@other/ui')).refusals[0]).toContain('npm install @other/ui')
  })

  test('a package of a repository with workspaces: installed in the root, and named with --library', () => {
    // The root lists no library; the package `apps/web` does, and npm put it
    // into the root node_modules.
    const repo = makeHost({ react: '19' })
    const web = posix.join(repo, 'apps/web')
    writeJson(join(web, 'package.json'), { name: 'web', dependencies: { '@acme/ui': '^1.0.0' } })
    // From the package: the candidate is found in node_modules of the root.
    const fromWeb = initPlan(hostInput(web, null, posix.join(web, 'canvas')))
    expect(fromWeb.refusals).toEqual([])
    expect(fromWeb.notes[0]).toContain('@acme/ui')
    // From the root: --library takes a package that the root does not list.
    const fromRoot = initPlan(hostInput(repo, '@acme/ui'))
    expect(fromRoot.refusals).toEqual([])
    expect(fromRoot.writes.some((write) => write.path.endsWith('provider.tsx') && write.text.includes("import '@acme/ui/styles.css'"))).toBe(true)
  })

  test('a folder of the host as the library', () => {
    const host = makeHost()
    write(join(host, 'src/ui/button.tsx'), 'export {}\n')
    const plan = initPlan(hostInput(host, './src/ui'))
    expect(plan.refusals).toEqual([])
    applyInit(plan)
    expect(JSON.parse(read(join(host, 'canvas/packs/ui/pack.json')))).toEqual({ name: 'ui', sources: ['./src/ui'] })
    expect(read(join(host, 'canvas/packs/ui/library/provider.tsx'))).not.toContain("import '")
    expect(initPlan(hostInput(makeHost(), './src/missing')).refusals[0]).toContain('does not exist')
  })

  test('a pack that is there stays; another library is a note; two packs are a refusal', () => {
    const host = makeHost()
    applyInit(initPlan(hostInput(host, '@acme/ui')))
    const plan = initPlan(hostInput(host, 'left-pad'))
    expect(plan.writes).toEqual([])
    expect(plan.notes.join('\n')).toContain('--library left-pad is left out')
    writeJson(join(host, 'canvas/packs/two/pack.json'), { name: 'two', sources: ['x'] })
    expect(initPlan(hostInput(host)).refusals[0]).toContain('more than one library pack')
  })
})

describe('syncPlan and agentsPlan', () => {
  test('sync writes the guide, the stubs and the block again, and removes what the guide no longer has', () => {
    const host = makeHost()
    applyInit(initPlan(hostInput(host, '@acme/ui')))
    write(join(host, 'canvas/guide/requests.md'), 'changed by hand\n')
    write(join(host, 'canvas/guide/old.md'), 'an older file\n')
    write(join(host, '.agents/skills/canvas-old/SKILL.md'), '---\nname: canvas-old\ndescription: x\n---\n\nThis is a stub. The skill is `canvas/guide/skills/canvas-old/SKILL.md`.\n')
    // A file of the system does not keep an outdated stub.
    write(join(host, '.agents/skills/canvas-old/.DS_Store'), 'x')
    write(join(host, '.agents/skills/canvas-team/SKILL.md'), '---\nname: canvas-team\ndescription: a skill of the team\n---\n')
    // A skill of the user that quotes the stub line, and a stub folder with a
    // file of the user, stay.
    const quoted = '---\nname: canvas-notes\ndescription: x\n---\n\nOur notes. This is a stub. The skill is `x`.\n\nMore notes.\n'
    write(join(host, '.agents/skills/canvas-notes/SKILL.md'), quoted)
    write(join(host, '.agents/skills/canvas-extra/SKILL.md'), '---\nname: canvas-extra\ndescription: x\n---\n\nThis is a stub. The skill is `x`.\n')
    write(join(host, '.agents/skills/canvas-extra/notes.md'), 'mine\n')
    write(join(host, 'AGENTS.md'), '# Host\n')
    const plan = syncPlan(hostInput(host))
    expect(plan.refusals).toEqual([])
    expect(plan.writes.map((item) => posix.relative(host, item.path)).sort()).toEqual(['AGENTS.md', 'canvas/guide/requests.md'])
    expect(plan.removes.map((path) => posix.relative(host, path)).sort()).toEqual(['.agents/skills/canvas-old', 'canvas/guide/old.md'])
    applyInit(plan)
    expect(read(join(host, 'canvas/guide/requests.md'))).toBe(read(join(toolRoot, 'guide/requests.md')))
    expect(existsSync(join(host, '.agents/skills/canvas-team/SKILL.md'))).toBe(true)
    expect(read(join(host, '.agents/skills/canvas-notes/SKILL.md'))).toBe(quoted)
    expect(existsSync(join(host, '.agents/skills/canvas-extra/notes.md'))).toBe(true)
    expect(syncPlan(hostInput(host))).toMatchObject({ writes: [], removes: [] })
  })

  test('sync and agents of a folder with no project are a refusal; agents writes only the stubs', () => {
    const host = makeHost()
    expect(syncPlan(hostInput(host)).refusals[0]).toContain('Run canvas init first')
    expect(agentsPlan(hostInput(host)).refusals[0]).toContain('Run canvas init first')
    expect(agentsPlan({ ...hostInput(host), project: host }).refusals[0]).toContain('is the root of the host')
    write(join(host, 'canvas/canvas.config.ts'), 'export default {}\n')
    const plan = agentsPlan(hostInput(host))
    expect(plan.refusals).toEqual([])
    expect(plan.writes.length).toBeGreaterThan(0)
    expect(plan.writes.every((item) => item.path.startsWith(`${host}/.agents/skills/`))).toBe(true)
  })

  // On a file system that keeps the case apart, a different case is a
  // different folder.
  test.skipIf(process.platform === 'linux')('standalone, a project spelled in a different case gives the stubs of the tool', () => {
    const tool = makeTool()
    const project = tool.toUpperCase()
    const plan = agentsPlan({ disk: diskOf(), tool, host: project, project, library: null })
    expect(plan.writes.length).toBeGreaterThan(0)
    expect(plan).toEqual(agentsPlan({ disk: diskOf(), tool, host: tool, project: tool, library: null }))
  })
})

describe('the .gitignore of the host', () => {
  const added = '# The input material of the canvas\n/sources/'

  test('withSourcesIgnored: the text stays, with its line ends and its last newline', () => {
    expect(withSourcesIgnored(null)).toBe(`${added}\n`)
    expect(withSourcesIgnored('')).toBe(`${added}\n`)
    expect(withSourcesIgnored('dist\n')).toBe(`dist\n\n${added}\n`)
    expect(withSourcesIgnored('dist')).toBe(`dist\n\n${added}`)
    expect(withSourcesIgnored('dist\r\n')).toBe(`dist\r\n\r\n${added.replace('\n', '\r\n')}\r\n`)
    expect(withSourcesIgnored('a\r\ndist')).toBe(`a\r\ndist\r\n\r\n${added.replace('\n', '\r\n')}`)
  })

  test('withSourcesIgnored: a text of white space only keeps it, and the comment starts its own line', () => {
    expect(withSourcesIgnored('\n')).toBe(`\n${added}\n`)
    expect(withSourcesIgnored('\r\n')).toBe(`\r\n${added.replace('\n', '\r\n')}\r\n`)
    expect(withSourcesIgnored('  ')).toBe(`  \n${added}\n`)
  })

  test('sourcesRule: the last line about the folder decides', () => {
    expect(sourcesRule(null)).toBeNull()
    expect(sourcesRule('dist\n')).toBeNull()
    expect(sourcesRule('/sources/\n')).toBe('ignored')
    expect(sourcesRule('/sources/\r\n!/sources/\r\n')).toBe('tracked')
    expect(sourcesRule('!sources\nsources/**\n')).toBe('ignored')
  })

  test('sourcesRule: nothing in an ignored folder is tracked, as in Git', () => {
    expect(sourcesRule('/sources/\n!/sources/*\n')).toBe('ignored')
    expect(sourcesRule('/sources/\n!/sources/**\n')).toBe('ignored')
    expect(sourcesRule('/sources/*\n!/sources/\n')).toBe('ignored')
    expect(sourcesRule('/sources/**\n!/sources/*\n')).toBe('ignored')
    expect(sourcesRule('/sources/*\n!/sources/*\n')).toBe('tracked')
    expect(sourcesRule('/sources/**\n!/sources/**\n')).toBe('tracked')
    expect(sourcesRule('!/sources/\n')).toBe('tracked')
  })

  test('withSourcesIgnored: a line about the folder in a different spelling is enough', () => {
    for (const line of ['sources', 'sources/', '/sources', '/sources/', '**/sources/', '/sources/*', 'sources/**', '/sources/  ', '!/sources/']) {
      expect(withSourcesIgnored(`dist\n${line}\nlogs\n`), line).toBeNull()
      expect(withSourcesIgnored(`dist\r\n${line}\r\n`), line).toBeNull()
    }
    expect(withSourcesIgnored('\uFEFF/sources/\n')).toBeNull()
    for (const line of ['#/sources/', 'src/sources/', 'sources.txt', 'resources/', '/sources/*.pdf', '\\!/sources/']) {
      expect(withSourcesIgnored(`${line}\n`), line).toContain(added)
    }
  })

  test('init makes the file or adds the line, and says so; a second run, sync and agents leave it', () => {
    for (const before of [null, 'dist\r\n']) {
      const host = makeHost()
      const path = join(host, '.gitignore')
      if (before !== null) write(path, before)
      const plan = initPlan(hostInput(host, '@acme/ui'))
      expect(plan.notes.join('\n')).toContain('Added /sources/ to .gitignore')
      expect(plan.notes.join('\n')).toContain('To track it, change the line to !/sources/')
      applyInit(plan)
      expect(read(path)).toBe(withSourcesIgnored(before))
      const again = initPlan(hostInput(host))
      expect(again).toMatchObject({ writes: [], removes: [] })
      expect(again.notes.join('\n')).not.toContain('.gitignore')
    }
  })

  test('sync and agents do not touch it', () => {
    const host = makeHost()
    applyInit(initPlan(hostInput(host, '@acme/ui')))
    rmSync(join(host, '.gitignore'))
    for (const plan of [syncPlan(hostInput(host)), agentsPlan(hostInput(host))]) {
      expect(plan).toMatchObject({ writes: [], removes: [], refusals: [] })
      expect(plan.notes).toEqual([])
    }
  })

  test('a sources/, a project or a guide of the tool that cannot be read is not an empty folder', () => {
    const host = makeHost()
    const real = diskOf()
    const closing = (folder: string): Disk => ({ ...real, entries: (at) => (at === folder ? null : real.entries(at)), folder: (at) => at === folder || (real.folder?.(at) ?? false) })
    const material = posix.join(host, 'sources')
    const plan = initPlan({ ...hostInput(host, '@acme/ui'), disk: closing(material) })
    expect(plan.writes.some((item) => item.path === posix.join(host, '.gitignore'))).toBe(false)
    expect(plan.notes.join('\n')).toContain('with files already')
    const project = posix.join(host, 'canvas')
    expect(initPlan({ ...hostInput(host, '@acme/ui'), disk: closing(project) }).refusals).toEqual([expect.stringContaining('cannot be read')])
    expect(() => initPlan({ ...hostInput(host, '@acme/ui'), disk: closing(posix.join(toolRoot, 'guide')) })).toThrow('guide/ of the tool')
  })

  test('a host that has a sources/ with files: a note and no line; an empty one, or one with the line, is no note', () => {
    const host = makeHost()
    const planOf = () => initPlan(hostInput(host, '@acme/ui'))
    const wrote = (plan = planOf()) => plan.writes.some((item) => item.path === posix.join(host, '.gitignore'))
    write(join(host, 'sources/.gitkeep'), '')
    expect(wrote()).toBe(true)
    write(join(host, 'sources/main.ts'), 'export {}')
    expect(wrote()).toBe(false)
    expect(planOf().notes.join('\n')).toContain('The host has a sources/ with files already')
    write(join(host, '.gitignore'), 'sources\n')
    expect(wrote()).toBe(false)
    expect(planOf().notes.join('\n')).not.toContain('.gitignore')
  })

  test('a project in sources/ of the host: the folder is of the application, and init adds no line', () => {
    const host = makeHost()
    for (const project of ['sources', 'sources/app/canvas'].map((folder) => posix.join(host, folder))) {
      const plan = initPlan(hostInput(host, '@acme/ui', project))
      expect(plan.refusals).toEqual([])
      expect(plan.writes.some((item) => item.path === posix.join(host, '.gitignore'))).toBe(false)
      expect(plan.notes.join('\n')).not.toContain('.gitignore')
    }
  })

  test('a file that the tool cannot change safely: a note and no write', () => {
    const host = makeHost()
    const path = posix.join(host, '.gitignore')
    const expectNote = (input: InitInput) => {
      const plan = initPlan(input)
      expect(plan.writes.some((item) => item.path === path)).toBe(false)
      expect(plan.notes.join('\n')).toContain('init cannot change the .gitignore of the host')
    }
    const input = hostInput(host, '@acme/ui')
    expectNote({ ...input, real: (at) => (at === path ? '/elsewhere/.gitignore' : at) })
    expectNote({ ...input, real: (at) => (at === path ? null : at) })
    expectNote({ ...input, real: (at) => (at === host ? null : at) })
    const real = diskOf()
    write(path, 'dist\n')
    expectNote({ ...input, disk: { read: (at) => (at === path ? null : real.read(at)), entries: real.entries } })
    rmSync(path)
    mkdirSync(path)
    expectNote(input)
  })

  test('standalone init writes none: the .gitignore of the tool has the line', () => {
    const tool = makeTool()
    const plan = initPlan({ disk: diskOf(), tool, host: tool, project: tool, library: '@acme/ui' })
    expect(plan.refusals).toEqual([])
    expect(plan.writes.some((item) => item.path.endsWith('.gitignore'))).toBe(false)
    expect(plan.notes.join('\n')).not.toContain('.gitignore')
    expect(read(join(toolRoot, '.gitignore')).split('\n')).toContain(sourcesIgnoreLine)
  })
})

describe('initPlan standalone', () => {
  test('the pack with its package.json and the install to run; and the stubs of the skills', () => {
    const tool = makeTool()
    const input = (library: string | null): InitInput => ({ disk: diskOf(), tool, host: tool, project: tool, library })
    expect(initPlan(input(null)).refusals[0]).toContain('canvas init --library <package>@<range>')
    const plan = initPlan(input('@acme/ui@^2.1.0'))
    expect(plan.refusals).toEqual([])
    expect(plan.writes.filter((item) => !item.path.endsWith('SKILL.md')).map((item) => posix.relative(tool, item.path)).sort()).toEqual([
      'packs/acme/library/provider.tsx',
      'packs/acme/library/tokens.ts',
      'packs/acme/pack.json',
      'packs/acme/package.json',
      'tokens.json',
    ])
    applyInit(plan)
    expect(JSON.parse(read(join(tool, 'packs/acme/package.json')))).toMatchObject({ private: true, type: 'module', dependencies: { '@acme/ui': '^2.1.0' } })
    expect(plan.next[0]).toContain('npm install')
    expect(initPlan(input('@acme/ui'))).toMatchObject({ writes: [], removes: [] })
    // A package with no range gets the latest version.
    const other = makeTool()
    applyInit(initPlan({ disk: diskOf(), tool: other, host: other, project: other, library: 'antd' }))
    expect(JSON.parse(read(join(other, 'packs/antd/package.json'))).dependencies).toEqual({ antd: 'latest' })
  })
})

describe('planReport', () => {
  test('each file, the files of a group as one line, the removes, the notes and the next steps; a refusal alone', () => {
    const plan = {
      writes: [
        { path: '/h/canvas/a.ts', text: '' },
        { path: '/h/canvas/guide/x.md', text: '' },
        { path: '/h/canvas/guide/y/z.md', text: '' },
        { path: '/h/.agents/skills/s/SKILL.md', text: '' },
      ],
      removes: ['/h/canvas/guide/old.md'],
      notes: ['a note'],
      refusals: [],
      next: ['npx canvas dev'],
    }
    expect(planReport(plan, '/h', 'done', ['/h/canvas/guide', '/h/.agents/skills'])).toBe(
      ['wrote canvas/a.ts', 'wrote canvas/guide/ (2 files)', 'wrote .agents/skills/ (1 file)', 'removed canvas/guide/old.md', 'a note', '', 'Next:', '  npx canvas dev'].join('\n'),
    )
    expect(planReport({ ...plan, writes: [], removes: [], next: [] }, '/h', 'done')).toBe('done\na note')
    expect(planReport({ ...plan, refusals: ['no'] }, '/h', 'done')).toBe('no')
  })
})

describe('a repository with workspaces, from a package', () => {
  // The repository root has .git and a package.json with no library; the
  // package apps/web lists it.
  function makeRepo(): { repo: string; web: string } {
    const repo = makeHost({ react: '19' })
    mkdirSync(join(repo, '.git'))
    const web = posix.join(repo, 'apps/web')
    writeJson(join(web, 'package.json'), { name: 'web', dependencies: { '@acme/ui': '^1.0.0' } })
    return { repo, web }
  }

  test('the project, the host and the library agree, with the library in the root node_modules', () => {
    const { repo, web } = makeRepo()
    const project = initProject(null, {}, web, toolRoot, existsSync)
    expect(project).toBe(posix.join(repo, 'canvas'))
    const input = inputOf(toolRoot, project, null, web)
    expect(input.host).toBe(repo)
    expect(input.workspace).toBe(web)
    expect(runOf({ ...input, tool: posix.join(repo, 'node_modules/canvas-editor') }).where).toBe('')
    const plan = initPlan(input)
    expect(plan.refusals).toEqual([])
    expect(plan.notes[0]).toContain('@acme/ui')
    expect(plan.writes.some((write) => write.path.startsWith(posix.join(repo, 'canvas/packs/')) && write.path.endsWith('/pack.json'))).toBe(true)
    expect(plan.writes.some((write) => write.path === posix.join(repo, '.agents/skills/canvas-apply/SKILL.md'))).toBe(true)
    expect(plan.writes.some((write) => write.path === posix.join(repo, 'AGENTS.md'))).toBe(true)
    expect(plan.writes.some((write) => write.path.startsWith(`${web}/`))).toBe(false)
  })

  test('a library installed only in the package: a refusal that names --project; a project in the package finds it', () => {
    const { repo, web } = makeRepo()
    rmSync(join(repo, 'node_modules/@acme/ui'), { recursive: true })
    writeJson(join(web, 'node_modules/@acme/ui/package.json'), { name: '@acme/ui', peerDependencies: { react: '>=18' } })
    const project = initProject(null, {}, web, toolRoot, existsSync)
    const refused = initPlan(inputOf(toolRoot, project, null, web))
    expect(refused.refusals[0]).toContain('--project <package>/canvas')
    const inPackage = initProject('canvas', {}, web, toolRoot, existsSync)
    const input = inputOf(toolRoot, inPackage, null, web)
    expect(input.host).toBe(repo)
    expect(initPlan(input).refusals).toEqual([])
  })
})

describe('initProject', () => {
  test('the option, the variable, the tool in its own repository, else canvas/ of the host', () => {
    const exists = (marks: string[]) => (path: string) => marks.includes(path)
    expect(initProject('app/canvas', {}, '/w', '/t', exists([]))).toBe('/w/app/canvas')
    expect(initProject(null, { CANVAS_PROJECT: '../p' }, '/w/a', '/t', exists([]))).toBe('/w/p')
    expect(initProject(null, {}, '/t/src', '/t', exists(['/t/package.json']))).toBe('/t')
    expect(initProject(null, {}, '/h/src/app', '/t', exists(['/h/package.json']))).toBe('/h/canvas')
    expect(initProject(null, {}, '/e', '/t', exists([]))).toBe('/e/canvas')
    // A package of a repository with workspaces: canvas/ of the repository.
    expect(initProject(null, {}, '/r/apps/web', '/t', exists(['/r/.git', '/r/package.json', '/r/apps/web/package.json']))).toBe('/r/canvas')
    // A repository of its own inside a different one keeps its project.
    expect(initProject(null, {}, '/r/sub', '/t', exists(['/r/.git', '/r/package.json', '/r/sub/.git', '/r/sub/package.json']))).toBe('/r/sub/canvas')
  })
})

describe('initCommand and syncCommand with OpenSpec', () => {
  // A clone of the tool, with the package of OpenSpec when `installed`, next
  // to a host.
  function places(installed = true) {
    const tool = makeTool()
    if (installed) writeJson(join(tool, 'node_modules', openspecName, 'package.json'), { name: openspecName, version: '2.3.0', bin: { openspec: 'bin/openspec.js' } })
    const host = makeHost()
    return { tool, host, project: posix.join(host, 'canvas') }
  }

  const configOf = (host: string) => join(host, 'openspec/config.yaml')
  const skillOf = (host: string) => join(host, '.agents/skills/openspec/SKILL.md')

  // A runner that writes a skill as OpenSpec does, and keeps its calls and
  // whether the config was there.
  function fakeRunner(ok = true, output = '') {
    const calls: { args: string[]; cwd: string; config: boolean }[] = []
    const runner: OpenspecRunner = (call) => {
      calls.push({ args: call.args.slice(1), cwd: call.cwd, config: existsSync(configOf(call.cwd)) })
      if (ok) write(skillOf(call.cwd), '---\nname: openspec\n---\n`openspec list`\n')
      return { ok, output }
    }
    return { calls, runner }
  }

  function quiet() {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    return () => [...log.mock.calls, ...error.mock.calls].flat().join('\n')
  }

  // The files of a folder with their texts.
  function snapshot(folder: string): Record<string, string> {
    return Object.fromEntries(filesBelow(diskOf(), folder).map((file) => [file, read(join(folder, file))]))
  }

  test('init writes the config before it runs OpenSpec, then puts the command of the tool into the skills', () => {
    const { tool, host, project } = places()
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, '@acme/ui', host, [], runner)).toBe(0)
    expect(calls).toEqual([{ args: ['init', '--tools', 'agents', '--scope', 'project'], cwd: host, config: true }])
    expect(read(configOf(host))).toContain('canvas/stories/<flow>.md')
    expect(read(skillOf(host))).toMatch(/`node \S*bin\/canvas\.js openspec list`/)
    expect(said()).toContain('wrote openspec/config.yaml')
    expect(said()).toContain('OpenSpec is set up')
    for (const place of ['sources/', 'context.md', 'canvas/stories/', 'canvas/screens/', 'openspec/ (node ']) expect(said()).toContain(place)
    expect(said()).toContain('Ask the agent for a screen, or first for the stories of a flow')
    expect(said()).toContain('a transcript or notes in sources/')
  })

  test('a second init and a second sync run no OpenSpec and change nothing', () => {
    const { tool, host, project } = places()
    const said = quiet()
    const first = fakeRunner()
    initCommand(tool, project, '@acme/ui', host, [], first.runner)
    const before = snapshot(host)
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, null, host, [], runner)).toBe(0)
    expect(syncCommand(tool, project)).toBe(0)
    expect(syncCommand(tool, project)).toBe(0)
    expect(calls).toEqual([])
    expect(snapshot(host)).toEqual(before)
    expect(said()).toContain('The project is set up; nothing changed.')
    expect(said()).not.toContain('OpenSpec is not set up')
  })

  describe('--agent', () => {
    const skill = (host: string, text = '---\nname: openspec\ndescription: D.\n---\n`openspec list`\n') => {
      const runner: OpenspecRunner = () => {
        write(skillOf(host), text)
        return { ok: true, output: '' }
      }
      return runner
    }

    test('a folder and a file get the stubs of the two kinds and the block; sync keeps them', () => {
      const { tool, host, project } = places()
      quiet()
      expect(initCommand(tool, project, '@acme/ui', host, ['.bot', 'BOT.md'], skill(host))).toBe(0)
      expect(JSON.parse(read(join(project, 'agents.json')))).toEqual({ skills: ['.bot/skills'], instructions: ['BOT.md'] })
      expect(read(join(host, '.bot/skills/canvas-screen/SKILL.md'))).toContain('](../../../canvas/guide/skills/canvas-screen/SKILL.md)')
      expect(read(join(host, '.bot/skills/openspec/SKILL.md'))).toContain('](../../../.agents/skills/openspec/SKILL.md)')
      expect(read(join(host, 'BOT.md'))).toContain(blockStart)
      const before = snapshot(host)
      expect(syncCommand(tool, project)).toBe(0)
      expect(snapshot(host)).toEqual(before)
      rmSync(join(host, '.bot'), { recursive: true })
      expect(syncCommand(tool, project)).toBe(0)
      expect(snapshot(host)).toEqual(before)
    })

    test('a second init adds an agent to the first', () => {
      const { tool, host, project } = places()
      quiet()
      initCommand(tool, project, '@acme/ui', host, ['.bot'], skill(host))
      expect(initCommand(tool, project, null, host, ['claude'], skill(host), () => new Map([['claude', '.claude/skills']]))).toBe(0)
      expect(JSON.parse(read(join(project, 'agents.json')))).toEqual({ skills: ['.bot/skills', '.claude/skills'], instructions: ['CLAUDE.md'] })
      expect(read(join(host, 'CLAUDE.md'))).toContain(blockStart)
    })

    test('an unknown agent stops the command before it writes', () => {
      const { tool, host, project } = places()
      quiet()
      expect(initCommand(tool, project, '@acme/ui', host, ['.bot', 'nope'], skill(host), () => new Map())).toBe(1)
      expect(existsSync(project)).toBe(false)
      expect(existsSync(join(host, '.bot'))).toBe(false)
    })

    test('a folder of an agent that comes later gets the stubs at the next sync', () => {
      const { tool, host, project } = places()
      quiet()
      initCommand(tool, project, '@acme/ui', host, [], skill(host))
      mkdirSync(join(host, '.later/skills'), { recursive: true })
      syncCommand(tool, project)
      for (const name of ['canvas-screen', 'openspec']) expect(existsSync(join(host, `.later/skills/${name}/SKILL.md`))).toBe(true)
    })

    test('a skill of the user stays, a stub whose skill is gone goes out', () => {
      const { tool, host, project } = places()
      quiet()
      write(join(host, '.bot/skills/openspec/SKILL.md'), 'mine')
      // As Git checks a link out on Windows.
      write(join(host, '.file/skills/openspec'), '../../.agents/skills/openspec')
      write(join(host, '.file/skills/canvas-screen'), 'x')
      initCommand(tool, project, '@acme/ui', host, ['.bot'], skill(host))
      expect(read(join(host, '.bot/skills/openspec/SKILL.md'))).toBe('mine')
      expect(read(join(host, '.file/skills/openspec'))).toContain('.agents')
      expect(existsSync(join(host, '.file/skills/canvas-apply/SKILL.md'))).toBe(true)
      const stub = join(host, '.bot/skills/openspec-old/SKILL.md')
      write(stub, '---\nname: openspec-old\ndescription: D.\n---\n\nThis is a stub. The skill is `x`.\n')
      syncCommand(tool, project)
      expect(existsSync(dirname(stub))).toBe(false)
    })

    test('a user skill, a folder with a file of the user, and a skill of an OpenSpec of the user stay', () => {
      const { tool, host, project } = places()
      quiet()
      initCommand(tool, project, '@acme/ui', host, ['.bot'], skill(host))
      const stub = read(join(host, '.bot/skills/openspec/SKILL.md'))
      write(join(host, '.bot/skills/openspec-mine/SKILL.md'), '---\nname: openspec-mine\ndescription: D.\n---\nMine.\n')
      write(join(host, '.bot/skills/openspec-two/SKILL.md'), stub)
      write(join(host, '.bot/skills/openspec-two/notes.md'), 'mine')
      mkdirSync(join(host, '.bot/skills/openspec-own'))
      write(join(host, '.agents/skills/openspec-own/SKILL.md'), '---\nname: openspec-own\ndescription: D.\n---\n`openspec list`\n')
      write(configOf(host), 'schema: mine\n')
      const before = snapshot(host)
      expect(syncCommand(tool, project)).toBe(0)
      expect(snapshot(host)).toEqual(before)
    })

    test('the report names the places; a second run changes nothing', () => {
      const { tool, host, project } = places()
      const said = quiet()
      initCommand(tool, project, '@acme/ui', host, ['.bot', 'BOT.md'], skill(host))
      expect(said()).toContain('The agents: skills in .agents/skills, .bot/skills; instructions in AGENTS.md, BOT.md.')
      vi.mocked(console.log).mockClear()
      expect(initCommand(tool, project, null, host, ['.bot'], skill(host))).toBe(0)
      expect(said()).toContain('nothing changed')
    })

    test('refuses a folder of the canvas and a path that is not a folder, before it writes', () => {
      const { tool, host, project } = places()
      quiet()
      write(join(host, '.rules'), 'x')
      mkdirSync(join(host, 'DIR.md'))
      for (const value of ['canvas/guide', 'canvas/guide/skills', './canvas', 'canvas/AGENTS.md', '.rules', '.rules/x', 'DIR.md']) {
        expect(initCommand(tool, project, '@acme/ui', host, [value], skill(host)), value).toBe(1)
      }
      expect(existsSync(project)).toBe(false)
    })

    test('sync leaves out a place of agents.json where it cannot write, and says so', () => {
      const { tool, host, project } = places()
      const said = quiet()
      initCommand(tool, project, '@acme/ui', host, [], skill(host))
      write(join(host, '.rules'), 'x')
      writeJson(join(project, 'agents.json'), { skills: ['.rules/skills', 'canvas/guide/skills'], instructions: ['canvas/AGENTS.md'] })
      const before = snapshot(host)
      expect(syncCommand(tool, project)).toBe(0)
      expect(snapshot(host)).toEqual(before)
      expect(said()).toContain('.rules is a file, not a folder')
    })

    test('an agents.json that is not valid stops the command', () => {
      const { tool, host, project } = places()
      quiet()
      initCommand(tool, project, '@acme/ui', host, [], skill(host))
      write(join(project, 'agents.json'), 'x')
      expect(() => syncCommand(tool, project)).toThrow('agents.json')
    })

    test('in the tool repository: the stubs and no instruction file', () => {
      const tool = makeTool()
      const said = quiet()
      writeJson(join(tool, 'package.json'), { name: 'canvas-editor', version: '1.0.0', workspaces: ['packs/*'] })
      expect(initCommand(tool, tool, '@acme/ui', tool, ['.bot', 'BOT.md'], () => ({ ok: true, output: '' }))).toBe(0)
      expect(read(join(tool, '.bot/skills/canvas-screen/SKILL.md'))).toContain('](../../../guide/skills/canvas-screen/SKILL.md)')
      expect(existsSync(join(tool, 'BOT.md'))).toBe(false)
      expect(JSON.parse(read(join(tool, 'agents.json')))).toEqual({ skills: ['.bot/skills'], instructions: [] })
      expect(said()).toContain('writes no instruction file')
      expect(said()).not.toContain('instructions in')
      expect(initCommand(tool, tool, null, tool, ['guide'], () => ({ ok: true, output: '' }))).toBe(1)
    })

    test.runIf(process.platform !== 'win32')('a place behind a link in the host is written once, and no stub through a link of the user', () => {
      const { tool, host, project } = places()
      quiet()
      const away = tempFolder()
      write(join(away, 'SKILL.md'), 'mine')
      mkdirSync(join(host, '.agents/skills'), { recursive: true })
      mkdirSync(join(host, '.bot/skills'), { recursive: true })
      mkdirSync(join(host, 'a/b'), { recursive: true })
      symlinkSync(join(host, '.agents/skills'), join(host, 'a/b/skills'))
      symlinkSync(away, join(host, '.bot/skills/canvas-screen'))
      symlinkSync(join(away, 'none'), join(host, '.bot/skills/openspec'))
      expect(initCommand(tool, project, '@acme/ui', host, ['a/b'], skill(host))).toBe(0)
      expect(read(join(host, '.agents/skills/canvas-screen/SKILL.md'))).toContain('](../../../canvas/guide/')
      expect(read(join(away, 'SKILL.md'))).toBe('mine')
      expect(existsSync(join(host, '.bot/skills/canvas-apply/SKILL.md'))).toBe(true)
    })

    test.runIf(process.platform !== 'win32')('nothing is written through a link out of the host', () => {
      const { tool, host, project } = places()
      quiet()
      const away = tempFolder()
      mkdirSync(join(away, 'skills'))
      for (const name of ['.away', '.claude', '.github']) symlinkSync(away, join(host, name))
      symlinkSync(join(away, 'BOT.md'), join(host, 'BOT.md'))
      for (const value of ['.away', 'BOT.md']) expect(initCommand(tool, project, '@acme/ui', host, [value], skill(host)), value).toBe(1)
      expect(initCommand(tool, project, '@acme/ui', host, [], skill(host))).toBe(0)
      writeJson(join(project, 'agents.json'), { skills: ['.away/x/skills'], instructions: ['BOT.md', '.away/X.md'] })
      expect(syncCommand(tool, project)).toBe(0)
      expect(filesBelow(diskOf(), away)).toEqual([])
      expect(existsSync(join(away, 'BOT.md'))).toBe(false)
    })
  })

  test('sync rewrites the skills that OpenSpec wrote again, and never sets OpenSpec up', () => {
    const { tool, host, project } = places()
    const said = quiet()
    initCommand(tool, project, '@acme/ui', host, [], fakeRunner(false).runner)
    rmSync(join(host, 'openspec'), { recursive: true })
    vi.mocked(console.log).mockClear()
    expect(syncCommand(tool, project)).toBe(0)
    expect(existsSync(skillOf(host))).toBe(false)
    expect(existsSync(join(host, 'openspec'))).toBe(false)
    expect(said()).not.toContain('OpenSpec')
    initCommand(tool, project, null, host, [], fakeRunner().runner)
    write(skillOf(host), '`openspec list`\n')
    expect(syncCommand(tool, project)).toBe(0)
    expect(read(skillOf(host))).toContain('bin/canvas.js openspec list`')
  })

  test('sync rewrites the skills of a setup of the tool also when the user wrote a different config', () => {
    const { tool, host, project } = places()
    quiet()
    initCommand(tool, project, '@acme/ui', host, [], fakeRunner().runner)
    write(configOf(host), 'schema: mine\n')
    // As after a change from an installed tool to a clone.
    write(skillOf(host), '`npx canvas openspec list`\n')
    expect(syncCommand(tool, project)).toBe(0)
    expect(read(skillOf(host))).toContain('bin/canvas.js openspec list`')
    expect(read(configOf(host))).toBe('schema: mine\n')
  })

  test('init and sync leave the skills of a host that set up OpenSpec itself', () => {
    // A complete setup, and an incomplete one.
    for (const name of ['openspec', 'openspec-propose']) {
      const { tool, host, project } = places()
      quiet()
      const skill = join(host, '.agents/skills', name, 'SKILL.md')
      write(configOf(host), 'schema: spec-driven\n')
      write(skill, '`openspec list`\n')
      const { calls, runner } = fakeRunner()
      expect(initCommand(tool, project, '@acme/ui', host, [], runner)).toBe(0)
      expect(syncCommand(tool, project)).toBe(0)
      expect(calls).toEqual([])
      expect(read(skill)).toBe('`openspec list`\n')
    }
  })

  test('init and sync rewrite only the skill that calls the tool in a host that set up OpenSpec itself', () => {
    const { tool, host, project } = places()
    quiet()
    const other = join(host, '.agents/skills/openspec-propose/SKILL.md')
    write(configOf(host), 'schema: spec-driven\n')
    write(other, '`openspec list`\n')
    for (const command of [() => initCommand(tool, project, '@acme/ui', host, [], fakeRunner().runner), () => syncCommand(tool, project)]) {
      write(skillOf(host), '`npx canvas openspec list`\n')
      expect(command()).toBe(0)
      expect(read(skillOf(host))).toContain('bin/canvas.js openspec list`')
      expect(read(other)).toBe('`openspec list`\n')
    }
  })

  test('sync leaves the skills of the own OpenSpec of a host, when the tool has no package', () => {
    const { tool, host, project } = places(false)
    quiet()
    initCommand(tool, project, '@acme/ui', host, [], fakeRunner().runner)
    write(skillOf(host), '`openspec list`\n')
    expect(syncCommand(tool, project)).toBe(0)
    expect(read(skillOf(host))).toBe('`openspec list`\n')
  })

  test.runIf(canLock)('sync prints its report also when a skill cannot be written', () => {
    const { tool, host, project } = places()
    const said = quiet()
    initCommand(tool, project, '@acme/ui', host, [], fakeRunner().runner)
    write(skillOf(host), '`openspec list`\n')
    chmodSync(skillOf(host), 0o444)
    write(join(project, 'guide/requests.md'), 'older\n')
    vi.mocked(console.log).mockClear()
    expect(syncCommand(tool, project)).toBe(0)
    expect(said()).toContain('wrote canvas/guide/')
    expect(said()).toContain('SKILL.md')
  })

  test('an openspec/ that the host has already: a note, no run, and no change of it', () => {
    const { tool, host, project } = places()
    write(join(host, 'openspec/AGENTS.md'), 'older')
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, '@acme/ui', host, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(filesBelow(diskOf(), join(host, 'openspec'))).toEqual(['AGENTS.md'])
    expect(said()).toContain('canvas.js openspec init in a terminal')
    expect(said()).toContain('OpenSpec is not set up')
  })

  test('a project in a package: the skills and the config name the project', () => {
    const { tool, host } = places()
    quiet()
    const project = posix.join(host, 'packages/app/canvas')
    expect(initCommand(tool, project, '@acme/ui', host, [], fakeRunner().runner)).toBe(0)
    expect(read(skillOf(host))).toContain('canvas.js openspec --project packages/app/canvas list`')
    expect(read(configOf(host))).toContain('canvas.js openspec --project packages/app/canvas <command>`')
  })

  test('OpenSpec that fails is a note with its output, and the next init tries again', () => {
    const { tool, host, project } = places()
    const said = quiet()
    expect(initCommand(tool, project, '@acme/ui', host, [], fakeRunner(false, 'no space left').runner)).toBe(0)
    expect(said()).toContain('OpenSpec is not set up: no space left')
    expect(said()).toContain('what the system does: OpenSpec is not set up')
    expect(existsSync(join(project, 'canvas.config.ts'))).toBe(true)
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, null, host, [], runner)).toBe(0)
    expect(calls.length).toBe(1)
    expect(read(skillOf(host))).toContain('canvas.js openspec list')
  })

  test('a runner that throws, and a config that cannot be written, are notes too', () => {
    const { tool, host, project } = places()
    const said = quiet()
    const broken: OpenspecRunner = () => {
      throw new Error('the runner broke')
    }
    expect(initCommand(tool, project, '@acme/ui', host, [], broken)).toBe(0)
    expect(said()).toContain('OpenSpec is not set up: the runner broke')
    const other = places()
    write(join(other.host, 'openspec'), 'a file')
    const { calls, runner } = fakeRunner()
    vi.mocked(console.log).mockClear()
    expect(initCommand(other.tool, other.project, '@acme/ui', other.host, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(read(join(other.host, 'openspec'))).toBe('a file')
    expect(said()).toContain('OpenSpec is not set up: ')
  })

  test('with no package: one note with the install line, and no run', () => {
    const { tool, host, project } = places(false)
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, '@acme/ui', host, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(existsSync(join(host, 'openspec'))).toBe(false)
    expect(said().split(missingText({ disk: diskOf(), tool, host, project })).length).toBe(2)
    expect(said()).toContain('what the system does: OpenSpec is not set up')
  })

  test('a plan with a refusal runs no step', () => {
    const { tool, host, project } = places()
    quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, project, '@acme/none', host, [], runner)).toBe(1)
    expect(calls).toEqual([])
    expect(existsSync(join(host, 'openspec'))).toBe(false)
    expect(syncCommand(tool, project)).toBe(1)
  })

  test('standalone: in the root of the tool', () => {
    const { tool } = places()
    quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, tool, '@acme/ui', tool, [], runner)).toBe(0)
    expect(calls).toMatchObject([{ cwd: tool, config: true }])
    const text = read(configOf(tool))
    expect(text).toContain('    stories/<flow>.md')
    expect(text).toContain('`node bin/canvas.js openspec <command>`')
    expect(read(skillOf(tool))).toContain('`node bin/canvas.js openspec list`')
  })
})
