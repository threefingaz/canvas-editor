// `canvas init`, `canvas sync` and `canvas agents`: the files of a project.
//
// `canvas init` makes a project that works at once, with the library at the
// level `connected` (`levelOf` in `pack.ts`): the screens render with the
// library, and its tokens are set up later (level 2 of the skill
// canvas-library-setup). Two modes:
//
// - In a host (an ongoing project that has the tool as a dependency, or a
//   clone of the tool next to it): the project is `canvas/` of the host. The
//   command writes its config, its `tsconfig.json`, its `.gitignore`, the pack
//   of the library that the host has installed, an empty token file, and a
//   copy of the guide (`AGENTS.md` and `guide/`) with a line that names the
//   version of the tool. At the host root it writes the stubs of the skills
//   and one marked block in each instruction file (`adapters.ts`), and it adds
//   the line of the input material to the `.gitignore` of the host.
// - Standalone (the project is the tool repository): the pack, with its
//   `package.json` (an npm workspace that installs the library), and the
//   command says which install to run; with `--agent`, also the stubs.
//
// The agents of a project and their places are in `agents.ts`.
//
// A file of the project is written only when it is not there (the user owns it
// then); the copy of the guide, the stubs and the block are the tool's own and
// are written again when they differ. Thus a second run changes nothing.
//
// After the files of the plan, `canvas init` sets up OpenSpec at the host root
// (`openspec.ts`), when its package is installed and it is not set up yet.
// `canvas sync` only puts the command of the tool into its skills again. Each
// command then writes the stubs of these skills (`openspecStubs`).
//
// The plans are pure over a disk given as an argument (`Disk`); `applyInit`
// writes a plan, and the `…Command` functions are the commands of `cli.ts`.

import { existsSync, lstatSync, realpathSync, rmSync } from 'node:fs'
import { posix } from 'node:path'
import { config } from '../canvas.config.ts'
import { agentSentence } from '../src/editor/requests/agent-sentence.ts'
import { tokensSentence } from '../src/frame/library-setup.ts'
import { formatTokens, isRecord, messageOf } from '../src/tokens/format.ts'
import { adapterFiles, hostBlock, isStub, skillHead, stubOf, withBlock, type SkillSource } from './adapters.ts'
import { agentFolders, agentsFile, agentsText, isInstructionFile, chosenPlaces, instructionFilesOf, joined, noAgents, parseAgents, skillFoldersOf, type AgentFolders, type AgentPlaces } from './agents.ts'
import { contentOf, diskOf, filesBelow, findInstalled, isFolderOn, listed, parseJson, unreadableFolder, writeWithFolders, type Disk, type FileWrite } from './disk.ts'
import { isOpenspecSkill, hostCommand, openspecPackage, openspecSkillFolder, runOpenspec, setUpOpenspec, toolCallPattern, toolRun, rewriteSkills, type OpenspecRunner, type Place } from './openspec.ts'
import { choosePack, isFolderSource, manifestName, packsFolder, providerFile, sourceFolder, tokensEntry, type FoundManifest } from './pack.ts'
import {
  contextFile,
  guideName,
  guidePathOf,
  handoffFolder,
  hostProjectFolder,
  hostRoot,
  isInside,
  isInstalled,
  namedProject,
  parentOf,
  projectConfigName,
  relativePath,
  samePath,
  slashes,
  sourcesFolder,
  sourcesIgnoreLine,
  sourcesRule,
  storiesFolder,
} from './project.ts'
import { tokensEntryFile } from './react-resolve.ts'
import { fill, template } from './template.ts'

// The folder of the guide in the tool and in a project.
export const guideFolder = 'guide'

// The short name of the pack from its source: the scope of a scoped package
// (`@mui/material` gives `mui`), the name of a package, or the last part of a
// folder; lowercase letters, numbers and hyphens (the rule of `pack.ts`).
export function packNameOf(source: string): string {
  const base = isFolderSource(source)
    ? (source.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? '')
    : source.startsWith('@')
      ? source.slice(1).split('/')[0]
      : source
  const name = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return name === '' ? 'library' : name
}

// The library of the option `--library`: a package with an optional range
// (`@mui/material@^9`), or a folder of the host (`./src/ui`).
export type LibraryOption = { source: string; range: string | null }

export function parseLibrary(text: string): LibraryOption {
  if (isFolderSource(text)) return { source: text, range: null }
  const at = text.lastIndexOf('@')
  if (at <= 0) return { source: text, range: null }
  const range = text.slice(at + 1)
  return { source: text.slice(0, at), range: range === '' ? null : range }
}

// The names of the dependencies of a `package.json`, in the fields that a
// host uses for its own packages.
function dependencyNames(packageJson: unknown, fields: readonly string[]): string[] {
  if (!isRecord(packageJson)) return []
  return fields.flatMap((field) => {
    const value = packageJson[field]
    return isRecord(value) ? Object.keys(value) : []
  })
}

// The packages that React itself is made of: not a library of components.
const reactPackages = ['react', 'react-dom']

