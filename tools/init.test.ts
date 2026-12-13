import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix } from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { tokensSentence } from '../src/library-setup.ts'
import { blockStart } from './adapters.ts'
import type { AppSettings } from './app-config.ts'
import { checkProject } from './check.ts'
import { diskOf, filesBelow, type Disk } from './disk.ts'
import { canLock, plainDisk } from './disk-fixtures.ts'
import {
  agentsPlan,
  applyInit,
  commandLinePrefix,
  developerLinePrefix,
  firstScreen,
  guideVersion,
  initCommand,
  initPlan,
  layerLines,
  libraryCandidates,
  parseLibrary,
  planReport,
  projectGuide,
  syncCommand,
  syncPlan,
  toolFolderRow,
  toolVersionOf,
  withIgnored,
  type InitInput,
} from './init.ts'
import { missingText, openspecName, type OpenspecRunner } from './openspec.ts'
import { defaultSettings, type Settings } from './options.ts'
import { slashes, sourcesRule, toolRoot } from './project.ts'
import { readScreenList } from './screen-files.ts'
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

// A Vite app with React, a library with React as a peer dependency, and a
// package that is no library.
function makeApp(dependencies: Record<string, string> = { '@acme/ui': '^1.0.0', react: '^19.0.0', 'react-dom': '^19.0.0', 'left-pad': '^1.0.0' }): string {
  const app = tempFolder()
  writeJson(join(app, 'package.json'), { name: 'app', dependencies, devDependencies: { '@acme/test-kit': '^1.0.0' } })
  write(join(app, 'vite.config.ts'), 'export default {}\n')
  write(join(app, 'src/main.tsx'), 'export {}\n')
  writeJson(join(app, 'node_modules/@acme/ui/package.json'), { name: '@acme/ui', peerDependencies: { react: '>=18' } })
  writeJson(join(app, 'node_modules/@acme/test-kit/package.json'), { name: '@acme/test-kit', peerDependencies: { react: '>=18' } })
  writeJson(join(app, 'node_modules/react-dom/package.json'), { name: 'react-dom', peerDependencies: { react: '^19.0.0' } })
  writeJson(join(app, 'node_modules/left-pad/package.json'), { name: 'left-pad' })
  return app
}

// What the Vite config of an app says: no plugin yet, or the plugin with the
// options of a test.
const noPlugin: AppSettings = { kind: 'no-plugin' }
const withPlugin = (settings: Partial<Settings> = {}): AppSettings => ({ kind: 'ok', settings: { ...defaultSettings, ...settings } })

// The input reads the real tool (the guide, the templates); a plan writes only
// into the temporary app.
function inputFor(project: string, options: Partial<InitInput> = {}): InitInput {
  return { disk: diskOf(), tool: toolRoot, project, library: null, app: noPlugin, ...options }
}

function read(path: string): string {
  return readFileSync(path, 'utf8')
}

