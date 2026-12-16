// Development only: the local file API of the editor. The editor reads and
// writes the request file of a screen, and writes its issues file, through
// these addresses (see `requests.ts` and `src/requests/api.ts`):
//
// - `GET /__canvas/requests/<id>`: the request file, or an empty request when
//   there is no file.
// - `PUT /__canvas/requests/<id>`: writes the request file; a request with no
//   edits deletes it. The header `If-Match` carries the hash of the text that
//   the editor loaded or wrote last; when the file on the disk is different,
//   the answer is 409 with the current content, and nothing is written.
// - `PUT /__canvas/issues/<id>`: writes the issues file.
// - `POST /__canvas/screens`: one screen action (`screen-ops.ts`): a move in
//   the row, a new title, a rename, a delete into the trash, or a restore. The
//   answer has the plan that ran, or the refusals with 409.
// - `GET /__canvas/trash`: the deleted screens in the trash.
// - `GET /__canvas/requests`: the counts of the open changes of all screens,
//   for the panel of the page of the prototype.
//
// Each answer with content has the hash of the content in the header `ETag`.
// A file is written to a temporary file in the work folder and then renamed,
// thus an agent never reads half a file.
//
// An agent changes the request files too. The plugin sends the event
// `canvas:request-changed` with the screen id to the editor, and through
// `onRequestChanged` to the page of the app, when a request file changes, is
// added or is removed. A change in the work folder never reloads the editor,
// a frame or the page.

import { mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { normalizePath, type Plugin } from 'vite'
import {
  bodyLimit,
  quotedHash,
  requestChangedEvent,
  type ActionAnswer,
  type FileKind,
  type RequestCounts,
  type TrashAnswer,
} from '../src/requests/api.ts'
import { messageOf } from '../src/tokens/format.ts'
import {
  acceptBody,
  baseMatches,
  emptyRequest,
  hashOf,
  isCountsCall,
  requestCounts,
  requestIdOf,
  parseScreenAction,
  routeOf,
  otherOriginText,
  sameOrigin,
  screensRouteOf,
  tempName,
  workPath,
} from './requests.ts'
import {
  ApplyError,
  applyPlan,
  diskReader,
  planDelete,
  planPin,
  planRename,
  planReorder,
  planRestore,
  planTitle,
  trashItems,
  type Plan,
} from './screen-ops.ts'
import type { Settings } from './options.ts'
import { guarded, sendText, type Handler } from './http.ts'
import { workFolder } from './project.ts'
import { screenIds } from './screen-files.ts'
import { folderPrefix } from './screens.ts'
import { fileEvent } from './watch.ts'

function sendContent(res: ServerResponse, status: number, text: string) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ETag: quotedHash(hashOf(text)),
  })
  res.end(text)
}

function sendJson(res: ServerResponse, status: number, value: ActionAnswer | TrashAnswer | RequestCounts) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(`${JSON.stringify(value)}\n`)
}

function tooLarge(res: ServerResponse) {
  res.writeHead(413, { 'Content-Type': 'text/plain; charset=utf-8', Connection: 'close' })
  res.end(`the content is more than ${bodyLimit / 1024 / 1024} MB\n`)
}

// The text of the body, or null when it is more than the limit: then the
// answer is sent and the reading stops.
function readBody(req: IncomingMessage, res: ServerResponse): Promise<string | null> {
  if (Number(req.headers['content-length']) > bodyLimit) {
    tooLarge(res)
    return Promise.resolve(null)
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    const onData = (chunk: Buffer) => {
      size += chunk.length
      if (size <= bodyLimit) {
        chunks.push(chunk)
        return
      }
      req.off('data', onData)
      req.pause()
      tooLarge(res)
      resolve(null)
    }
    req.on('data', onData)
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
    // A client that goes away before the end of the body: no answer to send.
    // After the end the promise is settled, and this changes nothing.
    req.on('close', () => resolve(null))
  })
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

let tempCount = 0

function writeFile(path: string, text: string, tempFolder: string) {
  mkdirSync(tempFolder, { recursive: true })
  mkdirSync(dirname(path), { recursive: true })
  tempCount += 1
  const temp = join(tempFolder, `${process.pid}-${Date.now()}-${tempCount}.json`)
  writeFileSync(temp, text)
  try {
    renameSync(temp, path)
  } catch (error) {
    rmSync(temp, { force: true })
    throw error
  }
}

