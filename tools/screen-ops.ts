// The screen actions of the canvas: move a screen in its row, change its
// title, rename it (also into a different flow), delete it into the trash,
// and restore it from the trash.
//
// The tool changes `screens/` only when the result is fully given by the
// action: it moves whole files, writes `flow.json`, and replaces text literals
// that the parser found (the address of a link, `optionOf`, the
// `title` of `meta`, and the relative imports of a file that moves to a
// different folder, and each relative import of a moved file in the code of the
// app). It never writes markup. A link that the code computes,
// and a link in an own component (only the screen files are read), is not
// found: after a rename or a delete it shows as a `broken-link` issue.
//
// Each action is a plan first: the functions `plan…` read the files through a
// `Reader` and change nothing. A plan has the text of each file that it read,
// the moves, the writes, the files to remove, and the refusals. `applyPlan`
// reads each file again and stops with no change when one differs (an agent
// wrote it in between); then it does the moves, the writes and the removes,
// and puts back what it did when a step fails.
//
// Each path is relative to the project root, with `/` between the parts.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import MagicString from 'magic-string'
import { parseSync } from 'vite'
import { counted } from '../src/words.ts'
import { screenHash } from '../src/runtime/screen-link.ts'
import { isBase, optionsOf } from '../src/related/groups.ts'
import { flowOfId, flowProblem, idOf, memberName, nameOfId, nameProblem, renameClashes } from '../src/related/names.ts'
import type { IdChange, TrashItem } from '../src/requests/api.ts'
import { fileText, parseIssues, parseRequest, type IssuesFile, type RequestFile, type Target } from '../src/requests/format.ts'
import { messageOf } from '../src/tokens/format.ts'
import { own } from '../src/own.ts'
import { samePin, type FramePin } from '../src/related/pins.ts'
import { flowFileName, movedOrder, parseFlow, parsePins, readFlows, type FlowFile, type Pinned } from './flow.ts'
import { moduleSources } from './jsx.ts'
import { isAppCode } from './app-files.ts'
import { flowsFolder, screensFolder, type Settings } from './options.ts'
import { isInnerPath, readText, slashes, workFolder } from './project.ts'
import { tempName } from './requests.ts'
import { screenFacts, type TextRange } from './screen-facts.ts'
import { folderPrefix, metaRanges, screenExtension, screenList, type ScreenEntry } from './screens.ts'

// Each plan takes the settings of the app (`options.ts`): the folder of the
// screens, and the widths of a frame (a screen with a different width is a
// file with an error). A screen of an app with its own router is in the
// options, not in a file: only its place in the row changes here.

// The folder of the trash in the work folder.
export const trashName = 'trash'

// The file of a deleted screen that says what the trash folder has.
export const manifestName = 'manifest.json'

// Reads the files of a project. `read` gives the text of a file, or null when
// there is no file. `list` gives each file below a folder, also in its sub
// folders, as a path relative to the project root; an empty list for a folder
// that does not exist.
export type Reader = {
  // The root of the app, with `/` between the parts.
  root: string
  read(path: string): string | null
  list(folder: string): string[]
  // True when two paths that differ only in their case are one file (a file
  // system that ignores the case). With none, two such paths are two files.
  same?(a: string, b: string): boolean
}

// True when two paths on the disk are one file.
function sameFile(a: string, b: string): boolean {
  try {
    const one = statSync(a, { bigint: true })
    const two = statSync(b, { bigint: true })
    return one.dev === two.dev && one.ino === two.ino
  } catch {
    return false
  }
}

// A file that the plan read: its text then, or null when there was no file.
export type FileRead = { path: string; text: string | null }

export type PlanAction = 'reorder' | 'title' | 'rename' | 'delete' | 'restore' | 'pin' | 'unpin'

export type Plan = {
  action: PlanAction
  // The screen of the action: its id, or for a restore the id in the manifest.
  screen: string
  // The screens whose id changes, the screen of the action first.
  screens: IdChange[]
  // For a delete: the screens outside the deleted ones that link to one of
  // them, by a literal address. Each such link is then a `broken-link` issue.
  linkedBy: string[]
  reads: FileRead[]
  moves: { from: string; to: string }[]
  // The new text of each file, at its path after the moves.
  writes: { path: string; text: string }[]
  removes: string[]
  // The folders that stay when they are empty.
  kept: string[]
  // Why the action cannot run. A plan with a refusal changes nothing.
  refusals: string[]
}

// The trash folder of a deleted screen: the files with their paths below the
// project, and this manifest. `flowOrder` is the `order` of the `flow.json` of
// its flow before the delete, when the file named the screen; else null.
// `pinned` has the pins of the deleted screens by their names; absent with
// none.
export type TrashManifest = { screen: string; files: string[]; flowOrder: string[] | null; pinned?: Pinned; time: string }

// A Reader of the folder `root` on the disk.
export function diskReader(root: string): Reader {
  return {
    root: slashes(root),
    read: (path) => readText(join(root, path)),
    same: (a, b) => sameFile(join(root, a), join(root, b)),
    list(folder) {
      let names: string[]
      try {
        names = readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      } catch {
        return []
      }
      // A path that cannot be read (a link to nothing) is left out.
      return names
        .map((name) => `${folderPrefix(folder)}${name.replaceAll('\\', '/')}`)
        .filter((path) => {
          try {
            return statSync(join(root, path)).isFile()
          } catch {
            return false
          }
        })
    },
  }
}

function kindFolder(kind: 'requests' | 'issues'): string {
  return `${folderPrefix(workFolder)}${kind}`
}

function workFile(kind: 'requests' | 'issues', id: string): string {
  return `${kindFolder(kind)}/${id}.json`
}

// True when two paths differ only in the case of their letters: on a file
// system that ignores the case (macOS, Windows) they are the same file.
function caseOnly(a: string, b: string): boolean {
  return a !== b && a.toLowerCase() === b.toLowerCase()
}