// The candidates for the library of a host: each package of `dependencies`
// that has React as a peer dependency, sorted. A package that a different
// candidate has as a peer dependency is left out: it is a part that the
// library needs (a styling engine), not the library. `read` gives the parsed
// `package.json` of an installed package, or null. Development dependencies
// are left out: they are tools of the host (tests, stories), seldom the
// components of the product.
export function libraryCandidates(hostPackage: unknown, read: (name: string) => unknown): string[] {
  const peers = new Map<string, string[]>()
  for (const name of dependencyNames(hostPackage, ['dependencies'])) {
    if (reactPackages.includes(name)) continue
    const packageJson = read(name)
    if (!isRecord(packageJson) || !isRecord(packageJson.peerDependencies)) continue
    const names = Object.keys(packageJson.peerDependencies)
    if (names.includes('react')) peers.set(name, names)
  }
  const needed = new Set([...peers.values()].flat())
  return [...peers.keys()].filter((name) => !needed.has(name)).sort()
}

// The stylesheet of a package, as an import: the first path of `exports`
// that ends with `.css`, or the field `style` when `exports` permits it.
// Null for none.
export function stylesheetOf(name: string, packageJson: unknown): string | null {
  if (!isRecord(packageJson)) return null
  const { exports, style } = packageJson
  // `exports` as one path or a list names the package itself only: no
  // import reaches a path below it (null is as no `exports`).
  if (exports !== undefined && exports !== null && !isRecord(exports)) return null
  if (isRecord(exports)) {
    // A path whose target is null is blocked: no import reaches it.
    const key = Object.keys(exports).find(
      (path) => path.startsWith('./') && path.endsWith('.css') && !path.includes('*') && exports[path] !== null,
    )
    if (key !== undefined) return `${name}/${key.slice(2)}`
    // `"./*": null` blocks each path that `style` could name.
    if (!('./*' in exports) || exports['./*'] === null) return null
  }
  if (typeof style === 'string' && style.endsWith('.css')) return `${name}/${style.replace(/^\.\//, '')}`
  return null
}

// The version of the tool, from its `package.json`.
export function toolVersionOf(packageText: string | null): string {
  const data = parseJson(packageText)
  return isRecord(data) && typeof data.version === 'string' ? data.version : 'unknown'
}

// How `canvas <command>` runs in a project, written into its copy of
// `AGENTS.md` (`toolRun`). It runs from the host root when the project is
// `canvas/` of the host and the tool is installed (the lookup of the project
// finds it there), else from the folder of the project.
export function runOf(place: Place): { command: string; where: string } {
  const { tool, project, host } = place
  if (isInstalled(tool) && posix.relative(host, project) === hostProjectFolder) return { command: toolRun(place, host), where: '' }
  return { command: toolRun(place, project), where: ', in the folder of this file' }
}

// The lines of the `AGENTS.md` of the tool that the copy in a project changes.
// `projectGuide` throws when one is missing: a test reads the real file.
export const guideTitle = '# Canvas Editor'
export const toolFolderRow = '| `src/`, `tools/` | The tool itself. A screen or a request never changes them. |'
export const commandLinePrefix = 'The guide writes each command of the tool as `canvas <command>`. Here,'
export const developerLinePrefix = 'For a developer of the tool itself'

// The line of the copy that names the version of the tool. `guideVersion`
// reads it back (`canvas status`).
export function versionLine(version: string): string {
  return `This copy of the guide was written by canvas-editor ${version}. Do not change it: \`canvas sync\` writes it again after an update of the tool.`
}

export function guideVersion(text: string | null): string | null {
  if (text === null) return null
  return /^This copy of the guide was written by canvas-editor (\S+)\. /m.exec(text)?.[1] ?? null
}

