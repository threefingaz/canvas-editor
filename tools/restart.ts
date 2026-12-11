// `canvas restart`: a new start of a project with the library that it has.
//
// A restart moves the content (the screens, the own components, the stories,
// the work files of the editor, and at the host root the specifications and
// the changes of OpenSpec, the input material, the context and the handoff
// documents) into `archive/<stamp>/` of the project, and deletes nothing. The
// pack, the tokens, the config, the guide, the rules of OpenSpec and the
// skills stay.
//
// `restartPlan` is pure over a disk given as an argument (`Disk`);
// `applyRestart` does a plan and puts back each step when one fails, and
// `restartCommand` is the command of `cli.ts`.

import { existsSync, mkdirSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { config } from '../canvas.config.ts'
import { counted } from '../src/words.ts'
import { messageOf } from '../src/tokens/format.ts'
import { devRecordPath, pidAlive, runningDevServer } from './dev-record.ts'
import { contentOf, contextPresence, diskOf, emptyNames, handoffDocuments, isFolderOn, unreadableFolder, type Disk, type FileWrite } from './disk.ts'
import { toolVersionOf } from './init.ts'
import {
  archiveFolder,
  contextFile,
  handoffFolder,
  hostRoot,
  isInside,
  openspecFolder,
  parentOf,
  relativePath,
  samePath,
  sourcesFolder,
  sourcesIgnoreLine,
  sourcesRule,
  storiesFolder,
} from './project.ts'

// `project` and `host` are absolute folders. `stamp` names the folder of the
// archive (`stampOf`), `version` is the version of the tool, and `alive` says
// whether a process runs (`pidAlive`).
export type RestartInput = {
  disk: Disk
  project: string
  host: string
  stamp: string
  version: string
  alive: (pid: number) => boolean
}

// A whole folder, or one file (`file`).
export type Move = { from: string; to: string; file?: true }

// Each path is absolute.
export type RestartPlan = {
  host: string
  // The folder that takes the content: it is new.
  archive: string
  moves: Move[]
  // The folders that are there, empty, after the moves.
  folders: string[]
  writes: FileWrite[]
  notes: string[]
  refusals: string[]
}

// The file that keeps an empty folder in Git.
const keepName = '.gitkeep'

// The name of the archive folder of a restart: the local date and time,
// `yyyymmdd-hhmm`.
export function stampOf(date: Date): string {
  const two = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`
}

// A folder in a text, from a root.
function shown(root: string, folder: string): string {
  return `${relativePath(root, folder)}/`
}

// The place of a move in a text, from a root.
function placeOf(root: string, path: string, file: Move['file']): string {
  return file ? relativePath(root, path) : shown(root, path)
}

function readmeText(input: RestartInput, moves: RestartPlan['moves'], archive: string): string {
  const date = input.stamp.replace(/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)$/, '$1-$2-$3 $4:$5')
  return `# The project before the restart of ${date}

\`canvas restart\` (version ${input.version} of the tool) moved these folders and files here:

${moves.map((move) => `- \`${placeOf(input.host, move.from, move.file)}\` to \`${placeOf(archive, move.to, move.file)}\``).join('\n')}

