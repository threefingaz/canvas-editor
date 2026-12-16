import { describe, expect, test, vi } from 'vitest'
import { addressOf, type Fetch } from '../../editor/requests/client.ts'
import { quotedHash, requestChangedEvent } from '../../requests/api.ts'
import { formatRequest, parseRequest, type Edit, type RequestFile, type Target } from '../../requests/format.ts'
import { pageComment } from './comment-model.ts'
import { addComments, changeComment, changeRequest, conflictText, discardComment, watchRequests, type HotEvents } from './requests-client.ts'

const target: Target = {
  file: 'src/screens/a/one.tsx',
  line: 4,
  column: 7,
  tag: 'Button',
  origin: 'library',
  element: 'button',
  copies: 1,
  label: 'Send',
}

const empty: RequestFile = { version: 1, screen: 'a/one', file: 'src/screens/a/one.tsx', edits: [] }
const comment = (id: string, text = 'Make it secondary', fields: Partial<Edit> = {}): Edit => ({
  ...pageComment({ target, width: 1440, state: {}, text, id }),
  ...fields,
})
const remove: Edit = { id: 'r1', target, width: 1440, change: { kind: 'remove' } }

// A dev server with one request file, as the file API answers. `others`: the
// files that a different writer puts on the disk before each `PUT`, one for
// each write.
function server(start: RequestFile, others: RequestFile[] = [], status: number | null = null) {
  let text = formatRequest(start)
  let version = 1
  const puts: { ifMatch: string | null; body: string }[] = []
  const answer = (code: number) =>
    new Response(text, { status: code, headers: { 'Content-Type': 'application/json', ETag: quotedHash(`v${version}`) } })
  const fetch: Fetch = async (address, init) => {
    expect(address).toBe(addressOf('requests', 'a/one'))
    if (init?.method !== 'PUT') return answer(200)
    const ifMatch = new Headers(init.headers).get('If-Match')
    puts.push({ ifMatch, body: String(init.body) })
    if (status !== null) return new Response('a target is not a file of the app', { status })
    const other = others.shift()
    if (other) {
      text = formatRequest(other)
      version += 1
    }
    if (ifMatch !== quotedHash(`v${version}`)) return answer(409)
    text = String(init.body)
    version += 1
    return answer(200)
  }
  return { fetch, puts, file: () => parseRequest(JSON.parse(text)) }
}

describe('changeRequest', () => {
  test('adds a comment with the hash of its base', async () => {
    const disk = server(empty)
    const result = await changeRequest(disk.fetch, 'a/one', addComments([comment('c1')]))
    expect(result).toEqual({ status: 'saved', file: { ...empty, edits: [comment('c1')] } })
    expect(disk.puts.map((put) => put.ifMatch)).toEqual([quotedHash('v1')])
    expect(disk.file().edits).toEqual([comment('c1')])
  })

  test('at a conflict it adds the comment to the file of the answer, also twice', async () => {
    const theirs = { ...empty, edits: [remove] }
    const more = { ...empty, edits: [remove, comment('c0', 'Theirs')] }
    const disk = server(empty, [theirs, more])
    const result = await changeRequest(disk.fetch, 'a/one', addComments([comment('c1')]))
    expect(result.status).toBe('saved')
    expect(disk.file().edits).toEqual([remove, comment('c0', 'Theirs'), comment('c1')])
    expect(disk.puts).toHaveLength(3)
  })

  test('a third conflict ends with an error, and the file is theirs', async () => {
    const files = [1, 2, 3].map((n) => ({ ...empty, edits: [comment(`t${n}`)] }))
    const disk = server(empty, files)
    expect(await changeRequest(disk.fetch, 'a/one', addComments([comment('c1')]))).toEqual({ status: 'error', error: conflictText })
    expect(disk.file().edits).toEqual([comment('t3')])
  })

  test('a refused write is an error with the text of the server', async () => {
    const disk = server(empty, [], 400)
    expect(await changeRequest(disk.fetch, 'a/one', addComments([comment('c1')]))).toEqual({
      status: 'error',
      error: '400 a target is not a file of the app',
    })
  })

  test('a change that changes nothing writes nothing', async () => {
    const disk = server({ ...empty, edits: [comment('c1')] })
    expect((await changeRequest(disk.fetch, 'a/one', addComments([comment('c1')]))).status).toBe('saved')
    expect((await changeRequest(disk.fetch, 'a/one', discardComment('gone'))).status).toBe('saved')
    expect((await changeRequest(disk.fetch, 'a/one', changeComment('c1', 'Make it secondary'))).status).toBe('saved')
    expect(disk.puts).toEqual([])
  })

  test('a change that the file of a conflict refuses is an error: the agent applied the comment during the write', async () => {
    const disk = server({ ...empty, edits: [comment('c1')] }, [empty])
    expect(await changeRequest(disk.fetch, 'a/one', changeComment('c1', 'New'))).toEqual({
      status: 'error',
      error: 'the comment is gone: the agent applied it, or it was discarded',
    })
    expect(disk.puts).toHaveLength(1)
    expect(disk.file()).toEqual(empty)
  })

  test('a conflict whose answer has no hash or no valid file is an error', async () => {
    const answer = (body: string, etag: string | null) => {
      const fetch: Fetch = async (_, init) => {
        if (init?.method !== 'PUT') return new Response(formatRequest(empty), { headers: { ETag: quotedHash('v1') } })
        return new Response(body, { status: 409, headers: etag === null ? {} : { ETag: etag } })
      }
      return changeRequest(fetch, 'a/one', addComments([comment('c1')]))
    }
    expect(await answer(formatRequest(empty), null)).toEqual({ status: 'error', error: 'the answer has no ETag' })
    const invalid = await answer('{ "version": 9 }', quotedHash('v2'))
    expect(invalid.status).toBe('error')
  })

  test('a load that fails is the error of the change, with no write', async () => {
    const puts: string[] = []
    const fetch: Fetch = async (_, init) => {
      if (init?.method === 'PUT') puts.push(String(init.body))
      return new Response('no screen "a/one"', { status: 404 })
    }
    expect(await changeRequest(fetch, 'a/one', addComments([comment('c1')]))).toEqual({ status: 'error', error: '404 no screen "a/one"' })
    expect(puts).toEqual([])
  })
})

