// Reads the screen files: the `meta` object of each file and the entry that
// the editor gets from the virtual module `virtual:canvas-screens`.
//
// The editor must not import a screen file, because that brings the code of
// the library into the editor document. Thus this module reads `meta` with a
// parser, not with an import, and the rules for `meta` are strict: an object
// literal with a text `title` and a `width` from the config.

import { parseSync } from 'vite'
import { flowOfId, nameOfId } from '../src/related/names.ts'
import { messageOf } from '../src/tokens/format.ts'
import type { FramePin } from '../src/related/pins.ts'
import { own } from '../src/own.ts'
import { orderScreens, type Flow, type FlowError } from './flow.ts'
import type { ScreenOption, Settings } from './options.ts'
import type { LibraryInfo } from './library-info.ts'
import { partFacts, partOf, type PartFacts } from './part.ts'
import { linkIds, screenFacts, type TextRange } from './screen-facts.ts'

// `optionOf` is the id of the base screen of an option; a screen with none is
// a base.
export type ScreenMeta = { title: string; width: number; optionOf?: string }

export type ScreenEntry = {
  // The path in the screens folder with no extension: 'onboarding/welcome'.
  id: string
  // The folders of the path: 'onboarding'; '' for a file directly in the folder.
  flow: string
  // The file name with no extension: 'welcome'.
  name: string
  title: string
  width: number
  // The path relative to the root of the app: 'src/screens/onboarding/welcome.tsx'.
  // A screen of the list of the options (an app with its own router) has no
  // file of its own: `file` is its address in the app ('/clients/42').
  file: string
  // The address in the app of a screen of the list of the options.
  path?: string
  // The id of the base screen when this screen is an option of it.
  optionOf?: string
  // The cause when the relation breaks a rule of the list (an unknown base, a
  // chain). The screen is valid: the entry then has no relation fields and is a
  // base screen.
  relationError?: string
  // The place of the part of an option of one element, as `<line>:<column>`
  // of the `<` of its JSX element (the numbers of the location of that
  // element): the block after the marker `canvas-part` (`part.ts`). The canvas
  // shows the frame of such an option cropped to that block.
  part?: string
  // The cause when the marker of the part breaks a rule (more than one
  // marker, no JSX element after it, a screen that is not an option). The
  // entry then has no `part`, and the whole screen shows.
  partError?: string
  // The error text when the file cannot be read; then `title` is the name and
  // `width` is the first width of the config.
  error?: string
  // The ids of the screens that the file links to with a literal address
  // (`href="#/<id>"`), in the order of the code, each one time. An id that no
  // screen has is in it too.
  links: string[]
  // The frames that the user pinned on the canvas (`flow.json`).
  pins?: FramePin[]
}

export type ScreenFile = { file: string; code: string }

// The extension of a screen file: each file with it in the screens folder is a
// screen.
export const screenExtension = '.tsx'

// A folder path with one `/` at the end, to test with `startsWith`.
export function folderPrefix(folder: string): string {
  return `${folder.replace(/\/+$/, '')}/`
}

type Node = { type: string; [key: string]: unknown }

function fail(file: string, message: string): never {
  throw new Error(`${file}: ${message}`)
}

// The init of `export const meta = …`, or undefined.
function exportedMeta(body: Node[]): Node | undefined {
  for (const statement of body) {
    if (statement.type !== 'ExportNamedDeclaration') continue
    const declaration = statement.declaration as Node | null
    if (declaration?.type !== 'VariableDeclaration') continue
    for (const declarator of declaration.declarations as Node[]) {
      const id = declarator.id as Node
      if (id.type === 'Identifier' && id.name === 'meta') return (declarator.init as Node | null) ?? undefined
    }
  }
  return undefined
}

// `{ … } as const` and `{ … } satisfies T` are still an object literal.
function unwrap(node: Node): Node {
  if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression') {
    return unwrap(node.expression as Node)
  }
  return node
}