// The text of the `AGENTS.md` of a project from the one of the tool: the
// version line under the title, the line that says how the command runs
// there, and no row and no line about the code of the tool (a project has
// none).
export function projectGuide(text: string, version: string, run: { command: string; where: string }, guidePath: string): string {
  const lines = text.replaceAll('\r\n', '\n').split('\n')
  const find = (test: (line: string) => boolean, what: string): number => {
    const index = lines.findIndex(test)
    if (index < 0) throw new Error(`The AGENTS.md of the tool has no ${what}.`)
    return index
  }
  const title = find((line) => line === guideTitle, 'title')
  const command = find((line) => line.startsWith(commandLinePrefix), 'line of the command')
  const row = find((line) => line === toolFolderRow, 'row of the tool folders')
  const developer = find((line) => line.startsWith(developerLinePrefix), 'line for a developer of the tool')
  lines[command] =
    `${commandLinePrefix} \`canvas <command>\` runs as \`${run.command} <command>\`${run.where}: ` +
    `\`canvas check -- onboarding/welcome\` is \`${run.command} check -- onboarding/welcome\`.`
  lines[title] = `${guideTitle}\n\n${versionLine(version)}`
  // The fixed sentence names the guide with its path from the host root, as
  // the editor gives it.
  const sentence = agentSentence(guideName)
  for (const [index, line] of lines.entries()) lines[index] = line.replaceAll(sentence, agentSentence(guidePath))
  const out = lines.filter((_, index) => index !== row && index !== developer)
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '')}\n`
}

// What a command does: the files to write and the folders or files to
// remove (absolute paths), what it says, and why it cannot run. A plan with
// a refusal changes nothing.
export type InitPlan = {
  writes: FileWrite[]
  removes: string[]
  notes: string[]
  refusals: string[]
  next: string[]
}

function emptyPlan(): InitPlan {
  return { writes: [], removes: [], notes: [], refusals: [], next: [] }
}

export type InitInput = {
  disk: Disk
  // The folder of the tool, of the host and of the project, absolute.
  tool: string
  host: string
  project: string
  // The value of `--library`, or null.
  library: string | null
  // The folder of the package where the command ran: in a repository with
  // workspaces a package below the host (`apps/web`), whose `package.json`
  // lists the library. The host when it is not given.
  workspace?: string
  // The places of the agents that `--agent` names (`agents.ts`).
  agents?: AgentPlaces
  // The real path behind the links of a path, or null when a link leads
  // nowhere. The path itself when it is not given.
  real?: (path: string) => string | null
}

// The places of the agents of a project: the ones of its `agents.json`, and
// the ones of the option.
function agentPlaces(input: InitInput): AgentPlaces {
  const named = input.agents ?? noAgents
  // The tool repository writes no instruction file.
  const places = isStandalone(input) ? { ...named, instructions: [] } : named
  return joined(parseAgents(input.disk.read(posix.join(input.project, agentsFile))), places)
}

const realOf = (input: InitInput, path: string): string | null => (input.real ?? ((at: string) => at))(path)

// True for a stub below a place whose folder or file is a link, or whose
// folder is a file (a link of Git on Windows): the tool does not write it.
function isBlocked(input: InitInput, place: string, path: string): boolean {
  if (input.disk.read(posix.join(input.host, posix.dirname(path))) !== null) return true
  const [from, to] = [realOf(input, posix.join(input.host, place)), realOf(input, posix.join(input.host, path))]
  return from === null || to === null || !samePath(to, posix.join(from, posix.relative(place, path)))
}

// Why the tool does not write at a place of an agent (a path from the host
// root), or null: a link leads it out of the host, it is in the project or in
// the guide of the tool (a stub would overwrite the skill that it links), or
// a file is where a folder must be.
function placeProblem(input: InitInput, path: string): string | null {
  const { disk, tool, host, project } = input
  const at = posix.join(host, path)
  const target = realOf(input, at)
  if (target === null || !isInside(target, realOf(input, host) ?? host)) return `${path} leads out of the host through a link`
  // A project that is its own host has only the guide to protect.
  const own = samePath(host, project) ? posix.join(isStandalone(input) ? tool : project, guideFolder) : project
  if (isInside(target, realOf(input, own) ?? own)) return `${path} is in the folder of the canvas`
  const isFile = isInstructionFile(path)
  if (isFile && disk.entries(at) !== null) return `${path} is a folder`
  const parts = path.split('/')
  const folders = parts.slice(0, isFile ? -1 : undefined).map((_, index) => parts.slice(0, index + 1).join('/'))
  const file = folders.find((folder) => disk.read(posix.join(host, folder)) !== null)
  return file === undefined ? null : `${file} is a file, not a folder`
}

// The places from a list where the tool writes, and why it leaves out the
// others.
function usable(input: InitInput, paths: string[]): { paths: string[]; notes: string[] } {
  const problems = paths.map((path) => placeProblem(input, path))
  // Two paths of one place (a link in the host, or `.Claude` next to `.claude`
  // where a name has no case): the first one only.
  const places = paths.map((path) => realOf(input, posix.join(input.host, path)))
  const isFirst = (index: number) => places.findIndex((place) => place !== null && samePath(place, places[index] ?? '')) === index
  return {
    paths: paths.filter((_, index) => problems[index] === null && isFirst(index)),
    notes: problems.flatMap((problem) => (problem === null ? [] : [`${problem}: the tool writes nothing there.`])),
  }
}

const foldersOf = (input: InitInput) => usable(input, skillFoldersOf(input.disk, input.host, agentPlaces(input)))
const filesOf = (input: InitInput) => usable(input, instructionFilesOf(input.disk, input.host, agentPlaces(input)))

function isStandalone(input: Pick<InitInput, 'tool' | 'project'>): boolean {
  return samePath(input.tool, input.project)
}

// A file that the user owns once it is there: written only when it is not.
function create(plan: InitPlan, disk: Disk, path: string, text: string): void {
  if (disk.read(path) === null && disk.entries(path) === null) plan.writes.push({ path, text })
}

// A file of the tool: written when it differs.
function keep(plan: InitPlan, disk: Disk, path: string, text: string): void {
  if (disk.read(path) !== text) plan.writes.push({ path, text })
}

// The skills of the guide of the tool.
function guideSkills(disk: Disk, tool: string): SkillSource[] {
  const folder = posix.join(tool, guideFolder, 'skills')
  return (disk.entries(folder) ?? [])
    .map((name) => ({ folder: name, text: disk.read(posix.join(folder, name, 'SKILL.md')) }))
    .filter((skill): skill is SkillSource => skill.text !== null)
}

// The stubs of the skills at the host root, in each folder of an agent
// (`skillFoldersOf`). A stub of a skill that the guide no longer has is
// removed.
function planStubs(plan: InitPlan, input: InitInput): void {
  const { disk, tool, host, project } = input
  const skills = guideSkills(disk, tool)
  const { paths: folders, notes } = foldersOf(input)
  plan.notes.push(...notes)
  const guidePath = posix.join(posix.relative(host, project), guideFolder)
  for (const file of adapterFiles(skills, folders, guidePath)) {
    const folder = posix.dirname(posix.dirname(file.path))
    if (!isBlocked(input, folder, file.path)) keep(plan, disk, posix.join(host, file.path), file.text)
  }
  const names = skills.map((skill) => skill.folder)
  for (const folder of folders) {
    removeStubs(plan, input, folder, (name) => name.startsWith('canvas-') && !names.includes(name))
  }
}

// Removes each stub in a folder whose skill is gone: only a folder that has
// the stub alone (and the files that the system puts in a folder,
// `.DS_Store`). A folder with a file of the user, or a skill that only quotes
// the stub, or that is a link, stays.
function removeStubs(plan: InitPlan, input: InitInput, folder: string, isGone: (name: string) => boolean): void {
  const { disk, host } = input
  for (const name of (disk.entries(posix.join(host, folder)) ?? []).filter(isGone)) {
    if (isBlocked(input, folder, posix.join(folder, name, 'SKILL.md'))) continue
    const path = posix.join(host, folder, name)
    const text = disk.read(posix.join(path, 'SKILL.md'))
    const entries = (disk.entries(path) ?? []).filter((entry) => !systemFiles.has(entry))
    if (text !== null && isStub(text) && entries.length === 1) plan.removes.push(path)
  }
}

// The stubs of the skills of OpenSpec in each folder of an agent but the one
// that has the skills: one for each skill that the tool made (it has a call of
// the tool), where no skill is yet. A stub whose skill is gone is removed.
export function openspecStubs(input: InitInput): InitPlan {
  const { disk, host } = input
  const pathOf = (folder: string, name: string) => posix.join(folder, name, 'SKILL.md')
  const skills = (disk.entries(posix.join(host, openspecSkillFolder)) ?? []).filter(isOpenspecSkill).sort().flatMap((name) => {
    const text = disk.read(posix.join(host, pathOf(openspecSkillFolder, name)))
    if (text === null || !toolCallPattern.test(text)) return []
    try {
      return [{ name, head: skillHead(text) }]
    } catch {
      // A skill with no head: no agent loads it.
      return []
    }
  })
  const plan = emptyPlan()
  for (const folder of foldersOf(input).paths) {
    if (folder === openspecSkillFolder) continue
    for (const { name, head } of skills) {
      if (isBlocked(input, folder, pathOf(folder, name))) continue
      const path = posix.join(host, pathOf(folder, name))
      const there = disk.read(path)
      const text = stubOf(head, pathOf(openspecSkillFolder, name), pathOf(folder, name))
      if (there === null ? disk.entries(posix.dirname(path)) === null : isStub(there)) keep(plan, disk, path, text)
    }
    removeStubs(plan, input, folder, (name) => isOpenspecSkill(name) && disk.read(posix.join(host, pathOf(openspecSkillFolder, name))) === null)
  }
  return plan
}

// The files that the system writes into a folder by itself; they do not make
// a folder of a stub a folder of the user.
const systemFiles = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

// The copy of the guide in the project: `AGENTS.md` with the version line and
// the command line, and each file of `guide/`. A file of the copy that the
// guide of the tool no longer has is removed.
function planGuide(plan: InitPlan, input: InitInput): void {
  const { disk, tool, project } = input
  const agents = disk.read(posix.join(tool, guideName))
  if (agents === null) throw new Error(`The ${guideName} of the tool is missing.`)
  const version = toolVersionOf(disk.read(posix.join(tool, 'package.json')))
  const guide = projectGuide(agents, version, runOf(input), guidePathOf(project, input.host))
  keep(plan, disk, posix.join(project, guideName), guide)
  const files = filesBelow(disk, posix.join(tool, guideFolder))
  // With no guide to copy, each file of the copy would be removed.
  if (files.length === 0) throw new Error(`The ${guideFolder}/ of the tool is missing or cannot be read.`)
  for (const file of files) {
    keep(plan, disk, posix.join(project, guideFolder, file), disk.read(posix.join(tool, guideFolder, file)) ?? '')
  }
  for (const file of filesBelow(disk, posix.join(project, guideFolder))) {
    if (!files.includes(file)) plan.removes.push(posix.join(project, guideFolder, file))
  }
}

// The block in each instruction file of the host root: `AGENTS.md` (made when
// it is not there), and the others of `instructionFilesOf`.
function planBlocks(plan: InitPlan, input: InitInput): void {
  const { disk, host, project } = input
  const block = hostBlock(posix.relative(host, project))
  const { paths, notes } = filesOf(input)
  plan.notes.push(...notes)
  for (const name of paths) {
    const path = posix.join(host, name)
    keep(plan, disk, path, withBlock(disk.read(path), block))
  }
}

// The refusal of a host mode that has no project folder of its own.
function projectIsHostProblem(input: Pick<InitInput, 'host' | 'project'>): string | null {
  return samePath(input.host, input.project)
    ? `The project folder ${input.project} is the root of the host: choose a sub folder, such as ${hostProjectFolder}/.`
    : null
}

// `canvas sync` and the part of `canvas init` that is the tool's own: the copy
// of the guide, the stubs and the block. Standalone: only the stubs, because
// the guide is the tool's own files.
export function syncPlan(input: InitInput): InitPlan {
  const plan = emptyPlan()
  if (isStandalone(input)) {
    planStubs(plan, standaloneInput(input))
    return plan
  }
  const problem = hostProjectProblem(input)
  if (problem !== null) return { ...plan, refusals: [problem] }
  planGuide(plan, input)
  planStubs(plan, input)
  planBlocks(plan, input)
  return plan
}

// Standalone, the tool is the host and the project: one spelling of the
// folder, thus a stub links to the guide of the tool.
function standaloneInput(input: InitInput): InitInput {
  return { ...input, host: input.tool, project: input.tool }
}

// The refusal of a project in a host that is the host root or has no config.
function hostProjectProblem(input: InitInput): string | null {
  const problem = projectIsHostProblem(input)
  if (problem !== null) return problem
  if (input.disk.read(posix.join(input.project, projectConfigName)) === null) {
    return `${input.project} has no ${projectConfigName}: it is no project. Run canvas init first.`
  }
  return null
}

// `canvas agents` in a host: the stubs only.
export function agentsPlan(input: InitInput): InitPlan {
  const plan = emptyPlan()
  if (isStandalone(input)) {
    planStubs(plan, standaloneInput(input))
    return plan
  }
  const problem = hostProjectProblem(input)
  if (problem !== null) return { ...plan, refusals: [problem] }
  planStubs(plan, input)
  return plan
}

// The pack state of the project on the disk (`readPackState` of `pack.ts`
// reads the same files). `CANVAS_NO_PACK` does not count here: init must see
// a pack that is there, or it would write a second one.
function packStateOn(disk: Disk, project: string) {
  const folder = posix.join(project, packsFolder)
  const found: FoundManifest[] = []
  for (const name of disk.entries(folder) ?? []) {
    const text = disk.read(posix.join(folder, name, manifestName))
    if (text !== null) found.push({ folder: name, text })
  }
  return choosePack(found)
}

const installHint = (source: string) => `npm install ${source}`

// The `package.json` files whose dependencies can name the library: of the
// host and, in a repository with workspaces, of the package where the command
// ran.
function packageFiles(input: InitInput): string[] {
  const folders = [input.host, input.workspace ?? input.host]
  return [...new Set(folders)].map((folder) => posix.join(folder, 'package.json'))
}

// The dependencies of those files as one `package.json`.
function hostPackages(input: InitInput): Record<string, Record<string, unknown>> {
  const merged: Record<string, Record<string, unknown>> = {}
  for (const path of packageFiles(input)) {
    const data = parseJson(input.disk.read(path))
    if (!isRecord(data)) continue
    for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
      const value = data[field]
      if (isRecord(value)) merged[field] = { ...merged[field], ...value }
    }
  }
  return merged
}

// The library of the pack: from the option, or the one candidate of the host.
// Null with the refusal in the plan.
function chooseLibrary(plan: InitPlan, input: InitInput, standalone: boolean): LibraryOption | null {
  const { disk, host } = input
  // A package counts when the project can import it: Node looks in
  // `node_modules` from the project upward (`findInstalled`).
  if (input.library !== null) {
    const library = parseLibrary(input.library)
    if (isFolderSource(library.source)) {
      const folder = sourceFolder(library.source, host)
      if (disk.entries(folder) === null) {
        plan.refusals.push(`The folder ${library.source} does not exist in ${host}: a folder of the library is relative to the host root.`)
        return null
      }
      return library
    }
    if (standalone) return library
    const names = dependencyNames(hostPackages(input), ['dependencies', 'devDependencies', 'peerDependencies'])
    // A package that the host does not list can be installed all the same
    // (a package of a workspace, or one that a different package brings).
    if (!names.includes(library.source) && findInstalled(disk, input.project, library.source) === null) {
      plan.refusals.push(`The host has no dependency ${library.source}: install it in the host first (${installHint(library.source)}), then run canvas init again.`)
      return null
    }
    if (library.range !== null) plan.notes.push(`The range ${library.range} is left out: the host has ${library.source} installed.`)
    return { source: library.source, range: null }
  }
  if (standalone) {
    plan.refusals.push('Name the library: canvas init --library <package>@<range> (for example @mui/material@^9).')
    return null
  }
  const candidates = libraryCandidates(hostPackages(input), (name) => findInstalled(disk, input.project, name)?.packageJson ?? null)
  if (candidates.length === 1) {
    plan.notes.push(`The library: ${candidates[0]}, the one dependency of the host with React as a peer dependency.`)
    return { source: candidates[0], range: null }
  }
  if (candidates.length === 0) {
    plan.refusals.push(
      `No package of \`dependencies\` in ${packageFiles(input).join(' or ')} is installed with React as a peer dependency where the project ${input.project} can import it (in a repository with workspaces, run canvas init in the package that lists the library; when the library is installed only in \`node_modules\` of that package, name a project there: --project <package>/canvas). Name the library: canvas init --library <package>, or a folder of the host: --library ./src/<folder>.`,
    )
  } else {
    plan.refusals.push(
      [
        `More than one dependency of the host can be the library. Name it, with one of these commands${input.agents === undefined ? '' : ' (and your --agent again)'}:`,
        ...candidates.map((name) => `  canvas init --library ${name}`),
      ].join('\n'),
    )
  }
  return null
}