// A text literal that names a screen: the address of a link (`link`), or
// `optionOf` of `meta`.
export type IdLiteral = TextRange & { id: string; link: boolean }

// The literals of a screen file that name a screen. A file that the parser
// cannot read has none.
export function idLiterals(code: string, file: string): IdLiteral[] {
  let links: IdLiteral[]
  try {
    links = screenFacts(code, file, null).links.map((link) => ({ ...link.range, id: link.id, link: true }))
  } catch {
    return []
  }
  // A file with no `meta` that the reader takes still has its links.
  let relations: IdLiteral[] = []
  try {
    const ranges = metaRanges(code, file)
    const range = ranges.optionOf
    if (range !== undefined) relations = [{ start: range.start, end: range.end, id: range.value, link: false }]
  } catch {
    // No relations.
  }
  return [...links, ...relations]
}

// The source with each literal whose id `map` names replaced by the new id, in
// the same quotes: a link gets the address of the new id, `optionOf`
// the id. An id that the map does not name stays, and so does each
// other part of the source.
export function rewriteIds(source: string, literals: readonly IdLiteral[], map: ReadonlyMap<string, string>): string {
  const output = new MagicString(source)
  const done = new Set<number>()
  for (const literal of literals) {
    const next = map.get(literal.id)
    if (next === undefined || next === literal.id || done.has(literal.start)) continue
    done.add(literal.start)
    const quote = source[literal.start]
    output.overwrite(literal.start, literal.end, `${quote}${literal.link ? screenHash(next) : next}${quote}`)
  }
  return output.toString()
}

// The source of each relative import, re-export and `import()` of a file
// (`'./data.ts'`, `'../../components/Ring.tsx'`), with the range of its
// literal (`moduleSources` in `jsx.ts`). A file that the parser cannot read
// has none.
export function relativeImports(code: string, file: string): (TextRange & { source: string })[] {
  const { program, errors } = parseSync(file, code)
  if (errors.length > 0) return []
  return moduleSources(program)
    .filter((item) => item.source.startsWith('.'))
    .map(({ start, end, source }) => ({ start, end, source }))
}

// The source of a file that moves from `from` to `to` with each relative
// import changed so that it names the same file from the new folder; an
// import of a file that moves too (`files`, old path to new path) names its
// new path. In a file that stays in its folder only these change. The other
// parts of the source stay.
export function movedImports(source: string, from: string, to: string, files: ReadonlyMap<string, string>): string {
  const imports = relativeImports(source, to)
  if (imports.length === 0) return source
  const output = new MagicString(source)
  const stays = posix.dirname(from) === posix.dirname(to)
  for (const literal of imports) {
    const target = posix.normalize(posix.join(posix.dirname(from), literal.source))
    const moved = movedModule(target, files)
    if (stays && moved === target) continue
    const relative = innerRelative(posix.dirname(to), moved)
    const next = relative === '..' || relative.startsWith('../') ? relative : `./${relative}`
    if (next === literal.source) continue
    const quote = source[literal.start]
    output.overwrite(literal.start, literal.end, quoted(next, quote))
  }
  return output.toString()
}

// The new path of an imported file, in the form of the import: with the
// extension of the file or with none. The path itself for a file that stays.
function movedModule(target: string, files: ReadonlyMap<string, string>): string {
  return files.get(target) ?? files.get(`${target}${screenExtension}`)?.slice(0, -screenExtension.length) ?? target
}

// The path of `to` from the folder `from`, two paths relative to the project
// root. `posix.relative` resolves a relative path against the current folder
// of the process, and its root swallows each `..` that goes above it: both go
// below a root of their own that is deeper than each `..` part.
export function innerRelative(from: string, to: string): string {
  const ups = (path: string) => posix.normalize(path).split('/').filter((part) => part === '..').length
  const root = `/${'r/'.repeat(Math.max(ups(from), ups(to)) + 1)}`
  return posix.relative(posix.join(root, from), posix.join(root, to))
}

// A text as a literal in the quotes `quote` (`'` or `"`).
function quoted(text: string, quote: string): string {
  const escaped = text
    .replaceAll('\\', '\\\\')
    .replaceAll(quote, `\\${quote}`)
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\r')
  return `${quote}${escaped}${quote}`
}

type FlowChange = { order?: readonly string[]; pinned?: Pinned }

// The text of a `flow.json` with a new `order` or new pins, with the other
// keys of the file as they were. With no pin the key `pinned` goes out, and an
// empty `order` with it; null when the file then has nothing. A file with
// other keys keeps an empty `order`: with neither key it is not valid
// (`parseFlow`).
function flowText(old: string | null, change: FlowChange): string | null {
  const data = old === null ? {} : (JSON.parse(old) as Record<string, unknown>)
  const next: Record<string, unknown> = { ...data, ...change }
  if (change.pinned !== undefined && Object.keys(change.pinned).length === 0) {
    delete next.pinned
    const { order = [], ...others } = next as { order?: readonly string[] }
    if (change.order === undefined && order.length === 0 && Object.keys(others).length === 0) return null
    next.order = order
  }
  return `${JSON.stringify(next, null, 2)}\n`
}

// The step of a plan that changes a `flow.json`: a new text, or the file goes
// when it has nothing left.
function flowStep(path: string, old: string | null, change: FlowChange): Pick<Plan, 'writes' | 'removes'> {
  const text = flowText(old, change)
  if (text !== null) return { writes: text === old ? [] : [{ path, text }], removes: [] }
  return { writes: [], removes: old === null ? [] : [path] }
}

// The pins with the pins of the names in `names` under the new names; a name
// that maps to null goes out.
function renamedPins(pinned: Pinned, names: ReadonlyMap<string, string | null>): Pinned {
  return Object.fromEntries(
    Object.entries(pinned).flatMap(([name, pins]) => {
      const next = names.has(name) ? names.get(name)! : name
      return next === null ? [] : [[next, pins]]
    }),
  )
}

