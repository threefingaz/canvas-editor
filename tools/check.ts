// The check of the screens: `canvas check`. It reads each screen file with
// the parser, with no browser, and finds what the file itself does against
// the rules of a screen and against the design system:
//
// - `file`: the file cannot be read as a screen (a syntax error, a wrong
//   `meta`), or a `flow.json` is not valid;
// - `relation`: `optionOf` breaks a rule of the list;
// - `part`: the marker `canvas-part` of an option breaks a rule (more than
//   one marker, no JSX element after it, a screen that is not an option);
// - `broken-link`: a link to a screen address that no screen has;
// - `not-library`: an element that is not from the library (a plain element,
//   or a component of the file or of a different package; not a component of
//   the app, which the user has);
// - `inline-style`: an element with a `style` attribute;
// - `raw-value`: a length or a color as a text literal in an attribute, and a
//   number that stands for pixels, where the app names the keys of its scales
//   (the option `scaleKeys` of the plugin);
// - `class-name`: a `className` attribute, when a library is connected: the
//   look of a screen comes from the library;
// - `import`: an import of the tool other than its runtime;
// - `placeholder`: a placeholder text ("Lorem ipsum");
// - `author-note`: a note of the author about the picture ("Not drawn: …",
//   "TODO") in a text of the screen: a screen has only the text of the product.
//
// A note is not a finding: a screen that no link reaches, the block of each
// option, a screen with no control, the components of the app that a screen
// uses, and what is in the file of each of them.
//
// The editor shows the same things in its Issues list, read from the page;
// the check shows what the code says, thus an agent can run it after its work
// and a person before a review. It does not find a value that only the page
// shows (a number of pixels, a value that the code computes).

import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import { counted } from '../src/words.ts'
import { unreached } from '../src/related/links.ts'
import { messageOf } from '../src/tokens/format.ts'
import { isAppFile } from './app-files.ts'
import { flowErrors, flowFileName, readFlows, type FlowFile } from './flow.ts'
import { isLibrarySource, type LibrarySources } from './jsx.ts'
import { librarySources, sourceFolder } from './library-info.ts'
import type { Settings } from './options.ts'
import { isInnerPath, relativePath } from './project.ts'
import { runtimeModule, screenFacts, type ScreenFacts } from './screen-facts.ts'
import type { ScreenList } from './screen-files.ts'
import { screenList, type ScreenFile } from './screens.ts'

export const findingKinds = [
  'file',
  'relation',
  'part',
  'broken-link',
  'not-library',
  'inline-style',
  'raw-value',
  'class-name',
  'import',
  'placeholder',
  'author-note',
] as const

export type FindingKind = (typeof findingKinds)[number]

// `line` and `column` are the place of the element; a finding of the file or
// of its relation has none. `screen` is the id of the screen, or the flow of a
// `flow.json`.
export type Finding = { kind: FindingKind; screen: string; file: string; line?: number; column?: number; text: string }

// `screen` is the id of the screen of the note; a note of a file that is not
// a screen (a component of the app) has none.
export type Note = { screen?: string; text: string }

export type CheckResult = {
  // The count of the screens that the check read.
  screens: number
  findings: Finding[]
  notes: Note[]
  // The ids of the screens that the arguments named; with no argument, not
  // there. The report lists them, thus a wrong id shows.
  named?: string[]
}

export type CheckOptions = {
  // The options of the plugin, and the root of the app, with `/` between the
  // parts.
  settings: Settings
  root: string
  // The screens to report, as ids; with none, each screen. The links and the
  // relations are always read against the whole list.
  only?: readonly string[]
  // The `flow.json` files. A file that is not valid is a finding; it is
  // reported with each screen, or when a screen of its flow is in `only`.
  flows?: readonly FlowFile[]
  // The text of a file of the app (a path relative to its root), or null: for
  // the files that the screens import.
  readFile?: (path: string) => string | null
}

// The path of a relative import of `file`, relative to the root of the app.
// A path that leaves the app starts with `../`. A
// source that starts with `/` is relative to the root (the bundler reads it
// from its root folder), not to the folder of `file`.
export function importPath(file: string, source: string): string {
  const rooted = source.startsWith('/')
  const parts = rooted ? [] : file.replaceAll('\\', '/').split('/').slice(0, -1)
  let above = 0
  for (const part of source.replaceAll('\\', '/').split('/')) {
    if (part === '..') {
      if (parts.length > 0) parts.pop()
      else above += 1
    } else if (part !== '.' && part !== '') parts.push(part)
  }
  return `${'../'.repeat(above)}${parts.join('/')}`
}

