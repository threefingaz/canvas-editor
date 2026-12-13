import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest'
import { diskOf, filesBelow, type Disk } from './disk.ts'
import { canLock, plainDisk } from './disk-fixtures.ts'
import {
  configMark,
  configText,
  installStep,
  localizedSkill,
  missingText,
  openspecBin,
  openspecCall,
  openspecCommands,
  openspecEnv,
  openspecName,
  openspecPackage,
  openspecSteps,
  openspecVersion,
  rewriteSkills,
  runOpenspec,
  setUpOpenspec,
  setupOf,
  skillRewrites,
  toolRun,
} from './openspec.ts'
import { slashes, toolRoot } from './project.ts'
import { template } from './template.ts'

// Where the screens are, as `canvas init` says it.
const screens = 'src/screens/<flow>/<name>.tsx'

const manifest = (version: string) => JSON.stringify({ name: openspecName, version, bin: { openspec: 'bin/openspec.js' } })

describe('openspecPackage', () => {
  const tool = '/work/app/node_modules/canvas-editor'

  test('finds the package next to the tool, in its own node_modules', () => {
    const folder = `${tool}/node_modules/${openspecName}`
    const found = openspecPackage(plainDisk({ [`${folder}/package.json`]: manifest('2.3.0') }), tool)
    expect(found?.folder).toBe(folder)
    expect(found?.packageJson).toMatchObject({ version: '2.3.0' })
  })

  test('finds the package that npm hoisted to the app', () => {
    const folder = `/work/app/node_modules/${openspecName}`
    expect(openspecPackage(plainDisk({ [`${folder}/package.json`]: manifest('2.3.0') }), tool)?.folder).toBe(folder)
  })

  test('the package next to the tool wins over the one of the app', () => {
    const disk = plainDisk({
      [`/work/app/node_modules/${openspecName}/package.json`]: manifest('9.0.0'),
      [`${tool}/node_modules/${openspecName}/package.json`]: manifest('2.3.0'),
    })
    expect(openspecPackage(disk, tool)?.packageJson).toMatchObject({ version: '2.3.0' })
  })

  test('is null with no package, and with a package.json that is not valid', () => {
    expect(openspecPackage(plainDisk({}), tool)).toBeNull()
    expect(openspecPackage(plainDisk({ [`/work/app/node_modules/${openspecName}/package.json`]: '{' }), tool)).toBeNull()
  })
})

describe('openspecBin', () => {
  test('gives the absolute path of a bin that is a map', () => {
    expect(openspecBin({ bin: { openspec: './bin/openspec.js' } }, '/a/pkg')).toBe('/a/pkg/bin/openspec.js')
  })

  test('gives the absolute path of a bin that is a text', () => {
    expect(openspecBin({ bin: 'cli.js' }, '/a/pkg')).toBe('/a/pkg/cli.js')
  })

  test('is null with no bin of that name', () => {
    for (const data of [null, 'text', {}, { bin: { other: 'x.js' } }, { bin: { openspec: 3 } }]) {
      expect(openspecBin(data, '/a/pkg')).toBeNull()
    }
  })
})