describe('the changes of a comment', () => {
  const file = { ...empty, edits: [remove, comment('c1', 'Old', { reply: { status: 'unclear', text: 'Which one?' } })] }

  test('a new text keeps the quote and the target, and the reply goes', () => {
    const quoted = { ...file, edits: [{ ...comment('c1', 'Old'), change: { kind: 'comment' as const, text: 'Old', quote: 'Send' } }] }
    expect(changeComment('c1', 'New')(quoted)).toEqual({ ...quoted, edits: [{ ...quoted.edits[0], change: { kind: 'comment', text: 'New', quote: 'Send' } }] })
    const changed = changeComment('c1', 'New')(file) as RequestFile
    expect(changed.edits[1]).toEqual(comment('c1', 'New'))
    expect(changed.edits[0]).toBe(remove)
  })

  test('a comment that is gone, and an item that is not a comment, are refused', () => {
    expect(changeComment('gone', 'New')(file)).toHaveProperty('refused')
    expect(changeComment('r1', 'New')(file)).toHaveProperty('refused')
    expect(discardComment('r1')(file)).toHaveProperty('refused')
  })

  test('a discard takes the comment out and nothing else', () => {
    expect(discardComment('c1')(file)).toEqual({ ...file, edits: [remove] })
  })

  test('a comment with the id of one there is not added again', () => {
    const once = addComments([comment('c1'), comment('c2')])
    const twice = once(once(empty) as RequestFile) as RequestFile
    expect(twice.edits.map((edit) => edit.id)).toEqual(['c1', 'c2'])
  })

  test('a screen with an open keep takes no comment on an element, as on the canvas; a comment on the screen goes in', () => {
    const keep: Edit = { id: 'k1', target: null, width: 1440, change: { kind: 'keep', option: 'a/one-option-1' } }
    const kept = { ...empty, edits: [keep] }
    expect(addComments([comment('c1')])(kept)).toEqual({ refused: 'The screen has an open request to keep an option. Apply or discard it first.' })
    const onScreen: Edit = { ...comment('c2'), target: null }
    expect(addComments([onScreen])(kept)).toEqual({ ...kept, edits: [keep, onScreen] })
  })
})

describe('watchRequests', () => {
  const hot = () => {
    const handlers = new Map<string, (data: unknown) => void>()
    const events: HotEvents = {
      on: (event, handler) => handlers.set(event, handler),
      off: (event, handler) => {
        if (handlers.get(event) === handler) handlers.delete(event)
      },
    }
    return { events, handlers }
  }

  test('gives the id of each changed request file, and nothing for an event with no id', () => {
    const { events, handlers } = hot()
    const listener = vi.fn()
    const stop = watchRequests(listener, events)
    const handler = handlers.get(requestChangedEvent)!
    handler({ id: 'a/one' })
    handler({ id: 3 })
    handler(null)
    expect(listener.mock.calls).toEqual([['a/one']])
    stop()
    expect(handlers.size).toBe(0)
  })

  test('with no client of the dev server it watches nothing', () => {
    expect(() => watchRequests(() => {}, undefined)()).not.toThrow()
  })
})
