// The command of the tool: `canvas <command>`. `bin/canvas.js` loads this
// module through the module runner of Vite (Node does not strip the types of a
// file below `node_modules`) and calls `main` with the arguments.
//
// The app itself runs with its own scripts (`vite`, `vite build`): the plugin
// of the tool is in its Vite config. The command has what is not the server.
//
// `commandOf` reads the arguments (pure). `init`, `sync`, `agents`, `status`,
// `requests` and `restart` are functions (`init.ts`, `status.ts`,
// `request-list.ts`, `restart.ts`). `check`,
// `tokens` and `export` are scripts that do their work when they load: `main`
// loads each one through the module runner, with the arguments of the command
// in `process.argv`. `openspec` starts the bin of the OpenSpec package as a
// child process (`openspec.ts`).
//
// The project, the root of the app (`project.ts`), is found once, here
// (`dispatchOf`, pure). `main` sets the variable `CANVAS_PROJECT` to the folder
// that it found, thus each script and each child process read the same project.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'
import { readAppSettings } from './app-config.ts'
import { diskOf } from './disk.ts'
import { agentsCommand, initCommand, syncCommand, writeStubs } from './init.ts'
import { openspecCall, openspecPackage, rewriteSkills, skillTimes, type OpenspecCall, type OpenspecPlace } from './openspec.ts'
import { diskCase, folderProblem, hostProblem, isFolder, isInside, isInstalled, noProjectText, projectRoot, projectVariable, samePath, shellProblem, slashes, toolRoot, type Exists } from './project.ts'
import { requestsCommand } from './request-list.ts'
import { restartCommand } from './restart.ts'
import { statusCommand } from './status.ts'
import { tokensAlias } from './tool-aliases.ts'

export const commands = ['check', 'tokens', 'status', 'requests', 'init', 'sync', 'agents', 'openspec', 'restart', 'export'] as const
export type CommandName = (typeof commands)[number]

// One command: its name, the project folder of `--project` (null with none),
// the library of `--library` (null with none), whether `--yes` is there, each
// value of `--agent`, and the other arguments.
export type Command = {
  name: CommandName
  project: string | null
  library: string | null
  yes: boolean
  agents: string[]
  args: string[]
}

export type Parsed = { kind: 'command'; command: Command } | { kind: 'help' } | { kind: 'error'; message: string }

// The commands that take arguments: the screens to check, the token entry
// (which the dev server gives), the folder of the export, the arguments of
// OpenSpec.
const takesArgs: readonly CommandName[] = ['check', 'tokens', 'openspec', 'export']
// The commands that read a project. `export` works on the tool itself.
const takesProject: readonly CommandName[] = commands.filter((name) => name !== 'export')

function isCommand(name: string): name is CommandName {
  return (commands as readonly string[]).includes(name)
}

// The command of the arguments (with no `node` and no path of the script).
// Each argument after `--` is an argument of the command, also when it starts
// with `--`: `npm run check -- a` gives `check a`, `npx canvas check -- a`
// gives `check -- a`, and the two are the same command.
// `openspec` is different: only a `--project` directly after the name is of
// the tool, and each later argument goes to OpenSpec as it is.
export function commandOf(args: readonly string[]): Parsed {
  const [name, ...rest] = args
  if (name === undefined || name === 'help' || name === '--help' || name === '-h') return { kind: 'help' }
  if (!isCommand(name)) {
    return { kind: 'error', message: `Unknown command '${name}'. The commands: ${commands.join(', ')}.` }
  }
  const command: Command = { name, project: null, library: null, yes: false, agents: [], args: [] }
  if (name === 'openspec') return openspecCommandOf(command, rest)
  for (let index = 0; index < rest.length; index++) {
    const argument = rest[index]
    if (argument === '--') {
      command.args.push(...rest.slice(index + 1))
      break
    }
    if (argument === '--yes') {
      if (name !== 'restart') return { kind: 'error', message: `The command ${name} takes no --yes.` }
      command.yes = true
      continue
    }
    const option = /^--(project|library|agent)(?:=(.*))?$/.exec(argument)
    if (option !== null) {
      const value = option[2] ?? rest[++index]
      if (value === undefined || value === '') return { kind: 'error', message: `The option --${option[1]} needs a value.` }
      if (option[1] === 'project') {
        if (!takesProject.includes(name)) return { kind: 'error', message: `The command ${name} takes no --project: it works on the tool.` }
        command.project = value
        continue
      }
      if (option[1] === 'library') {
        if (name !== 'init') return { kind: 'error', message: `The command ${name} takes no --library.` }
        command.library = value
        continue
      }
      if (name !== 'init') return { kind: 'error', message: `The command ${name} takes no --agent.` }
      command.agents.push(value)
      continue
    }
    if (argument.startsWith('-')) return { kind: 'error', message: `Unknown option '${argument}' of the command ${name}.` }
    command.args.push(argument)
  }
  if (command.args.length > 0 && !takesArgs.includes(name)) {
    return { kind: 'error', message: `The command ${name} takes no arguments: ${command.args.join(' ')}.` }
  }
  return { kind: 'command', command }
}