describe('openspecEnv', () => {
  test('gives OpenSpec a home folder of its own, and keeps the other variables', () => {
    const user = { PATH: '/bin', HOME: '/home/a', USERPROFILE: '/home/a', XDG_CONFIG_HOME: '/home/a/.config', XDG_STATE_HOME: '/home/a/state', CODEX_HOME: '/home/a/.codex', ZDOTDIR: '/home/a/zsh', CLAUDE_CONFIG_DIR: '/home/a/c', GROK_HOME: '/home/a/g', PROFILE: '/home/a/p.ps1', APPDATA: '/home/a/r', OPENSPEC_TELEMETRY: '1' }
    const folder = '/work/app/.canvas/openspec'
    expect(openspecEnv(user, '/work/app')).toEqual({
      PATH: '/bin',
      OPENSPEC_TELEMETRY: '0',
      OPENSPEC_NO_UPDATE_CHECK: '1',
      OPENSPEC_SKILLS_SCOPE: 'project',
      HOME: `${folder}/home`,
      USERPROFILE: `${folder}/home`,
      APPDATA: `${folder}/home/AppData/Roaming`,
      LOCALAPPDATA: `${folder}/home/AppData/Local`,
      XDG_CONFIG_HOME: `${folder}/config`,
      XDG_DATA_HOME: `${folder}/data`,
      XDG_STATE_HOME: `${folder}/state`,
      GIT_CONFIG_GLOBAL: '/home/a/.gitconfig',
    })
  })

  test('Git keeps a global config that the user named', () => {
    expect(openspecEnv({ HOME: '/home/a', GIT_CONFIG_GLOBAL: '/g' }, '/w').GIT_CONFIG_GLOBAL).toBe('/g')
    expect(openspecEnv({ USERPROFILE: 'C:/Users/a' }, '/w').GIT_CONFIG_GLOBAL).toBe('C:/Users/a/.gitconfig')
  })

  test('on Windows a name has no case, and on other systems it has', () => {
    const user = { Path: 'C:/bin', UserProfile: 'C:/Users/a', AppData: 'C:/r', LocalAppData: 'C:/l', Codex_Home: 'C:/c', Profile: 'C:/p' }
    const env = openspecEnv(user, 'C:/w', true)
    expect(Object.keys(env).filter((name) => name !== name.toUpperCase())).toEqual([])
    expect(env).toMatchObject({ PATH: 'C:/bin', USERPROFILE: 'C:/w/.canvas/openspec/home', GIT_CONFIG_GLOBAL: 'C:/Users/a/.gitconfig' })
    expect(env).not.toHaveProperty('CODEX_HOME')
    expect(env).not.toHaveProperty('PROFILE')
    expect(openspecEnv(user, '/w', false)).toMatchObject(user)
  })

  test('does not change the environment that it gets', () => {
    const env = { OPENSPEC_TELEMETRY: '1' }
    openspecEnv(env, '/work')
    expect(env).toEqual({ OPENSPEC_TELEMETRY: '1' })
  })
})

describe('missingText', () => {
  test('names the install line and the command to run after it', () => {
    const text = missingText({ disk: plainDisk({}), project: '/h', tool: '/h/node_modules/canvas-editor' })
    expect(text).toContain(`npm install -D ${openspecName}@`)
    expect(text).toContain('npx canvas init')
  })

  test('a clone installs its own packages: a package of the app is not found from its folder', () => {
    expect(installStep('/work/canvas-editor')).toBe('npm install in the folder of the tool, /work/canvas-editor')
    expect(missingText({ disk: plainDisk({}), project: '/h', tool: '/work/canvas-editor' })).not.toContain('npm install -D')
  })
})

describe('toolRun', () => {
  const run = (tool: string, project: string, files: Record<string, string> = {}) => toolRun({ disk: plainDisk(files), tool, project })

  test('an installed tool runs as npx canvas, also from a package of a repository and through a link', () => {
    expect(run('/w/app/node_modules/canvas-editor', '/w/app')).toBe('npx canvas')
    expect(run('/r/node_modules/canvas-editor', '/r/packages/app')).toBe('npx canvas')
    expect(run('/w/canvas-editor', '/w/app', { '/w/app/node_modules/canvas-editor/package.json': '{}' })).toBe('npx canvas')
  })

  test('a clone runs by its path from the root of the app', () => {
    expect(run('/w/canvas-editor', '/w/app')).toBe('node ../canvas-editor/bin/canvas.js')
  })

  test('a path with a space is in quotes', () => {
    expect(run('/w/my tools/editor', '/w/app')).toBe('node "../my tools/editor/bin/canvas.js"')
    expect(run('/w/Инструменты', '/w/app')).toBe('node ../Инструменты/bin/canvas.js')
  })

  test('a clone on a different drive of Windows keeps its absolute path', () => {
    expect(run('D:/canvas-editor', 'C:/app')).toBe('node "D:/canvas-editor/bin/canvas.js"')
  })
})