// The files of a pack of level 1 (`connected`).
function planPack(plan: InitPlan, input: InitInput, library: LibraryOption, standalone: boolean): void {
  const { disk, tool, project } = input
  const name = packNameOf(library.source)
  const folder = posix.join(project, packsFolder, name)
  const isPackage = !isFolderSource(library.source)
  const stylesheet = isPackage ? stylesheetOf(library.source, findInstalled(disk, project, library.source)?.packageJson) : null
  create(plan, disk, posix.join(folder, manifestName), `${JSON.stringify({ name, sources: [library.source] }, null, 2)}\n`)
  create(
    plan,
    disk,
    posix.join(folder, providerFile),
    fill(template(disk, tool, 'provider.tsx'), {
      imports: stylesheet === null ? '' : `import '${stylesheet}'\n`,
      stylesheetNote: stylesheet === null ? ' as it is' : ' with the stylesheet of the library',
    }),
  )
  create(plan, disk, posix.join(folder, tokensEntry), template(disk, tool, 'tokens.ts'))
  create(plan, disk, posix.join(project, config.tokens), formatTokens([]))
  plan.notes.push(`The pack ${packsFolder}/${name}: the library ${library.source}, with no token yet.`)
  plan.notes.push(
    stylesheet === null
      ? `The provider (${packsFolder}/${name}/${providerFile}) renders the screen with no stylesheet: ${isPackage ? `${library.source} exports none that the command found` : 'the library is a folder of the host'}.`
      : `The provider (${packsFolder}/${name}/${providerFile}) imports the stylesheet ${stylesheet}.`,
  )
  if (standalone && isPackage) {
    const range = library.range ?? 'latest'
    create(
      plan,
      disk,
      posix.join(folder, 'package.json'),
      `${JSON.stringify({ name: `canvas-pack-${name}`, private: true, version: '0.0.0', type: 'module', dependencies: { [library.source]: range } }, null, 2)}\n`,
    )
    plan.next.push(`npm install (it installs ${library.source}@${range}, the package of the pack ${packsFolder}/${name}; add the peer dependencies of the library to ${packsFolder}/${name}/package.json when it names some)`)
  }
}

