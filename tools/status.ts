// `canvas status`: the state of a project as a list that a person and an
// agent read. It is the proof of the setup that needs no page: the library and
// its level, the provider, the tokens by group, the library skill, the
// `AGENTS.md` of the pack, the input material, the context, the screens, the
// stories, OpenSpec, the handoff, the findings of the check, the command of
// the agent, and the version of the tool that wrote the copy of the guide.
//
// `readStatus` reads the project from the disk; `statusText` (pure) gives the
// text.

import { existsSync, readdirSync, statSync } from 'node:fs'
import { posix } from 'node:path'
import { config } from '../canvas.config.ts'
import { counted } from '../src/words.ts'
import { connectSentence, librarySetupSkill, tokensSentence } from '../src/frame/library-setup.ts'
import { isRecord, messageOf, parseTokens, tokenGroups, type TokenGroup } from '../src/tokens/format.ts'
import { agentOf, settingText, wayText, type AgentChoice, type AgentWay } from './agent.ts'
import { checkProject, readProjectScreens, type FindingKind } from './check.ts'
import { devRecordName, readDevServer } from './dev-record.ts'
import { contentOf, contextPresence, diskOf, filesBelow, handoffDocuments, type Disk } from './disk.ts'
import { guideVersion, inputOf, openspecStubs, syncPlan, toolVersionOf } from './init.ts'
import { installStep, setupOf } from './openspec.ts'
import { levelOf, librarySources, packErrorText, providerPath, readPackState, type Level } from './pack.ts'
import { projectDefaults, readProjectSettings, type ProjectSettings } from './project-config.ts'
import { contextFile, guideName, handoffDocument, handoffFolder, hostRoot, isInside, openspecFolder, projectConfigName, samePath, sourcesFolder, storiesFolder } from './project.ts'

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

// The input material in the host root: the count of its files.
export type SourcesState = { kind: 'ok'; files: number } | { kind: 'error'; message: string }

// The context of the project in the host root: there or not.
export type ContextState = { kind: 'ok'; exists: boolean } | { kind: 'error'; message: string }

// The handoff documents in the host root: the name of the newest one, or null
// with none.
export type HandoffState = { kind: 'ok'; newest: string | null } | { kind: 'error'; message: string }

// OpenSpec: no package (with what installs it), installed and not set up in
// the host, the same with an `openspec/` that the tool did not make (`own`:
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
  // The host root, or null in standalone.
  host: string | null
  // The pack, or null with none; an error of the pack state as its text.
  library: { name: string; sources: string[]; folder: string } | null
  packError: string | null
  level: Level
  // The provider of the pack, relative to the project, and whether it exists.
  provider: { path: string; exists: boolean } | null
  tokens: TokenState
  // The library skill of the pack, relative to the project, or null with none.
  skill: string | null
  // The `AGENTS.md` of the pack, relative to the project, and whether it
  // exists. Null with no pack.
  packGuide: { path: string; exists: boolean } | null
  sources: SourcesState
  context: ContextState
  screens: { count: number; flows: number }
  stories: StoriesState
  openspec: OpenspecState
  handoff: HandoffState
  check: { findings: number; kinds: Partial<Record<FindingKind, number>> }
  // The setting `agent` and its way in the environment of this command.
  agent: { setting: AgentChoice; way: AgentWay }
  // The dev server of the project that runs (`dev-record.ts`), or null.
  dev: { url: string } | null
  tool: string
  // The copy of the guide in a host: the version that wrote it (null when the
  // copy has no version line), the count of files that `canvas sync` would
  // write (null when it refuses: no project), and the error of that plan
  // (a guide of the tool that is missing, a skill with a bad head). Null in
  // standalone.
  guide: { version: string | null; changes: number | null; error: string | null } | null
  // The error of the `canvas.config.ts` of the project, or null. The status
  // then reads the defaults.
  settingsError: string | null
}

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