function propertyName(property: Node): string | undefined {
  if (property.computed) return undefined
  const key = property.key as Node
  if (key.type === 'Identifier') return key.name as string
  if (key.type === 'Literal' && typeof key.value === 'string') return key.value
  return undefined
}

// The object literal of `meta`. Throws for a syntax error, a file with no
// `meta`, and a `meta` that is not an object literal.
function metaObject(code: string, file: string): Node {
  const result = parseSync(file, code)
  if (result.errors.length > 0) fail(file, result.errors[0].message)

  const init = exportedMeta(result.program.body as unknown as Node[])
  if (!init) fail(file, 'the file does not export `meta`')

  const object = unwrap(init)
  if (object.type !== 'ObjectExpression') fail(file, '`meta` must be an object literal')
  return object
}

// The fields of `meta` whose text literal the screen actions replace.
const metaTextFields = ['title', 'optionOf'] as const
export type MetaTextField = (typeof metaTextFields)[number]

// A text literal of `meta`: its range with its quotes, and its text.
export type MetaLiteral = TextRange & { value: string }

// The literal of `title` and `optionOf` in `meta`, for each field that the
// file writes as a text literal. Throws as `readScreenMeta` does for
// a file with no valid `meta`.
export function metaRanges(code: string, file: string): Partial<Record<MetaTextField, MetaLiteral>> {
  const ranges: Partial<Record<MetaTextField, MetaLiteral>> = {}
  for (const property of metaObject(code, file).properties as Node[]) {
    if (property.type !== 'Property') continue
    const name = propertyName(property)
    const value = property.value as Node & { start: number; end: number }
    if (!(metaTextFields as readonly string[]).includes(name ?? '')) continue
    if (value.type === 'Literal' && typeof value.value === 'string') {
      ranges[name as MetaTextField] = { start: value.start, end: value.end, value: value.value }
    }
  }
  return ranges
}

export function readScreenMeta(
  code: string,
  file: string,
  widths: readonly number[],
): ScreenMeta {
  const object = metaObject(code, file)

  const values = new Map<string, unknown>()
  const names = new Set<string>()
  for (const property of object.properties as Node[]) {
    if (property.type !== 'Property') fail(file, '`meta` must be an object literal')
    const name = propertyName(property)
    const value = property.value as Node
    if (name !== undefined) names.add(name)
    // A later property of the same name wins, as in the object: one that is
    // not a literal leaves no value.
    if (name !== undefined && value.type === 'Literal') values.set(name, value.value)
    else if (name !== undefined) values.delete(name)
  }

  const title = values.get('title')
  if (typeof title !== 'string' || title === '') fail(file, '`meta.title` must be a text')

  const width = values.get('width')
  if (typeof width !== 'number' || !widths.includes(width)) {
    fail(file, `\`meta.width\` must be one of ${widths.join(', ')}`)
  }

  const meta: ScreenMeta = { title, width }
  // The older form of a state, one file for each: an agent can still write it.
  if (names.has('stateOf')) fail(file, '`meta` has no `stateOf`: a state is a value of a control of its screen (`useControl`), not a file')
  if (names.has('optionOf')) {
    const value = values.get('optionOf')
    if (typeof value !== 'string' || value === '') fail(file, '`meta.optionOf` must be a screen id')
    meta.optionOf = value
  }
  return meta
}

// `file` is the path relative to the root of the app.
export function screenEntry(file: string, meta: ScreenMeta, folder: string): ScreenEntry {
  const path = file.replaceAll('\\', '/')
  const prefix = folderPrefix(folder)
  if (!path.startsWith(prefix)) fail(path, `the file is not in \`${prefix}\``)

  const id = path.slice(prefix.length).replace(/\.[^./]+$/, '')
  return {
    id,
    flow: flowOfId(id),
    name: nameOfId(id),
    title: meta.title,
    width: meta.width,
    file: path,
    ...(meta.optionOf === undefined ? {} : { optionOf: meta.optionOf }),
    links: [],
  }
}

