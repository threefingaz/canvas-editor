// The project: the root of a Vite app of the user, and the folder of the tool.
//
// The agent works in the root of the app. It has the config of Vite with the
// plugin of the tool, the screens, the copy of the guide (`canvas/`), the work
// files (`.canvas/`) and the optional layers (`stories/`, `openspec/`,
// `sources/`, `context.md`, `handoff/`). The folder of the tool is no project:
// only `canvas agents` (its own stubs) and `canvas export` work on it.
//
// `projectRoot` is pure: it takes the environment, the current folder and a
// test for a path as arguments. `currentProject` calls it with the values of
// this process.

import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

// The variable of the project folder. The command (`tools/cli.ts`) sets it to
// the folder that it found, thus each script and each child process read the
// same project.
export const projectVariable = 'CANVAS_PROJECT'

// The folder in an app that has the copy of the guide and the guidance of its
// library.
export const guideHome = 'canvas'

// The work folder of the tool in the root of an app, which Git ignores: the
// requests, the issues, the trash, the token file and the caches.
export const workFolder = '.canvas'

// The token file, which the dev server writes from the token entry of the
// library (`tokens-plugin.ts`).
export const tokensFile = `${workFolder}/tokens.json`

// The entry of the guide: the file that the fixed sentence names.
export const guideName = 'AGENTS.md'

// The folder of the stories in the project.
export const storiesFolder = 'stories'

// The folder in the project of what a restart moved away (`restart.ts`).
export const archiveFolder = 'archive'

// The folder of OpenSpec in the project.
export const openspecFolder = 'openspec'

// The folder of the input material in the project (`guide/sources.md`).
export const sourcesFolder = 'sources'

// The file of the context in the project (`guide/context.md`).
export const contextFile = 'context.md'

// The folder of the handoff documents in the project.
export const handoffFolder = 'handoff'

// A handoff document (the skill `canvas-handoff`): `<yyyymmdd>.md`, or
// `<yyyymmdd>-<n>.md` with `n` from 2 for a later one of the same day. Its day
// (`yyyymmdd` as a number) and its number (1 with none), or null for a
// different name and for a day that no calendar has.
export function handoffDocument(name: string): { day: number; number: number } | null {
  const match = /^(\d{4})(\d\d)(\d\d)(?:-([2-9]|[1-9]\d+))?\.md$/.exec(name)
  if (match === null) return null
  const [year, month, date] = [match[1], match[2], match[3]].map(Number)
  const day = new Date(Date.UTC(year, month - 1, date))
  if (day.getUTCFullYear() !== year || day.getUTCMonth() !== month - 1 || day.getUTCDate() !== date) return null
  return { day: year * 10000 + month * 100 + date, number: Number(match[4] ?? 1) }
}

// The line of the `.gitignore` of an app that keeps the input material out of
// Git. The `/` at its start leaves a `src/sources/` of the application alone.
export const sourcesIgnoreLine = `/${sourcesFolder}/`

// A line of a `.gitignore` about the folder in the root, in each spelling
// (`sources`, `**/sources/`, `/sources/*`). With `!` the user tracks it.
const sourcesPattern = new RegExp(`^(!?)(?:/|\\*\\*/)?${sourcesFolder}(/\\*{0,2})?$`)

// The places that a line names: the folder itself (`sources`, `sources/`),
// the names at its top (`sources/*`), or each path in it (`sources/**`).
type SourcesLine = { tracks: boolean; folder: boolean; top: boolean; deep: boolean }

function sourcesLineOf(line: string): SourcesLine | null {
  const match = sourcesPattern.exec(line)
  if (match === null) return null
  const tail = match[2] ?? ''
  return { tracks: match[1] === '!', folder: tail === '' || tail === '/', top: tail === '/*' || tail === '/**', deep: tail === '/**' }
}

// What a `.gitignore` text (null for no file) says about the folder in the
// root: `ignored`, `tracked`, or null when no line names it. As in Git,
// the last line that names a path decides it, and nothing in a folder that is
// ignored can be tracked: `/sources/` and then `!/sources/*` still ignores
// each file. When a file at the top or in a sub folder is ignored, the result
// is `ignored`.
export function sourcesRule(text: string | null): 'ignored' | 'tracked' | null {
  const lines = (text ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => sourcesLineOf(line.trimEnd()))
    .filter((line) => line !== null)
  if (lines.length === 0) return null
  const ignores = (place: 'folder' | 'top' | 'deep') => !(lines.findLast((line) => line[place])?.tracks ?? true)
  // A file at the top; then a file in a sub folder, a name at the top.
  const top = ignores('folder') || ignores('top')
  return top || ignores('deep') ? 'ignored' : 'tracked'
}