const isRelative = (source: string) => source.startsWith('./') || source.startsWith('../')

// The endings of the file that an import of code with no extension can be, in
// the sequence of a bundler.
const codeEndings = ['.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts', '/index.jsx', '/index.js']

// The file of the app that a relative import of `file` names, or null: no
// code, a file that leaves the app, a file of the library, or no file there. An
// alias of the bundler (`@/parts`) is not read. A `.js` can be the name of a
// `.ts` file.
export function importedFile(file: string, source: string, library: LibrarySources | null, readFile: (path: string) => string | null): string | null {
  if (!isRelative(source) || source.includes('?')) return null
  if (library !== null && isLibrarySource(source, file, library)) return null
  const path = importPath(file, source)
  if (path.startsWith('../')) return null
  const named = /\.[jt]sx?$/.test(path) ? [path, path.replace(/\.js(x?)$/, '.ts$1')] : []
  return [...named, ...codeEndings.map((end) => `${path}${end}`)].find((candidate) => readFile(candidate) !== null) ?? null
}

// One file of the app that a screen imports: its facts, or why it is not read.
type AppFile = { file: string; facts: ScreenFacts | null; error: string | null }

// Reads each file of the app that the screens import, also through a different
// one, each one time.
function appFileReader(options: CheckOptions, library: LibrarySources | null, scale: Set<string> | null) {
  const known = new Map<string, AppFile>()
  const readFile = options.readFile ?? (() => null)
  const read = (file: string): AppFile => {
    const found = known.get(file)
    if (found !== undefined) return found
    let result: AppFile
    try {
      result = { file, facts: screenFacts(readFile(file)!, file, library, scale), error: null }
    } catch (error) {
      result = { file, facts: null, error: messageOf(error) }
    }
    known.set(file, result)
    return result
  }
  // The files that a file imports, and the files that these import. A file of
  // `skip` (a different screen) is not read.
  return (start: string, facts: ScreenFacts, skip: ReadonlySet<string>): AppFile[] => {
    const queue: AppFile[] = []
    const seen = new Set([start])
    const follow = (from: string, { imports }: ScreenFacts) => {
      for (const { source } of imports) {
        const file = importedFile(from, source, library, readFile)
        if (file === null || seen.has(file) || skip.has(file)) continue
        seen.add(file)
        queue.push(read(file))
      }
    }
    follow(start, facts)
    for (let at = 0; at < queue.length; at += 1) {
      const { file, facts: next } = queue[at]
      if (next !== null) follow(file, next)
    }
    return queue
  }
}

// The note of a file with components of the app. The check does not judge
// them, but it says what is in the file: an agent with no browser does not see
// the canvas.
function appFileNote({ file, facts, error }: AppFile): Note {
  if (facts === null) return { text: `${file}: a file of the app that is not read: ${error}` }
  const counts: [number, string, string][] = [
    [facts.elements.filter((element) => element.origin === 'host').length, 'plain element', 'plain elements'],
    [facts.styles.length, '`style` attribute', '`style` attributes'],
    [facts.raw.length, 'raw value', 'raw values'],
    [facts.classNames.length, '`className` attribute', '`className` attributes'],
    [facts.links.length, 'link to a screen that the check does not read', 'links to a screen that the check does not read'],
  ]
  const parts = counts.filter(([count]) => count > 0).map(([count, one, more]) => `${count} ${count === 1 ? one : more}`)
  return { text: `${file}: components of the app${parts.length > 0 ? `, with ${parts.join(', ')}` : ', with no deviation in the code'}` }
}

function compare(a: Finding, b: Finding): number {
  return (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0)
}