// The library skill of a pack, relative to the project.
function skillPath(pack: { name: string; folder: string }): string {
  return posix.join(pack.folder, 'skills', `canvas-library-${pack.name}`, 'SKILL.md')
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

// The input material of a host (or of the project, standalone). A folder of
// that name with the project in it (`project`) is of the application
// (`sources/app/canvas/`), not the input material.
export function sourcesState(disk: Disk, host: string, project?: string): SourcesState {
  try {
    const folder = posix.join(host, sourcesFolder)
    if (project !== undefined && isInside(project, folder)) return { kind: 'ok', files: 0 }
    refuseFile(disk, folder)
    return { kind: 'ok', files: contentOf(disk, folder).length }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The context of a host (`contextPresence`).
export function contextState(disk: Disk, host: string): ContextState {
  try {
    const file = posix.join(host, contextFile)
    const presence = contextPresence(disk, host)
    if (presence === 'folder') return { kind: 'error', message: `${file} is a folder` }
    if (presence === 'unreadable') return { kind: 'error', message: `${file} cannot be read` }
    return { kind: 'ok', exists: presence === 'present' }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The newest handoff document of a host (`handoffDocuments`), by its day and
// its number. A folder of that name with the project in it is of the
// application, as for `sourcesState`.
export function handoffState(disk: Disk, host: string, project?: string): HandoffState {
  try {
    const folder = posix.join(host, handoffFolder)
    if (project !== undefined && isInside(project, folder)) return { kind: 'ok', newest: null }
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

// OpenSpec in a host: an open change is a folder of `openspec/changes/`, as
// OpenSpec counts it.
export function openspecState(disk: Disk, tool: string, host: string): OpenspecState {
  try {
    const setup = setupOf(disk, tool, host)
    if (setup.kind === 'missing') return { kind: 'missing', install: installStep(tool) }
    const { packageJson } = setup.installed
    const version = isRecord(packageJson) && typeof packageJson.version === 'string' ? packageJson.version : null
    if (setup.kind !== 'ready') return { kind: setup.kind === 'own' ? 'own' : 'installed', version }
    const folder = posix.join(host, openspecFolder, 'changes')
    const changes = (disk.entries(folder) ?? []).filter(
      (name) => name !== 'archive' && !name.startsWith('.') && disk.entries(posix.join(folder, name)) !== null,
    )
    return { kind: 'ready', version, changes: changes.length }
  } catch (error) {
    return { kind: 'error', message: messageOf(error) }
  }
}

// The state of the project. `tool` is the folder of the tool; the project is
// standalone when it is that folder.
export async function readStatus(project: string, tool: string): Promise<Status> {
  const disk = diskOf()
  const standalone = samePath(project, tool)
  const host = standalone ? null : hostRoot(project, existsSync)
  const state = readPackState(project)
  const pack = state.kind === 'one' ? state.pack : null
  const packError = state.kind === 'error' ? packErrorText(state.message) : null
  const tokens = readTokenState(posix.join(project, config.tokens), disk.read)
  const level = packError !== null ? 'none' : levelOf(pack, tokens.kind === 'ok' ? tokens.count : null)
  let settings: ProjectSettings = projectDefaults
  let settingsError: string | null = null
  try {
    settings = await readProjectSettings(project)
  } catch (error) {
    settingsError = messageOf(error)
  }
  const screens = readProjectScreens(project, config.screens, settings.widths)
  const entries = screens.entries
  const result = checkProject(project, screens, {
    library: pack === null ? null : librarySources(pack, project, host ?? project),
    scaleKeys: pack?.scaleKeys ?? null,
    widths: settings.widths,
  })
  const skill = pack === null ? null : skillPath(pack)
  const packGuide = pack === null ? null : posix.join(pack.folder, guideName)
  const dev = readDevServer(project)
  const flows = entries.map((entry) => entry.flow)
  const strict = strictDisk()
  let guide: Status['guide'] = null
  if (host !== null) {
    const version = guideVersion(disk.read(posix.join(project, guideName)))
    try {
      const input = inputOf(tool, project, null, project)
      const plan = syncPlan(input)
      const parts = plan.refusals.length > 0 ? null : [plan, openspecStubs(input)]
      guide = { version, changes: parts?.reduce((sum, { writes, removes }) => sum + writes.length + removes.length, 0) ?? null, error: null }
    } catch (error) {
      guide = { version, changes: null, error: messageOf(error) }
    }
  }
  return {
    project,
    host,
    library: pack === null ? null : { name: pack.name, sources: pack.sources, folder: pack.folder },
    packError,
    level,
    provider: pack === null ? null : { path: posix.relative(project, providerPath(pack, project)), exists: existsSync(providerPath(pack, project)) },
    tokens,
    skill: skill !== null && existsSync(posix.join(project, skill)) ? skill : null,
    packGuide: packGuide === null ? null : { path: packGuide, exists: existsSync(posix.join(project, packGuide)) },
    sources: sourcesState(strict, host ?? project, project),
    context: contextState(strict, host ?? project),
    screens: { count: entries.length, flows: new Set(flows).size },
    stories: storiesState(strict, project, flows),
    openspec: openspecState(strict, tool, host ?? project),
    handoff: handoffState(strict, host ?? project, project),
    check: { findings: result.findings.length, kinds: count(result.findings.map((finding) => finding.kind)) },
    agent: { setting: settings.agent, way: agentOf(settings.agent, process.env) },
    dev: dev === null ? null : { url: dev.url },
    tool: toolVersionOf(disk.read(posix.join(tool, 'package.json'))),
    guide,
    settingsError,
  }
}

// The line of the next step of the setup, or null when the setup is done.
// The level `ready` is not the end of level 2: the setup is done when the
// library skill and the `AGENTS.md` of the pack are there too.
export function nextStep(status: Status): string | null {
  if (status.packError !== null) return 'Fix the pack: the dev server, the build and the check stop on this error.'
  if (status.settingsError !== null) return `Fix ${projectConfigName}: the dev server and the build stop on this error.`
  if (status.level === 'none') return `Connect a library: canvas init --library <package>, or give the agent: ${connectSentence}`
  if (status.provider !== null && !status.provider.exists) return `Write the provider ${status.provider.path}: the screens cannot render without it.`
  if (status.tokens.kind !== 'ok') return 'Write the token file: canvas tokens.'
  if (status.level === 'connected') return `Set up the tokens (level 2): give the agent: ${tokensSentence} You can create screens meanwhile.`
  if (status.library !== null && status.skill === null) {
    return `Write the library skill ${skillPath(status.library)} (level 2, step 5 of the skill ${librarySetupSkill}). The tokens are set up; the agent has no library skill yet.`
  }
  if (status.packGuide !== null && !status.packGuide.exists) {
    return `Write ${status.packGuide.path} (level 2, step 6 of the skill ${librarySetupSkill}): the instructions of the library for the agent, with the link to the library skill.`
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
  lines.push(`Project: ${status.project}${status.host === null ? ' (standalone)' : `, in the host ${status.host}`}`)
  if (status.settingsError !== null) lines.push(`Config: ${projectConfigName} is not valid: ${status.settingsError}`)
  if (status.packError !== null) lines.push(`Library: the pack is not valid: ${status.packError}`)
  else if (status.library === null) lines.push('Library: none is connected (level none)')
  else lines.push(`Library: ${status.library.sources.join(', ')}, the pack ${status.library.folder} (level ${status.level})`)
  if (status.provider !== null) lines.push(`Provider: ${status.provider.path}${status.provider.exists ? '' : ' is missing'}`)
  const tokens = status.tokens
  if (tokens.kind === 'missing') lines.push(`Tokens: no ${config.tokens}`)
  else if (tokens.kind === 'error') lines.push(`Tokens: ${config.tokens} is not valid: ${tokens.message}`)
  else if (tokens.count === 0) lines.push('Tokens: none yet; the editor has no token controls and counts no value as a deviation')
  else {
    const groups = tokenGroups.map((group) => `${group} ${tokens.groups[group] ?? 0}`).join(', ')
    lines.push(`Tokens: ${tokens.count} (${groups})`)
  }
  if (status.library !== null) lines.push(`Library skill: ${status.skill ?? 'none yet'}`)
  if (status.packGuide !== null) lines.push(`Pack guide: ${status.packGuide.exists ? status.packGuide.path : `none yet (${status.packGuide.path})`}`)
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
  lines.push(`Dev server: ${status.dev === null ? `no record of a running one (${posix.join(config.work, devRecordName)})` : `${status.dev.url} (running)`}`)
  if (status.guide === null) lines.push(`Guide: the guide of the tool, canvas-editor ${status.tool}`)
  else {
    const written = status.guide.version === null ? 'the copy has no version line' : `written by canvas-editor ${status.guide.version}`
    const { changes, error } = status.guide
    let state: string
    if (error !== null) state = `canvas sync cannot run: ${error}`
    else if (changes === null) state = 'no copy: run canvas init'
    else if (changes === 0) state = 'up to date'
    else state = `canvas sync writes ${counted(changes, 'file')} (the tool is canvas-editor ${status.tool})`
    lines.push(`Guide: ${written}; ${state}`)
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
