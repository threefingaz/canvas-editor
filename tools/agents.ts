// The coding agents of a project: the folders where they scan for skills and
// their instruction files. `.agents/skills/` and `AGENTS.md` are for each
// agent that reads the shared places; the user names each other one with
// `canvas init --agent <name, folder or file>`, and the tool also finds the
// folders that are there.
//
// The choice is in `agents.json` of the project, with the paths from its
// root, thus `canvas sync` and the other people of the project have it too.
// The tool has no list of agents of its own: a name goes to the list of
// OpenSpec (`agentFolders`), and a folder or a file needs no list.
// Pure functions over a disk given as an argument, except `agentFolders`.

import { spawnSync } from 'node:child_process'
import { posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isRecord } from '../src/tokens/format.ts'
import { instructionFiles, skillFolders } from './adapters.ts'
import { parseJson, type Disk } from './disk.ts'
import { openspecPackage } from './openspec.ts'
import { isInnerPath } from './project.ts'

export const agentsFile = 'agents.json'

// Folders of skills and instruction files, relative to the root of the project.
export type AgentPlaces = { skills: string[]; instructions: string[] }

export const noAgents: AgentPlaces = { skills: [], instructions: [] }

// The instruction file of an agent that does not read `AGENTS.md` by itself,
// by its name. A different file is named as a file.
export const instructionOf: Record<string, string> = { claude: 'CLAUDE.md', gemini: 'GEMINI.md' }

// The folder of skills of each agent by its name.
export type AgentFolders = ReadonlyMap<string, string>

// True for the path of an instruction file, false for a folder.
export const isInstructionFile = (path: string): boolean => /\.md$/i.test(path)

