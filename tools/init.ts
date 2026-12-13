// `canvas init`, `canvas sync` and `canvas agents`: the setup of the canvas in
// a Vite app, and the files of the tool in it.
//
// `init` writes the copy of the guide (`canvas/AGENTS.md`, `canvas/guide/`),
// the stubs of the skills, the block in the instruction files, two lines in
// `.gitignore`, the first screen when the app has no screens folder, and
// OpenSpec. A file of the user that is there stays as it is: the entry of the
// app and its Vite config get no change, and the report says the lines for
// them. A second run changes nothing. `sync` writes the copy, the stubs and the
// block again after an update of the tool. `agents` writes the stubs only; in
// the folder of the tool these are the stubs of its own guide.
//
// The plans are pure over a disk given as an argument (`Disk`); `applyInit`
// writes a plan, and the `…Command` functions are the commands of `cli.ts`.

import { lstatSync, realpathSync, rmSync } from 'node:fs'
import { posix } from 'node:path'
import { agentSentence, guidePath } from '../src/editor/requests/agent-sentence.ts'
import { connectSentence, tokensSentence } from '../src/library-setup.ts'
import { isRecord, messageOf } from '../src/tokens/format.ts'
import { counted } from '../src/words.ts'
import { adapterFiles, guideBlock, isStub, skillHead, stubOf, withBlock, type SkillSource } from './adapters.ts'
import { agentFolders, agentsFile, agentsText, isInstructionFile, chosenPlaces, instructionFilesOf, joined, noAgents, parseAgents, skillFoldersOf, type AgentFolders, type AgentPlaces } from './agents.ts'
import type { AppSettings } from './app-config.ts'
import { contentOf, diskOf, filesBelow, findInstalled, listed, parseJson, unreadableFolder, writeWithFolders, type Disk, type FileWrite } from './disk.ts'
import { isFolderSource, sourceFolder } from './library-info.ts'
import { isOpenspecSkill, openspecPackage, openspecSkillFolder, runOpenspec, setUpOpenspec, toolCallPattern, toolRun, rewriteSkills, type OpenspecRunner } from './openspec.ts'
import { defaultSettings, screensFolder, type Settings } from './options.ts'
import {
  contextFile,
  guideHome,
  guideName,
  handoffFolder,
  isInside,
  parentOf,
  relativePath,
  samePath,
  shellPath,
  slashes,
  sourcesFolder,
  sourcesIgnoreLine,
  sourcesRule,
  storiesFolder,
  viteConfigNames,
  workFolder,
} from './project.ts'
import { fill, template } from './template.ts'

// The folder of the guide in the tool, and next to the copy of its entry in an
// app.
export const guideFolder = 'guide'

// The library of the option `--library`: a package with an optional range
// (`@mui/material@^9`), or a folder of the app (`./src/ui`).
export type LibraryOption = { source: string; range: string | null }

export function parseLibrary(text: string): LibraryOption {
  if (isFolderSource(text)) return { source: text, range: null }
  const at = text.lastIndexOf('@')
  if (at <= 0) return { source: text, range: null }
  const range = text.slice(at + 1)
  return { source: text.slice(0, at), range: range === '' ? null : range }
}

// The packages that React itself is made of: not a library of components.
const reactPackages = ['react', 'react-dom']

// The names in one field of a `package.json`.
function dependencyNames(packageJson: unknown, field: string): string[] {
  const value = isRecord(packageJson) ? packageJson[field] : null
  return isRecord(value) ? Object.keys(value) : []
}

// The candidates for the library of an app: each package of `dependencies`
// that has React as a peer dependency, sorted. A package that a different
// candidate has as a peer dependency is left out: it is a part that the
// library needs (a styling engine), not the library. `read` gives the parsed
// `package.json` of an installed package, or null. Development dependencies
// are left out: they are tools of the app (tests, stories), seldom the
// components of the product.
export function libraryCandidates(appPackage: unknown, read: (name: string) => unknown): string[] {
  const peers = new Map<string, string[]>()
  for (const name of dependencyNames(appPackage, 'dependencies')) {
    if (reactPackages.includes(name)) continue
    const packageJson = read(name)
    if (!isRecord(packageJson) || !isRecord(packageJson.peerDependencies)) continue
    const names = Object.keys(packageJson.peerDependencies)
    if (names.includes('react')) peers.set(name, names)
  }
  const needed = new Set([...peers.values()].flat())
  return [...peers.keys()].filter((name) => !needed.has(name)).sort()
}