// The relations that break a rule of the list: a map from the id of a screen
// to the cause. The base of an option is a base screen in the same flow. A
// base whose file has an error has no relation, thus it is a valid base.
export function relationProblems(entries: readonly ScreenEntry[]): Map<string, string> {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const problems = new Map<string, string>()
  for (const { id, flow, optionOf } of entries) {
    if (optionOf === undefined) continue
    const base = byId.get(optionOf)
    if (optionOf === id) problems.set(id, '`optionOf` names the screen itself')
    else if (base === undefined) problems.set(id, `\`optionOf\`: no screen has the id '${optionOf}'`)
    else if (base.flow !== flow) problems.set(id, `\`optionOf\`: the screen '${optionOf}' is in a different flow`)
    else if (base.optionOf !== undefined) problems.set(id, `\`optionOf\`: the screen '${optionOf}' is an option; an option has no options`)
  }
  return problems
}

// The entry with the cause of its broken relation and with no relation, thus
// a base screen.
function withRelationError(entry: ScreenEntry, problem: string): ScreenEntry {
  const { optionOf: _optionOf, ...rest } = entry
  return { ...rest, relationError: problem }
}

// The entry of a screen of the options. Its links are not known: no file of
// the list is its file.
function listedEntry({ id, title, path, width }: Required<ScreenOption>): ScreenEntry {
  return { id, flow: flowOfId(id), name: nameOfId(id), title, width, file: path, path, links: [] }
}

// Gives an entry the pins that the `flow.json` of its flow has for it.
function pinnedBy(flows: readonly Flow[]): (entry: ScreenEntry) => ScreenEntry {
  const pinned = new Map(flows.map((flow) => [flow.flow, flow.pinned]))
  return (entry) => {
    const pins = own(pinned.get(entry.flow) ?? {}, entry.name)
    return pins === undefined ? entry : { ...entry, pins }
  }
}

// What one screen file gives the list: its entry with its links, and the
// facts of its part (none for a file with an error).
type FileResult = { entry: ScreenEntry; facts?: PartFacts }

// The result of each screen file by its path, with what it was read from: a
// file is parsed again only when its text, the widths or the folder changed.
// A save of one file thus parses that file only. It keeps the files of the
// last list only.
export type ScreenFileCache = Map<string, { code: string; widths: string; folder: string; result: FileResult }>

export function createScreenFileCache(): ScreenFileCache {
  return new Map()
}

// The cache of the lists of the dev server and the commands, which read the
// files of one app; a test gives its own.
const sharedFileCache = createScreenFileCache()

function readScreenFile(
  fileCache: ScreenFileCache,
  file: string,
  code: string,
  widths: readonly number[],
  folder: string,
): FileResult {
  const widthsKey = widths.join(',')
  const kept = fileCache.get(file)
  if (kept !== undefined && kept.code === code && kept.widths === widthsKey && kept.folder === folder) return kept.result
  let result: FileResult
  try {
    const entry = screenEntry(file, readScreenMeta(code, file, widths), folder)
    // The links do not depend on the library.
    const links = linkIds(screenFacts(code, file, null))
    result = { entry: { ...entry, links }, facts: partFacts(code, file) }
  } catch (error) {
    const fallback = screenEntry(file, { title: '', width: widths[0] }, folder)
    result = { entry: { ...fallback, title: fallback.name, error: messageOf(error) } }
  }
  fileCache.set(file, { code, widths: widthsKey, folder, result })
  return result
}

// Drops the files that the last list does not have.
function forgetOthers(fileCache: ScreenFileCache, files: readonly ScreenFile[]): void {
  const listed = new Set(files.map(({ file }) => file))
  for (const file of fileCache.keys()) if (!listed.has(file)) fileCache.delete(file)
}

