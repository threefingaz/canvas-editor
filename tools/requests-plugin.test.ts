import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { bodyLimit, quotedHash, type ActionAnswer, type TrashAnswer } from '../src/requests/api.ts'
import { formatRequest, type IssuesFile, type RequestFile } from '../src/requests/format.ts'
import { createRequestsHandler, type Handler } from './requests-plugin.ts'
import { defaultSettings } from './options.ts'
import { workFolder } from './project.ts'
import { screenIds } from './screen-files.ts'
import { emptyRequest, hashOf } from './requests.ts'

const id = 'onboarding/welcome'

const request: RequestFile = {
  version: 1,
  screen: id,
  file: 'src/screens/onboarding/welcome.tsx',
  edits: [
    {
      id: 'e1',
      target: {
        file: 'src/screens/onboarding/welcome.tsx',
        line: 12,
        column: 7,
        tag: 'Button',
        origin: 'library',
        element: 'button',
        copies: 1,
        label: 'Get started',
      },
      width: 390,
      change: { kind: 'remove' },
    },
  ],
}

const issues: IssuesFile = { version: 1, screen: id, file: request.file, issues: [{ kind: 'render-error', text: 'Boom' }] }

type Answer = { status: number; headers: Record<string, string>; body: string; next: boolean }

let root: string
let handle: Handler

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'canvas-api-'))
  handle = createRequestsHandler({ root, settings: defaultSettings, screenIds: () => [id] })
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

const requestPath = () => join(root, workFolder, 'requests', `${id}.json`)
const issuesPath = () => join(root, workFolder, 'issues', `${id}.json`)