// What is wrong with a path of `agents.json` or of the option, or null.
function pathProblem(path: string): string | null {
  const parts = path.split('/')
  if (!isInnerPath(path) || /[\\:*?"<>|`$\n\r]/.test(path) || parts.some((part) => part === '' || part === '.')) return `${path} is no path below the root of the project (with / between its parts)`
  if (parts.some((part) => ['.git', 'node_modules'].includes(part.toLowerCase()))) return `${path} is in a folder that is not for an agent`
  return null
}

// The places of one value of `--agent`: a Markdown file, a folder (with a `/`
// or a dot at its start; `skills` goes to its end when it is not there), or
// the name of an agent, which `list` knows.
function placesOf(value: string, list: () => AgentFolders | null): AgentPlaces | { problem: string } {
  const path = value.replaceAll('\\', '/').replace(/^\.\/+/, '').replace(/\/+$/, '')
  if (isInstructionFile(path)) {
    const problem = pathProblem(path)
    return problem === null ? { skills: [], instructions: [path] } : { problem: `${problem}.` }
  }
  if (/\.(?:mdc|txt|json|ya?ml|toml)$/i.test(path)) return { problem: `${value} is a file that the tool does not write: an instruction file is a Markdown file (.md).` }
  if (/[\\/]/.test(value) || value.startsWith('.')) {
    const folder = posix.basename(path) === 'skills' ? path : `${path}/skills`
    const problem = path === '' ? `${value} is the root of the project: name the folder of the agent` : pathProblem(folder)
    return problem === null ? { skills: [folder], instructions: [] } : { problem: `${problem}.` }
  }
  const name = value.toLowerCase()
  const other = 'Name the folder that your agent scans for skills (--agent .<folder>), and its instruction file when it reads no AGENTS.md (--agent <file>.md).'
  const folders = list()
  if (folders === null) return { problem: `The name ${value} needs the list of agents of OpenSpec, which could not be read. ${other}` }
  const folder = folders.get(name)
  if (folder === undefined) return { problem: `The agent ${value} is not in the list. ${other} The names: ${[...folders.keys()].sort().join(', ')}.` }
  return { skills: [folder], instructions: Object.hasOwn(instructionOf, name) ? [instructionOf[name]] : [] }
}

const isPlaces = (places: AgentPlaces | { problem: string }): places is AgentPlaces => !('problem' in places)

// The places of all the values of `--agent`, and what is wrong with them.
export function chosenPlaces(values: readonly string[], list: () => AgentFolders | null): { places: AgentPlaces; problems: string[] } {
  let names: AgentFolders | null | undefined
  const once = () => (names === undefined ? (names = list()) : names)
  const results = values.map((value) => placesOf(value, once))
  return {
    places: joined(...results.filter(isPlaces)),
    problems: results.flatMap((result) => (isPlaces(result) ? [] : [result.problem])),
  }
}

export function joined(...all: AgentPlaces[]): AgentPlaces {
  // The shared folder and `AGENTS.md` are there for each project.
  return {
    skills: [...new Set(all.flatMap((places) => places.skills))].filter((folder) => folder !== skillFolders[0]),
    instructions: [...new Set(all.flatMap((places) => places.instructions))].filter((file) => file !== instructionFiles[0]),
  }
}

// The choice in the text of `agents.json`; none for a file that is not there.
// Throws when the file is not valid.
export function parseAgents(text: string | null): AgentPlaces {
  if (text === null) return noAgents
  const fail = (what: string): never => {
    throw new Error(`${agentsFile}: ${what}`)
  }
  const data = parseJson(text)
  if (!isRecord(data)) return fail('the file is no JSON object')
  const list = (name: 'skills' | 'instructions'): string[] => {
    const value = data[name] ?? []
    if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string')) return fail(`\`${name}\` must be a list of paths`)
    for (const item of value) {
      const problem = pathProblem(item)
      if (problem !== null) fail(problem)
      if (isInstructionFile(item) !== (name === 'instructions')) fail(`${item} is ${name === 'skills' ? 'a Markdown file, not a folder' : 'no Markdown file'}`)
    }
    return value
  }
  return joined({ skills: list('skills'), instructions: list('instructions') })
}

export function agentsText(places: AgentPlaces): string {
  return `${JSON.stringify(places, null, 2)}\n`
}

// The folders of skills in a project: the shared one, the known ones whose
// parent folder is there, `skills/` of each other folder of the root whose
// name starts with a dot, and the chosen ones.
export function skillFoldersOf(disk: Disk, project: string, chosen: AgentPlaces): string[] {
  const at = (path: string) => posix.join(project, path)
  const known = skillFolders.filter((folder, index) => index === 0 || disk.entries(at(posix.dirname(folder))) !== null)
  const found = (disk.entries(project) ?? [])
    .filter((name) => name.startsWith('.') && name !== '.git')
    .sort()
    .map((name) => `${name}/skills`)
    .filter((folder) => disk.entries(at(folder)) !== null)
  return [...new Set([...known, ...found, ...chosen.skills])]
}

// The instruction files that get the block: `AGENTS.md` and the chosen ones
// (made when they are not there), and the known ones that are there.
export function instructionFilesOf(disk: Disk, project: string, chosen: AgentPlaces): string[] {
  const there = instructionFiles.filter((name, index) => index === 0 || disk.read(posix.join(project, name)) !== null)
  return [...new Set([...there, ...chosen.instructions])]
}

// The module of OpenSpec with its list is not public, and the module runner
// of Vite cannot import it when a command runs: a process of Node reads it.
const listScript = `
const { AI_TOOLS, installerAgent, TOOL_ID_ALIASES } = await import(process.argv[1])
// An agent that the installer does not know falls back to the shared folder
// there, and has a folder of its own in the list.
const folderOf = (id) => {
  const agent = installerAgent(id)
  const own = AI_TOOLS.find((tool) => tool.value === id)?.skillsDir
  return agent.id === 'universal' && id !== 'agents' && own ? own + '/skills' : agent.projectSkillsDir
}
const names = [...AI_TOOLS.map((tool) => [tool.value, tool.value]), ...Object.entries(TOOL_ID_ALIASES ?? {})]
console.log(JSON.stringify(names.map(([name, id]) => [name, folderOf(id)])))
`

// The list from what that process printed, or null when it has a different
// form (a different version of OpenSpec).
export function foldersFrom(output: string): AgentFolders | null {
  const data = parseJson(output)
  if (!Array.isArray(data)) return null
  const entries = data.filter((item): item is [string, string] => Array.isArray(item) && item.length === 2 && item.every((part) => typeof part === 'string'))
  return entries.length === 0 ? null : new Map(entries.map(([name, folder]) => [name, folder.replaceAll('\\', '/')]))
}

// The list of the agents of the installed OpenSpec: the name of each, and its
// folder of skills in a project. Null when it cannot be read; a folder works
// all the same.
export function agentFolders(disk: Disk, tool: string): AgentFolders | null {
  const installed = openspecPackage(disk, tool)
  if (installed === null) return null
  const url = pathToFileURL(posix.join(installed.folder, 'dist/core/config.js')).href
  const { status, stdout } = spawnSync(process.execPath, ['--input-type=module', '-e', listScript, url], {
    encoding: 'utf8',
    env: { ...process.env, OPENSPEC_TELEMETRY: '0', OPENSPEC_NO_UPDATE_CHECK: '1' },
    stdio: ['ignore', 'pipe', 'ignore'],
    timeout: 30_000,
  })
  return status === 0 ? foldersFrom(stdout) : null
}
