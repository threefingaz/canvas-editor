import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Fetch } from '../../editor/requests/client.ts'
import { quotedHash, requestChangedEvent, requestsAddress } from '../../requests/api.ts'
import { formatRequest, type Edit, type RequestFile } from '../../requests/format.ts'
import { createControls } from '../controls.ts'
import type { PrototypeScreen } from '../route.ts'
import { appSentence } from '../../editor/requests/agent-sentence.ts'
import type { CommentOptions, CommentSession } from './index.ts'
import type { HotEvents } from './requests-client.ts'
import { startPanelSource, type LayerModule, type SourceOptions } from './panel-source.ts'

const one: PrototypeScreen = { id: 'a/one', flow: 'a', title: 'One' }
const two: PrototypeScreen = { id: 'a/two', flow: 'a', title: 'Two' }

const comment = (id: string, controls?: Record<string, string>): Edit => ({
  id,
  target: null,
  width: 1440,
  ...(controls === undefined ? {} : { controls }),
  change: { kind: 'comment', text: `Text ${id}` },
})
const fileOf = (screen: string, edits: Edit[]): RequestFile => ({ version: 1, screen, file: `src/screens/${screen}.tsx`, edits })

// The answers of the dev server: the request file of each screen and the
// counts; each call is recorded.
function server(files: Record<string, RequestFile>, counts = { changes: 2, replied: 0 }) {
  const asked: string[] = []
  const fetch: Fetch = async (address) => {
    asked.push(address)
    if (address === requestsAddress) return new Response(JSON.stringify(counts))
    const id = decodeURIComponent(address.slice(address.lastIndexOf('/') + 1))
    return new Response(formatRequest(files[id] ?? fileOf(id, [])), { headers: { ETag: quotedHash('v1') } })
  }
  return { fetch, asked }
}

// A layer that records its sessions.
function fakeLayer() {
  const started: CommentOptions[] = []
  const sessions: (CommentSession & { stopped: boolean; revealed: string[]; escapes: boolean })[] = []
  const module: LayerModule = {
    startComment: (options) => {
      started.push(options)
      const session = {
        screen: options.screen.id,
        stopped: false,
        revealed: [] as string[],
        escapes: false,
        setFile: () => {},
        reveal: (id: string) => session.revealed.push(id),
        escape: () => session.escapes,
        stop: () => {
          session.stopped = true
        },
      }
      sessions.push(session)
      return session
    },
  }
  return { module, started, sessions }
}

function hot() {
  const handlers = new Map<string, (data: unknown) => void>()
  const events: HotEvents = { on: (event, handler) => handlers.set(event, handler), off: (event) => handlers.delete(event) }
  return { events, send: (id: string) => handlers.get(requestChangedEvent)?.({ id }) }
}

function setUp(fields: Partial<SourceOptions> & { files?: Record<string, RequestFile> } = {}) {
  let screen: PrototypeScreen | null = one
  const { fetch, asked } = server(fields.files ?? { 'a/one': fileOf('a/one', [comment('c1'), comment('c2', { size: 'large' })]) })
  const layer = fakeLayer()
  const dev = hot()
  const changed = vi.fn()
  const controls = createControls({})
  const source = startPanelSource({
    host: {} as Node,
    controls,
    screen: () => screen,
    changed,
    hovered: () => false,
    fetch,
    clipboard: () => undefined,
    hot: dev.events,
    loadLayer: async () => layer.module,
    ...fields,
  })
  return { source, layer, dev, changed, controls, asked, goTo: (next: PrototypeScreen | null) => (screen = next) }
}