// The work folder of the project at `root`, or a folder in it: the folder of
// a kind of file, or the folder of the temporary files. With `/` between the
// parts.
function workPart(root: string, part: FileKind | typeof tempName | '' = ''): string {
  return normalizePath(join(root, workFolder, part))
}

// The folders of a flow above a removed file go when they are empty, up to
// `top`, as after a screen action: a leftover folder would give a later flow
// whose name differs only in its case the old name on a file system that
// ignores the case.
function removeEmptyFolders(path: string, top: string): void {
  for (let folder = dirname(path); folder.startsWith(`${top}/`); folder = dirname(folder)) {
    try {
      if (readdirSync(folder).length > 0) return
      rmdirSync(folder)
    } catch {
      return
    }
  }
}

function isJson(contentType: string | undefined): boolean {
  return contentType?.split(';', 1)[0].trim().toLowerCase() === 'application/json'
}

// The answer to a call whose content type `isJson` refuses (415).
const jsonOnlyText = 'the content type must be application/json'

export type HandlerDeps = {
  // The project root, with `/` between the parts.
  root: string
  // The settings of the app.
  settings: Settings
  // The ids of the screens of the list.
  screenIds: () => readonly string[]
  // The time of a delete; the clock when not given.
  now?: () => Date
}

export type { Handler }

// A call of a different origin gets 403: true when the call is refused.
function refusedOrigin(req: IncomingMessage, res: ServerResponse): boolean {
  if (sameOrigin({ origin: req.headers.origin, host: req.headers.host })) return false
  sendText(res, 403, otherOriginText)
  return true
}