// One call with plain objects in place of the request and the answer of the
// server.
async function call(
  method: string,
  url: string,
  options: { body?: string | Buffer; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const body = options.body === undefined ? [] : [Buffer.from(options.body)]
  const req = Object.assign(Readable.from(body), {
    method,
    url,
    headers: { host: 'localhost:5173', ...options.headers },
  })
  const answer: Answer = { status: 0, headers: {}, body: '', next: false }
  const res = {
    headersSent: false,
    writeHead(status: number, headers: Record<string, string>) {
      answer.status = status
      answer.headers = headers
      this.headersSent = true
    },
    end(text: string) {
      answer.body = text
    },
  }
  await handle(req as unknown as IncomingMessage, res as unknown as ServerResponse, () => {
    answer.next = true
  })
  return answer
}

const json = { 'content-type': 'application/json' }
const address = `/__canvas/requests/${encodeURIComponent(id)}`
const put = (body: string, headers: Record<string, string> = {}) =>
  call('PUT', address, { body, headers: { ...json, ...headers } })
const ifMatch = (text: string) => ({ 'if-match': quotedHash(hashOf(text)) })

describe('createRequestsHandler', () => {
  test('an address outside the API goes to the next middleware; an address below the prefix that is not of the API too', async () => {
    expect((await call('GET', '/index.html')).next).toBe(true)
    // The editor page and its modules: the next middleware serves them.
    expect((await call('GET', '/__canvas/src/editor/main.tsx')).next).toBe(true)
    expect((await call('GET', `/__canvas/issues/${id}`)).next).toBe(true)
  })

  test('a different origin is 403, an unknown screen 404', async () => {
    expect((await call('GET', address, { headers: { origin: 'https://other.example' } })).status).toBe(403)
    expect((await call('GET', '/__canvas/requests/missing')).status).toBe(404)
  })

  test('GET with no file gives the empty request with its ETag', async () => {
    const answer = await call('GET', address)
    expect(answer.status).toBe(200)
    expect(answer.body).toBe(emptyRequest(id, defaultSettings))
    expect(answer.headers.ETag).toBe(quotedHash(hashOf(emptyRequest(id, defaultSettings))))
  })

  test('the checks of a PUT: 415, 413, 400, 428, 409', async () => {
    const text = formatRequest(request)
    expect((await call('PUT', address, { body: text, headers: { 'content-type': 'text/plain' } })).status).toBe(415)
    expect((await put(text, { 'content-length': String(bodyLimit + 1) })).status).toBe(413)
    expect((await call('PUT', address, { body: Buffer.alloc(bodyLimit + 1, 32), headers: json })).status).toBe(413)
    expect((await put('{ edits')).status).toBe(400)
    expect((await put(JSON.stringify({ ...request, screen: 'settings' }))).status).toBe(400)
    expect((await put(text)).status).toBe(428)
    // A base that is not the text on the disk: the answer has the current
    // content and its hash, and nothing is written.
    const stale = await put(text, ifMatch('old text'))
    expect(stale.status).toBe(409)
    expect(stale.body).toBe(emptyRequest(id, defaultSettings))
    expect(stale.headers.ETag).toBe(quotedHash(hashOf(emptyRequest(id, defaultSettings))))
    expect(existsSync(requestPath())).toBe(false)
  })

  test('a PUT on its base writes the file, and GET reads it', async () => {
    const text = formatRequest(request)
    const saved = await put(JSON.stringify(request), ifMatch(emptyRequest(id, defaultSettings)))
    expect(saved.status).toBe(200)
    expect(saved.body).toBe(text)
    expect(saved.headers.ETag).toBe(quotedHash(hashOf(text)))
    expect(readFileSync(requestPath(), 'utf8')).toBe(text)
    expect((await call('GET', address)).body).toBe(text)
    // The old base no longer matches.
    expect((await put(text, ifMatch(emptyRequest(id, defaultSettings)))).status).toBe(409)
  })

  test('a PUT with no edits deletes the file and gives the empty request', async () => {
    const text = formatRequest(request)
    await put(text, ifMatch(emptyRequest(id, defaultSettings)))
    const answer = await put(JSON.stringify({ ...request, edits: [] }), ifMatch(text))
    expect(answer.status).toBe(200)
    expect(answer.body).toBe(emptyRequest(id, defaultSettings))
    expect(answer.headers.ETag).toBe(quotedHash(hashOf(emptyRequest(id, defaultSettings))))
    expect(existsSync(requestPath())).toBe(false)
    // The empty folder of the flow goes too; the folder of the requests stays.
    expect(existsSync(dirname(requestPath()))).toBe(false)
    expect(existsSync(join(root, workFolder, 'requests'))).toBe(true)
  })

  test('an issues file needs no If-Match', async () => {
    const answer = await call('PUT', `/__canvas/issues/${encodeURIComponent(id)}`, {
      body: JSON.stringify(issues),
      headers: json,
    })
    expect(answer.status).toBe(200)
    expect(JSON.parse(readFileSync(issuesPath(), 'utf8'))).toEqual(issues)
  })

  test('the counts of the open changes of each screen of the list, same origin only', async () => {
    const counts = async (headers: Record<string, string> = {}) => {
      const answer = await call('GET', '/__canvas/requests', { headers })
      return [answer.status, answer.status === 200 ? JSON.parse(answer.body) : answer.body]
    }
    expect(await counts()).toEqual([200, { changes: 0, replied: 0 }])
    const replied = { ...request.edits[0], id: 'e2', reply: { status: 'conflict' as const, text: 'The library has no such size.' } }
    await put(JSON.stringify({ ...request, edits: [...request.edits, replied] }), ifMatch(emptyRequest(id, defaultSettings)))
    // A file of a screen that is not in the list does not count.
    mkdirSync(join(root, workFolder, 'requests'), { recursive: true })
    writeFileSync(join(root, workFolder, 'requests', 'gone.json'), formatRequest({ ...request, screen: 'gone' }))
    expect(await counts()).toEqual([200, { changes: 2, replied: 1 }])
    expect(await counts({ origin: 'http://localhost:5173' })).toEqual([200, { changes: 2, replied: 1 }])
    const other = await counts({ origin: 'https://other.example' })
    expect(other[0]).toBe(403)
  })

  test('takes the comments of the page of the prototype: a quote, the controls, and a target of a component of the app', async () => {
    const own = { ...request.edits[0].target!, file: 'src/components/Avatar.tsx', line: 3, tag: 'img', origin: 'local' as const, element: 'img', label: '' }
    // As `pageComments` of the layer writes them: one for each place, with the
    // own width of the screen, the controls and the quote.
    const comment = (edit: string, target: NonNullable<RequestFile['edits'][number]['target']>) => ({
      id: edit,
      target,
      width: 1440,
      controls: { invites: 'wrong email' },
      change: { kind: 'comment' as const, text: 'Shorter', quote: 'Get started' },
    })
    const edits = [comment('p1', request.edits[0].target!), comment('p2', own)]
    const file = { ...request, edits }
    const answer = await put(formatRequest(file), ifMatch(emptyRequest(id, defaultSettings)))
    expect(answer.status).toBe(200)
    expect(JSON.parse(readFileSync(requestPath(), 'utf8'))).toEqual(file)
    // A target out of the app is refused, as for an edit of the canvas.
    const outside = { ...file, edits: [{ ...edits[0], target: { ...own, file: '../elsewhere/Avatar.tsx' } }] }
    expect((await put(formatRequest(outside), ifMatch(formatRequest(file)))).status).toBe(400)
  })

  test('a PUT reads the list of the screens once, after the body', async () => {
    let looks = 0
    handle = createRequestsHandler({ root, settings: defaultSettings, screenIds: () => (looks++, [id]) })
    const answer = await call('PUT', `/__canvas/issues/${encodeURIComponent(id)}`, { body: JSON.stringify(issues), headers: json })
    expect(answer.status).toBe(200)
    expect(looks).toBe(1)
  })

  test('a screen that is gone when the body is in is 404, and no file is written', async () => {
    // A delete ran while the body came in: the list after the body has no screen.
    handle = createRequestsHandler({ root, settings: defaultSettings, screenIds: () => [] })
    const answer = await call('PUT', `/__canvas/issues/${encodeURIComponent(id)}`, { body: JSON.stringify(issues), headers: json })
    expect(answer.status).toBe(404)
    expect(existsSync(issuesPath())).toBe(false)
  })
})

describe('the screen actions', () => {
  const screen = (meta: string, body = '<Stack />') => `import { Button, Stack } from '@lib/core'

export const meta = ${meta}

export default function Screen() {
  return ${body}
}
`
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  const read = (path: string) => readFileSync(join(root, path), 'utf8')
  const time = new Date('2026-11-23T10:15:00Z')

  beforeEach(() => {
    handle = createRequestsHandler({
      root,
      settings: defaultSettings,
      screenIds: () => screenIds(root, defaultSettings),
      now: () => time,
    })
    write('src/screens/onboarding/welcome.tsx', screen(`{ title: 'Welcome', width: 1440 }`, '<Button href="#/onboarding/workspace">Next</Button>'))
    write('src/screens/onboarding/workspace.tsx', screen(`{ title: 'Workspace', width: 1440 }`))
    write(
      'src/screens/onboarding/workspace-dense.tsx',
      screen(`{ title: 'Workspace, dense', width: 1440, optionOf: 'onboarding/workspace' }`),
    )
    write('src/screens/onboarding/flow.json', `${JSON.stringify({ order: ['workspace', 'welcome'] }, null, 2)}\n`)
    write(
      '.canvas/requests/onboarding/workspace.json',
      formatRequest({
        ...request,
        screen: 'onboarding/workspace',
        file: 'src/screens/onboarding/workspace.tsx',
        edits: request.edits.map((edit) => ({ ...edit, target: { ...edit.target!, file: 'src/screens/onboarding/workspace.tsx' } })),
      }),
    )
  })

  const post = (body: unknown, headers: Record<string, string> = {}) =>
    call('POST', '/__canvas/screens', { body: JSON.stringify(body), headers: { ...json, ...headers } })
  const answerOf = (answer: Answer) => JSON.parse(answer.body) as ActionAnswer

  test('a move in the row writes flow.json', async () => {
    const answer = await post({ action: 'reorder', screen: 'onboarding/welcome', to: 0 })
    expect(answer.status).toBe(200)
    expect(answerOf(answer)).toEqual({
      applied: true,
      plan: {
        action: 'reorder',
        screen: 'onboarding/welcome',
        screens: [],
        linkedBy: [],
        moves: [],
        writes: ['src/screens/onboarding/flow.json'],
        removes: [],
      },
    })
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['welcome', 'workspace'] })
  })

  test('an action takes the widths of the settings: a screen of a width that they do not have is a file with an error', async () => {
    write('src/screens/onboarding/wide.tsx', screen(`{ title: 'Wide', width: 1280 }`))
    const refused = await post({ action: 'title', screen: 'onboarding/wide', title: 'Wider' })
    expect(refused.status).toBe(409)
    handle = createRequestsHandler({
      root,
      settings: { ...defaultSettings, widths: [1440, 1280] },
      screenIds: () => screenIds(root, defaultSettings),
    })
    const answer = await post({ action: 'title', screen: 'onboarding/wide', title: 'Wider' })
    expect(answer.status).toBe(200)
    expect(read('src/screens/onboarding/wide.tsx')).toContain(`title: 'Wider'`)
  })

  test('a new title replaces the literal', async () => {
    const answer = await post({ action: 'title', screen: 'onboarding/welcome', title: "Hello, it's me" })
    expect(answer.status).toBe(200)
    expect(read('src/screens/onboarding/welcome.tsx')).toContain(`title: 'Hello, it\\'s me'`)
  })

  test('a rename moves the screen, its option and its request file, and changes the links', async () => {
    const answer = await post({ action: 'rename', screen: 'onboarding/workspace', flow: 'onboarding', name: 'team' })
    expect(answer.status).toBe(200)
    const result = answerOf(answer)
    expect(result.applied && result.plan.screens).toEqual([
      { from: 'onboarding/workspace', to: 'onboarding/team' },
      { from: 'onboarding/workspace-dense', to: 'onboarding/team-dense' },
    ])
    expect(existsSync(join(root, 'src/screens/onboarding/workspace.tsx'))).toBe(false)
    expect(read('src/screens/onboarding/team-dense.tsx')).toContain(`optionOf: 'onboarding/team'`)
    expect(read('src/screens/onboarding/welcome.tsx')).toContain('href="#/onboarding/team"')
    expect(JSON.parse(read('.canvas/requests/onboarding/team.json'))).toMatchObject({
      screen: 'onboarding/team',
      file: 'src/screens/onboarding/team.tsx',
    })
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['team', 'welcome'] })
  })

  test('a rename to an id that exists is 409 with the refusal, and changes nothing', async () => {
    const answer = await post({ action: 'rename', screen: 'onboarding/workspace', flow: 'onboarding', name: 'welcome' })
    expect(answer.status).toBe(409)
    expect(answerOf(answer)).toEqual({ applied: false, refusals: ["a screen with the id 'onboarding/welcome' exists"] })
    expect(existsSync(join(root, 'src/screens/onboarding/workspace.tsx'))).toBe(true)
  })

  test('a delete moves the screens into the trash and names the screens that link to it; the trash lists it; a restore puts it back', async () => {
    const answer = await post({ action: 'delete', screen: 'onboarding/workspace' })
    expect(answer.status).toBe(200)
    const result = answerOf(answer)
    expect(result.applied && result.plan.linkedBy).toEqual(['onboarding/welcome'])
    expect(result.applied && result.plan.screens).toEqual([
      { from: 'onboarding/workspace', to: null },
      { from: 'onboarding/workspace-dense', to: null },
    ])
    expect(existsSync(join(root, 'src/screens/onboarding/workspace.tsx'))).toBe(false)
    expect(existsSync(join(root, '.canvas/requests/onboarding/workspace.json'))).toBe(false)

    const trash = await call('GET', '/__canvas/trash')
    expect(trash.status).toBe(200)
    const { items } = JSON.parse(trash.body) as TrashAnswer
    expect(items).toEqual([
      {
        folder: '20261123-101500-onboarding-workspace',
        screen: 'onboarding/workspace',
        files: [
          'src/screens/onboarding/workspace.tsx',
          '.canvas/requests/onboarding/workspace.json',
          'src/screens/onboarding/workspace-dense.tsx',
        ],
        time: time.toISOString(),
      },
    ])

    const restored = await post({ action: 'restore', folder: items[0].folder })
    expect(restored.status).toBe(200)
    expect(answerOf(restored)).toMatchObject({
      applied: true,
      plan: { screens: [{ from: null, to: 'onboarding/workspace' }, { from: null, to: 'onboarding/workspace-dense' }] },
    })
    expect(existsSync(join(root, 'src/screens/onboarding/workspace.tsx'))).toBe(true)
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['workspace', 'welcome'] })
    expect(readdirSync(join(root, '.canvas/trash'))).toEqual([])
    expect(JSON.parse((await call('GET', '/__canvas/trash')).body)).toEqual({ items: [] })
  })

  test('a pin writes the frame into flow.json, and an unpin takes it out', async () => {
    const pin = { state: { invites: 'empty' }, width: 390 }
    const pinned = await post({ action: 'pin', screen: 'onboarding/workspace', ...pin })
    expect(pinned.status).toBe(200)
    expect(answerOf(pinned)).toMatchObject({ applied: true, plan: { action: 'pin', writes: ['src/screens/onboarding/flow.json'] } })
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['workspace', 'welcome'], pinned: { workspace: [pin] } })
    expect((await post({ action: 'unpin', screen: 'onboarding/workspace', ...pin })).status).toBe(200)
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['workspace', 'welcome'] })
    expect((await post({ action: 'pin', screen: 'onboarding/workspace', state: { a: 1 }, width: 390 })).status).toBe(400)
  })

  test('a restore of a folder that the trash does not have is 409', async () => {
    const answer = await post({ action: 'restore', folder: 'missing' })
    expect(answer.status).toBe(409)
    expect(answerOf(answer)).toEqual({ applied: false, refusals: ["the trash has no folder 'missing'"] })
  })

  test('a different origin is 403 for an action and for the trash, and changes nothing', async () => {
    const other = { origin: 'https://other.example' }
    expect((await post({ action: 'delete', screen: 'onboarding/workspace' }, other)).status).toBe(403)
    expect((await call('GET', '/__canvas/trash', { headers: other })).status).toBe(403)
    expect(existsSync(join(root, 'src/screens/onboarding/workspace.tsx'))).toBe(true)
  })

  test('an unknown screen is 404, also for a screen in the trash', async () => {
    expect((await post({ action: 'delete', screen: 'onboarding/missing' })).status).toBe(404)
    await post({ action: 'delete', screen: 'onboarding/workspace' })
    expect((await post({ action: 'title', screen: 'onboarding/workspace', title: 'Back' })).status).toBe(404)
  })

  test('a body that is not an action is 400; a different content type is 415; a different method goes to the next middleware', async () => {
    expect((await post({ action: 'move', screen: 'onboarding/welcome' })).status).toBe(400)
    expect((await post({ action: 'reorder', screen: 'onboarding/welcome', to: -1 })).status).toBe(400)
    expect((await post({ action: 'title', screen: 'onboarding/welcome' })).status).toBe(400)
    expect((await call('POST', '/__canvas/screens', { body: '{}' })).status).toBe(415)
    expect((await call('GET', '/__canvas/screens')).next).toBe(true)
    expect((await call('POST', '/__canvas/trash', { body: '{}', headers: json })).next).toBe(true)
  })

  test('a body over the limit is 413, and changes nothing', async () => {
    const big = { ...json, 'content-length': String(bodyLimit + 1) }
    expect((await post({ action: 'reorder', screen: 'onboarding/welcome', to: 0 }, big)).status).toBe(413)
    expect((await call('POST', '/__canvas/screens', { body: Buffer.alloc(bodyLimit + 1, 32), headers: json })).status).toBe(413)
    expect(JSON.parse(read('src/screens/onboarding/flow.json'))).toEqual({ order: ['workspace', 'welcome'] })
  })

  test('a step of the action that fails is 500, and the files are as before', async () => {
    // A folder where the action writes flow.json: the write fails.
    rmSync(join(root, 'src/screens/onboarding/flow.json'))
    mkdirSync(join(root, 'src/screens/onboarding/flow.json'))
    const answer = await post({ action: 'reorder', screen: 'onboarding/welcome', to: 0 })
    expect(answer.status).toBe(500)
    expect(answer.body).toContain('the action failed')
    expect(statSync(join(root, 'src/screens/onboarding/flow.json')).isDirectory()).toBe(true)
    expect(readdirSync(join(root, '.canvas/tmp'))).toEqual([])
  })
})