describe('openspecCall', () => {
  const installed = { folder: '/w/app/node_modules/@fission-ai/openspec', packageJson: { bin: { openspec: './bin/openspec.js' } } }
  const at = { disk: plainDisk({}), env: { PATH: '/bin' }, project: '/w/app', tool: '/w/app/node_modules/canvas-editor' }

  test('runs the bin with Node, in the root of the app, with the environment of the project', () => {
    expect(openspecCall(installed, ['list', '--json'], at)).toEqual({
      kind: 'run',
      file: process.execPath,
      args: ['/w/app/node_modules/@fission-ai/openspec/bin/openspec.js', 'list', '--json'],
      cwd: '/w/app',
      env: openspecEnv({ PATH: '/bin' }, '/w/app'),
    })
  })

  test('with no package, or a package with no bin, says how to install it', () => {
    const missing = { kind: 'fail', message: missingText(at) }
    expect(openspecCall(null, ['list'], at)).toEqual(missing)
    expect(openspecCall({ ...installed, packageJson: {} }, ['list'], at)).toEqual(missing)
  })

  test('refuses a command whose only purpose is to change the machine of the user', () => {
    const line = (command: string) => expect.stringContaining(`npx ${openspecName}@${openspecVersion} ${command}`)
    for (const args of [['install'], ['--no-color', 'install', '2.3.0']]) {
      expect(openspecCall(installed, args, at)).toEqual({ kind: 'fail', message: line('install') })
    }
    expect(openspecCall(installed, ['completion', 'install', 'zsh'], at)).toEqual({ kind: 'fail', message: line('completion install') })
    expect(openspecCall(installed, ['completion', 'uninstall', '-y'], at)).toEqual({ kind: 'fail', message: line('completion uninstall') })
    for (const args of [['install', '--help'], ['completion', 'install', '-h'], ['completion', 'generate', 'zsh'], ['new', 'change', 'install'], ['show', 'install'], ['installs']]) {
      expect(openspecCall(installed, args, at).kind).toBe('run')
    }
  })
})

describe('localizedSkill', () => {
  const local = (text: string) => localizedSkill(text, 'npx canvas openspec')

  test('a call in a code block', () => {
    expect(local('```bash\n   openspec status --change "<name>" --json\n```\n')).toBe(
      '```bash\n   npx canvas openspec status --change "<name>" --json\n```\n',
    )
  })

  test('a call in inline code, also two in one line, with a placeholder or with an option', () => {
    expect(local('Run `openspec config profile`, then `openspec update`.')).toBe(
      'Run `npx canvas openspec config profile`, then `npx canvas openspec update`.',
    )
    expect(local('`openspec <command> --help`')).toBe('`npx canvas openspec <command> --help`')
    expect(local('`openspec --version`')).toBe('`npx canvas openspec --version`')
  })

  test('a call in a sentence, also between parentheses', () => {
    expect(local('Use the graph (openspec status --json) for it.')).toBe('Use the graph (npx canvas openspec status --json) for it.')
  })

  test('in the head only the permission of the shell changes', () => {
    const head = (bash: string) =>
      `---\nname: openspec\ndescription: When the user says "openspec propose" or "openspec archive".\nallowed-tools: Bash(${bash}:*)\ncompatibility: Requires openspec CLI.\n---\n\nText.\n`
    expect(local(head('openspec'))).toBe(head('npx canvas openspec'))
    expect(local(head('openspec').replaceAll('\n', '\r\n'))).toBe(head('npx canvas openspec').replaceAll('\n', '\r\n'))
  })

  test('a permission that YAML does not read as it is goes into quotes', () => {
    const head = (value: string) => `---\nallowed-tools: ${value}\n---\n`
    const bare = head('Bash(openspec:*)')
    for (const path of ["../it's a: b", '../a #b']) {
      const command = `node "${path}/bin/canvas.js" openspec`
      const once = localizedSkill(bare, command)
      expect(once).toBe(head(`'Bash(${command.replaceAll("'", "''")}:*)'`))
      expect(localizedSkill(once, command)).toBe(once)
      expect(localizedSkill(once, 'npx canvas openspec')).toBe(head('Bash(npx canvas openspec:*)'))
    }
  })

  test('a path, the name of a skill or a file, and the plain word stay', () => {
    for (const text of [
      'See `openspec/changes/` and `openspec/config.yaml`.',
      'Use `openspec-propose`, /openspec-archive-change or `openspec`.',
      'The file `.openspec.yaml` and `no_openspec_root`.',
      'The openspec tool, and openspec newer than that.',
      'npm install @fission-ai/openspec update',
    ]) {
      expect(local(text)).toBe(text)
    }
  })

  test('the command of a clone', () => {
    expect(localizedSkill('`openspec list`', 'node ../canvas-editor/bin/canvas.js openspec')).toBe('`node ../canvas-editor/bin/canvas.js openspec list`')
  })

  test('a second run changes nothing, and a different command takes the place of the first', () => {
    const text = '---\nallowed-tools: Bash(openspec:*)\n---\n`openspec list`, then (openspec show "a")\n'
    const commands = [
      'npx canvas openspec',
      'node bin/canvas.js openspec',
      'node "../my tools/bin/canvas.js" openspec',
      'node D:/$&/bin/canvas.js openspec',
      'node ../t/bin/canvas.js openspec',
      'node "../my t/bin/canvas.js" openspec',
    ]
    for (const command of commands) {
      const once = localizedSkill(text, command)
      expect(once).toContain(`\`${command} list\``)
      expect(once).toContain(`Bash(${command}:*)`)
      expect(localizedSkill(once, command)).toBe(once)
      for (const next of commands) expect(localizedSkill(once, next)).toBe(localizedSkill(text, next))
    }
  })

  test('the prose before a call that is rewritten already stays', () => {
    expect(local('With node installed, run node ../x/bin/canvas.js openspec list.')).toBe('With node installed, run npx canvas openspec list.')
  })
})