// The pins of the names only.
function pinsOfNames(pinned: Pinned, names: readonly string[]): Pinned {
  return Object.fromEntries(Object.entries(pinned).filter(([name]) => names.includes(name)))
}

// The actions that change only a `flow.json`: an app with its own router has
// them too.
const flowActions: readonly PlanAction[] = ['reorder', 'pin', 'unpin']

// What a plan reads: the screens of the project with their code, and the
// `flow.json` files. Each file that it reads is in `reads`.
class Session {
  readonly reads = new Map<string, string | null>()
  readonly entries: ScreenEntry[]
  readonly codes = new Map<string, string>()
  readonly reader: Reader
  readonly folder: string | null
  readonly flows: string
  // The start of the path of each file in `flows`, which is the folder of the
  // screens when the app has one.
  readonly prefix: string

  constructor(reader: Reader, settings: Settings) {
    this.reader = reader
    this.folder = screensFolder(settings)
    this.flows = flowsFolder(settings)
    this.prefix = folderPrefix(this.flows)
    const paths = reader.list(this.flows)
    // An app with its own router has no screen files.
    const files = (this.folder === null ? [] : paths)
      .filter((path) => path.endsWith(screenExtension))
      .map((file) => ({ file, code: this.read(file) ?? '' }))
    for (const { file, code } of files) this.codes.set(file, code)
    const flows: FlowFile[] = paths
      .filter((path) => path === `${this.prefix}${flowFileName}` || path.endsWith(`/${flowFileName}`))
      .map((file) => ({
        flow: file.slice(this.prefix.length, -flowFileName.length).replace(/\/$/, ''),
        file,
        text: this.read(file) ?? '',
      }))
    this.entries = screenList(files, settings, readFlows(flows))
  }

  read(path: string): string | null {
    if (this.reads.has(path)) return this.reads.get(path)!
    const text = this.reader.read(path)
    this.reads.set(path, text)
    return text
  }

  entry(id: string): ScreenEntry | undefined {
    return this.entries.find((entry) => entry.id === id)
  }

  // The file of a screen in the screens folder.
  screenPath(id: string): string {
    return `${this.prefix}${id}${screenExtension}`
  }

  // The `flow.json` of a flow.
  flowPath(flow: string): string {
    return `${this.prefix}${flow === '' ? '' : `${flow}/`}${flowFileName}`
  }

  // Records the text of a file that the plan changes, without a read of the
  // reader: `applyPlan` checks it again.
  record(path: string, text: string | null): void {
    this.reads.set(path, text)
  }

  // The options of a screen.
  group(id: string): ScreenEntry[] {
    return optionsOf(this.entries, id)
  }

  // The names of the base screens of a flow.
  baseNames(flow: string): string[] {
    return this.entries.filter((entry) => entry.flow === flow && isBase(entry)).map((entry) => entry.name)
  }

  // The `order` and the pins of the `flow.json` of a flow: no order (null)
  // with no file, or an error.
  flowOrder(flow: string): { text: string | null; order: string[] | null; pinned: Pinned; error?: string } {
    const text = this.read(this.flowPath(flow))
    if (text === null) return { text, order: null, pinned: {} }
    const result = parseFlow(text)
    return result.error === undefined
      ? { text, order: result.order, pinned: result.pinned }
      : { text, order: null, pinned: {}, error: result.error }
  }

  plan(action: PlanAction, screen: string, parts: Partial<Plan>): Plan {
    return {
      action,
      screen,
      screens: [],
      linkedBy: [],
      moves: [],
      writes: [],
      removes: [],
      refusals: [],
      ...parts,
      kept: [this.flows],
      reads: [...this.reads].map(([path, text]) => ({ path, text })),
    }
  }

  refuse(action: PlanAction, screen: string, ...refusals: string[]): Plan {
    return this.plan(action, screen, { refusals })
  }

  // The entry of a screen that the action can change, or the refusal.
  known(action: PlanAction, id: string): ScreenEntry | Plan {
    const entry = this.entry(id)
    if (entry === undefined) return this.refuse(action, id, `no screen has the id '${id}'`)
    if (entry.path !== undefined && !flowActions.includes(action)) {
      return this.refuse(action, id, `the screen is in the options of the plugin (\`screens\` in the Vite config of the app): change it there`)
    }
    if (entry.error !== undefined) return this.refuse(action, id, `the file ${entry.file} has an error; fix it first: ${entry.error}`)
    return entry
  }
}

function isPlan(value: ScreenEntry | Plan): value is Plan {
  return 'refusals' in value
}

// Move a base screen to the position `to` (from 0) among the base screens of
// its row: the new `order` of its `flow.json`.
export function planReorder(reader: Reader, screen: string, to: number, settings: Settings): Plan {
  const session = new Session(reader, settings)
  const entry = session.known('reorder', screen)
  if (isPlan(entry)) return entry
  if (!isBase(entry)) return session.refuse('reorder', screen, 'an option has the place of its base: move the base')
  const flow = session.flowOrder(entry.flow)
  const path = session.flowPath(entry.flow)
  if (flow.error !== undefined) return session.refuse('reorder', screen, `${path} is not valid: ${flow.error}`)
  const order = movedOrder(flow.order ?? [], session.baseNames(entry.flow), entry.name, to)
  return session.plan('reorder', screen, flowStep(path, flow.text, { order }))
}

