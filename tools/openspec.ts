// OpenSpec, the tool of the specifications: an outside package that the tool
// starts as a child process. Nothing here imports it: the tool reads its
// `package.json` from the disk, thus a project works also when the package is
// not installed.
// Pure functions over a disk given as an argument, except `skillTimes`,
// `rewriteSkills`, `runOpenspec` and `setUpOpenspec`.

import { spawnSync } from 'node:child_process'
import { realpathSync, statSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { config } from '../canvas.config.ts'
import { isRecord, messageOf } from '../src/tokens/format.ts'
import { contentOf, filesBelow, findInstalled, writeWithFolders, type Disk, type FileWrite, type Installed } from './disk.ts'
import { hostProjectFolder, isInside, isInstalled, nodeCommand, openspecFolder, relativePath, samePath, shellPath, slashes, storiesFolder } from './project.ts'
import { fill, template } from './template.ts'

export const openspecName = '@fission-ai/openspec'

// The version of the dependency, exact: the tool rewrites the skills that
// this version writes, and a different version can write them differently.
// `package.json` has the same (a test checks it).
export const openspecVersion = '2.3.0'

// What adds the package. A host installs it for a tool that is installed
// there. A clone finds its packages only in its own folder, and its
// `package.json` has the package already.
export function installStep(tool: string): string {
  return isInstalled(tool) ? `npm install -D ${openspecName}@${openspecVersion}` : `npm install in the folder of the tool, ${tool}`
}

// The package as Node finds it from the folder of the tool: next to the tool,
// or hoisted to a folder above it. Null when it is not installed.
export function openspecPackage(disk: Disk, tool: string): Installed | null {
  return findInstalled(disk, tool, openspecName)
}

// The absolute path of the bin `openspec` of a package in `folder`, or null
// when its `package.json` names none.
export function openspecBin(packageJson: unknown, folder: string): string | null {
  if (!isRecord(packageJson)) return null
  const { bin } = packageJson
  const path = isRecord(bin) ? bin.openspec : bin
  return typeof path === 'string' ? posix.join(folder, path) : null
}

// A variable that names a config folder of an agent (`CLAUDE_CONFIG_DIR`,
// `CODEX_HOME`) or a place of a shell: it leads past the home folder.
const userFolderPattern = /(?:_HOME|_CONFIG_DIR)$|^(?:PROFILE|ZDOTDIR|ZSH|ZSH_CUSTOM)$/

// The environment of OpenSpec: no telemetry, no check for an update, the
// skills in the project, and a home folder of its own in the work folder of
// the project: else it keeps its config, its data and global skills in the
// home folder of the user. The variables that lead past the home folder go
// with it (`userFolderPattern`). Git keeps the config of the user: it has the
// name for a commit. On Windows the name of a variable has no case: there each
// name is in capital letters, thus no second spelling of one (`AppData`) stays.
export function openspecEnv(
  env: Readonly<Record<string, string | undefined>>,
  project: string,
  windows: boolean = process.platform === 'win32',
): Record<string, string | undefined> {
  const user = Object.fromEntries(Object.entries(env).map(([name, value]) => [windows ? name.toUpperCase() : name, value]))
  const folder = posix.join(project, config.work, 'openspec')
  const home = posix.join(folder, 'home')
  const userHome = user.HOME ?? user.USERPROFILE
  return {
    ...Object.fromEntries(Object.entries(user).filter(([name]) => !userFolderPattern.test(name))),
    OPENSPEC_TELEMETRY: '0',
    OPENSPEC_NO_UPDATE_CHECK: '1',
    OPENSPEC_SKILLS_SCOPE: 'project',
    HOME: home,
    USERPROFILE: home,
    APPDATA: posix.join(home, 'AppData/Roaming'),
    LOCALAPPDATA: posix.join(home, 'AppData/Local'),
    XDG_CONFIG_HOME: posix.join(folder, 'config'),
    XDG_DATA_HOME: posix.join(folder, 'data'),
    XDG_STATE_HOME: posix.join(folder, 'state'),
    GIT_CONFIG_GLOBAL: user.GIT_CONFIG_GLOBAL ?? (userHome === undefined ? undefined : posix.join(userHome, '.gitconfig')),
  }
}

// The folders of a project: its own, the host root and the folder of the tool,
// with the disk that they are on.
export type Place = { disk: Disk; project: string; host: string; tool: string }

// The name of the package of the tool.
const toolName = 'canvas-editor'

// The command of the tool as the folder `from` (the host root or the project)
// can run it. npx finds only a tool that is in `node_modules` of that folder
// or of a folder above it: for one that only a package of a repository with
// workspaces has, it would take a different package of npm. Such a tool runs
// as its script, by the path that the package has it at (a link, whose name an
// update of the tool keeps).
export function toolRun({ disk, project, host, tool }: Place, from: string): string {
  const script = (folder: string) => nodeCommand(posix.join(relativePath(from, folder), 'bin/canvas.js'))
  if (!isInstalled(tool)) return script(tool)
  const folder = findInstalled(disk, project, toolName)?.folder ?? (isInside(tool, host) ? tool : null)
  if (folder === null || isInside(from, folder.slice(0, folder.lastIndexOf('/node_modules/')))) return 'npx canvas'
  return script(folder)
}

// A command of the tool as it runs from the host root, where the agent works
// and the skills of OpenSpec run. It names the project when the lookup from
// the host root does not find it (a project in a package of a repository with
// workspaces). `init` looks for `canvas/` of the host only, or for the tool
// itself. (`runOf` of `init.ts` is for the guide: it can run from the folder
// of the project.)
export function hostCommand(place: Place, command: 'init' | 'openspec'): string {
  const { project, host, tool } = place
  const run = toolRun(place, host)
  const folder = relativePath(host, project)
  const found = folder === hostProjectFolder || (folder === '' && (command === 'openspec' || samePath(project, tool)))
  return found ? `${run} ${command}` : `${run} ${command} --project ${shellPath(folder === '' ? '.' : folder)}`
}

// The message when OpenSpec is not installed.
export function missingText(place: Place): string {
  return `OpenSpec is not installed, thus the project has no specifications. To add it: ${installStep(place.tool)}, then ${hostCommand(place, 'init')}.`
}

// The message for a command of OpenSpec whose only purpose is to change the
// machine of the user, or null. Its help changes nothing.
function machineProblem(args: readonly string[]): string | null {
  if (args.includes('--help') || args.includes('-h')) return null
  const words = args.filter((argument) => !argument.startsWith('-'))
  const command = ['install', 'completion install', 'completion uninstall'].find((name) => `${words.join(' ')} `.startsWith(`${name} `))
  if (command === undefined) return null
  return `canvas openspec does not run ${command}: it changes your machine, not the project. To run it: npx ${openspecName}@${openspecVersion} ${command}`
}

// The process that runs OpenSpec: its file, arguments, folder and
// environment, or why it cannot run.
export type OpenspecCall =
  | { kind: 'run'; file: string; args: string[]; cwd: string; env: Record<string, string | undefined> }
  | { kind: 'fail'; message: string }

// Where a call runs: the environment of the command, and the folders. The
// host root is the folder of the process.
export type OpenspecPlace = Place & { env: Readonly<Record<string, string | undefined>> }

// The call of the installed package (`openspecPackage`) with the arguments of
// `canvas openspec`. Node runs the bin, with no shell.
export function openspecCall(installed: Installed | null, args: readonly string[], place: OpenspecPlace): OpenspecCall {
  const problem = machineProblem(args)
  if (problem !== null) return { kind: 'fail', message: problem }
  const bin = installed === null ? null : openspecBin(installed.packageJson, installed.folder)
  if (bin === null) return { kind: 'fail', message: missingText(place) }
  return { kind: 'run', file: process.execPath, args: [bin, ...args], cwd: place.host, env: openspecEnv(place.env, place.project) }
}

// The commands of the CLI of OpenSpec, as its help lists them (a test checks
// it): the words after `openspec` that make a call of it.
export const openspecCommands = [
  'archive',
  'change',
  'completion',
  'config',
  'context',
  'doctor',
  'feedback',
  'help',
  'init',
  'install',
  'instructions',
  'lifecycle',
  'list',
  'new',
  'schema',
  'schemas',
  'show',
  'spec',
  'status',
  'store',
  'templates',
  'update',
  'validate',
  'version',
  'view',
  'workset',
] as const

// The command of the tool in a call that is rewritten already, in each form
// of `hostCommand`: before the word, and the project after it.
const toolCall = '(?:npx canvas|node "[^"\\n`]*bin/canvas\\.js"|node [^\\s`]*bin/canvas\\.js) '
// A call of the tool in a text.
export const toolCallPattern = new RegExp(`${toolCall}openspec(?![\\w-])`)
const runPrefix = `(?:${toolCall})?`
const projectOption = '(?: --project (?:"[^"\\n`]*"|[^\\s"`:()]+))?'
// A call in the text: the word, then a command, a placeholder or an option.
// Not a path (`openspec/changes`), a name (`openspec-propose`,
// `.openspec.yaml`) or the plain word.
const callPattern = new RegExp(
  `(?<![\\w./@-])${runPrefix}openspec${projectOption}(?=[ \\t]+(?:(?:${openspecCommands.join('|')})(?![\\w-])|<[a-z]|--?[a-zA-Z]))`,
  'g',
)
// The permission of the shell in the head of a skill.
const permissionPattern = new RegExp(`(?<=\\bBash\\()${runPrefix}openspec${projectOption}(?=[:) ])`, 'g')

// A line of the head whose value is the permission. A value that YAML does not
// read as it is (a path with `: ` or ` #`) is in single quotes.
const permissionLine = /^(allowed-tools:[ \t]*)(.*?)(\r?)$/gm

function localizedPermission(value: string, command: string): string {
  const plain = /^'.*'$/.test(value) ? value.slice(1, -1).replaceAll("''", "'") : value
  const text = plain.replace(permissionPattern, () => command)
  return /: | #/.test(text) ? `'${text.replaceAll("'", "''")}'` : text
}

// The text of a skill of OpenSpec with each call of its CLI as a call of the
// tool: the skills call a bare `openspec`, which is on no path. `command` is
// the call from the host root (`hostCommand`). In the head only
// the permission changes: a quoted call in the description is what a user
// says. A second run changes nothing.
export function localizedSkill(text: string, command: string): string {
  const head = /^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/.exec(text)?.[0] ?? ''
  const line = (_: string, name: string, value: string, end: string) => `${name}${localizedPermission(value, command)}${end}`
  return head.replace(permissionLine, line) + text.slice(head.length).replace(callPattern, () => command)
}

// The folder where the setup of the tool writes the skills of OpenSpec. Each
// other folder of an agent gets a stub of each (`openspecStubs` in `init.ts`).
export const openspecSkillFolder = '.agents/skills'

// A disk that knows the real path of a file that is there behind a link.
export type LinkDisk = Disk & { real(path: string): string }

// True for the name of the folder of a skill of OpenSpec.
export const isOpenspecSkill = (name: string): boolean => /^openspec(-|$)/.test(name)

// The Markdown files of the skills of OpenSpec in a host: in `skills/` of each
// folder at its root whose name starts with a dot (`.agents`, `.claude`, and
// the folder of each other agent that the user names to OpenSpec).
function skillFiles(disk: Disk, host: string): string[] {
  const agents = (disk.entries(host) ?? []).filter((name) => name.startsWith('.')).sort()
  return agents.flatMap((name) => {
    const folder = posix.join(host, name, 'skills')
    const skills = (disk.entries(folder) ?? []).filter(isOpenspecSkill).sort()
    const paths = skills.flatMap((skill) => filesBelow(disk, posix.join(folder, skill)).map((file) => posix.join(folder, skill, file)))
    return paths.filter((path) => path.endsWith('.md'))
  })
}

// The skills of OpenSpec in a host that the tool must write again, with
// their text (`localizedSkill`). A file behind a link is in the list one
// time, and not when it is outside the host: the tool writes nothing there.
//
// With the config of the tool these are all the skills. Else the host set up
// OpenSpec itself, and its skills stay as they are: only a file that calls
// the tool already, or that a call of the tool wrote (`written`, by the real
// path of the file), is of the tool.
export function skillRewrites(disk: LinkDisk, host: string, command: string, written: (real: string) => boolean = () => false): FileWrite[] {
  const all = hasCanvasRules(disk, host)
  const seen = new Set<string>()
  return skillFiles(disk, host).flatMap((path) => {
    const before = disk.read(path)
    if (before === null) return []
    const real = disk.real(path)
    if (seen.has(real) || !isInside(real, disk.real(host))) return []
    seen.add(real)
    if (!all && !toolCallPattern.test(before) && !written(real)) return []
    const text = localizedSkill(before, command)
    return text === before ? [] : [{ path, text }]
  })
}

const linkDisk = (disk: Disk): LinkDisk => ({ ...disk, real: (path) => slashes(realpathSync(path)) })

const timeOf = (path: string) => statSync(path, { bigint: true }).mtimeNs

// The skills of OpenSpec in a host before a call: the time of the last write
// of each file, by its real path. A file with the same text counts as written
// when a call wrote it again.
export type SkillTimes = ReadonlyMap<string, bigint>

export function skillTimes({ disk, host }: Place): SkillTimes {
  const { read, real } = linkDisk(disk)
  const files = skillFiles(disk, host).filter((path) => read(path) !== null)
  return new Map(files.map((path) => [real(path), timeOf(path)]))
}

// Writes the skills of OpenSpec in a host again, with the calls of the tool
// (`skillRewrites`); `before` is the state before a call of OpenSpec. Gives
// the files that it wrote. It does not throw: each other file is written all
// the same, and `problem` says what failed, or is null.
export function rewriteSkills(place: Place, before?: SkillTimes): { writes: FileWrite[]; problem: string | null } {
  const disk = linkDisk(place.disk)
  const written = (real: string) => before !== undefined && before.get(real) !== timeOf(real)
  const writes: FileWrite[] = []
  const errors: string[] = []
  const attempt = (step: () => void) => {
    try {
      step()
    } catch (error) {
      errors.push(messageOf(error))
    }
  }
  const write = (file: FileWrite) => {
    writeFileSync(file.path, file.text)
    writes.push(file)
  }
  attempt(() => skillRewrites(disk, place.host, hostCommand(place, 'openspec'), written).forEach((file) => attempt(() => write(file))))
  return { writes, problem: errors.length === 0 ? null : `The command of the tool is not in all the skills of OpenSpec: ${errors.join('; ')}` }
}

// What `canvas init` does with OpenSpec: nothing when the package is missing
// or when the host has it set up, else its `init` with these arguments. The
// config alone is no setup: a run that failed can leave it. `own` is a host
// with an `openspec/` that the tool did not make: `init` of OpenSpec deletes
// files of its older versions there, and asks only in a terminal, thus the
// tool does not run it.
export type Setup =
  | { kind: 'missing' }
  | { kind: 'ready'; installed: Installed }
  | { kind: 'own'; installed: Installed }
  | { kind: 'init'; installed: Installed; args: string[] }

const configNames = ['config.yaml', 'config.yml']

// The config of OpenSpec in a host, or null when it has none.
function configOn(disk: Disk, host: string): string | null {
  const paths = configNames.map((name) => posix.join(host, openspecFolder, name))
  return paths.find((path) => disk.read(path) !== null) ?? null
}

// The part of the template that each config with the rules of the canvas has.
export const configMark = 'Stories and screens'

// True when the config of OpenSpec in a host has the rules of the canvas.
function hasCanvasRules(disk: Disk, host: string): boolean {
  const path = configOn(disk, host)
  return path !== null && (disk.read(path)?.includes(configMark) ?? false)
}

export function setupOf(disk: Disk, tool: string, host: string): Setup {
  const installed = openspecPackage(disk, tool)
  if (installed === null || openspecBin(installed.packageJson, installed.folder) === null) return { kind: 'missing' }
  const skills = disk.read(posix.join(host, openspecSkillFolder, 'openspec/SKILL.md')) !== null
  if (configOn(disk, host) !== null && skills) return { kind: 'ready', installed }
  const content = contentOf(disk, posix.join(host, openspecFolder))
  if (content.length > 0 && !hasCanvasRules(disk, host)) return { kind: 'own', installed }
  return { kind: 'init', installed, args: ['init', '--tools', 'agents', '--scope', 'project'] }
}

// The `openspec/config.yaml` of a project from its template.
export function configText(text: string, place: Place): string {
  const at = (name: string) => posix.join(relativePath(place.host, place.project), name)
  return fill(text, { screens: at(config.screens), stories: at(storiesFolder), openspec: hostCommand(place, 'openspec') })
}

// The note for a host whose own config has no rules of the canvas, or null.
// The tool leaves such a config as it is.
function ownConfigNote(disk: Disk, place: Place): string | null {
  const path = configOn(disk, place.host)
  if (path === null || hasCanvasRules(disk, place.host)) return null
  const guide = posix.join(relativePath(place.host, place.project), 'guide/specs.md')
  return `${relativePath(place.host, path)} has no rules about the stories and the screens of the canvas. It stays as it is; the rules are in ${guide}.`
}

// One step of the setup: a file to write, a run of OpenSpec, the rewrite of
// its skills, or a note for the user.
export type SetupStep =
  | { kind: 'write'; path: string; text: string }
  | { kind: 'run'; args: string[] }
  | { kind: 'rewrite' }
  | { kind: 'note'; text: string }

// The steps of a setup, in their sequence. The config goes first: `init` of
// OpenSpec writes one of its own when none is there. A config that is there
// stays as it is, and so do the skills that are not of the tool
// (`skillRewrites`).
export function openspecSteps(setup: Setup, place: Place): SetupStep[] {
  if (setup.kind === 'missing') return [{ kind: 'note', text: missingText(place) }]
  const { disk } = place
  const rewrite: SetupStep = { kind: 'rewrite' }
  const own = ownConfigNote(disk, place)
  const notes: SetupStep[] = own === null ? [] : [{ kind: 'note', text: own }]
  if (setup.kind === 'ready') return [rewrite, ...notes]
  if (setup.kind === 'own') {
    const text = `openspec/ is there already, and not all of the skills of OpenSpec. Its setup can remove files of an older version of OpenSpec, thus canvas init does not run it: run ${hostCommand(place, 'openspec')} init in a terminal, where it asks first.`
    return [rewrite, { kind: 'note', text }, ...notes]
  }
  const steps: SetupStep[] = [{ kind: 'run', args: setup.args }, rewrite, ...notes]
  if (configOn(disk, place.host) !== null) return steps
  const text = configText(template(disk, place.tool, 'openspec-config.yaml'), place)
  return [{ kind: 'write', path: posix.join(place.host, openspecFolder, configNames[0]), text }, ...steps]
}

// Runs a call of OpenSpec and gives what it printed.
export type OpenspecRunner = (call: Extract<OpenspecCall, { kind: 'run' }>) => { ok: boolean; output: string }

// The process of a call. Its input is closed, thus it asks no question.
export const runOpenspec: OpenspecRunner = (call) => {
  const result = spawnSync(call.file, call.args, {
    cwd: call.cwd,
    env: call.env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120_000,
  })
  const output = [result.stdout, result.stderr, result.error?.message].filter((text) => text).join('\n')
  return { ok: result.status === 0, output }
}

// Does one step of a setup and adds what it did to `done`; gives the error of
// a run that failed, or null.
function doStep(step: SetupStep, setup: Setup, place: OpenspecPlace, run: OpenspecRunner, done: { writes: FileWrite[]; notes: string[] }): string | null {
  switch (step.kind) {
    case 'note':
      done.notes.push(step.text)
      return null
    case 'write': {
      const write = { path: step.path, text: step.text }
      writeWithFolders(write)
      done.writes.push(write)
      return null
    }
    case 'rewrite': {
      // A skill that cannot be written does not undo the setup.
      const { writes, problem } = rewriteSkills(place)
      done.writes.push(...writes)
      if (problem !== null) done.notes.push(problem)
      return null
    }
    case 'run': {
      const call = openspecCall(setup.kind === 'missing' ? null : setup.installed, step.args, place)
      if (call.kind === 'fail') return call.message
      const result = run(call)
      return result.ok ? null : result.output
    }
  }
}

// Sets up OpenSpec in a host: gives the files that the tool wrote, the notes
// for the user, and whether OpenSpec is set up. It never throws: OpenSpec is
// optional, thus a failure is a note.
export function setUpOpenspec(place: OpenspecPlace, run: OpenspecRunner): { writes: FileWrite[]; notes: string[]; ready: boolean } {
  const writes: FileWrite[] = []
  const notes: string[] = []
  const failed = (output: string) => {
    notes.push(`OpenSpec is not set up: ${output.trim() || 'it failed with no message.'}\nTo try again: ${hostCommand(place, 'init')}`)
    return { writes, notes, ready: false }
  }
  try {
    const setup = setupOf(place.disk, place.tool, place.host)
    let problem: string | null = null
    // The steps after a run that failed run too: it can have written skills.
    for (const step of openspecSteps(setup, place)) problem = doStep(step, setup, place, run, { writes, notes }) ?? problem
    if (problem !== null) return failed(problem)
    if (setup.kind === 'init') notes.push(`OpenSpec is set up: openspec/, and its skills in ${openspecSkillFolder}/.`)
    return { writes, notes, ready: setup.kind === 'ready' || setup.kind === 'init' }
  } catch (error) {
    return failed(messageOf(error))
  }
}