// The middleware of the file API. The checks of a call come in this sequence:
// the address (404), the origin (403), the screen (404), and for a `PUT` the
// content type (415), the size (413), the content (400), and for a request
// the header `If-Match` (428) and the base (409). A screen action has the
// address (404), the origin (403), the content type (415), the size (413), the
// action (400), the screen (404), and the refusals of its plan (409). The
// counts have the origin (403) only.
export function createRequestsHandler({ root, settings, screenIds, now = () => new Date() }: HandlerDeps): Handler {
  const screens = async (req: IncomingMessage, res: ServerResponse, kind: 'action' | 'trash') => {
    if (refusedOrigin(req, res)) return
    const reader = diskReader(root)
    if (kind === 'trash') {
      sendJson(res, 200, { items: trashItems(reader) })
      return
    }
    if (!isJson(req.headers['content-type'])) {
      sendText(res, 415, jsonOnlyText)
      return
    }
    const body = await readBody(req, res)
    if (body === null) return
    const action = parseScreenAction(body)
    if ('error' in action) {
      sendText(res, 400, action.error)
      return
    }
    if (action.action !== 'restore' && !screenIds().includes(action.screen)) {
      sendText(res, 404, `no screen "${action.screen}"`)
      return
    }
    let plan: Plan
    switch (action.action) {
      case 'reorder':
        plan = planReorder(reader, action.screen, action.to, settings)
        break
      case 'title':
        plan = planTitle(reader, action.screen, action.title, settings)
        break
      case 'rename':
        plan = planRename(reader, action.screen, { flow: action.flow, name: action.name }, settings)
        break
      case 'delete':
        plan = planDelete(reader, action.screen, now(), settings)
        break
      case 'restore':
        plan = planRestore(reader, action.folder, settings)
        break
      case 'pin':
      case 'unpin':
        plan = planPin(reader, action.action, action.screen, { state: action.state, width: action.width }, settings)
        break
    }
    let result: ReturnType<typeof applyPlan>
    try {
      result = applyPlan(root, plan)
    } catch (error) {
      // A step failed; `applyPlan` put back the steps before it, or says
      // that it could not.
      const restored = !(error instanceof ApplyError) || error.restored
      const state = restored ? 'the files are as before' : 'some files could not be put back; check them with Git'
      sendText(res, 500, `the action failed, and ${state}: ${messageOf(error)}`)
      return
    }
    if (!result.applied) {
      sendJson(res, 409, { applied: false, refusals: result.refusals })
      return
    }
    const { screens: changes, linkedBy, moves, writes, removes } = plan
    sendJson(res, 200, {
      applied: true,
      plan: { action: plan.action, screen: plan.screen, screens: changes, linkedBy, moves, writes: writes.map((write) => write.path), removes },
    })
  }

  // The counts of the open changes of all screens.
  const counts = (req: IncomingMessage, res: ServerResponse) => {
    if (refusedOrigin(req, res)) return
    const ids = screenIds()
    const paths = ids.map((id) => workPath('requests', id, ids, root))
    sendJson(res, 200, requestCounts(paths.map((path) => (path === null ? null : readText(path)))))
  }

  return async function handle(req, res, next) {
    if (isCountsCall(req.method, req.url)) {
      counts(req, res)
      return
    }
    const screensRoute = screensRouteOf(req.method, req.url)
    if (screensRoute !== null) {
      await screens(req, res, screensRoute)
      return
    }
    const route = routeOf(req.method, req.url)
    // The editor page and its modules have the same prefix.
    if (!route) {
      next()
      return
    }
    if (refusedOrigin(req, res)) return
    // The path of the screen; for an id that is not in the list it answers
    // 404 and gives null, and the caller sends nothing more.
    const pathOrNotFound = () => {
      const found = workPath(route.kind, route.id, screenIds(), root)
      if (found === null) sendText(res, 404, `no screen "${route.id}"`)
      return found
    }

    if (route.action === 'read') {
      const path = pathOrNotFound()
      if (path !== null) sendContent(res, 200, readText(path) ?? emptyRequest(route.id, settings))
      return
    }

    if (!isJson(req.headers['content-type'])) {
      sendText(res, 415, jsonOnlyText)
      return
    }
    const body = await readBody(req, res)
    if (body === null) return
    // The list is read once, after the body: a screen action (a delete, a
    // rename) can take the screen while the body comes in, and a write for it
    // then would leave a file of an old id, which stops a later restore.
    const path = pathOrNotFound()
    if (path === null) return
    const accepted = acceptBody(route.kind, body, route.id, settings, root)
    if ('error' in accepted) {
      sendText(res, 400, accepted.error)
      return
    }

    const tempFolder = workPart(root, tempName)
    if (route.kind === 'issues') {
      writeFile(path, accepted.text, tempFolder)
      sendContent(res, 200, accepted.text)
      return
    }

    const base = req.headers['if-match']
    if (!base) {
      sendText(res, 428, 'a request needs the header If-Match with the hash of its base')
      return
    }
    const current = readText(path) ?? emptyRequest(route.id, settings)
    if (!baseMatches(base, current)) {
      sendContent(res, 409, current)
      return
    }
    if ('edits' in accepted.file && accepted.file.edits.length === 0) {
      rmSync(path, { force: true })
      removeEmptyFolders(path, workPart(root, 'requests'))
      sendContent(res, 200, emptyRequest(route.id, settings))
      return
    }
    writeFile(path, accepted.text, tempFolder)
    sendContent(res, 200, accepted.text)
  }
}

// The root of the app (with `/` between the parts) and its settings.
// `onRequestChanged` gets the screen id of each request file that changed,
// after the editor got it: the editor server gives the page of the app the
// event through it.
export type RequestsOptions = { root: string; settings: Settings; onRequestChanged?: (id: string) => void }

export function requestsPlugin({ root, settings, onRequestChanged }: RequestsOptions): Plugin {
  const handle = createRequestsHandler({ root, settings, screenIds: () => screenIds(root, settings) })

  return {
    name: 'canvas-requests',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(guarded(handle))

      const requestsFolder = workPart(root, 'requests')
      server.watcher.on('all', (event, file) => {
        if (!fileEvent(event)) return
        const id = requestIdOf(normalizePath(file), requestsFolder)
        if (id === null) return
        server.environments.client.hot.send(requestChangedEvent, { id })
        onRequestChanged?.(id)
      })
    },
    hotUpdate: {
      // Before the other plugins: a file in the work folder is not a module of
      // a page, and no page reloads for it.
      order: 'pre',
      handler({ file }) {
        if (normalizePath(file).startsWith(folderPrefix(workPart(root)))) return []
      },
    },
  }
}