describe('skillRewrites', () => {
  const bare = '`openspec list`\n'
  const local = '`npx canvas openspec list`\n'
  const ours = { '/h/openspec/config.yaml': `# ${configMark}\n` }

  // A disk of plain files with their folders. `links` gives the real folder
  // of a link.
  function disk(files: Record<string, string>, links: Record<string, string> = {}) {
    const real = (path: string) => {
      const link = Object.keys(links).find((from) => path === from || path.startsWith(`${from}/`))
      return link === undefined ? path : `${links[link]}${path.slice(link.length)}`
    }
    const below = (folder: string) => [...Object.keys(files), ...Object.keys(links)].filter((path) => path.startsWith(`${folder}/`))
    const entries = (path: string) => {
      const names = new Set([
        ...below(path).map((file) => file.slice(path.length + 1).split('/')[0]),
        ...below(real(path)).map((file) => file.slice(real(path).length + 1).split('/')[0]),
      ])
      return names.size === 0 ? null : [...names]
    }
    return { read: (path: string) => files[real(path)] ?? null, entries, folder: (path: string) => entries(path) !== null, real }
  }

  test('gives each Markdown file of the skills of OpenSpec that differs, in the folder of each agent', () => {
    const at = disk({
      ...ours,
      '/h/.agents/skills/openspec/SKILL.md': bare,
      '/h/.agents/skills/openspec/references/a.md': bare,
      '/h/.agents/skills/openspec/references/a.txt': bare,
      '/h/.agents/skills/openspec-propose/SKILL.md': local,
      '/h/.agents/skills/canvas-check/SKILL.md': bare,
      '/h/.agents/skills/.openspec-target': bare,
      '/h/.claude/skills/openspec-apply/SKILL.md': bare,
      '/h/.kiro/skills/openspec/SKILL.md': bare,
      '/h/node_modules/skills/openspec/SKILL.md': bare,
      '/h/openspec/specs/a.md': bare,
    })
    expect(skillRewrites(at, '/h', 'npx canvas openspec')).toEqual([
      { path: '/h/.agents/skills/openspec/SKILL.md', text: local },
      { path: '/h/.agents/skills/openspec/references/a.md', text: local },
      { path: '/h/.claude/skills/openspec-apply/SKILL.md', text: local },
      { path: '/h/.kiro/skills/openspec/SKILL.md', text: local },
    ])
  })

  test('a file behind a link is written one time, and one outside the app never', () => {
    const at = disk(
      { ...ours, '/h/.agents/skills/openspec/SKILL.md': bare, '/home/a/skills/openspec-x/SKILL.md': bare },
      { '/h/.claude/skills/openspec': '/h/.agents/skills/openspec', '/h/.claude/skills/openspec-x': '/home/a/skills/openspec-x' },
    )
    expect(skillRewrites(at, '/h', 'npx canvas openspec')).toEqual([{ path: '/h/.agents/skills/openspec/SKILL.md', text: local }])
  })

  test('with no config of the tool, only a file that calls the tool already or that a call wrote', () => {
    const path = (name: string) => `/h/.agents/skills/${name}/SKILL.md`
    for (const call of ['npx canvas openspec', 'node ../t/bin/canvas.js openspec', 'node "../my t/bin/canvas.js" openspec']) {
      const at = disk({
        '/h/openspec/config.yaml': 'mine',
        [path('openspec')]: bare,
        [path('openspec-a')]: `\`${call} list\`\n`,
        [path('openspec-b')]: bare,
      })
      const paths = (written?: (real: string) => boolean) =>
        skillRewrites(at, '/h', 'node x/bin/canvas.js openspec', written).map((write) => write.path)
      expect(paths()).toEqual([path('openspec-a')])
      expect(paths((real) => real === path('openspec-b'))).toEqual([path('openspec-a'), path('openspec-b')])
    }
  })

  test('gives nothing with no skills', () => {
    expect(skillRewrites(disk({}), '/h', 'npx canvas openspec')).toEqual([])
  })
})