// `openspec [--project <folder>] [--] <arguments of OpenSpec>`.
function openspecCommandOf(command: Command, rest: readonly string[]): Parsed {
  let args = [...rest]
  const option = /^--project(?:=(.*))?$/.exec(args[0] ?? '')
  if (option !== null) {
    const project = option[1] ?? args[1]
    if (project === undefined || project === '') return { kind: 'error', message: 'The option --project needs a value.' }
    command.project = project
    args = args.slice(option[1] === undefined ? 2 : 1)
  }
  command.args = args[0] === '--' ? args.slice(1) : args
  return { kind: 'command', command }
}

export const usage = `Usage: canvas <command> [options]

The app runs with its own scripts (npm run dev, npm run build): the plugin
canvas() from 'canvas-editor/vite' in its Vite config adds the canvas.

Commands:
  init                  set up a Vite app: a copy of the guide in canvas/, the
                        stubs of the skills, a block in AGENTS.md, the first
                        screen; it says what to add to the Vite config
  status                the state of the project: the plugin, the library, the
                        tokens, the screens, the stories, OpenSpec, the check,
                        the guide, and the next step
  requests              list the request files with the open changes, with the
                        folder that it read
  check [<screen>…]     check the screen files; with no screen, all
  tokens [<entry>]      write .canvas/tokens.json from the token entry; with
                        no entry, the one of the plugin in the Vite config
  sync                  copy the guide again, and write the stubs and the block
  agents                write the stubs of the skills
  openspec <arguments>  run OpenSpec, the tool of the specifications, in the
                        root of the app; each argument goes to it as it is
  restart               start the project again: show which screens, stories
                        and specifications go into archive/ (the app and the
                        library stay); with --yes, move them
  export <folder>       write the clean tool into a new or empty folder

Options:
  --library <library>   the library that init names: an npm package that the
                        app has installed, or a folder of the app (./src/ui);
                        with none, the one dependency of the app with React as
                        a peer dependency
  --agent <agent>       a coding agent for init, one or more times: its name
                        (claude), the folder that it scans for skills
                        (.agent), or its instruction file (GEMINI.md).
                        .agents/skills/ and AGENTS.md are always written
  --yes                 do the restart
  --project <folder>    the root of the app (each command but export); with
                        none, the variable CANVAS_PROJECT, then the nearest
                        folder upward with a vite.config.ts, or with a
                        package.json next to an index.html.
                        For openspec, directly after its name
`

// The script of each command that runs as a script.
export const scripts = {
  check: 'check-screens.ts',
  tokens: 'build-tokens.ts',
  export: 'export-tool.ts',
} as const

// The values of the process that `dispatchOf` reads.
export type DispatchDeps = {
  env: Readonly<Record<string, string | undefined>>
  cwd: string
  tool: string
  home: string
  exists: Exists
  isFolder: (path: string) => boolean
}

export type Dispatch = { kind: 'fail'; message: string } | { kind: 'run'; project: string }

// The commands that write outside the folders of the tool: into the root of the
// app.
const writesRoot: readonly CommandName[] = ['init', 'sync', 'agents', 'openspec', 'restart']