// Keep the frame of a screen at a combination and a width on the canvas
// (`pin`), or take it out again (`unpin`): `pinned` of its `flow.json`.
export function planPin(
  reader: Reader,
  action: 'pin' | 'unpin',
  screen: string,
  pin: FramePin,
  settings: Settings,
): Plan {
  const session = new Session(reader, settings)
  const entry = session.known(action, screen)
  if (isPlan(entry)) return entry
  const flow = session.flowOrder(entry.flow)
  const path = session.flowPath(entry.flow)
  if (flow.error !== undefined) return session.refuse(action, screen, `${path} is not valid: ${flow.error}`)
  const pins = own(flow.pinned, entry.name) ?? []
  const there = pins.some((other) => samePin(other, pin))
  if (there && action === 'pin') return session.plan(action, screen, {})
  if (!there && action === 'unpin') return session.refuse(action, screen, `${path} has no such frame of the screen`)
  const { [entry.name]: _old, ...others } = flow.pinned
  const next = action === 'pin' ? [...pins, pin] : pins.filter((other) => !samePin(other, pin))
  const pinned: Pinned = next.length === 0 ? others : { ...flow.pinned, [entry.name]: next }
  return session.plan(action, screen, flowStep(path, flow.text, { pinned }))
}

// Change the title of a screen: the `title` literal of its `meta`.
export function planTitle(reader: Reader, screen: string, title: string, settings: Settings): Plan {
  const session = new Session(reader, settings)
  const entry = session.known('title', screen)
  if (isPlan(entry)) return entry
  if (title.trim() === '') return session.refuse('title', screen, 'the title is empty')
  const code = session.codes.get(entry.file)!
  const range = metaRanges(code, entry.file).title
  if (range === undefined) return session.refuse('title', screen, `the title in ${entry.file} is not a text literal`)
  if (range.value === title) return session.plan('title', screen, {})
  const output = new MagicString(code)
  output.overwrite(range.start, range.end, quoted(title, code[range.start]))
  return session.plan('title', screen, { writes: [{ path: entry.file, text: output.toString() }] })
}

// A target in a moved file gets its new path.
function movedTarget<T extends object>(item: T, files: ReadonlyMap<string, string>): T {
  const target = 'target' in item ? (item.target as Target | null) : null
  if (!target || !files.has(target.file)) return item
  return { ...item, target: { ...target, file: files.get(target.file)! } }
}

function movedRequest(request: RequestFile, ids: ReadonlyMap<string, string>, files: ReadonlyMap<string, string>): RequestFile {
  return {
    ...request,
    screen: ids.get(request.screen) ?? request.screen,
    file: files.get(request.file) ?? request.file,
    edits: request.edits.map((edit) => {
      const moved = movedTarget(edit, files)
      const change = moved.change
      return change.kind === 'keep' && ids.has(change.option) ? { ...moved, change: { ...change, option: ids.get(change.option)! } } : moved
    }),
  }
}

function movedIssues(issues: IssuesFile, ids: ReadonlyMap<string, string>, files: ReadonlyMap<string, string>): IssuesFile {
  return {
    ...issues,
    screen: ids.get(issues.screen) ?? issues.screen,
    file: files.get(issues.file) ?? issues.file,
    issues: issues.issues.map((issue) => movedTarget(issue, files)),
  }
}

// Parses a JSON file with a parser of the format, or gives the error.
function parsed<T>(text: string, parse: (json: unknown) => T): T | Error {
  try {
    return parse(JSON.parse(text))
  } catch (error) {
    return new Error(messageOf(error))
  }
}

// The parts of a rename plan that its steps add to: the moved ids (old to
// new), the moved screen files (old path to new path), and the moves, the
// writes and the refusals of the plan.
type RenameParts = {
  session: Session
  moved: Map<string, string>
  files: Map<string, string>
  moves: Plan['moves']
  writes: Plan['writes']
  refusals: string[]
}

// A file at the new path is a refusal. A move that changes only the case of
// the name records no read there: on a file system that ignores the case, the
// read gives the file itself; on one that keeps the case apart, a file there
// is a different file (one left from a screen that is gone).
function takenPath(session: Session, source: string, target: string): boolean {
  if (!caseOnly(source, target)) return session.read(target) !== null
  const reader = session.reader
  return reader.read(target) !== null && !(reader.same?.(source, target) ?? false)
}

// A request or issues file at the new id: no screen has that id (the check of
// the ids of `planRename`), thus it is left from a screen that is gone.
function leftover(path: string): string {
  return `the file ${path} exists, left from a screen that is no longer there: move it out of ${workFolder} first`
}

// The request files: a moved one moves; a `keep` of a moved option changes. A
// file that the rename does not change is not in the reads of the plan, thus a
// write of an agent there does not stop the rename.
function renameRequests({ session, moved, files, moves, writes, refusals }: RenameParts): void {
  const folder = kindFolder('requests')
  // A moved screen with no request file: a file at its new id is left over
  // too, and the screen would take its edits.
  for (const [from, next] of moved) {
    const path = workFile('requests', from)
    const newPath = workFile('requests', next)
    if (session.reader.read(path) === null && takenPath(session, path, newPath)) refusals.push(leftover(newPath))
  }
  for (const path of session.reader.list(folder).filter((path) => path.endsWith('.json'))) {
    const id = path.slice(`${folder}/`.length, -'.json'.length)
    const from = movedOwner(session.reader, moved, id, path)
    const next = from === undefined ? undefined : moved.get(from)
    const text = next === undefined ? session.reader.read(path) : session.read(path)
    if (text === null) continue
    const request = parsed(text, parseRequest)
    if (request instanceof Error) {
      if (next !== undefined) refusals.push(`the request file ${path} is not valid: ${request.message}`)
      continue
    }
    // The file of a moved screen under a name in a different case is its file
    // only when it says so; else it is left from a screen that is gone.
    if (from !== undefined && from !== id && request.screen !== from) {
      refusals.push(leftover(path))
      continue
    }
    const newRequest = movedRequest(request, moved, files)
    const changed = fileText(newRequest) !== fileText(request)
    if (next === undefined && !changed) continue
    session.record(path, text)
    const newPath = next === undefined ? path : workFile('requests', next)
    if (from !== undefined && next !== undefined) {
      // The move starts at the path of the id: a move between two names of
      // one file in a different case goes through a temporary name.
      const source = from === id ? path : workFile('requests', from)
      if (takenPath(session, source, newPath)) refusals.push(leftover(newPath))
      moves.push({ from: source, to: newPath })
    }
    writes.push({ path: newPath, text: fileText(newRequest) })
  }
}