// The comment above the line of the input material (`sourcesIgnoreLine`).
const sourcesIgnoreComment = '# The input material of the canvas'

// The text of a `.gitignore` (null for no file) with the line of the input
// material, or null when a line about the folder is there. The text that is
// there stays, with its line ends and with or without its last newline.
export function withSourcesIgnored(text: string | null): string | null {
  const old = text ?? ''
  if (sourcesRule(text) !== null) return null
  const end = old.includes('\r\n') ? '\r\n' : '\n'
  const added = `${sourcesIgnoreComment}${end}${sourcesIgnoreLine}`
  // White space only: a comment after spaces on its line would be a pattern.
  if (old.trim() === '') return `${old === '' || old.endsWith('\n') ? old : `${old}${end}`}${added}${end}`
  return old.endsWith('\n') ? `${old}${end}${added}${end}` : `${old}${end}${end}${added}`
}

// The line of the input material in the `.gitignore` of the host. A
// `sources/` with files that no line names can be the host's own code: it
// gets a note only.
function planSourcesIgnore(plan: InitPlan, input: InitInput): void {
  const { disk, host, project } = input
  const material = posix.join(host, sourcesFolder)
  // A folder of that name with the project in it is of the application
  // (`sources/app/canvas/`): the line would keep the project out of Git.
  if (isInside(project, material)) return
  const path = posix.join(host, '.gitignore')
  const old = disk.read(path)
  const text = withSourcesIgnored(old)
  if (text === null) return
  const byHand = `To keep it out of Git, add the line ${sourcesIgnoreLine} to .gitignore.`
  // A folder that cannot be read can have files.
  if (contentOf(disk, material).length > 0 || unreadableFolder(disk, material)) {
    plan.notes.push(`The host has a ${sourcesFolder}/ with files already; init does not change .gitignore. When it is the input material: ${byHand}`)
    return
  }
  // A link, a folder, or a file that gives no text (no permission): a write
  // would go to a different file, fail, or lose its lines.
  const unread = old === null && listed(disk.entries(host) ?? [], '.gitignore')
  if (isBlocked(input, '.', '.gitignore') || isFolderOn(disk, path) || unread) {
    plan.notes.push(`init cannot change the .gitignore of the host. The input material goes into ${sourcesFolder}/. ${byHand}`)
    return
  }
  plan.writes.push({ path, text })
  plan.notes.push(`Added ${sourcesIgnoreLine} to .gitignore: Git does not track the input material. To track it, change the line to !${sourcesIgnoreLine}`)
}