describe('setupOf', () => {
  const tool = '/h/node_modules/canvas-editor'
  const packageFile = { [`/h/node_modules/${openspecName}/package.json`]: manifest('2.3.0') }
  const config = { '/h/openspec/config.yaml': `# ${configMark}\n` }
  const own = { '/h/openspec/config.yaml': 'schema: spec-driven\n' }
  const installed = { folder: `/h/node_modules/${openspecName}`, packageJson: JSON.parse(manifest('2.3.0')) }
  const ready = { kind: 'ready', installed }
  const skill = { '/h/.agents/skills/openspec/SKILL.md': 'x' }
  const init = (tools: string) => ({ kind: 'init', installed, args: ['init', '--tools', tools, '--scope', 'project'] })
  const setup = (files: Record<string, string>, folders: string[] = []) =>
    setupOf(
      {
        ...plainDisk(files),
        entries: (path) => plainDisk(files).entries(path) ?? (folders.includes(path) ? [] : null),
      },
      tool,
      '/h',
    )

  test('no package, or one with no bin, is missing', () => {
    expect(setup({ ...config, ...skill })).toEqual({ kind: 'missing' })
    expect(setup({ [`/h/node_modules/${openspecName}/package.json`]: '{}' })).toEqual({ kind: 'missing' })
  })

  test('a config and the skill are ready', () => {
    for (const at of [config, own]) expect(setup({ ...packageFile, ...at, ...skill })).toEqual(ready)
    expect(setup({ ...packageFile, '/h/openspec/config.yml': '', ...skill })).toEqual(ready)
  })

  test('a config with no skill, and a skill with no config, get init again', () => {
    expect(setup({ ...packageFile, ...config })).toEqual(init('agents'))
    expect(setup({ ...packageFile, ...skill })).toEqual(init('agents'))
  })

  test('a new project gets init for the shared folder, also with a folder of a different agent', () => {
    expect(setup(packageFile)).toEqual(init('agents'))
    expect(setup(packageFile, ['/h/.claude'])).toEqual(init('agents'))
    expect(setup(packageFile, ['/h/.github'])).toEqual(init('agents'))
  })

  test('an openspec/ that the tool did not make gets no init: OpenSpec deletes the files of its older versions', () => {
    const cases: Record<string, string>[] = [own, { '/h/openspec/AGENTS.md': 'older' }, { '/h/openspec/specs/a/spec.md': '', ...skill }]
    for (const files of cases) {
      expect(setup({ ...packageFile, ...files })).toEqual({ kind: 'own', installed })
    }
    // Only the files that keep the folders: nothing to lose.
    expect(setup({ ...packageFile, '/h/openspec/specs/.gitkeep': '' })).toEqual(init('agents'))
  })
})