// The folder of the tool, with `/` between the parts and no `/` at the end.
// In the case of the disk (`diskCase`): a command typed in a different case
// names the same folder, and the relative paths from a project to the tool
// must not go up and down again.
export const toolRoot = diskCase(slashes(fileURLToPath(new URL('..', import.meta.url))))

export type Exists = (path: string) => boolean

// An absolute path with `/` between the parts and no `/` at the end (except
// the root of the file system).
export function slashes(path: string): string {
  const text = path.replaceAll('\\', '/')
  return text.length > 1 && text.endsWith('/') && !/^[A-Za-z]:\/$/.test(text) ? text.slice(0, -1) : text
}

function absolute(path: string, cwd: string): string {
  return slashes(resolve(cwd, path))
}

// True on a platform whose file systems by default have no case in a name
// (macOS, Windows): `/Work/App` and `/work/app` are one folder there.
export const foldsCase: boolean = process.platform === 'darwin' || process.platform === 'win32'

// True when two absolute paths are one folder: with `/` or `\` between the
// parts, and with no regard to the case of the letters where the file system
// has none (`fold`).
export function samePath(a: string, b: string, fold: boolean = foldsCase): boolean {
  const [x, y] = [slashes(a), slashes(b)]
  return fold ? x.toLowerCase() === y.toLowerCase() : x === y
}