// `canvas init`.
export function initPlan(input: InitInput): InitPlan {
  const { disk, tool, project } = input
  const standalone = isStandalone(input)
  const plan = emptyPlan()
  if (!standalone) {
    const problem = projectIsHostProblem(input)
    if (problem !== null) return { ...plan, refusals: [problem] }
    const entries = disk.entries(project)
    if (entries === null && disk.read(project) !== null) return { ...plan, refusals: [`${project} is a file, not a folder.`] }
    if (unreadableFolder(disk, project)) return { ...plan, refusals: [`${project} cannot be read: give it the permission to read, or choose a different folder with --project.`] }
    if (entries !== null && entries.length > 0 && disk.read(posix.join(project, projectConfigName)) === null) {
      return { ...plan, refusals: [`${project} is not empty and is no canvas project (it has no ${projectConfigName}): choose a new or an empty folder with --project.`] }
    }
  }
  const state = packStateOn(disk, project)
  let created = false
  if (state.kind === 'error') return { ...plan, refusals: [`The pack is not valid: ${state.message}.`] }
  if (state.kind === 'one') {
    plan.notes.push(`The pack ${state.pack.folder} is there; init does not change it.`)
    if (input.library !== null && !state.pack.sources.includes(parseLibrary(input.library).source)) {
      plan.notes.push(`--library ${input.library} is left out: the pack has ${state.pack.sources.join(', ')}. To change the library, follow the skill canvas-library-setup.`)
    }
  } else {
    const library = chooseLibrary(plan, input, standalone)
    if (library === null) return { ...plan, notes: [], writes: [] }
    planPack(plan, input, library, standalone)
    created = true
  }
  const { agents } = input
  if (agents !== undefined) {
    const path = posix.join(project, agentsFile)
    const text = agentsText(agentPlaces(input))
    if (text !== agentsText(parseAgents(disk.read(path)))) plan.writes.push({ path, text })
  }
  if (!standalone) {
    create(plan, disk, posix.join(project, projectConfigName), template(disk, tool, 'canvas.config.ts'))
    create(
      plan,
      disk,
      posix.join(project, 'tsconfig.json'),
      fill(template(disk, tool, 'tsconfig.json'), { tokens: relativePath(project, posix.join(tool, tokensEntryFile)) }),
    )
    create(plan, disk, posix.join(project, '.gitignore'), template(disk, tool, 'gitignore'))
    planSourcesIgnore(plan, input)
    const sync = syncPlan({ ...input, disk: withWrites(disk, plan.writes) })
    plan.writes.push(...sync.writes)
    plan.removes.push(...sync.removes)
    plan.notes.push(...sync.notes)
    const run = runOf(input)
    const folder = posix.relative(input.host, project)
    plan.next.push(`${run.where === '' ? '' : `cd ${folder} && `}${run.command} dev (it opens the editor; the canvas shows the library)`)
  } else {
    planStubs(plan, standaloneInput(input))
    if (agents !== undefined && agents.instructions.length > 0) plan.notes.push(`In the tool repository init writes no instruction file: in ${agents.instructions.join(', ')}, tell the agent to read ${guideName}.`)
    plan.next.push('npm run dev (it opens the editor; the canvas shows the library)')
  }
  plan.next.push(
    created ? `Ask the agent for a screen, or first for the stories of a flow: its screens then follow them, and a transcript or notes in ${sourcesFolder}/ help. For the tokens of the library (not needed for the first screen), give it: ${tokensSentence}` : 'Ask the agent for a screen, or first for the stories of a flow. canvas status shows the state of the project.',
  )
  return plan
}