// The imports of a moved screen in the other code of the app: a component, the
// entry. The code is in the top folder of the screens (`src` of `src/screens`).
// As for the request files, only a file that changes is in the reads. An import
// through an alias (`@/screens/…`) is not found.
function renameImporters({ session, files, writes }: RenameParts, settings: Settings): void {
  if (session.folder === null) return
  const names = [...files.keys()].map((path) => posix.basename(path, screenExtension))
  for (const path of session.reader.list(session.folder.split('/')[0])) {
    if (session.codes.has(path) || !isAppCode(path, settings, session.reader.root)) continue
    const code = session.reader.read(path)
    if (code === null || !names.some((name) => code.includes(name))) continue
    const text = movedImports(code, path, path, files)
    if (text === code) continue
    session.record(path, code)
    writes.push({ path, text })
  }
}

// The moved screen whose request file is the listed file `path` of the id
// `id`: the same id, or on a file system that ignores the case, a moved id
// whose file is this file under a name in a different case (a folder of a
// flow that an older flow left in its own case).
function movedOwner(reader: Reader, moved: ReadonlyMap<string, string>, id: string, path: string): string | undefined {
  if (moved.has(id)) return id
  return [...moved.keys()].find(
    (from) => caseOnly(from, id) && (reader.same?.(workFile('requests', from), path) ?? false),
  )
}

// The issues files of the moved screens. One that is not valid moves as it is.
function renameIssues({ session, moved, files, moves, writes, refusals }: RenameParts): void {
  for (const [from, next] of moved) {
    const path = workFile('issues', from)
    const text = session.read(path)
    const newPath = workFile('issues', next)
    if (takenPath(session, path, newPath)) refusals.push(leftover(newPath))
    if (text === null) continue
    moves.push({ from: path, to: newPath })
    const issues = parsed(text, parseIssues)
    if (!(issues instanceof Error)) writes.push({ path: newPath, text: fileText(movedIssues(issues, moved, files)) })
  }
}

// The `order` with a new name of a screen. A name that the list already has (an
// older entry) is there one time.
function renamedOrder(order: readonly string[], from: string, to: string): string[] {
  return [...new Set(order.map((name) => (name === from ? to : name)))]
}

// The steps of the `flow.json` of the two flows of a moved screen: its name in
// `order` (a base screen only), and the pins of each moved screen. `names` maps
// the old name of each one to its new name. The two files are valid or not
// there (`planRename`).
function renamedFlowFiles(
  session: Session,
  entry: ScreenEntry,
  to: { flow: string; name: string },
  names: ReadonlyMap<string, string>,
): Pick<Plan, 'writes' | 'removes'> {
  const steps: Pick<Plan, 'writes' | 'removes'> = { writes: [], removes: [] }
  const write = (flow: string, old: string | null, change: FlowChange) => {
    if (Object.keys(change).length === 0) return
    const { writes, removes } = flowStep(session.flowPath(flow), old, change)
    steps.writes.push(...writes)
    steps.removes.push(...removes)
  }
  const old = session.flowOrder(entry.flow)
  // The order that has the screen.
  const order = isBase(entry) && old.order?.includes(entry.name) ? old.order : null
  const pins = pinsOfNames(old.pinned, [...names.keys()])
  const pinned = Object.keys(pins).length > 0
  if (to.flow === entry.flow) {
    write(entry.flow, old.text, {
      ...(order !== null && { order: renamedOrder(order, entry.name, to.name) }),
      ...(pinned && { pinned: renamedPins(old.pinned, names) }),
    })
    return steps
  }
  write(entry.flow, old.text, {
    ...(order !== null && { order: order.filter((name) => name !== entry.name) }),
    ...(pinned && { pinned: renamedPins(old.pinned, new Map([...names.keys()].map((name) => [name, null]))) }),
  })
  const target = session.flowOrder(to.flow)
  write(to.flow, target.text, {
    ...(target.order !== null && !target.order.includes(to.name) && { order: [...target.order, to.name] }),
    ...(pinned && { pinned: { ...target.pinned, ...renamedPins(pins, names) } }),
  })
  return steps
}

// Rename a screen, or move it to a different flow (`to.flow`; '' is the
// screens folder itself). Its options go with it; an
// option whose name starts with the name of the screen and `-` gets the new
// name in its place (`welcome-option-2` of `welcome` is `hello-option-2` of
// `hello`). An option stays in the flow of its base. Each
// literal id of the moved screens in each screen file changes, and each
// relative import of them in the code of the app; the request
// and issues files move with their screen, and the `flow.json` of the two
// flows change.
export function planRename(
  reader: Reader,
  screen: string,
  to: { flow: string; name: string },
  settings: Settings,
): Plan {
  const session = new Session(reader, settings)
  const refuse = (...reasons: string[]) => session.refuse('rename', screen, ...reasons)
  const entry = session.known('rename', screen)
  if (isPlan(entry)) return entry
  const problem = nameProblem(to.name) ?? flowProblem(to.flow)
  if (problem !== null) return refuse(problem)
  if (!isBase(entry) && to.flow !== entry.flow) {
    return refuse('an option stays in the flow of its base: move the base')
  }
  const newId = idOf(to.flow, to.name)
  if (newId === screen) return refuse('the new id is the id of the screen')

  // The ids: the screen, then its options.
  const ids = new Map<string, string>([[screen, newId]])
  for (const member of session.group(screen)) {
    const name = memberName(member.name, entry.name, to.name)
    ids.set(member.id, idOf(to.flow, name))
  }
  const moved = [...ids].filter(([from, next]) => from !== next)
  const refusals = renameClashes(
    session.entries.map((item) => item.id),
    moved,
    to.flow,
  )
  if (refusals.length > 0) return refuse(...refusals)

  const files = new Map(moved.map(([from, next]) => [session.screenPath(from), session.screenPath(next)]))
  const parts: RenameParts = { session, moved: new Map(moved), files, moves: [], writes: [], refusals }
  for (const [from, next] of files) {
    if (takenPath(session, from, next)) refusals.push(`the file ${next} exists`)
    parts.moves.push({ from, to: next })
  }

  // The order and the pins of the screen would be lost without a word.
  for (const flow of new Set([entry.flow, to.flow])) {
    const { error } = session.flowOrder(flow)
    if (error !== undefined) refusals.push(`${session.flowPath(flow)} is not valid: ${error}`)
  }

  // Each screen file: the links and the relations to a moved screen, the
  // relative imports of a moved file whose folder changes, and each relative
  // import of a moved file.
  for (const item of session.entries) {
    const code = session.codes.get(item.file)!
    const path = files.get(item.file) ?? item.file
    const text = movedImports(rewriteIds(code, idLiterals(code, item.file), ids), item.file, path, files)
    if (text !== code) parts.writes.push({ path, text })
  }
  renameImporters(parts, settings)
  renameRequests(parts)
  renameIssues(parts)
  const flows = renamedFlowFiles(session, entry, to, new Map([...ids].map(([from, next]) => [nameOfId(from), nameOfId(next)])))

  if (refusals.length > 0) return refuse(...refusals)
  return session.plan('rename', screen, {
    screens: moved.map(([from, next]) => ({ from, to: next })),
    moves: parts.moves,
    writes: [...parts.writes, ...flows.writes],
    removes: flows.removes,
  })
}