// The answers of the calls that started.
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('startPanelSource', () => {
  test('reads the file of the screen and the counts; Copy shows once the counts are read', async () => {
    const { source, changed, asked } = setUp()
    expect(source.input()).toEqual({ comment: { mode: 'off', list: null } })
    await settle()
    const input = source.input()
    expect(input.comment?.list?.map((row) => row.id)).toEqual(['c1', 'c2'])
    expect(input.copy).toMatchObject({ count: 2, off: false })
    expect(asked).toEqual(['/__canvas/requests/a%2Fone', requestsAddress])
    expect(changed).toHaveBeenCalled()
  })

  test('a toggle loads the layer and starts a session on the screen with its file; Escape with nothing open ends it', async () => {
    const { source, layer } = setUp()
    await settle()
    source.toggle()
    expect(source.input().comment?.mode).toBe('loading')
    expect(source.active()).toBe(true)
    await settle()
    expect(source.input().comment?.mode).toBe('on')
    expect(layer.started.map((options) => [options.screen.id, options.file?.edits.length])).toEqual([['a/one', 2]])
    // The layer closes what it has open first.
    layer.sessions[0].escapes = true
    source.leave()
    expect(source.input().comment?.mode).toBe('on')
    layer.sessions[0].escapes = false
    source.leave()
    expect(source.input().comment?.mode).toBe('off')
    expect(layer.sessions[0].stopped).toBe(true)
    expect(source.active()).toBe(false)
  })

  test('a new screen starts a new session; a page that is no screen ends it', async () => {
    const { source, layer, goTo, asked } = setUp()
    source.toggle()
    await settle()
    goTo(two)
    source.addressChanged()
    await settle()
    expect(layer.sessions.map((session) => [session.screen, session.stopped])).toEqual([
      ['a/one', true],
      ['a/two', false],
    ])
    expect(asked).toContain('/__canvas/requests/a%2Ftwo')
    goTo(null)
    source.addressChanged()
    expect(source.input().comment?.mode).toBe('off')
    expect(layer.sessions[1].stopped).toBe(true)
  })

  test('a row sets the controls to the combination of its comment and opens it in the layer', async () => {
    const { source, layer, controls } = setUp()
    const stop = controls.declare('size', ['small', 'large'])
    source.toggle()
    await settle()
    const row = source.input().comment!.list!.find((entry) => entry.id === 'c2')!
    source.openRow(row)
    expect(controls.state()).toEqual({ size: 'large' })
    expect(layer.sessions[0].revealed).toEqual(['c2'])
    stop()
  })

  test('a load of the layer that failed ends the mode, and the next toggle loads again', async () => {
    const layer = fakeLayer()
    let fails = true
    const loadLayer = vi.fn(async () => {
      if (fails) throw new Error('the dev server restarts')
      return layer.module
    })
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { source } = setUp({ loadLayer })
    source.toggle()
    expect(source.input().comment?.mode).toBe('loading')
    await settle()
    expect(source.input().comment?.mode).toBe('off')
    expect(error).toHaveBeenCalledTimes(1)
    fails = false
    source.toggle()
    await settle()
    expect(source.input().comment?.mode).toBe('on')
    expect(loadLayer).toHaveBeenCalledTimes(2)
    expect(layer.started).toHaveLength(1)
    error.mockRestore()
  })

  test('a write of the layer gives its file at once: an older read changes nothing, and the counts are read again', async () => {
    const before = fileOf('a/one', [comment('c1')])
    let answer = before
    const asked: string[] = []
    const reads: ((file: RequestFile) => void)[] = []
    // A read of the file waits until the test lets it answer.
    const fetch: Fetch = async (address) => {
      asked.push(address)
      if (address === requestsAddress) return new Response(JSON.stringify({ changes: 1, replied: 0 }))
      const file = await new Promise<RequestFile>((resolve) => reads.push(resolve))
      return new Response(formatRequest(file), { headers: { ETag: quotedHash('v1') } })
    }
    const { source, layer, dev } = setUp({ fetch })
    reads.shift()!(answer)
    await settle()
    source.toggle()
    await settle()
    expect(source.input().comment?.mode).toBe('on')
    // A read asked before the write (an event of the dev server).
    dev.send('a/one')
    await settle()
    const counted = asked.filter((address) => address === requestsAddress).length
    answer = fileOf('a/one', [comment('c1'), comment('c2')])
    layer.started[0].written(answer)
    expect(source.input().comment?.list?.map((row) => row.id)).toEqual(['c1', 'c2'])
    await settle()
    expect(asked.filter((address) => address === requestsAddress)).toHaveLength(counted + 1)
    // Toggled off and on, the layer starts with the written file.
    source.toggle()
    source.toggle()
    await settle()
    expect(layer.started[1].file?.edits.map((edit) => edit.id)).toEqual(['c1', 'c2'])
    for (const read of reads.splice(0)) read(before)
    await settle()
    expect(source.input().comment?.list?.map((row) => row.id)).toEqual(['c1', 'c2'])
  })

  test('a write of a screen that the page left does not drop the read of the new screen', async () => {
    const reads: { id: string; answer: () => void }[] = []
    const files: Record<string, RequestFile> = { 'a/one': fileOf('a/one', [comment('c1')]), 'a/two': fileOf('a/two', [comment('t1')]) }
    // A read of a file waits until the test lets it answer.
    const fetch: Fetch = async (address) => {
      if (address === requestsAddress) return new Response(JSON.stringify({ changes: 1, replied: 0 }))
      const id = decodeURIComponent(address.slice(address.lastIndexOf('/') + 1))
      await new Promise<void>((resolve) => reads.push({ id, answer: resolve }))
      return new Response(formatRequest(files[id]), { headers: { ETag: quotedHash('v1') } })
    }
    const { source, layer, goTo } = setUp({ fetch })
    reads.shift()!.answer()
    await settle()
    source.toggle()
    await settle()
    // The page goes to the second screen while a write of the first one runs.
    goTo(two)
    source.addressChanged()
    await settle()
    layer.started[0].written(fileOf('a/one', [comment('c1'), comment('c2')]))
    expect(source.input().comment?.list).toBeNull()
    for (const read of reads.splice(0)) read.answer()
    await settle()
    expect(source.input().comment?.list?.map((row) => row.id)).toEqual(['t1'])
  })

  test('a changed request file of the screen is read again, and so are the counts', async () => {
    const { dev, asked } = setUp()
    await settle()
    dev.send('a/one')
    dev.send('b/other')
    await settle()
    expect(asked.filter((address) => address.endsWith('a%2Fone'))).toHaveLength(2)
    expect(asked.filter((address) => address === requestsAddress)).toHaveLength(3)
  })
})