// A disk that has the planned writes, for a plan that builds on another.
function withWrites(disk: Disk, writes: readonly FileWrite[]): Disk {
  const files = new Map(writes.map((write) => [write.path, write.text]))
  return {
    read: (path) => files.get(path) ?? disk.read(path),
    entries: disk.entries,
    folder: (path) => !files.has(path) && isFolderOn(disk, path),
  }
}

// Writes a plan. A remove of a path that is not there does nothing.
export function applyInit(plan: InitPlan): void {
  if (plan.refusals.length > 0) throw new Error(plan.refusals.join('\n'))
  for (const write of plan.writes) writeWithFolders(write)
  for (const path of plan.removes) rmSync(path, { recursive: true, force: true })
}

// The text that a command prints for a plan: each file, relative to `base`,
// then the notes and the next steps. The files in one of `groups` (absolute
// folders: the copy of the guide, a folder of stubs) are one line with their
// count.
export function planReport(plan: InitPlan, base: string, done: string, groups: readonly string[] = []): string {
  if (plan.refusals.length > 0) return plan.refusals.join('\n')
  const counts = new Map<string, number>()
  const lines: string[] = []
  for (const write of plan.writes) {
    const group = groups.find((folder) => write.path.startsWith(`${folder}/`))
    if (group === undefined) lines.push(`wrote ${posix.relative(base, write.path)}`)
    else {
      if (!counts.has(group)) lines.push(group)
      counts.set(group, (counts.get(group) ?? 0) + 1)
    }
  }
  for (const [index, line] of lines.entries()) {
    const n = counts.get(line)
    if (n !== undefined) lines[index] = `wrote ${posix.relative(base, line)}/ (${n === 1 ? '1 file' : `${n} files`})`
  }
  lines.push(...plan.removes.map((path) => `removed ${posix.relative(base, path)}`))
  if (lines.length === 0) lines.push(done)
  lines.push(...plan.notes)
  if (plan.next.length > 0) lines.push('', 'Next:', ...plan.next.map((step) => `  ${step}`))
  return lines.join('\n')
}

// The project of `canvas init`: the option, then the variable, then the tool
// itself when the command runs in the tool repository (standalone), else
// `canvas/` of the host. The host is the one that each later command finds
// for that project (`hostRoot` of `<current folder>/canvas`): in a repository
// with workspaces, run in a package below it, that is the root of the
// repository, thus the project, the stubs, the block and the lookup of later
// commands from the root agree.
export function initProject(
  option: string | null,
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
  tool: string,
  exists: (path: string) => boolean,
): string {
  const named = namedProject(option, env, cwd)
  if (named !== null) return named
  const folder = slashes(cwd)
  // In the folder of a clone of the tool, also in a package of it
  // (`packs/mui/`), the project is the tool (as `noProjectProblem`).
  if (!isInstalled(tool) && isInside(folder, slashes(tool))) return slashes(tool)
  if (samePath(hostRoot(folder, exists), tool)) return slashes(tool)
  // With no host above it, `hostRoot` gives the project itself.
  const nested = posix.join(folder, hostProjectFolder)
  const host = hostRoot(nested, exists)
  return host === nested ? nested : posix.join(host, hostProjectFolder)
}

// The package where the command ran: the nearest folder from `cwd` up to the
// host that has a `package.json`; the host when `cwd` is not in it.
export function workspaceOf(cwd: string, host: string, exists: (path: string) => boolean): string {
  const start = slashes(cwd)
  if (!isInside(start, host)) return host
  for (let folder: string | null = start; folder !== null && !samePath(folder, host); folder = parentOf(folder)) {
    if (exists(posix.join(folder, 'package.json'))) return folder
  }
  return host
}

