// `canvas status`: the state of a project as a list that a person and an
// agent read. It is the proof of the setup that needs no page: the plugin in
// the Vite config, the library and its level, the tokens by group, the
// guidance of the library, the input material, the context, the screens, the
// stories, OpenSpec, the handoff, the findings of the check, the way to the
// agent, the dev server, and the version of the tool that wrote the copy of
// the guide.
//
// `readStatus` reads the project from the disk; `statusText` (pure) gives the
// text.

import { readdirSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import { guidePath } from '../src/editor/requests/agent-sentence.ts'
import { counted } from '../src/words.ts'
import { connectSentence, librarySetupSkill, tokensSentence } from '../src/library-setup.ts'
import { isRecord, messageOf, parseTokens, tokenGroups, type TokenGroup } from '../src/tokens/format.ts'
import { agentOf, settingText, wayText, type AgentWay } from './agent.ts'
import { noPluginText, readAppSettings, type AppSettings } from './app-config.ts'
import { checkProject, type FindingKind } from './check.ts'
import { devRecordName, readDevServer } from './dev-record.ts'
import { contentOf, contextPresence, diskOf, filesBelow, handoffDocuments, type Disk } from './disk.ts'
import { guideVersion, hasCopy, inputOf, openspecStubs, syncPlan, toolVersionOf } from './init.ts'
import { levelOf, type Level } from './library-info.ts'
import { installStep, setupOf } from './openspec.ts'
import { defaultSettings, type AgentSetting, type Settings } from './options.ts'
import { contextFile, guideHome, guideName, handoffDocument, handoffFolder, openspecFolder, sourcesFolder, storiesFolder, tokensFile, workFolder } from './project.ts'
import { readScreenList } from './screen-files.ts'

export type TokenState =
  | { kind: 'missing' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; groups: Partial<Record<TokenGroup, number>>; count: number }

// The flows by their story files, by the names of these files (`_root` for the
// screens with no flow): with screens (`drawn`), with no screens (`undrawn`),
// and the flows with screens and no story file (`missing`).
export type StoriesState =
  | { kind: 'ok'; drawn: string[]; undrawn: string[]; missing: string[] }
  | { kind: 'error'; message: string }

// The input material of the project: the count of its files.
export type SourcesState = { kind: 'ok'; files: number } | { kind: 'error'; message: string }

// The context of the project: there or not.
export type ContextState = { kind: 'ok'; exists: boolean } | { kind: 'error'; message: string }

// The handoff documents of the project: the name of the newest one, or null
// with none.
export type HandoffState = { kind: 'ok'; newest: string | null } | { kind: 'error'; message: string }

// OpenSpec: no package (with what installs it), installed and not set up
// in the app, the same with an `openspec/` that the tool did not make (`own`:
// `canvas init` does not set it up), or set up, with the count of the open
// changes.
export type OpenspecState =
  | { kind: 'missing'; install: string }
  | { kind: 'installed'; version: string | null }
  | { kind: 'own'; version: string | null }
  | { kind: 'ready'; version: string | null; changes: number }
  | { kind: 'error'; message: string }

export type Status = {
  project: string
  // The plugin in the Vite config of the app: there, not there, or a config
  // that cannot be read.
  plugin: Exclude<AppSettings['kind'], 'error'> | { error: string }
  // The sources of the library (the option `library`) and its level.
  library: readonly string[]
  level: Level
  // The token entry (the option `tokens`), or null, and the token file.
  tokenEntry: string | null
  tokens: TokenState
  // The skills of the library and its `AGENTS.md`, relative to the app.
  skills: string[]
  libraryGuide: string | null
  sources: SourcesState
  context: ContextState
  screens: { count: number; flows: number }
  stories: StoriesState
  openspec: OpenspecState
  handoff: HandoffState
  check: { findings: number; kinds: Partial<Record<FindingKind, number>> }
  // The option `agent` and its way in the environment of this command.
  agent: { setting: AgentSetting; way: AgentWay }
  // The dev server of the app that runs (`dev-record.ts`), or null.
  dev: { url: string } | null
  tool: string
  // The copy of the guide: the version that wrote it, the count of files that
  // `canvas sync` would write, or the error of that plan (a guide of the tool
  // that is missing, a skill with a bad head). Null with no copy.
  guide: { version: string | null; changes: number; error: string | null } | null
}

// The folder of the guidance of a library in the app: its `AGENTS.md`, and its
// skills in `skills/`.
const libraryHome = posix.join(guideHome, 'library')
const libraryGuidePath = posix.join(libraryHome, guideName)
const librarySkillPath = posix.join(libraryHome, 'skills/canvas-library-<name>/SKILL.md')

function count(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1
  return counts
}

function readTokenState(file: string, read: (path: string) => string | null): TokenState {
  const text = read(file)
  if (text === null) return { kind: 'missing' }
  try {
    const tokens = parseTokens(JSON.parse(text))
    return { kind: 'ok', groups: count(tokens.map((token) => token.group)), count: tokens.length }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The skills of the library, relative to the app.
function librarySkills(disk: Disk, project: string): string[] {
  const folder = posix.join(libraryHome, 'skills')
  return (disk.entries(posix.join(project, folder)) ?? [])
    .filter((name) => name.startsWith('canvas-library-'))
    .map((name) => posix.join(folder, name, 'SKILL.md'))
    .filter((path) => disk.read(posix.join(project, path)) !== null)
    .sort()
}

// The disk with the errors of a folder: a folder that is there and cannot be
// read is an error, not an empty one.
function strictDisk(): Disk {
  return {
    ...diskOf(),
    entries(path) {
      const stats = statSync(path, { throwIfNoEntry: false })
      return stats?.isDirectory() ? readdirSync(path) : null
    },
  }
}

// A file in place of a folder is an error, not an empty folder.
function refuseFile(disk: Disk, folder: string): void {
  if (disk.entries(folder) === null && disk.read(folder) !== null) throw new Error(`${folder} is not a folder`)
}

// The name of the story file of the screens with no flow (`guide/stories.md`).
const rootStories = '_root'

// The stories of a project, by the names of their files. `flows` are the flows
// of its screens.
export function storiesState(disk: Disk, project: string, flows: readonly string[]): StoriesState {
  try {
    const folder = posix.join(project, storiesFolder)
    refuseFile(disk, folder)
    const told = filesBelow(disk, folder)
      .filter((file) => file.endsWith('.md') && !posix.basename(file).startsWith('.'))
      .map((file) => file.slice(0, -'.md'.length))
      .sort()
    const drawn = new Set(flows.map((flow) => (flow === '' ? rootStories : flow)))
    return {
      kind: 'ok',
      drawn: told.filter((flow) => drawn.has(flow)),
      undrawn: told.filter((flow) => !drawn.has(flow)),
      missing: [...drawn].filter((flow) => !told.includes(flow)).sort(),
    }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The input material of a project.
export function sourcesState(disk: Disk, project: string): SourcesState {
  try {
    const folder = posix.join(project, sourcesFolder)
    refuseFile(disk, folder)
    return { kind: 'ok', files: contentOf(disk, folder).length }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The context of a project (`contextPresence`).
export function contextState(disk: Disk, project: string): ContextState {
  try {
    const file = posix.join(project, contextFile)
    const presence = contextPresence(disk, project)
    if (presence === 'folder') return { kind: 'error', message: `${file} is a folder` }
    if (presence === 'unreadable') return { kind: 'error', message: `${file} cannot be read` }
    return { kind: 'ok', exists: presence === 'present' }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The newest handoff document of a project (`handoffDocuments`), by its day and
// its number.
export function handoffState(disk: Disk, project: string): HandoffState {
  try {
    const folder = posix.join(project, handoffFolder)
    refuseFile(disk, folder)
    // Each name is a handoff document: `handoffDocument` gives no null here.
    const later = (a: string, b: string) => {
      const [x, y] = [handoffDocument(a)!, handoffDocument(b)!]
      return x.day !== y.day ? x.day > y.day : x.number > y.number
    }
    const newest = handoffDocuments(disk, folder).reduce<string | null>((best, name) => (best === null || later(name, best) ? name : best), null)
    return { kind: 'ok', newest }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// OpenSpec in a project: an open change is a folder of `openspec/changes/`, as
// OpenSpec counts it.
export function openspecState(disk: Disk, tool: string, project: string): OpenspecState {
  try {
    const setup = setupOf(disk, tool, project)
    if (setup.kind === 'missing') return { kind: 'missing', install: installStep(tool) }
    const { packageJson } = setup.installed
    const version = isRecord(packageJson) && typeof packageJson.version === 'string' ? packageJson.version : null
    if (setup.kind !== 'ready') return { kind: setup.kind === 'own' ? 'own' : 'installed', version }
    const folder = posix.join(project, openspecFolder, 'changes')
    const changes = (disk.entries(folder) ?? []).filter(
      (name) => name !== 'archive' && !name.startsWith('.') && disk.entries(posix.join(folder, name)) !== null,
    )
    return { kind: 'ready', version, changes: changes.length }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The state of the project. `tool` is the folder of the tool. With no plugin
// and with a config that cannot be read, the screens are the ones of the
// default folder.
export async function readStatus(project: string, tool: string): Promise<Status> {
  const disk = diskOf()
  const app = await readAppSettings(project)
  const settings: Settings = app.kind === 'ok' ? app.settings : defaultSettings
  const tokens = readTokenState(posix.join(project, tokensFile), disk.read)
  const list = readScreenList(project, settings)
  const result = checkProject(project, list, settings)
  const libraryGuide = disk.read(posix.join(project, libraryGuidePath)) === null ? null : libraryGuidePath
  const dev = readDevServer(project)
  const flows = list.screens.map((entry) => entry.flow)
  const strict = strictDisk()
  const input = inputOf(tool, project)
  let guide: Status['guide'] = null
  if (hasCopy(input)) {
    const version = guideVersion(disk.read(posix.join(project, guidePath)))
    try {
      const parts = [syncPlan(input), openspecStubs(input)]
      guide = { version, changes: parts.reduce((sum, { writes, removes }) => sum + writes.length + removes.length, 0), error: null }
    } catch (error) {
      guide = { version, changes: 0, error: messageOf(error) }
    }
  }
  return {
    project,
    plugin: app.kind === 'error' ? { error: app.message } : app.kind,
    library: settings.library,
    level: levelOf(settings, tokens.kind === 'ok' ? tokens.count : null),
    tokenEntry: settings.tokens,
    tokens,
    skills: librarySkills(disk, project),
    libraryGuide,
    sources: sourcesState(strict, project),
    context: contextState(strict, project),
    screens: { count: list.screens.length, flows: new Set(flows).size },
    stories: storiesState(strict, project, flows),
    openspec: openspecState(strict, tool, project),
    handoff: handoffState(strict, project),
    check: { findings: result.findings.length, kinds: count(result.findings.map((finding) => finding.kind)) },
    agent: { setting: settings.agent, way: agentOf(settings.agent, process.env) },
    dev: dev === null ? null : { url: dev.url },
    tool: toolVersionOf(disk.read(posix.join(tool, 'package.json'))),
    guide,
  }
}

// The line of the next step of the setup, or null when the setup is done. The
// level `ready` is not the end of level 2: the setup is done when the library
// skill and the `AGENTS.md` of the library are there too.
export function nextStep(status: Status): string | null {
  if (typeof status.plugin === 'object') return 'Fix the Vite config of the app: the dev server and the build stop on this error.'
  if (status.plugin === 'no-plugin') return "Add the plugin to the Vite config of the app: canvas() from 'canvas-editor/vite' in `plugins` (canvas init says the line)."
  if (status.guide === null) return `Write the guide for the agent into ${guideHome}/: canvas init.`
  if (status.level === 'none') return `Connect a library (the option \`library\` of the plugin), or give the agent: ${connectSentence}`
  if (status.level === 'connected' && (status.tokenEntry === null || status.tokens.kind === 'ok')) {
    return `Set up the tokens (level 2): give the agent: ${tokensSentence} You can create screens meanwhile.`
  }
  if (status.tokens.kind !== 'ok') return 'Write the token file: canvas tokens (the dev server writes it too).'
  if (status.skills.length === 0) {
    return `Write the library skill ${librarySkillPath} (level 2 of the skill ${librarySetupSkill}). The tokens are set up; the agent has no library skill yet.`
  }
  if (status.libraryGuide === null) {
    return `Write ${libraryGuidePath} (level 2 of the skill ${librarySetupSkill}): the instructions of the library for the agent, with the link to the library skill.`
  }
  return null
}

function sourcesText(sources: SourcesState): string {
  if (sources.kind === 'error') return `cannot be read: ${sources.message}`
  return sources.files === 0 ? `no file in ${sourcesFolder}/ (the input material is optional)` : `${counted(sources.files, 'file')} in ${sourcesFolder}/`
}

function contextText(context: ContextState): string {
  if (context.kind === 'error') return `cannot be read: ${context.message}`
  return context.exists ? contextFile : `no ${contextFile} (the context is optional)`
}

function handoffText(handoff: HandoffState): string {
  if (handoff.kind === 'error') return `cannot be read: ${handoff.message}`
  return handoff.newest === null ? `no document in ${handoffFolder}/ (the handoff is optional)` : `${handoffFolder}/${handoff.newest}`
}

function storiesText(stories: StoriesState): string {
  if (stories.kind === 'error') return `cannot be read: ${stories.message}`
  const { drawn, undrawn, missing } = stories
  if (drawn.length + undrawn.length === 0) return 'no story file (the stories are optional)'
  const parts: string[] = []
  if (drawn.length > 0) parts.push(drawn.join(', '))
  if (undrawn.length > 0) parts.push(`with a story file and no screens: ${undrawn.join(', ')} (not drawn yet, or the flow has a new name)`)
  if (missing.length > 0) parts.push(`with screens and no story file: ${missing.join(', ')}`)
  return parts.join('; ')
}

function openspecText(openspec: OpenspecState): string {
  if (openspec.kind === 'error') return `cannot be read: ${openspec.message}`
  if (openspec.kind === 'missing') return `not installed (optional); to add it: ${openspec.install}, then canvas init`
  const version = openspec.version ?? 'unknown version'
  if (openspec.kind === 'installed') return `${version} is installed and not set up: canvas init`
  if (openspec.kind === 'own') return `${version} is installed; openspec/ is there already, and canvas init does not set it up: canvas openspec init in a terminal`
  return `${version}, ${counted(openspec.changes, 'open change')}`
}

// Pure: the text of a status.
export function statusText(status: Status): string {
  const lines: string[] = []
  lines.push(`Project: ${status.project}`)
  if (typeof status.plugin === 'object') lines.push(`Plugin: the Vite config of the app cannot be read: ${status.plugin.error}`)
  else lines.push(`Plugin: ${status.plugin === 'ok' ? 'canvas() is in the Vite config' : noPluginText}`)
  if (status.library.length === 0) lines.push('Library: none is connected (level none)')
  else lines.push(`Library: ${status.library.join(', ')} (level ${status.level})`)
  const tokens = status.tokens
  if (tokens.kind === 'missing') lines.push(`Tokens: no ${tokensFile}${status.tokenEntry === null ? ' (the plugin has no option `tokens`)' : ''}`)
  else if (tokens.kind === 'error') lines.push(`Tokens: ${tokensFile} is not valid: ${tokens.message}`)
  else if (tokens.count === 0) lines.push('Tokens: none yet; the editor has no token controls and counts no value as a deviation')
  else {
    const groups = tokenGroups.map((group) => `${group} ${tokens.groups[group] ?? 0}`).join(', ')
    lines.push(`Tokens: ${tokens.count} (${groups})`)
  }
  if (status.library.length > 0) {
    lines.push(`Library skill: ${status.skills.length === 0 ? 'none yet' : status.skills.join(', ')}`)
    lines.push(`Library guide: ${status.libraryGuide ?? `none yet (${libraryGuidePath})`}`)
  }
  lines.push(`Input material: ${sourcesText(status.sources)}`)
  lines.push(`Context: ${contextText(status.context)}`)
  lines.push(`Screens: ${counted(status.screens.count, 'screen')} in ${counted(status.screens.flows, 'flow')}`)
  lines.push(`Stories: ${storiesText(status.stories)}`)
  lines.push(`OpenSpec: ${openspecText(status.openspec)}`)
  lines.push(`Handoff: ${handoffText(status.handoff)}`)
  const kinds = Object.entries(status.check.kinds)
    .map(([kind, n]) => `${kind} ${n}`)
    .join(', ')
  lines.push(`Check: ${status.check.findings === 0 ? 'no finding' : `${counted(status.check.findings, 'finding')} (${kinds}); canvas check lists them`}`)
  // `'auto'` is decided in the terminal of the dev server, which can be a
  // different one.
  const auto = status.agent.setting === 'auto' ? ', in this terminal; the dev server decides it in its own' : ''
  lines.push(`Agent: ${wayText(status.agent.way)} (agent ${settingText(status.agent.setting)}${auto})`)
  lines.push(`Dev server: ${status.dev === null ? `no record of a running one (${posix.join(workFolder, devRecordName)})` : `${status.dev.url} (running)`}`)
  if (status.guide === null) lines.push('Guide: no copy: run canvas init')
  else {
    const { version, changes, error } = status.guide
    let state: string
    if (error !== null) state = `canvas sync cannot run: ${error}`
    else if (changes === 0) state = 'up to date'
    else state = `canvas sync writes ${counted(changes, 'file')} (the tool is canvas-editor ${status.tool})`
    lines.push(`Guide: ${guidePath}, written by canvas-editor ${version}; ${state}`)
  }
  const next = nextStep(status)
  lines.push(next === null ? 'Next: the setup is done.' : `Next: ${next}`)
  return lines.join('\n')
}

export async function statusCommand(project: string, tool: string): Promise<number> {
  const status = await readStatus(project, tool)
  console.log(statusText(status))
  return 0
}