// The folder as the disk spells it, when it differs only in the case of its
// letters (`--project ~/work/App` for `~/Work/app` on macOS): the file watcher
// gives each path in the case of the disk, and the plugins compare paths as
// they are. A link stays as it is. A folder that is not there yet
// gets the case of its nearest parent that is there.
export function diskCase(folder: string): string {
  try {
    const real = slashes(realpathSync.native(folder))
    return real !== folder && samePath(real, folder, true) ? real : folder
  } catch {
    const parent = parentOf(folder)
    if (parent === null) return folder
    const cased = diskCase(parent)
    if (cased === parent) return folder
    const rest = folder.slice(parent.length).replace(/^\//, '')
    return cased.endsWith('/') ? `${cased}${rest}` : `${cased}/${rest}`
  }
}

// The parent of an absolute folder with `/` between the parts, or null at the
// root of the file system: `/`, or the root of a drive of Windows (`C:/`).
// `posix.dirname` reads `C:/x` as `C:` and `C:/` as `.`, a relative folder.
export function parentOf(folder: string): string | null {
  if (/^[A-Za-z]:\/?$/.test(folder)) return null
  const parent = posix.dirname(folder)
  if (/^[A-Za-z]:$/.test(parent)) return `${parent}/`
  return parent === folder || parent === '.' ? null : parent
}

// The folder that the user named: the option `--project`, else the variable
// `CANVAS_PROJECT`, relative to `cwd`; null with neither.
export function namedProject(option: string | null, env: Readonly<Record<string, string | undefined>>, cwd: string): string | null {
  if (option !== null && option !== '') return absolute(option, cwd)
  const variable = env[projectVariable]
  return variable !== undefined && variable !== '' ? absolute(variable, cwd) : null
}

// The names of the config of Vite, as Vite looks for it.
export const viteConfigNames = ['ts', 'mts', 'cts', 'js', 'mjs', 'cjs'].map((end) => `vite.config.${end}`)

// True for the root of an app: a config of Vite, or a `package.json` next to
// an `index.html` (an app with the defaults of Vite).
export function isApp(folder: string, exists: Exists): boolean {
  const has = (name: string) => exists(posix.join(folder, name))
  return viteConfigNames.some(has) || (has('package.json') && has('index.html'))
}

// The root of the app, in this sequence: the option `--project`, the variable
// `CANVAS_PROJECT`, the nearest folder from `cwd` upward that is an app, never
// the folder of the tool; null when there is none. A relative folder is
// relative to `cwd`. The folder of the option and of the variable is not
// checked here (`folderProblem`).
export function projectRoot(
  option: string | null,
  env: Readonly<Record<string, string | undefined>>,
  cwd: string,
  tool: string,
  exists: Exists,
): string | null {
  const named = namedProject(option, env, cwd)
  if (named !== null) return named
  for (let folder: string | null = absolute(cwd, cwd); folder !== null; folder = parentOf(folder)) {
    if (!samePath(folder, tool) && isApp(folder, exists)) return folder
  }
  return null
}

// True when the tool is a package installed below `node_modules`.
export function isInstalled(tool: string): boolean {
  return slashes(tool).split('/').includes('node_modules')
}

// The command that runs a script with Node, for a shell: the path is in double
// quotes when it has a character that a shell can read as its own (a space).
export function nodeCommand(script: string): string {
  return `node ${shellPath(script)}`
}

// A path as a word of a shell. A path with a colon is in quotes too: in the
// permission of a skill, a colon ends the command. A path with a character
// that the quotes do not hold is refused before (`shellProblem`).
export function shellPath(path: string): string {
  return /^[\p{L}\p{M}\p{N}_./-]+$/u.test(path) ? path : `"${path}"`
}

// The message when the tool cannot write its command into the files of an app,
// or null: the path of the tool from the app has a character that a shell
// reads also between double quotes.
export function shellProblem(project: string, tool: string): string | null {
  const path = relativePath(project, tool)
  if (!/["$`\\\p{Cc}]/u.test(path)) return null
  return `The path ${path} has a character that a shell does not read as it is (", $, \`, \\ or a control character), and the command of the tool goes into files that an agent runs. Rename the folder.`
}

// The message for a lookup that found no app.
export function noProjectText(cwd: string): string {
  return `No Vite app was found from ${slashes(cwd)} upward (a vite.config.ts, or a package.json next to an index.html). Run the command in the folder of the app, or name it with --project <folder>.`
}

// The message for a root that a command must not write into, or null: the home
// folder, a folder above it (`/Users`), or the root of the file system.
export function hostProblem(host: string, home: string, fold: boolean = foldsCase): string | null {
  const folder = slashes(host)
  if (!isInside(slashes(home), folder, fold) && parentOf(folder) !== null) return null
  return `The project would be ${folder}: the command writes AGENTS.md and the skill folders there. Run it in the folder of a Vite app, or name the app with --project <folder>.`
}

// The path of `to` relative to the folder `from`, both absolute with `/`
// between the parts; `to` itself when the two are on different drives of
// Windows, which no relative path joins (`posix.relative` would give
// `../../D:/x`). A drive letter has no case (`c:` is `C:`).
export function relativePath(from: string, to: string): string {
  const drive = (path: string) => /^([A-Za-z]):/.exec(path)?.[1].toUpperCase() ?? ''
  const upper = (path: string) => (drive(path) === '' ? path : `${drive(path)}${path.slice(1)}`)
  return drive(from) === drive(to) ? posix.relative(upper(from), upper(to)) : to
}


// True when `path` is the folder `folder` or a path in it, with no regard to
// the case of the letters where the file system has none (`fold`).
export function isInside(path: string, folder: string, fold: boolean = foldsCase): boolean {
  const [x, y] = [slashes(path), slashes(folder)]
  const [inner, outer] = fold ? [x.toLowerCase(), y.toLowerCase()] : [x, y]
  return inner === outer || inner.startsWith(outer.endsWith('/') ? outer : `${outer}/`)
}

// True for a relative path that stays in its folder: not empty, no root (`/`,
// or `\` of Windows, also `\\server`), no drive of Windows, no `..`
// part (with `/` or `\` between the parts), and no NUL character, which no
// file name has.
export function isInnerPath(path: string): boolean {
  return path !== '' && !path.includes('\0') && !/^[\\/]/.test(path) && !/^[A-Za-z]:/.test(path) && !path.split(/[\\/]/).includes('..')
}

// True when the path is a folder on the disk (a link to a folder counts).
export function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

// The text of a file, or null when it cannot be read.
export function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

// The message for a project folder that is not a folder, or null.
export function folderProblem(folder: string, folderTest: (path: string) => boolean = isFolder): string | null {
  return folderTest(folder) ? null : `The project folder ${folder} does not exist or is not a folder.`
}

// The project of this process: the variable (which the command sets), else the
// lookup from the current folder. In the case of the disk (`diskCase`), as the
// command gives it, thus a script with no command compares the same paths as
// the file watcher. Throws when there is none.
export function currentProject(): string {
  const cwd = diskCase(slashes(process.cwd()))
  const project = projectRoot(null, process.env, cwd, toolRoot, existsSync)
  if (project === null) throw new Error(noProjectText(cwd))
  return diskCase(project)
}