// The project of a command, or why it cannot run (pure):
//
// - `export` works on the tool. So does `agents` in the folder of the tool (a
//   clone), which writes the stubs of its own skills. The folder of the tool is
//   no project of a different command.
// - A folder that the user named (`--project`, `CANVAS_PROJECT`) must be a
//   folder.
// - A command that writes into the root of the app refuses the home folder and
//   the root of the file system (`hostProblem`), and a path that cannot go into
//   a command (`shellProblem`).
export function dispatchOf(command: Command, deps: DispatchDeps): Dispatch {
  const { env, cwd, tool, exists } = deps
  const { name } = command
  if (name === 'export') return { kind: 'run', project: slashes(tool) }
  const found = projectRoot(command.project, env, cwd, tool, exists)
  const inTool = !isInstalled(tool) && isInside(cwd, tool)
  const project = found ?? (name === 'agents' && inTool ? slashes(tool) : null)
  if (project === null) {
    const hint = inTool ? ' In the repository of the tool, the sample app is the project: --project sample.' : ''
    return { kind: 'fail', message: `${noProjectText(cwd)}${hint}` }
  }
  if (samePath(project, tool) && name !== 'agents') {
    return { kind: 'fail', message: `${project} is the folder of the tool, not an app. Name the app with --project <folder>.` }
  }
  const problem = folderProblem(project, deps.isFolder) ?? (writesRoot.includes(name) ? (hostProblem(project, deps.home) ?? shellProblem(project, tool)) : null)
  return problem === null ? { kind: 'run', project } : { kind: 'fail', message: problem }
}

// The process of a call of OpenSpec, with the terminal of the command. Gives
// its exit code, or null when a signal ended it.
type OpenspecProcess = (call: Extract<OpenspecCall, { kind: 'run' }>) => Promise<number | null>

// Ctrl+C goes to the two processes: OpenSpec decides whether it ends (an editor
// that it starts does not), and the command ends after it.
export const openspecProcess: OpenspecProcess = (call) => {
  const stay = () => {}
  process.on('SIGINT', stay)
  return new Promise<number | null>((done, failed) => {
    const child = spawn(call.file, call.args, { cwd: call.cwd, env: call.env, stdio: 'inherit' })
    child.on('error', failed)
    child.on('close', done)
  }).finally(() => process.off('SIGINT', stay))
}

// Runs OpenSpec; gives its exit code. After each call, also one that failed
// on the way, the tool puts its own command into the skills that it set up;
// in a project that set them up itself, only into the files that the call wrote
// or that have it already (`rewriteSkills`). Then it writes the stubs in the
// folders of the other agents. An error of that does not hide the exit code.
export async function openspecCommand(place: OpenspecPlace, args: readonly string[], run: OpenspecProcess = openspecProcess): Promise<number> {
  const call = openspecCall(openspecPackage(place.disk, place.tool), args, place)
  if (call.kind === 'fail') {
    console.error(call.message)
    return 1
  }
  const before = skillTimes(place)
  const code = (await run(call)) ?? 1
  for (const problem of [rewriteSkills(place, before).problem, writeStubs(place)]) if (problem !== null) console.error(problem)
  return code
}

// Runs the command of the arguments; gives the exit code.
export async function main(args: readonly string[]): Promise<number> {
  const parsed = commandOf(args)
  if (parsed.kind === 'help') {
    console.log(usage)
    return 0
  }
  if (parsed.kind === 'error') {
    console.error(`${parsed.message}\n\n${usage}`)
    return 1
  }
  const { command } = parsed
  // The current folder in the case of the disk, as the project and the tool
  // (`diskCase`): each relative path between them is then right.
  const cwd = diskCase(slashes(process.cwd()))
  const dispatch = dispatchOf(command, { env: process.env, cwd, tool: toolRoot, home: homedir(), exists: existsSync, isFolder })
  if (dispatch.kind === 'fail') {
    console.error(dispatch.message)
    return 1
  }
  const project = diskCase(dispatch.project)
  process.env[projectVariable] = project
  switch (command.name) {
    case 'init':
      return initCommand(toolRoot, project, command.library, await readAppSettings(project), command.agents)
    case 'status':
      return statusCommand(project, toolRoot)
    case 'requests':
      return requestsCommand(project)
    case 'sync':
      return syncCommand(toolRoot, project)
    case 'agents':
      return agentsCommand(toolRoot, project)
    case 'openspec':
      return openspecCommand({ disk: diskOf(), env: process.env, project, tool: toolRoot }, command.args)
    case 'restart':
      return restartCommand(toolRoot, project, command.yes)
    case 'check':
    case 'tokens':
    case 'export':
      return runScript(scripts[command.name], command.args)
  }
}

async function runScript(script: string, args: readonly string[]): Promise<number> {
  const path = fileURLToPath(new URL(`./${script}`, import.meta.url))
  // The script reads its arguments from `process.argv`, as when Node runs it.
  process.argv = [process.argv[0], path, ...args]
  // The token entry of an app imports the token module of the tool by its name
  // (`tokensAlias`).
  await runnerImport(path, { resolve: { alias: [tokensAlias(toolRoot)] } })
  return typeof process.exitCode === 'number' ? process.exitCode : 0
}
