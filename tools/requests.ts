// The pure parts of the local file API (`requests-plugin.ts`): the address of a
// call, the path of its file, the checks of a call, and the hash of a text.
//
// A request file and an issues file are in the work folder of the app:
// `.canvas/requests/<screen id>.json` and `.canvas/issues/<screen id>.json`.
// The API accepts only the ids of the list of screens, only valid content, and
// only calls from the same origin.

import { createHash } from 'node:crypto'
import { isFrameState } from '../src/related/pins.ts'
import {
  apiPrefix,
  fileKinds,
  hashOfHeader,
  requestsAddress,
  screensAddress,
  trashAddress,
  type FileKind,
  type RequestCounts,
  type ScreenAction,
} from '../src/requests/api.ts'
import {
  fileText,
  formatRequest,
  formatVersion,
  hasReply,
  parseIssues,
  parseRequest,
  type Edit,
  type Issue,
  type IssuesFile,
  type RequestFile,
} from '../src/requests/format.ts'
import { messageOf } from '../src/tokens/format.ts'
import { isAppFile } from './app-files.ts'
import type { Settings } from './options.ts'
import { isInnerPath, workFolder } from './project.ts'
import { folderPrefix, idInFolder, screenExtension } from './screens.ts'

// The folder of the temporary files of the writes, in the work folder.
export const tempName = 'tmp'

export type Route = { kind: FileKind; id: string; action: 'read' | 'write' }

function isKind(kind: string): kind is FileKind {
  return (fileKinds as readonly string[]).includes(kind)
}

// The absolute path of the file of a screen, or null when the kind is unknown
// or the id is not in the list of screens. An id with a `..` part gives null
// also when the list has it, thus a path never leaves its folder.
export function workPath(
  kind: string,
  id: string,
  ids: readonly string[],
  root: string,
  work: string = workFolder,
): string | null {
  if (!isKind(kind) || !ids.includes(id) || !isInnerPath(id)) return null
  return `${folderPrefix(root)}${folderPrefix(work)}${kind}/${id}.json`
}