describe('configText', () => {
  test('the paths from the root of the app, the command, the project scope and the three rule lists', () => {
    const place = { disk: plainDisk({}), project: '/h', tool: '/h/node_modules/canvas-editor' }
    const config = configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), place, screens)
    expect(config).toMatch(/^schema: spec-driven$/m)
    expect(config).toMatch(/^skillsScope: project$/m)
    expect(config).toContain(` ${screens}.`)
    expect(config).toContain(' stories/<flow>.md')
    expect(config).toContain('`npx canvas openspec <command>`')
    expect(config).toContain(': context.md, in the')
    expect(config).toContain('When context.md or a story file is not')
    for (const name of ['proposal', 'specs', 'design']) expect(config).toMatch(new RegExp(`^  ${name}:\\n    - >-$`, 'm'))
    expect(config).not.toContain('{{')
  })
})

describe('openspecSteps', () => {
  const at = { project: '/h', tool: '/h/node_modules/canvas-editor' }
  const templates = { [`${at.tool}/tools/templates/openspec-config.yaml.template`]: 'see {{stories}}\n' }
  const place = (disk: Disk) => ({ ...at, disk })
  const installed = { folder: '/x', packageJson: {} }
  const init = { kind: 'init' as const, installed, args: ['init'] }
  const ready = { kind: 'ready' as const, installed }

  test('missing gives the one note with the install line', () => {
    expect(openspecSteps({ kind: 'missing' }, place(plainDisk({})), screens)).toEqual([{ kind: 'note', text: missingText(place(plainDisk({}))) }])
  })

  test('a config with the rules of the canvas gives no note', () => {
    const text = configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), place(plainDisk(templates)), screens)
    expect(text).toContain(configMark)
    const disk = plainDisk({ ...templates, '/h/openspec/config.yaml': text })
    expect(openspecSteps(init, place(disk), screens).map((step) => step.kind)).toEqual(['run', 'rewrite'])
    expect(openspecSteps(ready, place(disk), screens)).toEqual([{ kind: 'rewrite' }])
  })

  test('an openspec/ of the user gives a note and no run, and writes no config', () => {
    const steps = openspecSteps({ kind: 'own', installed }, place(plainDisk(templates)), screens)
    expect(steps).toEqual([{ kind: 'rewrite' }, { kind: 'note', text: expect.stringContaining('npx canvas openspec init') }])
  })

  test('init writes the config, runs OpenSpec and rewrites the skills, in this sequence', () => {
    expect(openspecSteps(init, place(plainDisk(templates)), screens)).toEqual([
      { kind: 'write', path: '/h/openspec/config.yaml', text: 'see stories\n' },
      { kind: 'run', args: ['init'] },
      { kind: 'rewrite' },
    ])
  })

  test('init keeps a config that is there, and says that it has no rules of the canvas', () => {
    for (const name of ['config.yaml', 'config.yml']) {
      const disk = plainDisk({ ...templates, [`/h/openspec/${name}`]: 'mine' })
      const note = { kind: 'note', text: expect.stringContaining(`openspec/${name} has no rules`) }
      expect(openspecSteps(init, place(disk), screens)).toEqual([{ kind: 'run', args: ['init'] }, { kind: 'rewrite' }, note])
      expect(openspecSteps(ready, place(disk), screens)).toEqual([{ kind: 'rewrite' }, note])
    }
  })
})