// The time of a trash folder: `20261123-101500`, in UTC.
function stamp(time: Date): string {
  return time.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
}

function trashFolder(): string {
  return `${folderPrefix(workFolder)}${trashName}`
}

// Delete a screen: move its file, its options and their request
// and issues files into `.canvas/trash/<time>-<id with dashes>/`, with a
// manifest, and take its name out of the `flow.json` of its flow.
// `linkedBy` names the screens that link to it.
export function planDelete(reader: Reader, screen: string, time: Date, settings: Settings): Plan {
  const session = new Session(reader, settings)
  // A file with an error can go to the trash.
  const found = session.entry(screen)
  const entry = found?.error === undefined ? session.known('delete', screen) : found
  if (isPlan(entry)) return entry
  const deleted = [entry, ...session.group(screen)]
  const deletedIds = new Set(deleted.map((item) => item.id))
  const linkedBy = session.entries
    .filter((item) => !deletedIds.has(item.id) && item.links.some((id) => deletedIds.has(id)))
    .map((item) => item.id)

  const base = `${trashFolder()}/${stamp(time)}-${screen.replaceAll('/', '-')}`
  let folder = base
  for (let count = 2; reader.list(folder).length > 0; count++) folder = `${base}-${count}`

  const files = deleted.flatMap((item) =>
    [item.file, workFile('requests', item.id), workFile('issues', item.id)].filter(
      (path) => session.read(path) !== null,
    ),
  )
  const moves = files.map((path) => ({ from: path, to: `${folder}/${path}` }))
  for (const move of moves) session.read(move.to)
  const writes: Plan['writes'] = []
  const removes: string[] = []
  let flowOrder: string[] | null = null
  const flow = session.flowOrder(entry.flow)
  const names = deleted.map((item) => item.name)
  const pinned = pinsOfNames(flow.pinned, names)
  const hasPins = Object.keys(pinned).length > 0
  if (isBase(entry) && flow.order?.includes(entry.name)) flowOrder = flow.order
  if (flowOrder !== null || hasPins) {
    const step = flowStep(session.flowPath(entry.flow), flow.text, {
      ...(flowOrder !== null && { order: flowOrder.filter((name) => name !== entry.name) }),
      ...(hasPins && { pinned: renamedPins(flow.pinned, new Map(names.map((name) => [name, null]))) }),
    })
    writes.push(...step.writes)
    removes.push(...step.removes)
  }
  const manifest: TrashManifest = { screen, files, flowOrder, ...(hasPins && { pinned }), time: time.toISOString() }
  const manifestPath = `${folder}/${manifestName}`
  session.read(manifestPath)
  writes.push({ path: manifestPath, text: `${JSON.stringify(manifest, null, 2)}\n` })
  return session.plan('delete', screen, {
    screens: deleted.map((item) => ({ from: item.id, to: null })),
    linkedBy,
    moves,
    writes,
    removes,
  })
}

// Why `id` cannot be the id of a screen in the screens folder, or null: an
// inner path with `/` between its parts, and no empty part and no `.` part.
function screenIdProblem(id: string): string | null {
  const parts = id.split('/')
  return isInnerPath(id) && !id.includes('\\') && parts.every((part) => part !== '' && part !== '.')
    ? null
    : `'${id}' is not the id of a screen`
}

// Checks the text of a manifest, or throws.
export function parseManifest(text: string): TrashManifest {
  const data = JSON.parse(text) as Record<string, unknown>
  if (typeof data !== 'object' || data === null) throw new Error('the manifest is not an object')
  const { screen, files, flowOrder, pinned, time } = data
  if (typeof screen !== 'string' || screen === '') throw new Error('the manifest has no `screen`')
  if (!Array.isArray(files) || !files.every((file) => typeof file === 'string' && isInnerPath(file))) {
    throw new Error('`files` of the manifest must be a list of paths in the project')
  }
  if (flowOrder !== null && !(Array.isArray(flowOrder) && flowOrder.every((name) => typeof name === 'string'))) {
    throw new Error('`flowOrder` of the manifest must be a list of names or null')
  }
  if (typeof time !== 'string') throw new Error('the manifest has no `time`')
  const pins = parsePins(pinned)
  if (typeof pins === 'string') throw new Error(pins)
  return { screen, files, flowOrder, ...(Object.keys(pins).length > 0 && { pinned: pins }), time }
}

