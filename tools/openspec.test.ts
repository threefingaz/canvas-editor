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
  hostCommand,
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
} from './openspec.ts'
import { slashes, toolRoot } from './project.ts'
import { template } from './template.ts'

const manifest = (version: string) => JSON.stringify({ name: openspecName, version, bin: { openspec: 'bin/openspec.js' } })

describe('openspecPackage', () => {
  const tool = '/work/host/node_modules/canvas-editor'

  test('finds the package next to the tool, in its own node_modules', () => {
    const folder = `${tool}/node_modules/${openspecName}`
    const found = openspecPackage(plainDisk({ [`${folder}/package.json`]: manifest('2.3.0') }), tool)
    expect(found?.folder).toBe(folder)
    expect(found?.packageJson).toMatchObject({ version: '2.3.0' })
  })

  test('finds the package that npm hoisted to the host', () => {
    const folder = `/work/host/node_modules/${openspecName}`
    expect(openspecPackage(plainDisk({ [`${folder}/package.json`]: manifest('2.3.0') }), tool)?.folder).toBe(folder)
  })

  test('the package next to the tool wins over the one of the host', () => {
    const disk = plainDisk({
      [`/work/host/node_modules/${openspecName}/package.json`]: manifest('9.0.0'),
      [`${tool}/node_modules/${openspecName}/package.json`]: manifest('2.3.0'),
    })
    expect(openspecPackage(disk, tool)?.packageJson).toMatchObject({ version: '2.3.0' })
  })

  test('is null with no package, and with a package.json that is not valid', () => {
    expect(openspecPackage(plainDisk({}), tool)).toBeNull()
    expect(openspecPackage(plainDisk({ [`/work/host/node_modules/${openspecName}/package.json`]: '{' }), tool)).toBeNull()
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
    const folder = '/work/host/canvas/.canvas/openspec'
    expect(openspecEnv(user, '/work/host/canvas')).toEqual({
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
    const text = missingText({ disk: plainDisk({}), project: '/h/canvas', host: '/h', tool: '/h/node_modules/canvas-editor' })
    expect(text).toContain(`npm install -D ${openspecName}@`)
    expect(text).toContain('npx canvas init')
  })

  test('a clone installs its own packages: a package of the host is not found from its folder', () => {
    expect(installStep('/work/canvas-editor')).toBe('npm install in the folder of the tool, /work/canvas-editor')
    expect(missingText({ disk: plainDisk({}), project: '/h/canvas', host: '/h', tool: '/work/canvas-editor' })).not.toContain('npm install -D')
  })
})

describe('hostCommand', () => {
  const installed = '/work/host/node_modules/canvas-editor'
  const command = (tool: string, host: string, project = `${host}/canvas`, name: 'init' | 'openspec' = 'openspec') => hostCommand({ disk: plainDisk({}), tool, host, project }, name)

  test('an installed tool runs as npx canvas', () => {
    expect(command(installed, '/work/host')).toBe('npx canvas openspec')
    expect(command(installed, '/work/host', '/work/host/canvas', 'init')).toBe('npx canvas init')
  })

  test('a tool that only a package of the repository has runs as its script: npx does not find it from the root', () => {
    const link = '/r/packages/app/node_modules/canvas-editor'
    const stored = '/r/node_modules/.pnpm/canvas-editor@1/node_modules/canvas-editor'
    const run = (real: string, project: string, at: string[]) =>
      hostCommand({ disk: plainDisk(Object.fromEntries(at.map((folder) => [`${folder}/package.json`, '{}']))), tool: real, host: '/r', project }, 'openspec')
    for (const real of [link, stored]) {
      expect(run(real, '/r/packages/app/canvas', [link])).toBe('node packages/app/node_modules/canvas-editor/bin/canvas.js openspec --project packages/app/canvas')
    }
    // The project in the root: only the folder of the tool itself says where it is.
    expect(run(link, '/r/canvas', [link])).toBe('node packages/app/node_modules/canvas-editor/bin/canvas.js openspec')
    expect(run(stored, '/r/canvas', [link])).toBe('node "node_modules/.pnpm/canvas-editor@1/node_modules/canvas-editor/bin/canvas.js" openspec')
    // A package of the root, also as a link, and one of a folder above the root.
    expect(run(stored, '/r/packages/app/canvas', ['/r/node_modules/canvas-editor'])).toBe('npx canvas openspec --project packages/app/canvas')
    expect(run('/node_modules/canvas-editor', '/r/canvas', ['/node_modules/canvas-editor'])).toBe('npx canvas openspec')
  })

  test('a clone runs by its path from the host root, not from the project', () => {
    expect(command('/work/canvas-editor', '/work/host')).toBe('node ../canvas-editor/bin/canvas.js openspec')
  })

  test('standalone, the script of the tool itself', () => {
    for (const name of ['init', 'openspec'] as const) {
      expect(command('/work/canvas-editor', '/work/canvas-editor', '/work/canvas-editor', name)).toBe(`node bin/canvas.js ${name}`)
    }
  })

  test('a path with a space is in quotes', () => {
    expect(command('/work/my tools/editor', '/work/host')).toBe('node "../my tools/editor/bin/canvas.js" openspec')
    expect(command('/work/Инструменты', '/work/host')).toBe('node ../Инструменты/bin/canvas.js openspec')
  })

  test('a clone on a different drive of Windows keeps its absolute path', () => {
    expect(command('D:/canvas-editor', 'C:/host')).toBe('node "D:/canvas-editor/bin/canvas.js" openspec')
  })

  test('a project that the lookup from the host root does not find is named', () => {
    expect(command(installed, '/work/host', '/work/host/packages/app/canvas')).toBe('npx canvas openspec --project packages/app/canvas')
    expect(command(installed, '/work/host', '/work/host/packages/v1:web/canvas')).toBe('npx canvas openspec --project "packages/v1:web/canvas"')
    expect(command(installed, '/work/host', '/work/host/my app/canvas', 'init')).toBe('npx canvas init --project "my app/canvas"')
  })

  test('a project that is its own host: init alone would make a new canvas/ there', () => {
    expect(command(installed, '/work/host', '/work/host')).toBe('npx canvas openspec')
    expect(command(installed, '/work/host', '/work/host', 'init')).toBe('npx canvas init --project .')
  })
})

describe('openspecCall', () => {
  const installed = { folder: '/w/app/node_modules/@fission-ai/openspec', packageJson: { bin: { openspec: './bin/openspec.js' } } }
  const at = { disk: plainDisk({}), env: { PATH: '/bin' }, project: '/w/app/canvas', host: '/w/app', tool: '/w/app/node_modules/canvas-editor' }

  test('runs the bin with Node, in the host root, with the environment of the project', () => {
    expect(openspecCall(installed, ['list', '--json'], at)).toEqual({
      kind: 'run',
      file: process.execPath,
      args: ['/w/app/node_modules/@fission-ai/openspec/bin/openspec.js', 'list', '--json'],
      cwd: '/w/app',
      env: openspecEnv({ PATH: '/bin' }, '/w/app/canvas'),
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
      'npx canvas openspec --project packages/app/canvas',
      'node ../t/bin/canvas.js openspec --project "my app/canvas"',
      'npx canvas openspec --project "packages/v1:web/canvas"',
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
    return {
      read: (path: string) => files[real(path)] ?? null,
      entries: (path: string) => {
        const names = new Set([
          ...below(path).map((file) => file.slice(path.length + 1).split('/')[0]),
          ...below(real(path)).map((file) => file.slice(real(path).length + 1).split('/')[0]),
        ])
        return names.size === 0 ? null : [...names]
      },
      real,
    }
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

  test('a file behind a link is written one time, and one outside the host never', () => {
    const at = disk(
      { ...ours, '/h/.agents/skills/openspec/SKILL.md': bare, '/home/a/skills/openspec-x/SKILL.md': bare },
      { '/h/.claude/skills/openspec': '/h/.agents/skills/openspec', '/h/.claude/skills/openspec-x': '/home/a/skills/openspec-x' },
    )
    expect(skillRewrites(at, '/h', 'npx canvas openspec')).toEqual([{ path: '/h/.agents/skills/openspec/SKILL.md', text: local }])
  })

  test('with no config of the tool, only a file that calls the tool already or that a call wrote', () => {
    const path = (name: string) => `/h/.agents/skills/${name}/SKILL.md`
    for (const call of ['npx canvas openspec', 'node ../t/bin/canvas.js openspec', 'node "../my t/bin/canvas.js" openspec --project "a b"']) {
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
  const text = (place: { project: string; host: string; tool: string }) => configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), { disk: plainDisk({}), ...place })

  test('in a host: the paths from the host root, the command, the project scope and the three rule lists', () => {
    const config = text({ project: '/h/canvas', host: '/h', tool: '/h/node_modules/canvas-editor' })
    expect(config).toMatch(/^schema: spec-driven$/m)
    expect(config).toMatch(/^skillsScope: project$/m)
    expect(config).toContain('canvas/screens/<flow>/<name>.tsx')
    expect(config).toContain('canvas/stories/<flow>.md')
    expect(config).toContain('`npx canvas openspec <command>`')
    // The context of the project is at the root of the host, not in the project.
    expect(config).toContain(': context.md, in the')
    expect(config).toContain('When context.md or a story file is not')
    expect(config).not.toContain('canvas/context.md')
    for (const name of ['proposal', 'specs', 'design']) expect(config).toMatch(new RegExp(`^  ${name}:\\n    - >-$`, 'm'))
    expect(config).not.toContain('{{')
  })

  test('standalone, and with a clone', () => {
    const own = text({ project: '/t', host: '/t', tool: '/t' })
    expect(own).toContain(' screens/<flow>/<name>.tsx')
    expect(own).toContain(' stories/<flow>.md')
    expect(own).toContain('`node bin/canvas.js openspec <command>`')
    expect(text({ project: '/h/canvas', host: '/h', tool: '/t' })).toContain('`node ../t/bin/canvas.js openspec <command>`')
  })
})

describe('openspecSteps', () => {
  const at = { project: '/h/canvas', host: '/h', tool: '/h/node_modules/canvas-editor' }
  const templates = { [`${at.tool}/tools/templates/openspec-config.yaml.template`]: 'see {{stories}}\n' }
  const place = (disk: Disk) => ({ ...at, disk })
  const installed = { folder: '/x', packageJson: {} }
  const init = { kind: 'init' as const, installed, args: ['init'] }
  const ready = { kind: 'ready' as const, installed }

  test('missing gives the one note with the install line', () => {
    expect(openspecSteps({ kind: 'missing' }, place(plainDisk({})))).toEqual([{ kind: 'note', text: missingText(place(plainDisk({}))) }])
  })

  test('a config with the rules of the canvas gives no note', () => {
    const text = configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), place(plainDisk(templates)))
    expect(text).toContain(configMark)
    const disk = plainDisk({ ...templates, '/h/openspec/config.yaml': text })
    expect(openspecSteps(init, place(disk)).map((step) => step.kind)).toEqual(['run', 'rewrite'])
    expect(openspecSteps(ready, place(disk))).toEqual([{ kind: 'rewrite' }])
  })

  test('an openspec/ of the host gives a note and no run, and writes no config', () => {
    const steps = openspecSteps({ kind: 'own', installed }, place(plainDisk(templates)))
    expect(steps).toEqual([{ kind: 'rewrite' }, { kind: 'note', text: expect.stringContaining('npx canvas openspec init') }])
  })

  test('init writes the config, runs OpenSpec and rewrites the skills, in this sequence', () => {
    expect(openspecSteps(init, place(plainDisk(templates)))).toEqual([
      { kind: 'write', path: '/h/openspec/config.yaml', text: 'see canvas/stories\n' },
      { kind: 'run', args: ['init'] },
      { kind: 'rewrite' },
    ])
  })

  test('init keeps a config that is there, and says that it has no rules of the canvas', () => {
    for (const name of ['config.yaml', 'config.yml']) {
      const disk = plainDisk({ ...templates, [`/h/openspec/${name}`]: 'mine' })
      const note = { kind: 'note', text: expect.stringContaining(`openspec/${name} has no rules`) }
      expect(openspecSteps(init, place(disk))).toEqual([{ kind: 'run', args: ['init'] }, { kind: 'rewrite' }, note])
      expect(openspecSteps(ready, place(disk))).toEqual([{ kind: 'rewrite' }, note])
    }
  })
})

describe('rewriteSkills on the disk', () => {
  const folders: string[] = []
  afterEach(() => {
    for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true })
  })

  function writeConfig(host: string) {
    mkdirSync(`${host}/openspec`, { recursive: true })
    writeFileSync(`${host}/openspec/config.yaml`, `# ${configMark}\n`)
  }

  // Windows permits a link to a folder only with more rights.
  test.runIf(process.platform !== 'win32')('a link to a folder of the host is written one time, and one out of the host never', () => {
    const root = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-links-'))))
    folders.push(root)
    const host = `${root}/host`
    writeConfig(host)
    const write = (path: string) => {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, '`openspec list`\n')
    }
    write(`${host}/.agents/skills/openspec/SKILL.md`)
    write(`${root}/home/openspec-other/SKILL.md`)
    mkdirSync(`${host}/.claude/skills`, { recursive: true })
    symlinkSync(`${host}/.agents/skills/openspec`, `${host}/.claude/skills/openspec`)
    symlinkSync(`${root}/home/openspec-other`, `${host}/.claude/skills/openspec-other`)
    const { writes, problem } = rewriteSkills({ disk: diskOf(), host, project: `${host}/canvas`, tool: `${host}/node_modules/canvas-editor` })
    expect(problem).toBeNull()
    expect(writes).toEqual([{ path: `${host}/.agents/skills/openspec/SKILL.md`, text: '`npx canvas openspec list`\n' }])
    expect(readFileSync(writes[0].path, 'utf8')).toBe(writes[0].text)
    expect(readFileSync(`${root}/home/openspec-other/SKILL.md`, 'utf8')).toBe('`openspec list`\n')
  })

  test.runIf(canLock)('a file that cannot be written does not stop the others', () => {
    const host = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-lock-'))))
    folders.push(host)
    writeConfig(host)
    const path = (name: string) => `${host}/.agents/skills/${name}/SKILL.md`
    for (const name of ['openspec', 'openspec-a', 'openspec-b']) {
      mkdirSync(dirname(path(name)), { recursive: true })
      writeFileSync(path(name), '`openspec list`\n')
    }
    chmodSync(path('openspec-a'), 0o444)
    const { writes, problem } = rewriteSkills({ disk: diskOf(), host, project: `${host}/canvas`, tool: `${host}/node_modules/canvas-editor` })
    expect(writes.map((write) => write.path)).toEqual([path('openspec'), path('openspec-b')])
    expect(problem).toContain('openspec-a')
  })
})

// The package can be missing, when it is an optional dependency and the npm
// registry does not have it.
const hasOpenspec = openspecPackage(diskOf(), toolRoot) !== null

describe.runIf(hasOpenspec)('the skills of the installed package', () => {
  const real = (path: string) => slashes(realpathSync(path))
  let host = ''
  let home = ''

  beforeAll(() => {
    home = real(mkdtempSync(join(tmpdir(), 'canvas-openspec-home-')))
    host = real(mkdtempSync(join(tmpdir(), 'canvas-openspec-skills-')))
    run('init', '--tools', 'agents,claude', '--scope', 'project')
  }, 60_000)
  afterAll(() => {
    for (const folder of [host, home]) rmSync(folder, { recursive: true, force: true })
  })

  function run(...args: string[]): string {
    const call = openspecCall(openspecPackage(diskOf(), toolRoot), args, { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: host, host, tool: toolRoot })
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
      filesBelow(diskOf(), `${host}/${folder}`)
        .filter((path) => path.endsWith('.md'))
        .flatMap((path) => {
          const text = diskOf().read(`${host}/${folder}/${path}`) ?? ''
          const body = text.replace(/^---\n[\s\S]*?\n---\n/, '')
          return [...(text.match(/Bash\(openspec.*/g) ?? []), ...(body.match(/(?<!canvas )\bopenspec [a-z<-].*/g) ?? [])]
        }),
    )
  }

  test('no bare call is left after the rewrite, and a second rewrite finds nothing', () => {
    expect(bareCalls().length).toBeGreaterThan(0)
    const rewrites = skillRewrites({ ...diskOf(), real }, host, 'npx canvas openspec', () => true)
    // Each Markdown file has a call; the links of `.claude/skills/` add none.
    expect(rewrites.map((write) => write.path).sort()).toEqual(
      filesBelow(diskOf(), `${host}/.agents/skills`)
        .filter((path) => path.endsWith('.md'))
        .map((path) => `${host}/.agents/skills/${path}`)
        .sort(),
    )
    for (const write of rewrites) writeFileSync(write.path, write.text)
    expect(bareCalls()).toEqual([])
    expect(skillRewrites({ ...diskOf(), real }, host, 'npx canvas openspec', () => true)).toEqual([])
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
  let host = ''
  let home = ''

  beforeAll(() => {
    home = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-home-'))))
    host = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-openspec-setup-'))))
  })
  afterAll(() => {
    for (const folder of [host, home]) rmSync(folder, { recursive: true, force: true })
  })

  test('sets up a host one time, and OpenSpec gives the agent the context and the rules of the config', () => {
    const place = { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: `${host}/canvas`, host, tool: toolRoot }
    const first = setUpOpenspec(place, runOpenspec)
    expect(first).toMatchObject({ ready: true, notes: [expect.stringContaining('OpenSpec is set up')] })
    const path = `${host}/openspec/config.yaml`
    expect(diskOf().read(path)).toBe(configText(template(diskOf(), toolRoot, 'openspec-config.yaml'), place))
    expect(setUpOpenspec(place, () => ({ ok: false, output: 'no run' }))).toEqual({ writes: [], notes: [], ready: true })

    const run = (...args: string[]) => {
      const call = openspecCall(openspecPackage(diskOf(), toolRoot), args, place)
      if (call.kind === 'fail') throw new Error(call.message)
      const result = runOpenspec(call)
      expect(result.ok, result.output).toBe(true)
      return result.output
    }
    run('new', 'change', 'try')
    const said = (artifact: string) => run('instructions', artifact, '--change', 'try').replace(/\s+/g, ' ')
    expect(said('proposal')).toContain('canvas/stories/<flow>.md')
    expect(said('proposal')).toContain('add a section "Stories and screens"')
    expect(said('specs')).toContain('Write no requirement about the layout, the tokens or the wording of a screen.')
    expect(said('design')).toContain('When the flows of the change have story files, a decision about behavior names the part of the story that it rests on')

    expect(readdirSync(home)).toEqual([])
  }, 120_000)

  test.runIf(canLock)('a skill that cannot be written is a note, and OpenSpec is set up all the same', () => {
    const place = { disk: diskOf(), env: {}, project: `${host}/canvas`, host, tool: toolRoot }
    const skill = `${host}/.agents/skills/openspec/SKILL.md`
    writeFileSync(skill, '`openspec list`\n')
    chmodSync(skill, 0o444)
    const result = setUpOpenspec(place, () => ({ ok: false, output: 'no run' }))
    expect(result).toEqual({ writes: [], notes: [expect.stringContaining('SKILL.md')], ready: true })
  })

  test('a call that fails gives its output', () => {
    const call = openspecCall(openspecPackage(diskOf(), toolRoot), ['no-such-command'], { disk: diskOf(), env: { ...process.env, HOME: home, USERPROFILE: home }, project: host, host, tool: toolRoot })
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