describe('Copy for the agent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const ready = async (fields: Partial<SourceOptions>) => {
    const parts = setUp(fields)
    await vi.runAllTimersAsync()
    return parts
  }

  test('copies the sentence, says so for a short time, then shows its icon at rest again', async () => {
    const written: string[] = []
    const { source } = await ready({ clipboard: () => ({ writeText: async (text) => void written.push(text) }) })
    const rest = source.copyIcon()
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(written).toEqual([appSentence])
    expect(source.status()).toContain('copied')
    expect(source.copyIcon()).not.toBe(rest)
    await vi.advanceTimersByTimeAsync(2000)
    expect(source.status()).toBe('')
    expect(source.copyIcon()).toBe(rest)
  })

  test('a refused copy stays while the pointer is on the panel', async () => {
    let hovered = true
    const { source } = await ready({ hovered: () => hovered })
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.input().copy?.failed).toEqual({ text: 'Cannot copy to the clipboard. Give the agent:', sentence: appSentence })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(source.input().copy?.failed).not.toBeNull()
    hovered = false
    await vi.advanceTimersByTimeAsync(2000)
    expect(source.input().copy?.failed).toBeNull()
  })

  test('dismissCopy ends a refused copy at once, and its timer with it; at rest it changes nothing', async () => {
    const { source, changed } = await ready({ hovered: () => true })
    const rest = source.copyIcon()
    changed.mockClear()
    source.dismissCopy()
    expect(changed).not.toHaveBeenCalled()
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.input().copy?.failed).not.toBeNull()
    changed.mockClear()
    source.dismissCopy()
    expect(source.input().copy?.failed).toBeNull()
    expect(source.input().copy?.said).toBeNull()
    expect(source.status()).toBe('')
    expect(source.copyIcon()).toBe(rest)
    expect(changed).toHaveBeenCalledTimes(1)
    // The timer of the refused copy is gone: it changes nothing later.
    await vi.advanceTimersByTimeAsync(20_000)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  test('dismissCopy after a copy that went through: at rest at once, and its timer changes nothing later', async () => {
    const { source, changed } = await ready({ clipboard: () => ({ writeText: async () => {} }) })
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.input().copy?.said).toBe('Copied')
    changed.mockClear()
    source.dismissCopy()
    expect(source.input().copy?.said).toBeNull()
    expect(source.status()).toBe('')
    expect(changed).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(changed).toHaveBeenCalledTimes(1)
  })

  test('a new copy ends a refused one', async () => {
    let clipboard: { writeText: (text: string) => Promise<void> } | undefined
    const { source } = await ready({ hovered: () => true, clipboard: () => clipboard })
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.input().copy?.failed).not.toBeNull()
    clipboard = { writeText: async () => {} }
    source.copy()
    await vi.advanceTimersByTimeAsync(0)
    expect(source.input().copy).toMatchObject({ failed: null, said: 'Copied' })
  })
})