// The `order` with `name` back at its place of `before`: before the first
// name that came after it there and is in `order`, else at the end.
function restoredOrder(order: readonly string[], before: readonly string[], name: string): string[] {
  if (order.includes(name)) return [...order]
  const after = before.slice(before.indexOf(name) + 1)
  const next = order.findIndex((item) => after.includes(item))
  return next === -1 ? [...order, name] : [...order.slice(0, next), name, ...order.slice(next)]
}

// Restore a deleted screen from its trash folder (`name` is the folder name
// in `.canvas/trash/`): each file goes back to its path, and the name goes
// back into the `flow.json` of its flow when that file exists. A file that
// exists again at its path is a refusal, and so is a `flow.json` that is not
// valid when the order or the pins of the screen must go into it.
export function planRestore(reader: Reader, name: string, settings: Settings): Plan {
  const session = new Session(reader, settings)
  if (name === '.' || name.includes('/') || name.includes('\\') || !isInnerPath(name)) {
    return session.refuse('restore', name, `'${name}' is not a folder of the trash`)
  }
  const folder = `${trashFolder()}/${name}`
  const manifestPath = `${folder}/${manifestName}`
  const text = session.read(manifestPath)
  if (text === null) return session.refuse('restore', name, `the trash has no folder '${name}'`)
  let manifest: TrashManifest
  try {
    manifest = parseManifest(text)
  } catch (error) {
    return session.refuse('restore', name, `${manifestPath} is not valid: ${messageOf(error)}`)
  }
  // A manifest is a file that an agent or a person can change: it names only
  // an id in the screens folder, and only screen files, request files and
  // issues files. The id is any path that the list of screens takes (the
  // delete takes a screen whose name the rename would refuse, `step.2`).
  const idProblem = screenIdProblem(manifest.screen)
  if (idProblem !== null) return session.refuse('restore', name, `${manifestPath} is not valid: ${idProblem}`)
  const work = folderPrefix(workFolder)
  // A name with no stem (`.tsx`) is not the file of a screen.
  const named = (path: string, extension: string) => path.endsWith(extension) && !path.endsWith(`/${extension}`)
  const allowed = (path: string) =>
    (path.startsWith(session.prefix) && named(path, screenExtension)) ||
    ((path.startsWith(`${work}requests/`) || path.startsWith(`${work}issues/`)) && named(path, '.json'))
  // A path with `/` between its parts, no `\`, and no empty or `.` part,
  // thus the id of a restored screen is its path.
  const plain = (path: string) => !path.includes('\\') && path.split('/').every((part) => part !== '' && part !== '.')
  const other = manifest.files.find((path) => !allowed(path) || !plain(path))
  if (other !== undefined) return session.refuse('restore', name, `${manifestPath} is not valid: ${other} is not a screen, request or issues file`)
  // In each case: on a file system that ignores the case, it is one file.
  const folded = manifest.files.map((path) => path.toLowerCase())
  const twice = manifest.files.find((path, at) => folded.indexOf(path.toLowerCase()) !== at)
  if (twice !== undefined) return session.refuse('restore', name, `${manifestPath} is not valid: it names ${twice} twice`)
  const restored = manifest.files
    .filter((path) => path.startsWith(session.prefix) && path.endsWith(screenExtension))
    .map((path) => path.slice(session.prefix.length, -screenExtension.length))
  // A flow, a folder or an id that differs only in its case from one that
  // exists, as for a rename; the same id is the file that exists, below.
  const refusals = renameClashes(
    session.entries.map((item) => item.id),
    restored.map((id) => [id, id] as const),
    flowOfId(manifest.screen),
  )
  const moves = manifest.files.map((path) => ({ from: `${folder}/${path}`, to: path }))
  for (const move of moves) {
    if (session.read(move.from) === null) refusals.push(`the trash has no file ${move.from}`)
    if (session.read(move.to) !== null) refusals.push(`the file ${move.to} exists`)
  }
  if (refusals.length > 0) return session.refuse('restore', manifest.screen, ...refusals)

  const writes: Plan['writes'] = []
  const flow = session.flowOrder(flowOfId(manifest.screen))
  const flowPath = session.flowPath(flowOfId(manifest.screen))
  // The manifest goes out with the restore, and its order and pins with it.
  if (flow.error !== undefined && (manifest.flowOrder !== null || manifest.pinned)) {
    return session.refuse('restore', manifest.screen, `${flowPath} is not valid: ${flow.error}`)
  }
  const order = manifest.flowOrder === null || flow.order === null ? null : restoredOrder(flow.order, manifest.flowOrder, nameOfId(manifest.screen))
  const change = {
    ...(order !== null && order.length !== flow.order!.length && { order }),
    ...(manifest.pinned && { pinned: { ...manifest.pinned, ...flow.pinned } }),
  }
  if (Object.keys(change).length > 0) writes.push(...flowStep(flowPath, flow.text, change).writes)
  return session.plan('restore', manifest.screen, {
    screens: [manifest.screen, ...restored.filter((id) => id !== manifest.screen)].map((id) => ({ from: null, to: id })),
    moves,
    writes,
    removes: [manifestPath],
  })
}

// The deleted screens in the trash, the newest first. A folder with no
// manifest, or with one that is not valid, is left out.
export function trashItems(reader: Reader): TrashItem[] {
  const prefix = `${trashFolder()}/`
  const items: TrashItem[] = []
  for (const path of reader.list(trashFolder())) {
    const folder = path.slice(prefix.length, -`/${manifestName}`.length)
    if (path !== `${prefix}${folder}/${manifestName}` || folder.includes('/')) continue
    const text = reader.read(path)
    if (text === null) continue
    try {
      const { screen, files, time } = parseManifest(text)
      items.push({ folder, screen, files, time })
    } catch {
      // Not a folder of a delete.
    }
  }
  return items.sort((a, b) => (a.time < b.time ? 1 : a.time > b.time ? -1 : a.folder < b.folder ? 1 : -1))
}