// A small copy of the tool: a test never writes into the tool repository.
function makeTool(): string {
  const tool = tempFolder()
  for (const file of ['AGENTS.md', 'package.json']) cpSync(join(toolRoot, file), join(tool, file))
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

  test('parseLibrary: a package with or without a range, and a folder', () => {
    expect(parseLibrary('@mui/material@^9')).toEqual({ source: '@mui/material', range: '^9' })
    expect(parseLibrary('@mui/material')).toEqual({ source: '@mui/material', range: null })
    expect(parseLibrary('antd@5.1.0')).toEqual({ source: 'antd', range: '5.1.0' })
    expect(parseLibrary('antd@')).toEqual({ source: 'antd', range: null })
    expect(parseLibrary('./src/ui')).toEqual({ source: './src/ui', range: null })
    expect(parseLibrary('.\\src\\ui@x')).toEqual({ source: '.\\src\\ui@x', range: null })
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
    const app = { dependencies: { router: '1', '@acme/ui': '1', react: '19', 'react-dom': '19', 'left-pad': '1', missing: '1' }, devDependencies: { '@acme/test-kit': '1' } }
    expect(libraryCandidates(app, (name) => packages[name] ?? null)).toEqual(['@acme/ui', 'router'])
    // A peer dependency of a different candidate is a part of that library.
    packages['@acme/ui'] = { peerDependencies: { react: '>=18', '@acme/styled': '1' } }
    const withStyled = { dependencies: { '@acme/ui': '1', '@acme/styled': '1', react: '19' } }
    expect(libraryCandidates(withStyled, (name) => packages[name] ?? null)).toEqual(['@acme/ui'])
    expect(libraryCandidates(null, () => null)).toEqual([])
  })

  test('fill: each part, and a part with no value throws', () => {
    expect(fill('a {{x}} b {{y}}', { x: '1', y: '' })).toBe('a 1 b ')
    expect(() => fill('{{z}}', {})).toThrow('no value for z')
  })

  test('projectGuide: the version line, the command line, and no line about the code of the tool', () => {
    const agents = read(join(toolRoot, 'AGENTS.md'))
    expect(agents).toContain(toolFolderRow)
    const text = projectGuide(agents, '1.2.3', 'npx canvas')
    // The fixed sentence names the guide as the editor gives it in the app.
    expect(text).toContain('`Apply the canvas requests as canvas/AGENTS.md says.`')
    expect(text).not.toContain('`Apply the canvas requests as AGENTS.md says.`')
    expect(guideVersion(text)).toBe('1.2.3')
    expect(guideVersion(agents)).toBeNull()
    expect(text).not.toContain(toolFolderRow)
    expect(text).not.toContain(developerLinePrefix)
    expect(text).not.toContain('docs/development.md')
    // `npm run` is for the scripts of the app, never for a command of the tool.
    expect([...new Set([...text.matchAll(/npm run (<?[\w-]+)/g)].map((match) => match[1]))].sort()).toEqual(['build', 'dev'])
    expect(text).not.toContain('bin/canvas.js')
    const line = text.split('\n').find((item) => item.startsWith(commandLinePrefix))
    expect(line).toBe(
      `${commandLinePrefix} \`canvas <command>\` runs as \`npx canvas <command>\`, in the root of the app: \`canvas check -- onboarding/welcome\` is \`npx canvas check -- onboarding/welcome\`.`,
    )
    expect(text).not.toMatch(/\n\n\n/)
    expect(text.endsWith('\n')).toBe(true)
    // Each relative link of the copy leads to a file of the copy.
    for (const [, target] of text.matchAll(/\]\(([^)#]+)\)/g)) {
      if (/^[a-z]+:/.test(target)) continue
      expect(existsSync(join(toolRoot, target)), target).toBe(true)
      expect(target.startsWith('guide/'), target).toBe(true)
    }
    expect(() => projectGuide('# Other\n', '1', 'x')).toThrow('has no title')
  })

  test('projectGuide: the rows of the skills stay in the copy', () => {
    const rows = projectGuide(read(join(toolRoot, 'AGENTS.md')), '1.2.3', 'npx canvas').split('\n').filter((line) => line.startsWith('| '))
    for (const skill of ['canvas-context', 'canvas-feedback', 'canvas-page', 'canvas-handoff']) {
      expect(rows.some((line) => line.includes(`(guide/skills/${skill}/SKILL.md)`)), skill).toBe(true)
    }
  })

  test('layerLines: each layer with its place from the root of the app', () => {
    const place = { disk: plainDisk({}), tool: '/t', project: '/h' }
    const lines = layerLines(place, defaultSettings, false).join('\n')
    for (const part of ['sources/', 'context.md', 'stories/', 'src/screens/<flow>/<name>.tsx', 'OpenSpec is not set up', 'handoff/']) expect(lines).toContain(part)
    expect(layerLines(place, { ...defaultSettings, screens: { kind: 'list', list: [] } }, true).join('\n')).toContain('the option `screens`')
  })
})

describe('initPlan', () => {
  test('the copy of the guide, the stubs, the block, the first screen and the lines for the user; a second run changes nothing', () => {
    const app = makeApp()
    const plan = initPlan(inputFor(app))
    expect(plan.refusals).toEqual([])
    applyInit(plan)
    // The files of the app stay as they are.
    expect(read(join(app, 'vite.config.ts'))).toBe('export default {}\n')
    expect(read(join(app, 'src/main.tsx'))).toBe('export {}\n')
    for (const path of ['packs', 'tokens.json', 'canvas.config.ts', 'canvas/library']) expect(existsSync(join(app, path)), path).toBe(false)
    // The copy of the guide.
    expect(guideVersion(read(join(app, 'canvas/AGENTS.md')))).toBe(JSON.parse(read(join(toolRoot, 'package.json'))).version)
    const guide = filesBelow(diskOf(), posix.join(toolRoot, 'guide'))
    expect(guide).toEqual(expect.arrayContaining(['stories.md', 'specs.md']))
    expect(filesBelow(diskOf(), posix.join(app, 'canvas/guide'))).toEqual(guide)
    for (const file of guide) expect(read(join(app, 'canvas/guide', file))).toBe(read(join(toolRoot, 'guide', file)))
    // The stubs: only `.agents/skills/`, because the app has no `.github/` and no `.claude/`.
    expect(read(join(app, '.agents/skills/canvas-apply/SKILL.md'))).toContain('](../../../canvas/guide/skills/canvas-apply/SKILL.md)')
    expect(existsSync(join(app, '.github'))).toBe(false)
    expect(existsSync(join(app, '.claude'))).toBe(false)
    // The block: `AGENTS.md` is made, `CLAUDE.md` is not.
    expect(read(join(app, 'AGENTS.md'))).toContain('canvas/AGENTS.md')
    expect(existsSync(join(app, 'CLAUDE.md'))).toBe(false)
    expect(read(join(app, '.gitignore'))).toBe('# The work files of the canvas\n/.canvas/\n\n# The input material of the canvas\n/sources/\n')
    expect(plan.notes.join('\n')).toContain('the one dependency of the app with React as a peer dependency')
    const next = plan.next.join('\n')
    expect(next).toContain('npm install -D ')
    expect(next).toContain("In vite.config.ts, add the plugin: import canvas from 'canvas-editor/vite', and canvas({ library: ['@acme/ui'] }) in `plugins`.")
    expect(next).toContain('In src/main.tsx, render the screens')
    expect(next).toContain(tokensSentence)

    expect(initPlan(inputFor(app))).toMatchObject({ writes: [], removes: [], refusals: [] })
  })

  test('the first screen is a screen of the list with no finding; a screens folder that is there gets none', () => {
    const app = makeApp()
    const settings = { ...defaultSettings, widths: [1280, 390] }
    applyInit(initPlan(inputFor(app, { app: withPlugin({ widths: [1280, 390] }) })))
    expect(read(join(app, 'src/screens', firstScreen))).toContain('width: 1280')
    const list = readScreenList(app, settings)
    expect(list.screens).toMatchObject([{ id: 'start/welcome' }])
    expect(list.screens[0]).not.toHaveProperty('error')
    expect(checkProject(app, list, settings).findings).toEqual([])
    const other = makeApp()
    mkdirSync(join(other, 'src/screens'), { recursive: true })
    expect(initPlan(inputFor(other)).writes.some((item) => item.path.endsWith(firstScreen))).toBe(false)
  })

  test('an app with its own router gets no screen and no line about <Prototype />', () => {
    const plan = initPlan(inputFor(makeApp(), { app: withPlugin({ screens: { kind: 'list', list: [] }, library: ['@acme/ui'], tokens: 'src/tokens.ts' }) }))
    expect(plan.writes.some((item) => item.path.endsWith(firstScreen))).toBe(false)
    expect(plan.next.join('\n')).not.toContain('Prototype')
    expect(plan.next.join('\n')).not.toContain('plugin')
    expect(plan.next.join('\n')).not.toContain(tokensSentence)
  })

  test('what is done already is no step: the tool is installed, the plugin is there, the entry renders the screens', () => {
    const app = makeApp()
    writeJson(join(app, 'node_modules/canvas-editor/package.json'), { name: 'canvas-editor' })
    write(join(app, 'src/App.tsx'), "import { Prototype } from 'canvas-editor/runtime'\n")
    const plan = initPlan(inputFor(app, { app: withPlugin({ library: ['@acme/ui'] }) }))
    expect(plan.next[0]).toContain('Start the app')
  })

  test('the instruction files and the skill folders that the app has get the block and the stubs', () => {
    const app = makeApp({ '@acme/ui': '1' })
    write(join(app, 'AGENTS.md'), '# App\n\nThe rules of the app.\n')
    write(join(app, 'CLAUDE.md'), '@AGENTS.md\n')
    mkdirSync(join(app, '.github'))
    applyInit(initPlan(inputFor(app)))
    const agents = read(join(app, 'AGENTS.md'))
    expect(agents.startsWith('# App\n\nThe rules of the app.\n\n')).toBe(true)
    expect(agents).toContain(blockStart)
    expect(read(join(app, 'CLAUDE.md'))).toContain(blockStart)
    expect(existsSync(join(app, '.github/copilot-instructions.md'))).toBe(false)
    expect(existsSync(join(app, '.github/skills/canvas-screen/SKILL.md'))).toBe(true)
    expect(existsSync(join(app, '.claude/skills'))).toBe(false)
  })

  test('the refusals: the folder of the tool, a folder with no package.json, and a guide of the user in canvas/', () => {
    const tool = makeTool()
    expect(initPlan(inputFor(tool, { tool })).refusals[0]).toContain('the folder of the tool')
    expect(initPlan(inputFor(tempFolder())).refusals[0]).toContain('has no package.json')
    for (const path of ['canvas/AGENTS.md', 'canvas/guide/mine.md', 'canvas']) {
      const app = makeApp()
      write(join(app, path), 'mine')
      const plan = initPlan(inputFor(app))
      expect(plan.refusals[0], path).toContain('a guide that the tool did not write')
      expect(plan.writes).toEqual([])
    }
    // Other files of `canvas/` are no guide: the guidance of the library.
    const app = makeApp()
    write(join(app, 'canvas/library/AGENTS.md'), 'mine')
    expect(initPlan(inputFor(app)).refusals).toEqual([])
  })

  test('the library: more than one candidate and none are notes; --library chooses one; one that is not there is a refusal', () => {
    const app = makeApp()
    writeJson(join(app, 'node_modules/left-pad/package.json'), { name: 'left-pad', peerDependencies: { react: '*' } })
    const plan = initPlan(inputFor(app))
    expect(plan.refusals).toEqual([])
    expect(plan.notes[0]).toContain('More than one dependency of the app can be the library: @acme/ui, left-pad.')
    expect(plan.next.join('\n')).toContain('canvas() in `plugins`')
    expect(initPlan(inputFor(app, { library: '@acme/ui@^2' })).next.join('\n')).toContain("canvas({ library: ['@acme/ui'] })")
    expect(initPlan(inputFor(app, { library: '@other/ui@^2' })).refusals[0]).toContain('npm install @other/ui@^2')
    expect(initPlan(inputFor(makeApp({ react: '19', 'left-pad': '1' }))).notes[0]).toContain('No dependency of the app has React as a peer dependency')
  })

  test('the library of the plugin is the library: no note, and a different --library gives its line', () => {
    const app = makeApp()
    const plugin = withPlugin({ library: ['left-pad'] })
    expect(initPlan(inputFor(app, { app: plugin })).notes.join('\n')).not.toContain('React as a peer dependency')
    expect(initPlan(inputFor(app, { app: plugin, library: 'left-pad' })).next.join('\n')).not.toContain('name the library')
    expect(initPlan(inputFor(app, { app: plugin, library: '@acme/ui' })).next.join('\n')).toContain("name the library in the plugin: canvas({ library: ['@acme/ui'] })")
  })

  test('a package of a repository: the library in the root node_modules, and a folder of the app as the library', () => {
    const repo = makeApp({ react: '19' })
    const web = posix.join(repo, 'apps/web')
    writeJson(join(web, 'package.json'), { name: 'web', dependencies: { '@acme/ui': '^1.0.0' } })
    write(join(web, 'src/ui/button.tsx'), 'export {}\n')
    expect(initPlan(inputFor(web)).notes[0]).toContain('@acme/ui')
    expect(initPlan(inputFor(web)).writes.every((item) => item.path.startsWith(`${web}/`))).toBe(true)
    expect(initPlan(inputFor(web, { library: './src/ui' })).next.join('\n')).toContain("canvas({ library: ['./src/ui'] })")
    expect(initPlan(inputFor(web, { library: './src/missing' })).refusals[0]).toContain('does not exist')
  })

  test('a Vite config that cannot be read is a note', () => {
    const plan = initPlan(inputFor(makeApp(), { app: { kind: 'error', message: 'bad config' } }))
    expect(plan.refusals).toEqual([])
    expect(plan.notes.join('\n')).toContain('cannot be read: bad config')
  })
})

describe('syncPlan and agentsPlan', () => {
  test('sync writes the guide, the stubs and the block again, and removes what the guide no longer has', () => {
    const app = makeApp()
    applyInit(initPlan(inputFor(app)))
    write(join(app, 'canvas/guide/requests.md'), 'changed by hand\n')
    write(join(app, 'canvas/guide/old.md'), 'an older file\n')
    write(join(app, '.agents/skills/canvas-old/SKILL.md'), '---\nname: canvas-old\ndescription: x\n---\n\nThis is a stub. The skill is `canvas/guide/skills/canvas-old/SKILL.md`.\n')
    // A file of the system does not keep an outdated stub.
    write(join(app, '.agents/skills/canvas-old/.DS_Store'), 'x')
    write(join(app, '.agents/skills/canvas-team/SKILL.md'), '---\nname: canvas-team\ndescription: a skill of the team\n---\n')
    // A skill of the user that quotes the stub line, and a stub folder with a
    // file of the user, stay.
    const quoted = '---\nname: canvas-notes\ndescription: x\n---\n\nOur notes. This is a stub. The skill is `x`.\n\nMore notes.\n'
    write(join(app, '.agents/skills/canvas-notes/SKILL.md'), quoted)
    write(join(app, '.agents/skills/canvas-extra/SKILL.md'), '---\nname: canvas-extra\ndescription: x\n---\n\nThis is a stub. The skill is `x`.\n')
    write(join(app, '.agents/skills/canvas-extra/notes.md'), 'mine\n')
    write(join(app, 'AGENTS.md'), '# App\n')
    const plan = syncPlan(inputFor(app))
    expect(plan.refusals).toEqual([])
    expect(plan.writes.map((item) => posix.relative(app, item.path)).sort()).toEqual(['AGENTS.md', 'canvas/guide/requests.md'])
    expect(plan.removes.map((path) => posix.relative(app, path)).sort()).toEqual(['.agents/skills/canvas-old', 'canvas/guide/old.md'])
    applyInit(plan)
    expect(read(join(app, 'canvas/guide/requests.md'))).toBe(read(join(toolRoot, 'guide/requests.md')))
    expect(existsSync(join(app, '.agents/skills/canvas-team/SKILL.md'))).toBe(true)
    expect(read(join(app, '.agents/skills/canvas-notes/SKILL.md'))).toBe(quoted)
    expect(existsSync(join(app, '.agents/skills/canvas-extra/notes.md'))).toBe(true)
    expect(syncPlan(inputFor(app))).toMatchObject({ writes: [], removes: [] })
  })

  test('sync and agents of an app with no copy of the guide are a refusal; agents writes only the stubs', () => {
    const app = makeApp()
    expect(syncPlan(inputFor(app)).refusals[0]).toContain('Run canvas init first')
    expect(agentsPlan(inputFor(app)).refusals[0]).toContain('Run canvas init first')
    write(join(app, 'canvas/AGENTS.md'), projectGuide(read(join(toolRoot, 'AGENTS.md')), '1.0.0', 'npx canvas'))
    const plan = agentsPlan(inputFor(app))
    expect(plan.refusals).toEqual([])
    expect(plan.writes.length).toBeGreaterThan(0)
    expect(plan.writes.every((item) => item.path.startsWith(`${app}/.agents/skills/`))).toBe(true)
  })

  // On a file system that keeps the case apart, a different case is a
  // different folder.
  test.skipIf(process.platform === 'linux')('the tool, spelled in a different case, gives its own stubs', () => {
    const tool = makeTool()
    const plan = agentsPlan({ disk: diskOf(), tool, project: tool.toUpperCase() })
    expect(plan.writes.length).toBeGreaterThan(0)
    expect(plan.writes[0].text).toContain('](../../../guide/skills/')
  })
})

describe('the .gitignore of the app', () => {
  const ignored = (text: string | null) => withIgnored(text, '# Why', '/x/')

  test('withIgnored: the text stays, with its line ends and its last newline', () => {
    expect(ignored(null)).toBe('# Why\n/x/\n')
    expect(ignored('')).toBe('# Why\n/x/\n')
    expect(ignored('dist\n')).toBe('dist\n\n# Why\n/x/\n')
    expect(ignored('dist')).toBe('dist\n\n# Why\n/x/')
    expect(ignored('dist\r\n')).toBe('dist\r\n\r\n# Why\r\n/x/\r\n')
    expect(ignored('a\r\ndist')).toBe('a\r\ndist\r\n\r\n# Why\r\n/x/')
  })

  test('withIgnored: a text of white space only keeps it, and the comment starts its own line', () => {
    expect(ignored('\n')).toBe('\n# Why\n/x/\n')
    expect(ignored('\r\n')).toBe('\r\n# Why\r\n/x/\r\n')
    expect(ignored('  ')).toBe('  \n# Why\n/x/\n')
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

  // The `.gitignore` that a plan writes for a text, or null for no write.
  const planned = (text: string | null) => {
    const app = makeApp()
    if (text !== null) write(join(app, '.gitignore'), text)
    return initPlan(inputFor(app)).writes.find((item) => item.path === posix.join(app, '.gitignore'))?.text ?? null
  }

  test('a line about a folder in a different spelling is enough', () => {
    for (const line of ['sources', 'sources/', '/sources', '**/sources/', '/sources/*', 'sources/**', '/sources/  ', '!/sources/']) {
      expect(planned(`.canvas/\n${line}\nlogs\n`), line).toBeNull()
    }
    for (const line of ['.canvas', '.canvas/', '/.canvas', '**/.canvas/', '.canvas/*', '!/.canvas/']) expect(planned(`/sources/\r\n${line}\r\n`), line).toBeNull()
    expect(planned('\uFEFF/sources/\n.canvas/\n')).toBeNull()
    for (const line of ['#/sources/', 'src/sources/', 'sources.txt', 'resources/', '/sources/*.pdf', '\\!/sources/']) {
      expect(planned(`/.canvas/\n${line}\n`), line).toContain('# The input material of the canvas\n/sources/')
    }
    expect(planned('/sources/\n#.canvas/\n')).toBe('/sources/\n#.canvas/\n\n# The work files of the canvas\n/.canvas/\n')
  })

  test('init says what it added; a second run says nothing, and sync and agents do not touch the file', () => {
    const app = makeApp()
    const plan = initPlan(inputFor(app))
    expect(plan.notes.join('\n')).toContain('Added to .gitignore: /.canvas/, /sources/.')
    expect(plan.notes.join('\n')).toContain('to track it, change its line to !/sources/')
    applyInit(plan)
    expect(initPlan(inputFor(app)).notes.join('\n')).not.toContain('.gitignore')
    rmSync(join(app, '.gitignore'))
    for (const other of [syncPlan(inputFor(app)), agentsPlan(inputFor(app))]) {
      expect(other).toMatchObject({ writes: [], removes: [], refusals: [], notes: [] })
    }
  })

  test('a sources/ or a guide of the tool that cannot be read is not an empty folder', () => {
    const app = makeApp()
    const real = diskOf()
    const closing = (folder: string): Disk => ({ ...real, entries: (at) => (at === folder ? null : real.entries(at)), folder: (at) => at === folder || real.folder(at) })
    const plan = initPlan(inputFor(app, { disk: closing(posix.join(app, 'sources')) }))
    expect(plan.writes.find((item) => item.path === posix.join(app, '.gitignore'))?.text).not.toContain('/sources/')
    expect(plan.notes.join('\n')).toContain('with files already')
    expect(() => initPlan(inputFor(app, { disk: closing(posix.join(toolRoot, 'guide')) }))).toThrow('guide/ of the tool')
  })

  test('an app that has a sources/ with files: a note and no line for it; an empty one gets the line', () => {
    const app = makeApp()
    const planOf = () => initPlan(inputFor(app))
    const text = () => planOf().writes.find((item) => item.path === posix.join(app, '.gitignore'))?.text ?? ''
    write(join(app, 'sources/.gitkeep'), '')
    expect(text()).toContain('/sources/')
    write(join(app, 'sources/main.ts'), 'export {}')
    expect(text()).toBe('# The work files of the canvas\n/.canvas/\n')
    expect(planOf().notes.join('\n')).toContain('The app has a sources/ with files already')
    write(join(app, '.gitignore'), 'sources\n.canvas\n')
    expect(text()).toBe('')
    expect(planOf().notes.join('\n')).not.toContain('.gitignore')
  })

  test('a file that the tool cannot change safely: a note with the lines, and no write', () => {
    const app = makeApp()
    const path = posix.join(app, '.gitignore')
    const expectNote = (options: Partial<InitInput>) => {
      const plan = initPlan(inputFor(app, options))
      expect(plan.writes.some((item) => item.path === path)).toBe(false)
      expect(plan.notes.join('\n')).toContain('init cannot change the .gitignore of the app. Add these lines to it: /.canvas/, /sources/')
    }
    expectNote({ real: (at) => (at === path ? '/elsewhere/.gitignore' : at) })
    expectNote({ real: (at) => (at === path ? null : at) })
    const real = diskOf()
    write(path, 'dist\n')
    expectNote({ disk: { ...real, read: (at) => (at === path ? null : real.read(at)) } })
    rmSync(path)
    mkdirSync(path)
    expectNote({})
  })
})

describe('planReport', () => {
  test('each file, the files of a group as one line, the removes, the notes and the next steps; a refusal alone', () => {
    const plan = {
      writes: [
        { path: '/h/src/a.ts', text: '' },
        { path: '/h/canvas/guide/x.md', text: '' },
        { path: '/h/canvas/guide/y/z.md', text: '' },
        { path: '/h/.agents/skills/s/SKILL.md', text: '' },
      ],
      removes: ['/h/canvas/guide/old.md'],
      notes: ['a note'],
      refusals: [],
      next: ['npm run dev'],
    }
    expect(planReport(plan, '/h', 'done', ['/h/canvas/guide', '/h/.agents/skills'])).toBe(
      ['wrote src/a.ts', 'wrote canvas/guide/ (2 files)', 'wrote .agents/skills/ (1 file)', 'removed canvas/guide/old.md', 'a note', '', 'Next:', '  npm run dev'].join('\n'),
    )
    expect(planReport({ ...plan, writes: [], removes: [], next: [] }, '/h', 'done')).toBe('done\na note')
    expect(planReport({ ...plan, refusals: ['no'] }, '/h', 'done')).toBe('no')
  })
})

describe('initCommand and syncCommand with OpenSpec', () => {
  // A clone of the tool, with the package of OpenSpec when `installed`, next
  // to an app.
  function places(installed = true) {
    const tool = makeTool()
    if (installed) writeJson(join(tool, 'node_modules', openspecName, 'package.json'), { name: openspecName, version: '2.3.0', bin: { openspec: 'bin/openspec.js' } })
    return { tool, app: makeApp() }
  }

  const configOf = (app: string) => join(app, 'openspec/config.yaml')
  const skillOf = (app: string) => join(app, '.agents/skills/openspec/SKILL.md')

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
    const { tool, app } = places()
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, '@acme/ui', noPlugin, [], runner)).toBe(0)
    expect(calls).toEqual([{ args: ['init', '--tools', 'agents', '--scope', 'project'], cwd: app, config: true }])
    expect(read(configOf(app))).toContain('stories/<flow>.md')
    expect(read(skillOf(app))).toMatch(/`node \S*bin\/canvas\.js openspec list`/)
    expect(said()).toContain('wrote openspec/config.yaml')
    expect(said()).toContain('OpenSpec is set up')
    for (const place of ['sources/', 'context.md', 'stories/', 'src/screens/', 'openspec/ (node ']) expect(said()).toContain(place)
    expect(said()).toContain('Ask the agent for a screen, or first for the stories of a flow')
    expect(said()).toContain('a transcript or notes in sources/')
  })

  test('a second init and a second sync run no OpenSpec and change nothing', () => {
    const { tool, app } = places()
    const said = quiet()
    const first = fakeRunner()
    initCommand(tool, app, '@acme/ui', noPlugin, [], first.runner)
    const before = snapshot(app)
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, null, noPlugin, [], runner)).toBe(0)
    expect(syncCommand(tool, app)).toBe(0)
    expect(syncCommand(tool, app)).toBe(0)
    expect(calls).toEqual([])
    expect(snapshot(app)).toEqual(before)
    expect(said()).toContain('The app is set up; nothing changed.')
    expect(said()).not.toContain('OpenSpec is not set up')
  })

  describe('--agent', () => {
    const skill = (app: string, text = '---\nname: openspec\ndescription: D.\n---\n`openspec list`\n') => {
      const runner: OpenspecRunner = () => {
        write(skillOf(app), text)
        return { ok: true, output: '' }
      }
      return runner
    }

    test('a folder and a file get the stubs of the two kinds and the block; sync keeps them', () => {
      const { tool, app } = places()
      quiet()
      expect(initCommand(tool, app, '@acme/ui', noPlugin, ['.bot', 'BOT.md'], skill(app))).toBe(0)
      expect(JSON.parse(read(join(app, 'agents.json')))).toEqual({ skills: ['.bot/skills'], instructions: ['BOT.md'] })
      expect(read(join(app, '.bot/skills/canvas-screen/SKILL.md'))).toContain('](../../../canvas/guide/skills/canvas-screen/SKILL.md)')
      expect(read(join(app, '.bot/skills/openspec/SKILL.md'))).toContain('](../../../.agents/skills/openspec/SKILL.md)')
      expect(read(join(app, 'BOT.md'))).toContain(blockStart)
      const before = snapshot(app)
      expect(syncCommand(tool, app)).toBe(0)
      expect(snapshot(app)).toEqual(before)
      rmSync(join(app, '.bot'), { recursive: true })
      expect(syncCommand(tool, app)).toBe(0)
      expect(snapshot(app)).toEqual(before)
    })

    test('a second init adds an agent to the first', () => {
      const { tool, app } = places()
      quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, ['.bot'], skill(app))
      expect(initCommand(tool, app, null, noPlugin, ['claude'], skill(app), () => new Map([['claude', '.claude/skills']]))).toBe(0)
      expect(JSON.parse(read(join(app, 'agents.json')))).toEqual({ skills: ['.bot/skills', '.claude/skills'], instructions: ['CLAUDE.md'] })
      expect(read(join(app, 'CLAUDE.md'))).toContain(blockStart)
    })

    test('an unknown agent stops the command before it writes', () => {
      const { tool, app } = places()
      quiet()
      expect(initCommand(tool, app, '@acme/ui', noPlugin, ['.bot', 'nope'], skill(app), () => new Map())).toBe(1)
      expect(existsSync(join(app, 'canvas'))).toBe(false)
      expect(existsSync(join(app, '.bot'))).toBe(false)
    })

    test('a folder of an agent that comes later gets the stubs at the next sync', () => {
      const { tool, app } = places()
      quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, [], skill(app))
      mkdirSync(join(app, '.later/skills'), { recursive: true })
      syncCommand(tool, app)
      for (const name of ['canvas-screen', 'openspec']) expect(existsSync(join(app, `.later/skills/${name}/SKILL.md`))).toBe(true)
    })

    test('a skill of the user stays, a stub whose skill is gone goes out', () => {
      const { tool, app } = places()
      quiet()
      write(join(app, '.bot/skills/openspec/SKILL.md'), 'mine')
      // As Git checks a link out on Windows.
      write(join(app, '.file/skills/openspec'), '../../.agents/skills/openspec')
      write(join(app, '.file/skills/canvas-screen'), 'x')
      initCommand(tool, app, '@acme/ui', noPlugin, ['.bot'], skill(app))
      expect(read(join(app, '.bot/skills/openspec/SKILL.md'))).toBe('mine')
      expect(read(join(app, '.file/skills/openspec'))).toContain('.agents')
      expect(existsSync(join(app, '.file/skills/canvas-apply/SKILL.md'))).toBe(true)
      const stub = join(app, '.bot/skills/openspec-old/SKILL.md')
      write(stub, '---\nname: openspec-old\ndescription: D.\n---\n\nThis is a stub. The skill is `x`.\n')
      syncCommand(tool, app)
      expect(existsSync(dirname(stub))).toBe(false)
    })

    test('a user skill, a folder with a file of the user, and a skill of an OpenSpec of the user stay', () => {
      const { tool, app } = places()
      quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, ['.bot'], skill(app))
      const stub = read(join(app, '.bot/skills/openspec/SKILL.md'))
      write(join(app, '.bot/skills/openspec-mine/SKILL.md'), '---\nname: openspec-mine\ndescription: D.\n---\nMine.\n')
      write(join(app, '.bot/skills/openspec-two/SKILL.md'), stub)
      write(join(app, '.bot/skills/openspec-two/notes.md'), 'mine')
      mkdirSync(join(app, '.bot/skills/openspec-own'))
      write(join(app, '.agents/skills/openspec-own/SKILL.md'), '---\nname: openspec-own\ndescription: D.\n---\n`openspec list`\n')
      write(configOf(app), 'schema: mine\n')
      const before = snapshot(app)
      expect(syncCommand(tool, app)).toBe(0)
      expect(snapshot(app)).toEqual(before)
    })

    test('the report names the places; a second run changes nothing', () => {
      const { tool, app } = places()
      const said = quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, ['.bot', 'BOT.md'], skill(app))
      expect(said()).toContain('The agents: skills in .agents/skills, .bot/skills; instructions in AGENTS.md, BOT.md.')
      vi.mocked(console.log).mockClear()
      expect(initCommand(tool, app, null, noPlugin, ['.bot'], skill(app))).toBe(0)
      expect(said()).toContain('nothing changed')
    })

    test('refuses a folder of the canvas and a path that is not a folder, before it writes', () => {
      const { tool, app } = places()
      quiet()
      write(join(app, '.rules'), 'x')
      mkdirSync(join(app, 'DIR.md'))
      for (const value of ['canvas/guide', 'canvas/guide/skills', './canvas', 'canvas/AGENTS.md', '.rules', '.rules/x', 'DIR.md']) {
        expect(initCommand(tool, app, '@acme/ui', noPlugin, [value], skill(app)), value).toBe(1)
      }
      expect(existsSync(join(app, 'canvas'))).toBe(false)
    })

    test('sync leaves out a place of agents.json where it cannot write, and says so', () => {
      const { tool, app } = places()
      const said = quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, [], skill(app))
      write(join(app, '.rules'), 'x')
      writeJson(join(app, 'agents.json'), { skills: ['.rules/skills', 'canvas/guide/skills'], instructions: ['canvas/AGENTS.md'] })
      const before = snapshot(app)
      expect(syncCommand(tool, app)).toBe(0)
      expect(snapshot(app)).toEqual(before)
      expect(said()).toContain('.rules is a file, not a folder')
    })

    test('an agents.json that is not valid stops the command', () => {
      const { tool, app } = places()
      quiet()
      initCommand(tool, app, '@acme/ui', noPlugin, [], skill(app))
      write(join(app, 'agents.json'), 'x')
      expect(() => syncCommand(tool, app)).toThrow('agents.json')
    })

    test.runIf(process.platform !== 'win32')('a place behind a link in the app is written once, and no stub through a link of the user', () => {
      const { tool, app } = places()
      quiet()
      const away = tempFolder()
      write(join(away, 'SKILL.md'), 'mine')
      mkdirSync(join(app, '.agents/skills'), { recursive: true })
      mkdirSync(join(app, '.bot/skills'), { recursive: true })
      mkdirSync(join(app, 'a/b'), { recursive: true })
      symlinkSync(join(app, '.agents/skills'), join(app, 'a/b/skills'))
      symlinkSync(away, join(app, '.bot/skills/canvas-screen'))
      symlinkSync(join(away, 'none'), join(app, '.bot/skills/openspec'))
      expect(initCommand(tool, app, '@acme/ui', noPlugin, ['a/b'], skill(app))).toBe(0)
      expect(read(join(app, '.agents/skills/canvas-screen/SKILL.md'))).toContain('](../../../canvas/guide/')
      expect(read(join(away, 'SKILL.md'))).toBe('mine')
      expect(existsSync(join(app, '.bot/skills/canvas-apply/SKILL.md'))).toBe(true)
    })

    test.runIf(process.platform !== 'win32')('nothing is written through a link out of the app', () => {
      const { tool, app } = places()
      quiet()
      const away = tempFolder()
      mkdirSync(join(away, 'skills'))
      for (const name of ['.away', '.claude', '.github']) symlinkSync(away, join(app, name))
      symlinkSync(join(away, 'BOT.md'), join(app, 'BOT.md'))
      for (const value of ['.away', 'BOT.md']) expect(initCommand(tool, app, '@acme/ui', noPlugin, [value], skill(app)), value).toBe(1)
      expect(initCommand(tool, app, '@acme/ui', noPlugin, [], skill(app))).toBe(0)
      writeJson(join(app, 'agents.json'), { skills: ['.away/x/skills'], instructions: ['BOT.md', '.away/X.md'] })
      expect(syncCommand(tool, app)).toBe(0)
      expect(filesBelow(diskOf(), away)).toEqual([])
      expect(existsSync(join(away, 'BOT.md'))).toBe(false)
    })
  })

  test('sync rewrites the skills that OpenSpec wrote again, and never sets OpenSpec up', () => {
    const { tool, app } = places()
    const said = quiet()
    initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner(false).runner)
    rmSync(join(app, 'openspec'), { recursive: true })
    vi.mocked(console.log).mockClear()
    expect(syncCommand(tool, app)).toBe(0)
    expect(existsSync(skillOf(app))).toBe(false)
    expect(existsSync(join(app, 'openspec'))).toBe(false)
    expect(said()).not.toContain('OpenSpec')
    initCommand(tool, app, null, noPlugin, [], fakeRunner().runner)
    write(skillOf(app), '`openspec list`\n')
    expect(syncCommand(tool, app)).toBe(0)
    expect(read(skillOf(app))).toContain('bin/canvas.js openspec list`')
  })

  test('sync rewrites the skills of a setup of the tool also when the user wrote a different config', () => {
    const { tool, app } = places()
    quiet()
    initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner().runner)
    write(configOf(app), 'schema: mine\n')
    // As after a change from an installed tool to a clone.
    write(skillOf(app), '`npx canvas openspec list`\n')
    expect(syncCommand(tool, app)).toBe(0)
    expect(read(skillOf(app))).toContain('bin/canvas.js openspec list`')
    expect(read(configOf(app))).toBe('schema: mine\n')
  })

  test('init and sync leave the skills of a app that set up OpenSpec itself', () => {
    // A complete setup, and an incomplete one.
    for (const name of ['openspec', 'openspec-propose']) {
      const { tool, app } = places()
      quiet()
      const skill = join(app, '.agents/skills', name, 'SKILL.md')
      write(configOf(app), 'schema: spec-driven\n')
      write(skill, '`openspec list`\n')
      const { calls, runner } = fakeRunner()
      expect(initCommand(tool, app, '@acme/ui', noPlugin, [], runner)).toBe(0)
      expect(syncCommand(tool, app)).toBe(0)
      expect(calls).toEqual([])
      expect(read(skill)).toBe('`openspec list`\n')
    }
  })

  test('init and sync rewrite only the skill that calls the tool in a app that set up OpenSpec itself', () => {
    const { tool, app } = places()
    quiet()
    const other = join(app, '.agents/skills/openspec-propose/SKILL.md')
    write(configOf(app), 'schema: spec-driven\n')
    write(other, '`openspec list`\n')
    for (const command of [() => initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner().runner), () => syncCommand(tool, app)]) {
      write(skillOf(app), '`npx canvas openspec list`\n')
      expect(command()).toBe(0)
      expect(read(skillOf(app))).toContain('bin/canvas.js openspec list`')
      expect(read(other)).toBe('`openspec list`\n')
    }
  })

  test('sync leaves the skills of the own OpenSpec of a app, when the tool has no package', () => {
    const { tool, app } = places(false)
    quiet()
    initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner().runner)
    write(skillOf(app), '`openspec list`\n')
    expect(syncCommand(tool, app)).toBe(0)
    expect(read(skillOf(app))).toBe('`openspec list`\n')
  })

  test.runIf(canLock)('sync prints its report also when a skill cannot be written', () => {
    const { tool, app } = places()
    const said = quiet()
    initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner().runner)
    write(skillOf(app), '`openspec list`\n')
    chmodSync(skillOf(app), 0o444)
    write(join(app, 'canvas/guide/requests.md'), 'older\n')
    vi.mocked(console.log).mockClear()
    expect(syncCommand(tool, app)).toBe(0)
    expect(said()).toContain('wrote canvas/guide/')
    expect(said()).toContain('SKILL.md')
  })

  test('an openspec/ that the app has already: a note, no run, and no change of it', () => {
    const { tool, app } = places()
    write(join(app, 'openspec/AGENTS.md'), 'older')
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, '@acme/ui', noPlugin, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(filesBelow(diskOf(), join(app, 'openspec'))).toEqual(['AGENTS.md'])
    expect(said()).toContain('canvas.js openspec init in a terminal')
    expect(said()).toContain('OpenSpec is not set up')
  })

  test('OpenSpec that fails is a note with its output, and the next init tries again', () => {
    const { tool, app } = places()
    const said = quiet()
    expect(initCommand(tool, app, '@acme/ui', noPlugin, [], fakeRunner(false, 'no space left').runner)).toBe(0)
    expect(said()).toContain('OpenSpec is not set up: no space left')
    expect(said()).toContain('what the system does: OpenSpec is not set up')
    expect(existsSync(join(app, 'canvas/AGENTS.md'))).toBe(true)
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, null, noPlugin, [], runner)).toBe(0)
    expect(calls.length).toBe(1)
    expect(read(skillOf(app))).toContain('canvas.js openspec list')
  })

  test('a runner that throws, and a config that cannot be written, are notes too', () => {
    const { tool, app } = places()
    const said = quiet()
    const broken: OpenspecRunner = () => {
      throw new Error('the runner broke')
    }
    expect(initCommand(tool, app, '@acme/ui', noPlugin, [], broken)).toBe(0)
    expect(said()).toContain('OpenSpec is not set up: the runner broke')
    const other = places()
    write(join(other.app, 'openspec'), 'a file')
    const { calls, runner } = fakeRunner()
    vi.mocked(console.log).mockClear()
    expect(initCommand(other.tool, other.app, '@acme/ui', noPlugin, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(read(join(other.app, 'openspec'))).toBe('a file')
    expect(said()).toContain('OpenSpec is not set up: ')
  })

  test('with no package: one note with the install line, and no run', () => {
    const { tool, app } = places(false)
    const said = quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, '@acme/ui', noPlugin, [], runner)).toBe(0)
    expect(calls).toEqual([])
    expect(existsSync(join(app, 'openspec'))).toBe(false)
    expect(said().split(missingText({ disk: diskOf(), tool, project: app })).length).toBe(2)
    expect(said()).toContain('what the system does: OpenSpec is not set up')
  })

  test('a plan with a refusal runs no step', () => {
    const { tool, app } = places()
    quiet()
    const { calls, runner } = fakeRunner()
    expect(initCommand(tool, app, '@acme/none', noPlugin, [], runner)).toBe(1)
    expect(calls).toEqual([])
    expect(existsSync(join(app, 'openspec'))).toBe(false)
    expect(syncCommand(tool, app)).toBe(1)
  })
})