This folder is a reference: no file of the project imports it, and no command of the tool reads it. An agent reads it only when the user asks.
`
}

// The layers of the host root (the input material, the handoff documents and
// the context): their moves, their notes and the `.gitignore` of the archive.
function hostLayerMoves(input: RestartInput, archive: string): { moves: Move[]; notes: string[]; writes: FileWrite[] } {
  const { disk, host } = input
  // The layers have common names. A folder of that name with the project in it
  // is of the application (`sources/app/canvas/`).
  const material = posix.join(host, sourcesFolder)
  const handoff = posix.join(host, handoffFolder)
  const context = posix.join(host, contextFile)
  const around = (from: string) => isInside(archive, from)
  const moves: Move[] = []
  const notes: string[] = []
  const writes: FileWrite[] = []

  if (!around(material) && contentOf(disk, material).length > 0) moves.push({ from: material, to: posix.join(archive, sourcesFolder) })
  // Only a handoff document moves (`handoffDocuments`): a different file or a
  // folder at the top of a folder of that name stays, also an empty one.
  const documents = around(handoff) ? [] : handoffDocuments(disk, handoff)
  const others = (disk.entries(handoff) ?? []).filter(
    (name) => !documents.includes(name) && !(emptyNames.includes(name) && !isFolderOn(disk, posix.join(handoff, name))),
  )
  if (documents.length > 0 && others.length === 0) moves.push({ from: handoff, to: posix.join(archive, handoffFolder) })
  else for (const name of documents) moves.push({ from: posix.join(handoff, name), to: posix.join(archive, handoffFolder, name), file: true })
  // A context that gives no text (no permission, a broken link) moves too.
  const presence = contextPresence(disk, host)
  if (presence === 'present' || presence === 'unreadable') moves.push({ from: context, to: posix.join(archive, contextFile), file: true })

  const whole = moves.filter(({ from }) => [material, handoff, context].includes(from))
  if (whole.length > 0) {
    notes.push(`All of ${whole.map((move) => placeOf(host, move.from, move.file)).join(', ')} goes into the archive, also what is not about the canvas.`)
  }
  if (documents.length > 0 && others.length > 0) {
    notes.push(`The handoff documents of ${handoffFolder}/ go into the archive; its ${counted(others.length, 'other file or folder', 'other files and folders')} stay.`)
  }
  if (moves.some((move) => move.from === material)) {
    // `init` writes the line of the input material, or leaves out a `sources/`
    // that had files then: with no line, the folder can be of the application.
    const rule = sourcesRule(disk.read(posix.join(host, '.gitignore')))
    if (rule === null) {
      notes.push(`The .gitignore of the host names no ${sourcesFolder}/: when it is a folder of the application, not the input material, do not run the restart with --yes before you move it away.`)
    }
    // The line of the host is for its root only. A line of the host with no
    // `/` at its start (`sources/`, `**/sources/**`) names the folder in the
    // archive too: the `.gitignore` of the archive decides it there.
    if (rule === 'tracked') {
      notes.push(`Git tracks ${sourcesFolder}/ in the host (!${sourcesIgnoreLine}): in the archive it stays tracked.`)
      writes.push({ path: posix.join(archive, '.gitignore'), text: `!${sourcesIgnoreLine}\n!${sourcesIgnoreLine}**\n` })
    } else {
      notes.push(`In the archive, Git does not track ${sourcesFolder}/.`)
      writes.push({ path: posix.join(archive, '.gitignore'), text: `${sourcesIgnoreLine}\n` })
    }
  }
  return { moves, notes, writes }
}

export function restartPlan(input: RestartInput): RestartPlan {
  const { disk, project, host, stamp } = input
  const archive = posix.join(project, archiveFolder, stamp)
  const work = posix.join(project, config.work)
  const screens = posix.join(project, config.screens)
  const openspec = posix.join(host, openspecFolder)
  const specs = posix.join(openspec, 'specs')
  const changes = posix.join(openspec, 'changes')

  // The work files go out of `.canvas/`: Git ignores each folder of that name.
  const folders: [from: string, name: string][] = [
    [screens, config.screens],
    [posix.join(project, config.components), config.components],
    [posix.join(project, storiesFolder), storiesFolder],
    [posix.join(work, 'requests'), 'requests'],
    [posix.join(work, 'issues'), 'issues'],
    [posix.join(work, 'trash'), 'trash'],
    [specs, `${openspecFolder}/specs`],
    [changes, `${openspecFolder}/changes`],
  ]
  const layers = hostLayerMoves(input, archive)
  const moves: Move[] = [
    ...folders.filter(([from]) => contentOf(disk, from).length > 0).map(([from, name]) => ({ from, to: posix.join(archive, name) })),
    ...layers.moves,
  ]
  const moved = (folder: string) => moves.some((move) => move.from === folder)

  const refusals: string[] = []
  // A folder that cannot be read is not an empty one: the plan cannot tell
  // what it has.
  const closed = [...folders.map(([from]) => from), posix.join(host, sourcesFolder), posix.join(host, handoffFolder)].filter(
    (folder) => !isInside(archive, folder) && unreadableFolder(disk, folder),
  )
  if (closed.length > 0) {
    refusals.push(`The tool cannot read ${closed.map((folder) => shown(host, folder)).join(', ')}. Give it the permission to read, or move it away, then run the command again.`)
  } else if (moves.length === 0) {
    // The other causes do not count then: to try again does not help.
    refusals.push('There is nothing to move: the project has no screens, stories, specifications, input material, context or handoff.')
  } else {
    const server = runningDevServer(disk.read(devRecordPath(project)), input.alive)
    if (server !== null) refusals.push(`A dev server of the project runs at ${server.url}. Stop it first, then run the command again. (When no dev server runs, delete ${relativePath(host, devRecordPath(project))}.)`)
    if (disk.entries(archive) !== null || disk.read(archive) !== null) {
      refusals.push(`The folder ${shown(host, archive)} exists. Run the command again in a minute.`)
    }
  }

  const notes: string[] = []
  const requests = contentOf(disk, posix.join(work, 'requests')).length
  if (requests > 0) notes.push(`${counted(requests, 'screen')} with open requests that are not applied: they move too.`)
  if (moved(specs) || moved(changes)) {
    notes.push('All the specifications and changes in openspec/ move, also the ones that are not about the canvas.')
  }
  notes.push(...layers.notes)

  const changesArchive = posix.join(changes, 'archive')
  // The folders that are empty after the moves and had a file that keeps them.
  const keeps = [...folders.map(([from]) => from).filter(moved), ...(moved(changes) ? [changesArchive] : [])]
    .map((folder) => posix.join(folder, keepName))
    .flatMap((path) => {
      const text = disk.read(path)
      return text === null ? [] : [{ path, text }]
    })
  return {
    host,
    archive,
    moves,
    folders: [screens, ...(disk.entries(openspec) === null ? [] : [specs, changesArchive])],
    writes: [{ path: posix.join(archive, 'README.md'), text: readmeText(input, moves, archive) }, ...layers.writes, ...keeps],
    notes,
    refusals,
  }
}

// Does the plan; `rename` is `renameSync`. When a step fails it puts back each
// step before it and throws an error that says so, or that names what it
// could not put back.
export function applyRestart(plan: RestartPlan, rename: (from: string, to: string) => void): void {
  if (plan.refusals.length > 0) throw new Error(plan.refusals.join('\n'))
  if (existsSync(plan.archive)) throw new Error(`The folder ${shown(plan.host, plan.archive)} exists.`)

  const undo: (() => void)[] = []
  const failed: string[] = []
  // Makes a folder and each missing folder above it.
  const make = (folder: string) => {
    if (existsSync(folder)) return
    const parent = parentOf(folder)
    if (parent !== null) make(parent)
    mkdirSync(folder)
    undo.push(() => {
      try {
        rmdirSync(folder)
      } catch {
        // Not empty: a file came meanwhile, or a move could not be put back.
      }
    })
  }
  try {
    for (const { from, to } of plan.moves) {
      make(posix.dirname(to))
      rename(from, to)
      undo.push(() => {
        try {
          rename(to, from)
        } catch (error) {
          failed.push(`${to} (${messageOf(error)})`)
        }
      })
    }
    for (const folder of plan.folders) make(folder)
    for (const { path, text } of plan.writes) {
      make(posix.dirname(path))
      if (existsSync(path)) throw new Error(`The file ${path} exists.`)
      undo.push(() => {
        try {
          rmSync(path, { force: true })
        } catch (error) {
          // A path below a file was never written.
          if (existsSync(path)) failed.push(`${path} (${messageOf(error)})`)
        }
      })
      writeFileSync(path, text)
    }
  } catch (error) {
    for (const step of undo.reverse()) step()
    const result = failed.length === 0 ? 'Each step was put back.' : `These could not be put back: ${failed.join(', ')}`
    throw new Error(`The restart failed: ${messageOf(error)}. ${result}`, { cause: error })
  }
}

// The text of the command: the dry run, or the result (`applied`). In the
// folder of the tool (`standalone`) the command is an npm script, and npm takes
// an option with no `--` before it for itself.
export function restartReport(plan: RestartPlan, applied: boolean, standalone = false): string {
  const verb = applied ? 'moved' : 'would move'
  const lines = plan.moves.map((move) => `${verb} ${placeOf(plan.host, move.from, move.file)} to ${placeOf(plan.host, move.to, move.file)}`)
  lines.push('The library pack, its tokens, the config and the guide stay.', ...plan.notes, '')
  if (applied) lines.push('Next:', '  Ask your agent for the first screen, or for the stories of the first flow.')
  else lines.push(`Nothing changed. To do it: ${standalone ? 'npm run restart -- --yes' : 'run the command again with --yes'}`)
  return lines.join('\n')
}

// The command: the dry run, or with `yes` the restart. Gives the exit code.
export function restartCommand(tool: string, project: string, yes: boolean): number {
  const disk = diskOf()
  const plan = restartPlan({
    disk,
    project,
    host: hostRoot(project, existsSync),
    stamp: stampOf(new Date()),
    version: toolVersionOf(disk.read(posix.join(tool, 'package.json'))),
    alive: pidAlive,
  })
  if (plan.refusals.length > 0) {
    console.error(plan.refusals.join('\n'))
    return 1
  }
  if (yes) applyRestart(plan, renameSync)
  console.log(restartReport(plan, yes, samePath(tool, project)))
  return 0
}