export type ApplyResult = { applied: true } | { applied: false; refusals: string[] }

// The error of a plan whose step failed. `restored` is false when a step
// could not be put back: then the files are not as before.
export class ApplyError extends Error {
  readonly restored: boolean
  constructor(message: string, restored: boolean, cause: unknown) {
    super(message, { cause })
    this.restored = restored
  }
}

// The folders that a write or a move to `paths` would make: each folder above
// a path that does not exist yet, the deepest first.
function newFolders(root: string, paths: readonly string[]): string[] {
  const folders = new Set<string>()
  for (const path of paths) {
    for (let folder = posix.dirname(path); folder !== '.' && folder !== '' && folder !== '/'; folder = posix.dirname(folder)) {
      if (existsSync(join(root, folder))) break
      folders.add(folder)
    }
  }
  return [...folders].sort((a, b) => b.split('/').length - a.split('/').length)
}

let tempCount = 0

// A path in the folder of the temporary files of the work folder.
function tempPath(root: string): string {
  tempCount += 1
  const folder = join(root, workFolder, tempName)
  mkdirSync(folder, { recursive: true })
  return join(folder, `${process.pid}-${Date.now()}-${tempCount}`)
}

// Writes a whole file in one step: a temporary file, then a rename. An agent
// or the editor that reads the file at that moment sees the old or the new
// text, never a part.
function writeWhole(root: string, path: string, text: string): void {
  const temp = tempPath(root)
  writeFileSync(temp, text)
  try {
    mkdirSync(dirname(path), { recursive: true })
    renameSync(temp, path)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}

// A move through a temporary name that stopped half way: the file could go
// neither to its new path nor back, and it is at `temp`. The message says
// where the file is; `cause` is the error of the step.
export class StrandedMove extends Error {
  readonly temp: string
  constructor(message: string, temp: string, cause: unknown) {
    super(message, { cause })
    this.temp = temp
  }
}

// Moves `from` to `to` through `temp` with `rename`. When the second step
// fails, the file goes back to `from` and the error of the step is thrown;
// when that fails too, a `StrandedMove` names the place of the file.
export function moveThrough(from: string, temp: string, to: string, rename: (from: string, to: string) => void = renameSync): void {
  rename(from, temp)
  try {
    rename(temp, to)
  } catch (error) {
    try {
      rename(temp, from)
    } catch {
      throw new StrandedMove(`the file ${from} is at ${temp}`, temp, error)
    }
    throw error
  }
}

// Moves a file. A move that changes only the case of the name goes through a
// temporary name, because a file system that ignores the case can refuse it or
// do nothing.
function move(root: string, from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true })
  if (!caseOnly(from, to)) {
    renameSync(from, to)
    return
  }
  moveThrough(from, tempPath(root), to)
}

// Does a plan in the folder `root`. A plan with a refusal, and a plan whose
// files changed after it read them, change nothing and give the refusals. A
// step that fails puts back each step before it, removes the folders that the
// plan made, and then throws an `ApplyError`, which says whether each step
// was put back. At the end,
// each folder that a move or a remove left empty goes, up to the folders of
// the screens folder and of the work folder.
export function applyPlan(root: string, plan: Plan): ApplyResult {
  if (plan.refusals.length > 0) return { applied: false, refusals: plan.refusals }
  const changed = plan.reads.filter((read) => readText(join(root, read.path)) !== read.text).map((read) => read.path)
  if (changed.length > 0) {
    return { applied: false, refusals: changed.map((path) => `${path} changed after the tool read it; try again`) }
  }

  const made = newFolders(root, [...plan.moves.map((step) => step.to), ...plan.writes.map((write) => write.path)])
  const undo: (() => void)[] = []
  try {
    for (const step of plan.moves) {
      const from = join(root, step.from)
      const to = join(root, step.to)
      if (readText(to) !== null && !(caseOnly(step.from, step.to) && sameFile(from, to))) throw new Error(`the file ${step.to} exists`)
      move(root, from, to)
      undo.push(() => move(root, to, from))
    }
    for (const write of plan.writes) {
      const path = join(root, write.path)
      const old = readText(path)
      writeWhole(root, path, write.text)
      undo.push(() => (old === null ? unlinkSync(path) : writeWhole(root, path, old)))
    }
    for (const remove of plan.removes) {
      const path = join(root, remove)
      const old = readFileSync(path, 'utf8')
      unlinkSync(path)
      undo.push(() => writeWhole(root, path, old))
    }
  } catch (error) {
    // A move through a temporary name that could not go back is a step that
    // is not put back.
    const failed: string[] = error instanceof StrandedMove ? [error.message] : []
    for (const step of undo.reverse()) {
      try {
        step()
      } catch (undoError) {
        // Put back the other steps.
        failed.push(messageOf(undoError))
      }
    }
    // The folders that the plan made go when they are empty again.
    for (const folder of made) {
      try {
        rmdirSync(join(root, folder))
      } catch {
        // Not empty, or gone.
      }
    }
    const reason = messageOf(error instanceof StrandedMove ? error.cause : error)
    if (failed.length === 0) throw new ApplyError(reason, true, error)
    throw new ApplyError(`${reason}; ${counted(failed.length, 'step')} could not be put back: ${failed.join('; ')}`, false, error)
  }

  const kept = new Set(
    ['.', ...plan.kept, workFolder, ...['requests', 'issues', trashName].map((name) => `${folderPrefix(workFolder)}${name}`)].map(
      (folder) => folder.replace(/\/+$/, ''),
    ),
  )
  for (const path of [...plan.moves.map((move) => move.from), ...plan.removes]) {
    for (let folder = posix.dirname(path); !kept.has(folder) && folder !== '' && folder !== '/'; folder = posix.dirname(folder)) {
      try {
        if (readdirSync(join(root, folder)).length > 0) break
        rmdirSync(join(root, folder))
      } catch {
        break
      }
    }
  }
  return { applied: true }
}