// The list of the virtual module. A file with an error gives an entry with
// the error text, thus one broken screen does not break the editor. A broken
// relation gives an entry with `relationError`, not an error: the screen
// stays visible. An option with the marker of its part gets `part`, and a
// marker that breaks a rule gives `partError` (`partOf`); a screen with a
// broken relation gets neither, because its relation is the finding.
// The list is in the sequence of `orderScreens`: by flow, then by the
// `flow.json` of each flow (`flows`; a file that is not valid counts as no
// file), then by name.
// An app with its own router has no screen files: its list is in the options.
// `cache` keeps the result of each file between two lists.
export function screenList(
  files: readonly ScreenFile[],
  settings: Settings,
  flows: readonly Flow[] = [],
  cache: ScreenFileCache = sharedFileCache,
): ScreenEntry[] {
  const { screens, widths } = settings
  if (screens.kind === 'list') return orderScreens(screens.list.map(listedEntry).map(pinnedBy(flows)), flows)
  const { folder } = screens
  const parts = new Map<string, PartFacts>()
  const entries = files.map(({ file, code }) => {
    const { entry, facts } = readScreenFile(cache, file, code, widths, folder)
    if (facts !== undefined) parts.set(entry.id, facts)
    // A copy of the entry of the cache, with its own list of links: a caller
    // that changes its list changes no later list.
    return { ...entry, links: [...entry.links] }
  })
  forgetOthers(cache, files)
  const problems = relationProblems(entries)
  const related = entries.map((entry) => {
    const problem = problems.get(entry.id)
    if (problem !== undefined) return withRelationError(entry, problem)
    const facts = parts.get(entry.id)
    if (facts === undefined) return entry
    const { part, problem: partError } = partOf(facts, entry.optionOf !== undefined)
    return {
      ...entry,
      ...(part === undefined ? {} : { part }),
      ...(partError === undefined ? {} : { partError }),
    }
  })
  return orderScreens(related.map(pinnedBy(flows)), flows)
}

// The settings of the project that the editor needs: the widths of a frame
// (the option `widths`), and the base of the app, for the address of a frame.
export type ProjectInfo = { widths: readonly number[]; base: string }

// The text of the virtual module `virtual:canvas-screens` (its type is in
// `src/screens.d.ts`). `flowErrors` are the `flow.json` files that are not
// valid: the canvas shows each one at the name of its row.
export function screensModuleCode(
  screens: readonly ScreenEntry[],
  library: LibraryInfo,
  flowErrors: readonly FlowError[],
  project: ProjectInfo,
): string {
  return [
    `export const screens = ${JSON.stringify(screens, null, 2)}`,
    `export const library = ${JSON.stringify(library)}`,
    `export const flowErrors = ${JSON.stringify(flowErrors)}`,
    `export const project = ${JSON.stringify(project)}`,
    '',
  ].join('\n')
}

// The id of a screen file: the path in the screens folder with no extension.
// Each `.tsx` file in the folder is a screen, also one in a sub folder such as
// `parts/`: a shared part with JSX goes outside the folder (a `.ts` part in
// the folder is not a screen). Null for a path outside the folder or with a
// different extension. `path` and `folder` are absolute, with `/` between the
// parts.
export function screenIdOf(path: string, folder: string): string | null {
  return idInFolder(path, folder, screenExtension)
}

// The path of a file in the folder with no extension, or null for a path
// outside the folder or with a different extension. `path` and `folder` are
// absolute, with `/` between the parts.
export function idInFolder(path: string, folder: string, extension: string): string | null {
  const prefix = folderPrefix(folder)
  return path.startsWith(prefix) && path.endsWith(extension) ? path.slice(prefix.length, -extension.length) : null
}

// True for a path in the folder, also in a sub folder: a screen file or a
// shared part in the screens folder, a file of the library folder. `path` and
// `folder` are absolute, with `/` between the parts.
export function inFolder(path: string, folder: string): boolean {
  return path.startsWith(folderPrefix(folder))
}

// A module of the dev server: its file, and the modules that import it.
export type GraphNode = { file: string | null; importers: Iterable<GraphNode> }