// The input of a command: the host that the project gives, and the package
// where the command ran.
export function inputOf(tool: string, project: string, library: string | null, cwd: string): InitInput {
  const host = hostRoot(project, existsSync)
  return { disk: diskOf(), tool, project, host, library, workspace: workspaceOf(cwd, host, existsSync), real: realPath }
}

// The real path of a path whose last parts need not be there yet; null for a
// link that leads nowhere (a write would go through it).
function realPath(path: string): string | null {
  for (let at: string | null = path; at !== null; at = parentOf(at)) {
    try {
      return posix.join(slashes(realpathSync.native(at)), path.slice(at.length))
    } catch {
      if (isLink(at)) return null
    }
  }
  return path
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

// What a command did after its plan: more files, and what it says.
type After = { writes: FileWrite[]; notes: string[]; removes: string[] }

// Applies a plan, then does `after`, and prints the report of the two.
function run(plan: InitPlan, input: InitInput, done: string, after: () => After = () => ({ writes: [], notes: [], removes: [] })): number {
  if (plan.refusals.length > 0) {
    console.error(planReport(plan, input.host, done))
    return 1
  }
  applyInit(plan)
  const { writes, notes, removes } = withStubs(after(), input)
  const groups = [posix.join(input.project, guideFolder), ...foldersOf(input).paths.map((folder) => posix.join(input.host, folder))]
  console.log(planReport({ ...plan, writes: [...plan.writes, ...writes], removes: [...plan.removes, ...removes], notes: [...plan.notes, ...notes] }, input.host, done, groups))
  return 0
}

// Writes the stubs of the skills of OpenSpec after a call of it; gives the
// text of an error, or null.
export function writeStubs(place: Pick<InitInput, 'disk' | 'tool' | 'host' | 'project'>): string | null {
  const { notes } = withStubs({ writes: [], notes: [], removes: [] }, { ...place, library: null, real: realPath })
  return notes[0] ?? null
}

// What a command did, with the stubs of the skills of OpenSpec: they need the
// skills on the disk. A failure is a note, as OpenSpec is optional.
function withStubs(after: After, input: InitInput): After {
  try {
    const plan = openspecStubs(isStandalone(input) ? standaloneInput(input) : input)
    applyInit(plan)
    return { ...after, writes: [...after.writes, ...plan.writes], removes: [...after.removes, ...plan.removes] }
  } catch (error) {
    return { ...after, notes: [...after.notes, `The stubs of the skills of OpenSpec are not all written: ${messageOf(error)}`] }
  }
}

// The layers of a project with their places from the host root, for
// the report of `canvas init`. `specs` is true when OpenSpec is set up.
export function layerLines(input: Pick<InitInput, 'disk' | 'tool' | 'host' | 'project'>, specs: boolean): string[] {
  const at = (name: string) => posix.join(relativePath(input.host, input.project), name)
  return [
    'The layers of the project (each but the screens is optional):',
    `  input material, what the people gave (transcripts, notes): ${sourcesFolder}/`,
    `  context, the product and its words: ${contextFile}`,
    `  stories, what the people do and why: ${at(storiesFolder)}/`,
    `  screens, how it looks: ${at(config.screens)}/`,
    `  specifications, what the system does: ${specs ? `openspec/ (${hostCommand(input, 'openspec')})` : 'OpenSpec is not set up'}`,
    `  handoff, the document for the developers: ${handoffFolder}/`,
  ]
}

export function initCommand(
  tool: string,
  project: string,
  library: string | null,
  cwd: string,
  agents: readonly string[] = [],
  openspec: OpenspecRunner = runOpenspec,
  list: () => AgentFolders | null = () => agentFolders(diskOf(), tool),
): number {
  const { places, problems } = chosenPlaces(agents, list)
  const base = inputOf(tool, project, library, cwd)
  const input = agents.length === 0 ? base : { ...base, agents: places }
  const refusals = [...problems, ...usable(input, [...places.skills, ...places.instructions]).notes]
  if (refusals.length > 0) {
    console.error(refusals.join('\n'))
    return 1
  }
  const { host } = input
  return run(initPlan(input), input, 'The project is set up; nothing changed.', () => {
    const { writes, notes, ready } = setUpOpenspec({ disk: input.disk, env: process.env, project, host, tool }, openspec)
    const files = isStandalone(input) ? '' : `; instructions in ${filesOf(input).paths.join(', ')}`
    const agentLine = agents.length === 0 ? [] : [`The agents: skills in ${foldersOf(input).paths.join(', ')}${files}.`]
    return { writes, notes: [...notes, ...agentLine, ...layerLines(input, ready)], removes: [] }
  })
}

export function syncCommand(tool: string, project: string): number {
  const input = inputOf(tool, project, null, project)
  return run(syncPlan(input), input, 'The guide, the stubs and the block are up to date.', () => {
    // Else the skills are of an OpenSpec of the user.
    if (openspecPackage(input.disk, tool) === null) return { writes: [], notes: [], removes: [] }
    const { writes, problem } = rewriteSkills(input)
    return { writes, notes: problem === null ? [] : [problem], removes: [] }
  })
}

export function agentsCommand(tool: string, project: string): number {
  const input = inputOf(tool, project, null, project)
  return run(agentsPlan(input), input, 'The stubs are up to date.')
}