describe('rewriteSkills on the disk', () => {
  const folders: string[] = []
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
  })

  function writeConfig(app: string) {
    mkdirSync(`${app}/openspec`, { recursive: true })
    writeFileSync(`${app}/openspec/config.yaml`, `# ${configMark}\n`)
  }

  // Windows permits a link to a folder only with more rights.
  test.runIf(process.platform !== 'win32')('a link to a folder of the app is written one time, and one out of the app never', () => {
    const root = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-links-'))))
    folders.push(root)
    const app = `${root}/app`
    writeConfig(app)
    const write = (path: string) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, '`openspec list`\n')
    }
    write(`${app}/.agents/skills/openspec/SKILL.md`)
    write(`${root}/home/openspec-other/SKILL.md`)
    mkdirSync(`${app}/.claude/skills`, { recursive: true })
    symlinkSync(`${app}/.agents/skills/openspec`, `${app}/.claude/skills/openspec`)
    symlinkSync(`${root}/home/openspec-other`, `${app}/.claude/skills/openspec-other`)
    const { writes, problem } = rewriteSkills({ disk: diskOf(), project: app, tool: `${app}/node_modules/canvas-editor` })
    expect(problem).toBeNull()
    expect(writes).toEqual([{ path: `${app}/.agents/skills/openspec/SKILL.md`, text: '`npx canvas openspec list`\n' }])
    expect(readFileSync(writes[0].path, 'utf8')).toBe(writes[0].text)
    expect(readFileSync(`${root}/home/openspec-other/SKILL.md`, 'utf8')).toBe('`openspec list`\n')
  })

  test.runIf(canLock)('a file that cannot be written does not stop the others', () => {
    const app = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-lock-'))))
    folders.push(app)
    writeConfig(app)
    const path = (name: string) => `${app}/.agents/skills/${name}/SKILL.md`
    for (const name of ['openspec', 'openspec-a', 'openspec-b']) {
      mkdirSync(dirname(path(name)), { recursive: true })
      writeFileSync(path(name), '`openspec list`\n')
    }
    chmodSync(path('openspec-a'), 0o444)
    const { writes, problem } = rewriteSkills({ disk: diskOf(), project: app, tool: `${app}/node_modules/canvas-editor` })
    expect(writes.map((write) => write.path)).toEqual([path('openspec'), path('openspec-b')])
    expect(problem).toContain('openspec-a')
  })
})

// The package can be missing, when it is an optional dependency and the npm
// registry does not have it.
const hasOpenspec = openspecPackage(diskOf(), toolRoot) !== null