// The version of the tool, from its `package.json`.
export function toolVersionOf(packageText: string | null): string {
  const data = parseJson(packageText)
  return isRecord(data) && typeof data.version === 'string' ? data.version : 'unknown'
}

// The lines of the `AGENTS.md` of the tool that the copy in an app changes.
// `projectGuide` throws when one is missing: a test reads the real file.
export const guideTitle = '# Canvas Editor'
export const toolFolderRow = '| `../src/`, `../tools/` | The tool itself. A screen or a request never changes them. |'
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

// The text of the `AGENTS.md` of an app from the one of the tool: the
// version line under the title, the line that says how the command runs
// there (`run`, from the root of the app), and no row and no line about the code
// of the tool (an app has none).
export function projectGuide(text: string, version: string, run: string): string {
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
    `${commandLinePrefix} \`canvas <command>\` runs as \`${run} <command>\`, in the root of the app: ` +
    `\`canvas check -- onboarding/welcome\` is \`${run} check -- onboarding/welcome\`.`
  lines[title] = `${guideTitle}\n\n${versionLine(version)}`
  // The fixed sentence names the guide with its path from the root of the app,
  // as the editor gives it.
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

// The folders of a command. `project` is the root of the app; it is the folder
// of the tool only for `canvas agents` in this repository.
export type ProjectInput = {
  disk: Disk
  // The folder of the tool and of the project, absolute.
  tool: string
  project: string
  // The places of the agents that `--agent` names (`agents.ts`).
  agents?: AgentPlaces
  // The real path behind the links of a path, or null when a link leads
  // nowhere. The path itself when it is not given.
  real?: (path: string) => string | null
}

export type InitInput = ProjectInput & {
  // The value of `--library`, or null.
  library: string | null
  // What the Vite config of the app says.
  app: AppSettings
}

const isTool = (input: Pick<ProjectInput, 'tool' | 'project'>): boolean => samePath(input.tool, input.project)

// The folder of the guide from the root of the project.
const guideIn = (input: ProjectInput): string => (isTool(input) ? guideFolder : posix.join(guideHome, guideFolder))

// The places of the agents of a project: the ones of its `agents.json`, and
// the ones of the option.
function agentPlaces(input: ProjectInput): AgentPlaces {
  return joined(parseAgents(input.disk.read(posix.join(input.project, agentsFile))), input.agents ?? noAgents)
}

const realOf = (input: ProjectInput, path: string): string | null => (input.real ?? ((at: string) => at))(path)

// True for a stub below a place whose folder or file is a link, or whose
// folder is a file (a link of Git on Windows): the tool does not write it.
function isBlocked(input: ProjectInput, place: string, path: string): boolean {
  if (input.disk.read(posix.join(input.project, posix.dirname(path))) !== null) return true
  const [from, to] = [realOf(input, posix.join(input.project, place)), realOf(input, posix.join(input.project, path))]
  return from === null || to === null || !samePath(to, posix.join(from, posix.relative(place, path)))
}

// Why the tool does not write at a place of an agent (a path from the root
// of the project), or null: a link leads it out of the project, it is in the
// folder of the guide (a stub would overwrite the skill that it links), or a
// file is where a folder must be.
function placeProblem(input: ProjectInput, path: string): string | null {
  const { disk, project } = input
  const at = posix.join(project, path)
  const target = realOf(input, at)
  if (target === null || !isInside(target, realOf(input, project) ?? project)) return `${path} leads out of the project through a link`
  const own = posix.join(project, isTool(input) ? guideFolder : guideHome)
  if (isInside(target, realOf(input, own) ?? own)) return `${path} is in the folder of the canvas`
  const isFile = isInstructionFile(path)
  if (isFile && disk.entries(at) !== null) return `${path} is a folder`
  const parts = path.split('/')
  const folders = parts.slice(0, isFile ? -1 : undefined).map((_, index) => parts.slice(0, index + 1).join('/'))
  const file = folders.find((folder) => disk.read(posix.join(project, folder)) !== null)
  return file === undefined ? null : `${file} is a file, not a folder`
}

// The places from a list where the tool writes, and why it leaves out the
// others.
function usable(input: ProjectInput, paths: string[]): { paths: string[]; notes: string[] } {
  const problems = paths.map((path) => placeProblem(input, path))
  // Two paths of one place (a link in the project, or `.Claude` next to `.claude`
  // where a name has no case): the first one only.
  const places = paths.map((path) => realOf(input, posix.join(input.project, path)))
  const isFirst = (index: number) => places.findIndex((place) => place !== null && samePath(place, places[index] ?? '')) === index
  return {
    paths: paths.filter((_, index) => problems[index] === null && isFirst(index)),
    notes: problems.flatMap((problem) => (problem === null ? [] : [`${problem}: the tool writes nothing there.`])),
  }
}

const foldersOf = (input: ProjectInput) => usable(input, skillFoldersOf(input.disk, input.project, agentPlaces(input)))
const filesOf = (input: ProjectInput) => usable(input, instructionFilesOf(input.disk, input.project, agentPlaces(input)))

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

// The stubs of the skills in each folder of an agent
// (`skillFoldersOf`). A stub of a skill that the guide no longer has is
// removed.
function planStubs(plan: InitPlan, input: ProjectInput): void {
  const { disk, tool, project } = input
  const skills = guideSkills(disk, tool)
  const { paths: folders, notes } = foldersOf(input)
  plan.notes.push(...notes)
  for (const file of adapterFiles(skills, folders, guideIn(input))) {
    const folder = posix.dirname(posix.dirname(file.path))
    if (!isBlocked(input, folder, file.path)) keep(plan, disk, posix.join(project, file.path), file.text)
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
function removeStubs(plan: InitPlan, input: ProjectInput, folder: string, isGone: (name: string) => boolean): void {
  const { disk, project } = input
  for (const name of (disk.entries(posix.join(project, folder)) ?? []).filter(isGone)) {
    if (isBlocked(input, folder, posix.join(folder, name, 'SKILL.md'))) continue
    const path = posix.join(project, folder, name)
    const text = disk.read(posix.join(path, 'SKILL.md'))
    const entries = (disk.entries(path) ?? []).filter((entry) => !systemFiles.has(entry))
    if (text !== null && isStub(text) && entries.length === 1) plan.removes.push(path)
  }
}

// The stubs of the skills of OpenSpec in each folder of an agent but the one
// that has the skills: one for each skill that the tool made (it has a call of
// the tool), where no skill is yet. A stub whose skill is gone is removed.
export function openspecStubs(input: ProjectInput): InitPlan {
  const { disk, project } = input
  const pathOf = (folder: string, name: string) => posix.join(folder, name, 'SKILL.md')
  const skills = (disk.entries(posix.join(project, openspecSkillFolder)) ?? []).filter(isOpenspecSkill).sort().flatMap((name) => {
    const text = disk.read(posix.join(project, pathOf(openspecSkillFolder, name)))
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
      const path = posix.join(project, pathOf(folder, name))
      const there = disk.read(path)
      const text = stubOf(head, pathOf(openspecSkillFolder, name), pathOf(folder, name))
      if (there === null ? disk.entries(posix.dirname(path)) === null : isStub(there)) keep(plan, disk, path, text)
    }
    removeStubs(plan, input, folder, (name) => isOpenspecSkill(name) && disk.read(posix.join(project, pathOf(openspecSkillFolder, name))) === null)
  }
  return plan
}

// The files that the system writes into a folder by itself; they do not make
// a folder of a stub a folder of the user.
const systemFiles = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini'])

// The copy of the guide in an app (`canvas/`): `AGENTS.md` with the version line and
// the command line, and each file of `guide/`. A file of the copy that the
// guide of the tool no longer has is removed.
function planGuide(plan: InitPlan, input: ProjectInput): void {
  const { disk, tool, project } = input
  const agents = disk.read(posix.join(tool, guideName))
  if (agents === null) throw new Error(`The ${guideName} of the tool is missing.`)
  const version = toolVersionOf(disk.read(posix.join(tool, 'package.json')))
  keep(plan, disk, posix.join(project, guidePath), projectGuide(agents, version, toolRun(input)))
  const copy = posix.join(project, guideIn(input))
  const files = filesBelow(disk, posix.join(tool, guideFolder))
  // With no guide to copy, each file of the copy would be removed.
  if (files.length === 0) throw new Error(`The ${guideFolder}/ of the tool is missing or cannot be read.`)
  for (const file of files) {
    keep(plan, disk, posix.join(copy, file), disk.read(posix.join(tool, guideFolder, file)) ?? '')
  }
  for (const file of filesBelow(disk, copy)) {
    if (!files.includes(file)) plan.removes.push(posix.join(copy, file))
  }
}

// The block in each instruction file of the app: `AGENTS.md` (made when
// it is not there), and the others of `instructionFilesOf`.
function planBlocks(plan: InitPlan, input: ProjectInput): void {
  const { disk, project } = input
  const block = guideBlock(guidePath)
  const { paths, notes } = filesOf(input)
  plan.notes.push(...notes)
  for (const name of paths) {
    const path = posix.join(project, name)
    keep(plan, disk, path, withBlock(disk.read(path), block))
  }
}

// True when the app has the copy of the guide that the tool wrote.
export const hasCopy = ({ disk, project }: ProjectInput): boolean => guideVersion(disk.read(posix.join(project, guidePath))) !== null

const noCopy = `The app has no copy of the guide in ${guideHome}/. Run canvas init first.`

// The files of the tool in an app: the copy of the guide, the stubs and the
// block.
function planTool(plan: InitPlan, input: ProjectInput): void {
  planGuide(plan, input)
  planStubs(plan, input)
  planBlocks(plan, input)
}

// `canvas sync`.
export function syncPlan(input: ProjectInput): InitPlan {
  const plan = emptyPlan()
  if (!hasCopy(input)) return { ...plan, refusals: [noCopy] }
  planTool(plan, input)
  return plan
}

// `canvas agents`: the stubs only.
export function agentsPlan(input: ProjectInput): InitPlan {
  const plan = emptyPlan()
  if (!isTool(input) && !hasCopy(input)) return { ...plan, refusals: [noCopy] }
  planStubs(plan, input)
  return plan
}

// The library for the option `library` of the plugin, as its source: from
// `--library`, or the one candidate of the app. Null with none, with more than
// one, and when the plugin has it; the plan then says so.
function chooseLibrary(plan: InitPlan, input: InitInput, settings: Settings): string | null {
  const { disk, project } = input
  const named = input.library === null ? null : parseLibrary(input.library)
  if (named !== null) {
    if (settings.library.includes(named.source)) return null
    if (isFolderSource(named.source)) {
      if (disk.entries(sourceFolder(named.source, project)) !== null) return named.source
      plan.refusals.push(`The folder ${named.source} does not exist in ${project}: a folder of the library is relative to the root of the app.`)
      return null
    }
    // A package counts when the app can import it: Node looks in
    // `node_modules` from the app upward.
    if (findInstalled(disk, project, named.source) === null) {
      plan.refusals.push(`The app has no package ${named.source}: install it first (npm install ${named.source}${named.range === null ? '' : `@${named.range}`}), then run canvas init again.`)
      return null
    }
    return named.source
  }
  if (settings.library.length > 0) return null
  const candidates = libraryCandidates(parseJson(disk.read(posix.join(project, 'package.json'))), (name) => findInstalled(disk, project, name)?.packageJson ?? null)
  if (candidates.length === 1) {
    plan.notes.push(`The library: ${candidates[0]}, the one dependency of the app with React as a peer dependency.`)
    return candidates[0]
  }
  plan.notes.push(
    candidates.length === 0
      ? `No dependency of the app has React as a peer dependency, thus no library is named. The canvas works with none; to connect one, give the agent: ${connectSentence}`
      : `More than one dependency of the app can be the library: ${candidates.join(', ')}. Name yours in the option \`library\` of the plugin.`,
  )
  return null
}

// The line of the work files in the `.gitignore` of an app.
const workIgnoreLine = `/${workFolder}/`

// A line of a `.gitignore` about that folder, in each spelling. With `!` the
// user tracks it.
const workPattern = /^!?(?:\/|\*\*\/)?\.canvas(?:\/\*{0,2})?$/

const namesWork = (text: string | null): boolean => (text ?? '').split(/\r?\n/).some((line) => workPattern.test(line.trimEnd()))

// The text of a `.gitignore` (null for no file) with one more line and a
// comment above it. The text that is there stays, with its line ends and with
// or without its last newline.
export function withIgnored(text: string | null, comment: string, line: string): string {
  const old = text ?? ''
  const end = old.includes('\r\n') ? '\r\n' : '\n'
  const added = `${comment}${end}${line}`
  // White space only: a comment after spaces on its line would be a pattern.
  if (old.trim() === '') return `${old === '' || old.endsWith('\n') ? old : `${old}${end}`}${added}${end}`
  return old.endsWith('\n') ? `${old}${end}${added}${end}` : `${old}${end}${end}${added}`
}

// The lines of the work files and of the input material in the `.gitignore` of
// the app, each when no line names its folder. A `sources/` with files that no
// line names can be code of the app: it gets a note only.
function planIgnore(plan: InitPlan, input: InitInput): void {
  const { disk, project } = input
  const path = posix.join(project, '.gitignore')
  const old = disk.read(path)
  const lines: string[] = []
  let text = old
  if (!namesWork(old)) {
    text = withIgnored(text, '# The work files of the canvas', workIgnoreLine)
    lines.push(workIgnoreLine)
  }
  if (sourcesRule(old) === null) {
    const material = posix.join(project, sourcesFolder)
    // A folder that cannot be read can have files.
    if (contentOf(disk, material).length > 0 || unreadableFolder(disk, material)) {
      plan.notes.push(`The app has a ${sourcesFolder}/ with files already; init adds no line for it to .gitignore. When it is the input material: to keep it out of Git, add the line ${sourcesIgnoreLine}.`)
    } else {
      text = withIgnored(text, '# The input material of the canvas', sourcesIgnoreLine)
      lines.push(sourcesIgnoreLine)
    }
  }
  if (text === null || lines.length === 0) return
  // A link, a folder, or a file that gives no text (no permission): a write
  // would go to a different file, fail, or lose its lines.
  const unread = old === null && listed(disk.entries(project) ?? [], '.gitignore')
  if (isBlocked(input, '.', '.gitignore') || disk.folder(path) || unread) {
    plan.notes.push(`init cannot change the .gitignore of the app. Add these lines to it: ${lines.join(', ')}`)
    return
  }
  plan.writes.push({ path, text })
  plan.notes.push(`Added to .gitignore: ${lines.join(', ')}.${lines.includes(sourcesIgnoreLine) ? ` Git does not track the input material; to track it, change its line to !${sourcesIgnoreLine}` : ''}`)
}

// The first screen of an app, from the folder of the screens: an example with
// one control.
export const firstScreen = 'start/welcome.tsx'

function planFirstScreen(plan: InitPlan, input: InitInput, settings: Settings): void {
  const { disk, tool, project } = input
  const folder = screensFolder(settings)
  if (folder === null || disk.folder(posix.join(project, folder))) return
  plan.writes.push({
    path: posix.join(project, folder, firstScreen),
    text: fill(template(disk, tool, 'welcome.tsx'), { width: String(settings.widths[0]) }),
  })
  plan.notes.push(`The first screen: ${posix.join(folder, firstScreen)}, an example with one control. Change it or delete it.`)
}

const entryNames = ['src/main.tsx', 'src/main.jsx', 'src/main.ts', 'src/main.js']

// What the user or the agent does by hand, because the files are theirs: the
// install of the tool, the plugin in the Vite config, and `<Prototype />` in
// the entry.
function handSteps(input: InitInput, settings: Settings, library: string | null): string[] {
  const { app, disk, tool, project } = input
  const steps: string[] = []
  const text = (name: string) => disk.read(posix.join(project, name))
  if (findInstalled(disk, project, 'canvas-editor') === null) {
    steps.push(`Install the tool in the app: npm install -D ${shellPath(relativePath(project, tool))}`)
  }
  const option = library === null ? '' : `{ library: ['${library}'] }`
  const config = viteConfigNames.find((name) => text(name) !== null) ?? viteConfigNames[0]
  if (app.kind !== 'ok') {
    steps.push(`In ${config}, add the plugin: import canvas from 'canvas-editor/vite', and canvas(${option}) in \`plugins\`.`)
  } else if (library !== null) {
    steps.push(`In ${config}, name the library in the plugin: canvas(${option}).`)
  }
  const entry = entryNames.find((name) => text(name) !== null)
  const shows = ['src/App.tsx', 'src/App.jsx', ...entryNames].some((name) => text(name)?.includes('canvas-editor/runtime'))
  if (settings.screens.kind === 'folder' && !shows) {
    steps.push(`In ${entry ?? 'the entry of the app'}, render the screens: import { Prototype } from 'canvas-editor/runtime', and <Prototype /> in the providers of the app (the theme, the styles).`)
  }
  return steps
}

// `canvas init`.
export function initPlan(input: InitInput): InitPlan {
  const { app, disk, project, agents } = input
  const plan = emptyPlan()
  const refused = (text: string): InitPlan => ({ ...emptyPlan(), refusals: [text] })
  if (isTool(input)) return refused('This is the folder of the tool, not an app. Run canvas init in the folder of a Vite app, or name it with --project <folder>.')
  if (disk.read(posix.join(project, 'package.json')) === null) {
    return refused(`${project} has no package.json: canvas init sets up a Vite app that exists. Make one first (npm create vite@latest), then run canvas init in its folder.`)
  }
  const home = posix.join(project, guideHome)
  if (!hasCopy(input) && (disk.read(posix.join(project, guidePath)) !== null || disk.entries(posix.join(home, guideFolder)) !== null || disk.read(home) !== null)) {
    return refused(`${guideHome}/ of the app has a guide that the tool did not write, and the copy of the guide goes there. Move ${guidePath} and ${guideHome}/${guideFolder}/ away, then run canvas init again.`)
  }
  const settings = app.kind === 'ok' ? app.settings : defaultSettings
  const library = chooseLibrary(plan, input, settings)
  if (plan.refusals.length > 0) return { ...emptyPlan(), refusals: plan.refusals }
  if (app.kind === 'error') plan.notes.push(`The Vite config of the app cannot be read: ${app.message}`)

  if (agents !== undefined) {
    const path = posix.join(project, agentsFile)
    const text = agentsText(agentPlaces(input))
    if (text !== agentsText(parseAgents(disk.read(path)))) plan.writes.push({ path, text })
  }
  planIgnore(plan, input)
  planFirstScreen(plan, input, settings)
  planTool(plan, { ...input, disk: withWrites(disk, plan.writes) })
  plan.next.push(
    ...handSteps(input, settings, library),
    'Start the app (npm run dev): its button Canvas opens the canvas.',
    `Ask the agent for a screen, or first for the stories of a flow: its screens then follow them, and a transcript or notes in ${sourcesFolder}/ help.`,
  )
  if (settings.tokens === null && (library !== null || settings.library.length > 0)) {
    plan.next.push(`For the tokens of the library (not needed for the first screen), give the agent: ${tokensSentence}`)
  }
  return plan
}

// A disk that has the planned writes, for a plan that builds on another.
function withWrites(disk: Disk, writes: readonly FileWrite[]): Disk {
  const files = new Map(writes.map((write) => [write.path, write.text]))
  return {
    read: (path) => files.get(path) ?? disk.read(path),
    entries: disk.entries,
    folder: (path) => !files.has(path) && disk.folder(path),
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
    if (n !== undefined) lines[index] = `wrote ${posix.relative(base, line)}/ (${counted(n, 'file')})`
  }
  lines.push(...plan.removes.map((path) => `removed ${posix.relative(base, path)}`))
  if (lines.length === 0) lines.push(done)
  lines.push(...plan.notes)
  if (plan.next.length > 0) lines.push('', 'Next:', ...plan.next.map((step) => `  ${step}`))
  return lines.join('\n')
}

// The input of a command on the disk.
export function inputOf(tool: string, project: string): ProjectInput {
  return { disk: diskOf(), tool, project, real: realPath }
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
function run(plan: InitPlan, input: ProjectInput, done: string, after: () => After = () => ({ writes: [], notes: [], removes: [] })): number {
  if (plan.refusals.length > 0) {
    console.error(planReport(plan, input.project, done))
    return 1
  }
  applyInit(plan)
  const { writes, notes, removes } = withStubs(after(), input)
  const groups = [posix.join(input.project, guideIn(input)), ...foldersOf(input).paths.map((folder) => posix.join(input.project, folder))]
  console.log(planReport({ ...plan, writes: [...plan.writes, ...writes], removes: [...plan.removes, ...removes], notes: [...plan.notes, ...notes] }, input.project, done, groups))
  return 0
}

// Writes the stubs of the skills of OpenSpec after a call of it; gives the
// text of an error, or null.
export function writeStubs(place: Pick<ProjectInput, 'disk' | 'tool' | 'project'>): string | null {
  const { notes } = withStubs({ writes: [], notes: [], removes: [] }, { ...place, real: realPath })
  return notes[0] ?? null
}

// What a command did, with the stubs of the skills of OpenSpec: they need the
// skills on the disk. A failure is a note, as OpenSpec is optional.
function withStubs(after: After, input: ProjectInput): After {
  try {
    const plan = openspecStubs(input)
    applyInit(plan)
    return { ...after, writes: [...after.writes, ...plan.writes], removes: [...after.removes, ...plan.removes] }
  } catch (error) {
    return { ...after, notes: [...after.notes, `The stubs of the skills of OpenSpec are not all written: ${messageOf(error)}`] }
  }
}

// Where the screens of an app are, for the config of OpenSpec and the report.
export function screensPlace(settings: Settings): string {
  const folder = screensFolder(settings)
  return folder === null ? 'the addresses in the option `screens` of the plugin in the Vite config' : `${folder}/<flow>/<name>.tsx`
}

// The layers of a project with their places from its root, for the report of
// `canvas init`. `specs` is true when OpenSpec is set up.
export function layerLines(input: Pick<ProjectInput, 'disk' | 'tool' | 'project'>, settings: Settings, specs: boolean): string[] {
  return [
    'The layers of the project (each but the screens is optional):',
    `  input material, what the people gave (transcripts, notes): ${sourcesFolder}/`,
    `  context, the product and its words: ${contextFile}`,
    `  stories, what the people do and why: ${storiesFolder}/`,
    `  screens, how it looks and works: ${screensPlace(settings)}`,
    `  specifications, what the system does: ${specs ? `openspec/ (${toolRun(input)} openspec)` : 'OpenSpec is not set up'}`,
    `  handoff, the document for the developers: ${handoffFolder}/`,
  ]
}

export function initCommand(
  tool: string,
  project: string,
  library: string | null,
  app: AppSettings,
  agents: readonly string[] = [],
  openspec: OpenspecRunner = runOpenspec,
  list: () => AgentFolders | null = () => agentFolders(diskOf(), tool),
): number {
  const { places, problems } = chosenPlaces(agents, list)
  const base: InitInput = { ...inputOf(tool, project), library, app }
  const input = agents.length === 0 ? base : { ...base, agents: places }
  const refusals = [...problems, ...usable(input, [...places.skills, ...places.instructions]).notes]
  if (refusals.length > 0) {
    console.error(refusals.join('\n'))
    return 1
  }
  const settings = app.kind === 'ok' ? app.settings : defaultSettings
  return run(initPlan(input), input, 'The app is set up; nothing changed.', () => {
    const { writes, notes, ready } = setUpOpenspec({ disk: input.disk, env: process.env, project, tool }, openspec, screensPlace(settings))
    const agentLine = agents.length === 0 ? [] : [`The agents: skills in ${foldersOf(input).paths.join(', ')}; instructions in ${filesOf(input).paths.join(', ')}.`]
    return { writes, notes: [...notes, ...agentLine, ...layerLines(input, settings, ready)], removes: [] }
  })
}

export function syncCommand(tool: string, project: string): number {
  const input = inputOf(tool, project)
  return run(syncPlan(input), input, 'The guide, the stubs and the block are up to date.', () => {
    // Else the skills are of an OpenSpec of the user.
    if (openspecPackage(input.disk, tool) === null) return { writes: [], notes: [], removes: [] }
    const { writes, problem } = rewriteSkills(input)
    return { writes, notes: problem === null ? [] : [problem], removes: [] }
  })
}

export function agentsCommand(tool: string, project: string): number {
  const input = inputOf(tool, project)
  return run(agentsPlan(input), input, 'The stubs are up to date.')
}