// The id of a screen from an argument of the command: an id, or the path of
// its file relative to the project (`src/screens/onboarding/welcome.tsx`,
// `./src/…`, with `\`). With `place` (absolute folders with `/`), also a
// path relative to the current folder or an absolute one. `real` gives
// a path in the case of the disk (`diskCase`), as the project and the current
// folder are.
export function screenArgument(
  argument: string,
  entries: readonly { id: string; file: string }[],
  place?: { cwd: string; project: string; real?: (path: string) => string },
): string | null {
  const text = argument.replaceAll('\\', '/').replace(/^\.\//, '')
  const found = entries.find((entry) => entry.id === text || entry.file === text)
  if (found !== undefined || place === undefined) return found?.id ?? null
  // An absolute path as it is, else relative to the current folder; a drive
  // of Windows stays at the start, also for `..` above its root.
  const absolute = (place.real ?? ((path: string) => path))(sourceFolder(text, place.cwd))
  const path = relativePath(place.project, absolute)
  return entries.find((entry) => entry.file === path)?.id ?? null
}

export function checkScreens(files: readonly ScreenFile[], options: CheckOptions): CheckResult {
  const { settings } = options
  const flows = readFlows(options.flows ?? [])
  const entries = screenList(files, settings, flows)
  const ids = new Set(entries.map((entry) => entry.id))
  const codeOf = new Map(files.map((file) => [file.file.replaceAll('\\', '/'), file.code]))
  const only = options.only && options.only.length > 0 ? new Set(options.only) : null
  const library = librarySources(settings, options.root)
  const scale = settings.scaleKeys ? new Set(settings.scaleKeys) : null
  const importsOf = appFileReader(options, library, scale)
  const screenFiles = new Set(codeOf.keys())
  const findings: Finding[] = []
  // What the check read and does not judge, for an agent with no browser.
  const readNotes: Note[] = []
  // The files of the app that the checked screens import.
  const appFiles = new Map<string, AppFile>()
  // The screens of an app with its own router are addresses: there is no file
  // of a screen to read.
  const listed = entries.filter((entry) => entry.path !== undefined && (!only || only.has(entry.id)))
  if (listed.length > 0) readNotes.push({ text: `${counted(listed.length, 'screen')} of the router of the app: the check does not read ${listed.length === 1 ? 'its' : 'their'} code` })
  for (const flow of flowErrors(flows)) {
    if (only && !entries.some((entry) => entry.flow === flow.flow && only.has(entry.id))) continue
    findings.push({ kind: 'file', screen: flow.flow, file: flow.file, text: `the sequence of the row: ${flow.error}` })
  }
  for (const entry of entries) {
    if (entry.path !== undefined || (only && !only.has(entry.id))) continue
    const base = { screen: entry.id, file: entry.file }
    if (entry.error !== undefined) {
      findings.push({ ...base, kind: 'file', text: entry.error })
      continue
    }
    if (entry.relationError !== undefined) findings.push({ ...base, kind: 'relation', text: entry.relationError })
    if (entry.partError !== undefined) findings.push({ ...base, kind: 'part', text: entry.partError })

    const facts = screenFacts(codeOf.get(entry.file) ?? '', entry.file, library, scale)
    const imported = importsOf(entry.file, facts, screenFiles)
    for (const item of imported) appFiles.set(item.file, item)
    if (facts.controls.length === 0 && !imported.some((item) => (item.facts?.controls.length ?? 0) > 0)) {
      readNotes.push({ screen: entry.id, text: `${entry.file}: no control: it has one state` })
    }
    if (entry.optionOf !== undefined && entry.partError === undefined) {
      const block = facts.elements.find((element) => `${element.line}:${element.column}` === entry.part)
      const text =
        entry.part === undefined
          ? `${entry.file}: an option of ${entry.optionOf} with no marker \`canvas-part\`: the canvas shows the whole screen`
          : `${entry.file}: an option of ${entry.optionOf}; its block is ${block ? `<${block.tag}>` : 'the element'} at ${entry.part}`
      readNotes.push({ screen: entry.id, text })
    }
    const placed: Finding[] = []
    for (const link of facts.links) {
      if (!ids.has(link.id)) {
        placed.push({ ...base, kind: 'broken-link', line: link.line, column: link.column, text: `${link.tag}: link to ${link.href}, no screen with this id` })
      }
    }
    // A component of the app is a deviation that the canvas shows, not a
    // finding: the app has it.
    const own = new Set<string>()
    for (const element of facts.elements) {
      if (element.origin === 'local' && element.source !== undefined && isRelative(element.source)) own.add(element.tag)
    }
    if (own.size > 0) readNotes.push({ screen: entry.id, text: `${entry.file}: components of the app, not from the library: ${[...own].join(', ')}` })
    if (library !== null) {
      for (const element of facts.elements) {
        if (element.origin === 'library' || own.has(element.tag)) continue
        const what = element.origin === 'host' ? 'an HTML element' : 'a local component'
        placed.push({ ...base, kind: 'not-library', line: element.line, column: element.column, text: `${element.tag}: ${what}, not from the library` })
      }
      for (const item of facts.classNames) placed.push({ ...base, kind: 'class-name', line: item.line, column: item.column, text: `${item.tag}: a \`className\` attribute` })
    }
    for (const style of facts.styles) {
      placed.push({ ...base, kind: 'inline-style', line: style.line, column: style.column, text: `${style.tag}: a \`style\` attribute` })
    }
    for (const raw of facts.raw) {
      const text = raw.number ? `${raw.tag}: \`${raw.text}\` in \`${raw.attribute}\`, a number of pixels` : `${raw.tag}: '${raw.text}' in \`${raw.attribute}\``
      placed.push({ ...base, kind: 'raw-value', line: raw.line, column: raw.column, text })
    }
    for (const item of facts.imports.filter(({ source }) => !source.startsWith('.') && !source.startsWith('/') && source !== runtimeModule)) {
      placed.push({ ...base, kind: 'import', line: item.line, column: item.column, text: `the import of '${item.source}': of the tool, a screen imports only '${runtimeModule}'` })
    }
    for (const item of facts.placeholders) placed.push({ ...base, kind: 'placeholder', line: item.line, column: item.column, text: 'a placeholder text' })
    for (const item of facts.authorNotes) placed.push({ ...base, kind: 'author-note', line: item.line, column: item.column, text: 'a note of the author on the screen: a screen has only the text of the product, and a note goes into the report' })
    findings.push(...placed.sort(compare))
  }

  // A file with no JSX (the data of a screen) needs no note.
  for (const [file, item] of [...appFiles].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (isAppFile(file, settings, options.root) && item.facts?.elements.length !== 0) readNotes.push(appFileNote(item))
  }

  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const notes = unreached(entries)
    .filter((id) => !only || only.has(id))
    .map((id): Note => ({ screen: id, text: `${byId.get(id)!.file}: no link leads to this screen` }))
    .concat(readNotes)
  const named = only ? entries.filter((entry) => only.has(entry.id)).map((entry) => entry.id) : null

  return { screens: named ? named.length : entries.length, findings, notes, ...(named ? { named } : {}) }
}

// The text that the command prints: the findings by file, each with its
// place, then the total, then the notes.
export function checkReport(result: CheckResult): string {
  const lines: string[] = []
  const files = [...new Set(result.findings.map((finding) => finding.file))]
  // A finding of a `flow.json` is not in a screen: the total counts it apart.
  const isFlowFile = (file: string) => posix.basename(file) === flowFileName
  const screenFiles = files.filter((file) => !isFlowFile(file)).length
  const flowFiles = files.length - screenFiles
  for (const file of files) {
    lines.push(file)
    for (const finding of result.findings.filter((item) => item.file === file)) {
      const place = finding.line === undefined ? '' : `${finding.line}:${finding.column}`
      lines.push(`  ${place.padEnd(7)} ${finding.kind.padEnd(12)} ${finding.text}`)
    }
    lines.push('')
  }
  lines.push(
    result.findings.length === 0
      ? `No finding in ${counted(result.screens, 'screen')}.`
      : `${counted(result.findings.length, 'finding')} in ${[
          ...(screenFiles > 0 || flowFiles === 0 ? [`${screenFiles} of ${counted(result.screens, 'screen')}`] : []),
          ...(flowFiles > 0 ? [counted(flowFiles, `${flowFileName} file`)] : []),
        ].join(' and ')}.`,
  )
  if (result.named && result.named.length > 0) lines.push(`Checked: ${result.named.join(', ')}.`)
  if (result.notes.length > 0) {
    lines.push('', 'Notes (not findings):')
    for (const note of result.notes) lines.push(`  ${note.text}`)
  }
  return lines.join('\n')
}

// The text of a file of an app, by its path relative to the root; null for a
// path that leaves the app, for no file, and for a folder.
export function projectReader(project: string): (path: string) => string | null {
  return (path) => {
    if (!isInnerPath(path)) return null
    const file = join(project, path)
    return existsSync(file) && statSync(file).isFile() ? readFileSync(file, 'utf8') : null
  }
}

// The check of the screens of an app (`readScreenList`).
export function checkProject(root: string, { files, flows }: ScreenList, settings: Settings, only?: readonly string[]): CheckResult {
  return checkScreens(files, { settings, root, only, flows, readFile: projectReader(root) })
}