describe.runIf(hasOpenspec)('the skills of the installed package', () => {
  const real = (path: string) => slashes(realpathSync(path))
  let app = ''
  let home = ''

  beforeAll(() => {
    home = real(mkdtempSync(join(tmpdir(), 'canvas-openspec-home-')))
    app = real(mkdtempSync(join(tmpdir(), 'canvas-openspec-skills-')))
    run('init', '--tools', 'agents,claude', '--scope', 'project')
  }, 60_000)
  afterAll(() => {
    for (const folder of [app, home]) rmSync(folder, { recursive: true, force: true })
  })

  function run(...args: string[]): string {
    const call = openspecCall(openspecPackage(diskOf(), toolRoot), args, { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: app, tool: toolRoot })
    if (call.kind === 'fail') throw new Error(call.message)
    const result = spawnSync(call.file, call.args, { cwd: call.cwd, env: call.env, encoding: 'utf8', timeout: 60_000 })
    if (result.status !== 0) throw new Error(`${result.stdout}${result.stderr}`)
    return result.stdout
  }

  // The bare calls in the skills on the disk: after the head, the word with
  // an argument. It names no command, thus it finds a call that the list of
  // the tool does not have.
  function bareCalls(): string[] {
    return ['.agents/skills', '.claude/skills'].flatMap((folder) =>
      filesBelow(diskOf(), `${app}/${folder}`)
        .filter((path) => path.endsWith('.md'))
        .flatMap((path) => {
          const text = diskOf().read(`${app}/${folder}/${path}`) ?? ''
          const body = text.replace(/^---\n[\s\S]*?\n---\n/, '')
          return [...(text.match(/Bash\(openspec.*/g) ?? []), ...(body.match(/(?<!canvas )\bopenspec [a-z<-].*/g) ?? [])]
        }),
    )
  }

  test('no bare call is left after the rewrite, and a second rewrite finds nothing', () => {
    expect(bareCalls().length).toBeGreaterThan(0)
    const rewrites = skillRewrites({ ...diskOf(), real }, app, 'npx canvas openspec', () => true)
    // Each Markdown file has a call; the links of `.claude/skills/` add none.
    expect(rewrites.map((write) => write.path).sort()).toEqual(
      filesBelow(diskOf(), `${app}/.agents/skills`)
        .filter((path) => path.endsWith('.md'))
        .map((path) => `${app}/.agents/skills/${path}`)
        .sort(),
    )
    for (const write of rewrites) writeFileSync(write.path, write.text)
    expect(bareCalls()).toEqual([])
    expect(skillRewrites({ ...diskOf(), real }, app, 'npx canvas openspec', () => true)).toEqual([])
  })

  test('init and update write nothing into the home folder', () => {
    run('update')
    run('init', '--tools', 'agents', '--scope', 'global')
    run('update') // the global skills
    expect(readdirSync(home)).toEqual([])
  }, 60_000)

  test('the commands that the rewrite knows are the commands of the CLI', () => {
    const names = [...run('--help').split('Commands:')[1].matchAll(/^ {2}([a-z]+)/gm)].map((match) => match[1])
    expect([...openspecCommands].sort()).toEqual(names.sort())
  }, 60_000)
})

describe.runIf(hasOpenspec)('setUpOpenspec with the installed package', () => {
  let app = ''
  let home = ''

  beforeAll(() => {
    home = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-home-'))))
    app = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-setup-'))))
  })
  afterAll(() => {
    for (const folder of [app, home]) rmSync(folder, { recursive: true, force: true })
  })

  test('sets up an app one time, and OpenSpec gives the agent the context and the rules of the config', () => {
    const place = { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: app, tool: toolRoot }
    const first = setUpOpenspec(place, runOpenspec, screens)
    expect(first).toMatchObject({ ready: true, notes: [expect.stringContaining('OpenSpec is set up')] })
    const path = `${app}/openspec/config.yaml`
    expect(diskOf().read(path)).toBe(configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), place, screens))
    expect(setUpOpenspec(place, () => ({ ok: false, output: 'no run' }), screens)).toEqual({ writes: [], notes: [], ready: true })

    const run = (...args: string[]) => {
      const call = openspecCall(openspecPackage(diskOf(), toolRoot), args, place)
      if (call.kind === 'fail') throw new Error(call.message)
      const result = runOpenspec(call)
      expect(result.ok, result.output).toBe(true)
      return result.output
    }
    run('new', 'change', 'try')
    const said = (artifact: string) => run('instructions', artifact, '--change', 'try').replace(/\s+/g, ' ')
    expect(said('proposal')).toContain('stories/<flow>.md')
    expect(said('proposal')).toContain('add a section "Stories and screens"')
    expect(said('specs')).toContain('Write no requirement about the layout, the tokens or the wording of a screen.')
    expect(said('design')).toContain('When the flows of the change have story files, a decision about behavior names the part of the story that it rests on')

    expect(readdirSync(home)).toEqual([])
  }, 120_000)

  test.runIf(canLock)('a skill that cannot be written is a note, and OpenSpec is set up all the same', () => {
    const place = { disk: diskOf(), env: {}, project: app, tool: toolRoot }
    const skill = `${app}/.agents/skills/openspec/SKILL.md`
    writeFileSync(skill, '`openspec list`\n')
    chmodSync(skill, 0o444)
    const result = setUpOpenspec(place, () => ({ ok: false, output: 'no run' }), screens)
    expect(result).toEqual({ writes: [], notes: [expect.stringContaining('SKILL.md')], ready: true })
  })

  test('a call that fails gives its output', () => {
    const call = openspecCall(openspecPackage(diskOf(), toolRoot), ['no-such-command'], { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: app, tool: toolRoot })
    if (call.kind === 'fail') throw new Error(call.message)
    expect(runOpenspec(call)).toMatchObject({ ok: false, output: expect.stringContaining('no-such-command') })
  }, 60_000)
})

describe('runOpenspec', () => {
  test('a process that does not start gives its error', () => {
    const call = { kind: 'run' as const, file: join(tmpdir(), 'canvas-no-such-file'), args: [], cwd: tmpdir(), env: process.env }
    expect(runOpenspec(call)).toMatchObject({ ok: false, output: expect.stringContaining('ENOENT') })
  })
})