// The kind, the id and the action of a call to the API, or null for each other
// address and method: `GET` and `PUT` on a request, `PUT` on issues. The id
// can have a slash, as is or as `%2F`.
export function routeOf(method: string | undefined, url: string | undefined): Route | null {
  if (!method || !url?.startsWith(apiPrefix)) return null
  const path = url.split(/[?#]/, 1)[0].slice(apiPrefix.length)
  const slash = path.indexOf('/')
  if (slash === -1) return null
  const kind = path.slice(0, slash)
  let id: string
  try {
    id = decodeURIComponent(path.slice(slash + 1))
  } catch {
    return null
  }
  if (!isKind(kind) || id === '') return null
  if (method === 'PUT') return { kind, id, action: 'write' }
  if (method === 'GET' && kind === 'requests') return { kind, id, action: 'read' }
  return null
}

// True for a call with no `Origin` header (a page of the same origin that
// reads, or a tool such as `curl`) and for a call from the page of this
// server. A different site in the browser of the user cannot read or write
// the files.
export function sameOrigin(headers: { origin?: string; host?: string }): boolean {
  if (headers.origin === undefined) return true
  if (!headers.host) return false
  try {
    return new URL(headers.origin).host === headers.host
  } catch {
    return false
  }
}

// The answer to a call that `sameOrigin` refuses (403).
export const otherOriginText = 'only the editor of this server can use this address'

// The `file` of a screen in its request and issues files: its screen file, or
// its address in an app with its own router (`ScreenEntry`).
export function screenFileOf(id: string, { screens }: Settings): string {
  if (screens.kind === 'folder') return `${folderPrefix(screens.folder)}${id}${screenExtension}`
  return screens.list.find((screen) => screen.id === id)?.path ?? ''
}

// A body that passed the checks: the checked file and its formatted text.
export type Accepted = { file: RequestFile | IssuesFile; text: string }

// Checks the body of a `PUT` and gives the checked file with the formatted
// text to write, or the error text for the answer. `id` is the screen of the
// address; the content must be of the same screen, name its file, and have
// each target in a file of the app (`isAppFile`; `root` is its root). The size
// is checked when the body is read.
export function acceptBody(kind: FileKind, text: string, id: string, settings: Settings, root: string): Accepted | { error: string } {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return { error: `the content is not JSON: ${messageOf(error)}` }
  }
  try {
    const file = kind === 'requests' ? parseRequest(json) : parseIssues(json)
    if (file.screen !== id) return { error: `the content is of the screen "${file.screen}", not of "${id}"` }
    const screenFile = screenFileOf(id, settings)
    if (file.file !== screenFile) return { error: `the file of the screen "${id}" is ${screenFile}, not ${file.file}` }
    const items: readonly (Edit | Issue)[] = 'edits' in file ? file.edits : file.issues
    const targets = items.flatMap((item) => ('target' in item && item.target ? [item.target.file] : []))
    const outside = targets.find((path) => !isAppFile(path, settings, root))
    if (outside !== undefined) return { error: `a target is in ${outside}: a target is a file with JSX of the app` }
    return { file, text: fileText(file) }
  } catch (error) {
    return { error: messageOf(error) }
  }
}

// The hash of a text, for the headers `ETag` and `If-Match`.
export function hashOf(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

// True when `base` (the value of `If-Match`: a quoted hash) is the hash of
// `current`: the text on the disk, or the empty request when there is no file.
// A call with no base does not match.
export function baseMatches(base: string | undefined, current: string): boolean {
  return hashOfHeader(base) === hashOf(current)
}

// The text that a `GET` gives when a screen has no request file.
export function emptyRequest(id: string, settings: Settings): string {
  return formatRequest({ version: formatVersion, screen: id, file: screenFileOf(id, settings), edits: [] })
}

// The screen id of a request file, or null for each other path. `path` and
// `folder` (the requests folder) are absolute, with `/` between the parts.
export function requestIdOf(path: string, folder: string): string | null {
  const id = idInFolder(path, folder, '.json')
  return id === '' ? null : id
}

// The call of a screen action (`POST` on `screensAddress`) or of the list of
// the trash (`GET` on `trashAddress`), or null for each other address and
// method.
export function screensRouteOf(method: string | undefined, url: string | undefined): 'action' | 'trash' | null {
  const path = url?.split(/[?#]/, 1)[0]
  if (method === 'POST' && path === screensAddress) return 'action'
  if (method === 'GET' && path === trashAddress) return 'trash'
  return null
}

// True for the call of the counts of the open changes (`GET` on
// `requestsAddress`, with no screen id).
export function isCountsCall(method: string | undefined, url: string | undefined): boolean {
  return method === 'GET' && url?.split(/[?#]/, 1)[0] === requestsAddress
}

// The counts of the edits of the texts of the request files (null for a screen
// with no file), and of the ones with a reply of the agent. A file that is not
// a valid request counts nothing: the editor does not load it either.
export function requestCounts(texts: readonly (string | null)[]): RequestCounts {
  const counts: RequestCounts = { changes: 0, replied: 0 }
  for (const text of texts) {
    if (text === null) continue
    let edits: Edit[]
    try {
      edits = parseRequest(JSON.parse(text)).edits
    } catch {
      continue
    }
    counts.changes += edits.length
    counts.replied += edits.filter(hasReply).length
  }
  return counts
}

function field(data: Record<string, unknown>, key: string, kind: 'string' | 'number'): string | number {
  const value = data[key]
  if (kind === 'number' ? !Number.isInteger(value) || (value as number) < 0 : typeof value !== 'string') {
    throw new Error(`\`${key}\` must be ${kind === 'number' ? 'a whole number from 0' : 'a text'}`)
  }
  return value as string | number
}

function screenField(data: Record<string, unknown>): string {
  const screen = field(data, 'screen', 'string') as string
  if (screen === '') throw new Error('`screen` is empty')
  return screen
}

// Checks the body of a screen action and gives the action, or the error text
// for the answer. Only the fields of the action are taken.
export function parseScreenAction(text: string): ScreenAction | { error: string } {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { error: `the content is not JSON: ${messageOf(error)}` }
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { error: 'the content must be an object' }
  const body = data as Record<string, unknown>
  try {
    const action = body.action
    switch (action) {
      case 'restore':
        return { action, folder: field(body, 'folder', 'string') as string }
      case 'reorder':
        return { action, screen: screenField(body), to: field(body, 'to', 'number') as number }
      case 'title':
        return { action, screen: screenField(body), title: field(body, 'title', 'string') as string }
      case 'rename':
        return { action, screen: screenField(body), flow: field(body, 'flow', 'string') as string, name: field(body, 'name', 'string') as string }
      case 'delete':
        return { action, screen: screenField(body) }
      case 'pin':
      case 'unpin': {
        const screen = screenField(body)
        const { state = {} } = body
        if (!isFrameState(state)) return { error: '`state` must have the values of the controls as texts' }
        const width = field(body, 'width', 'number') as number
        if (width === 0) return { error: '`width` must be more than 0' }
        return { action, screen, state, width }
      }
      default:
        return { error: '`action` must be reorder, title, rename, delete, restore, pin or unpin' }
    }
  } catch (error) {
    return { error: messageOf(error) }
  }
}
