import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { FrameWindow } from '../frame-window.ts'
import { editAttribute, previewAttribute, type ChangeRecord } from '../preview/css.ts'
import { candidatesStale, loadsStyles, watchHeight } from './watch-height.ts'

// The height that the measure of the layout gives (`measureHeight`), with the
// least height that it got, and the parts that it found (it asks for them at
// each measure): the test reads no layout.
const measured = vi.hoisted(() => ({ height: 700 as number | null, least: [] as number[], parts: [] as unknown[][] }))
vi.mock('./layout.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./layout.ts')>()),
  measureHeight: (_: unknown, scrollers: () => unknown[], least: number) => {
    measured.least.push(least)
    measured.parts.push(scrollers())
    return measured.height
  },
}))

beforeEach(() => {
  measured.height = 700
  measured.least = []
  measured.parts = []
})

// A queue that runs its measures only when the test says so.
function fakeQueue() {
  const waiting = new Set<() => void>()
  const queue = (measure: () => void) => {
    const entry = () => measure()
    waiting.add(entry)
    return () => {
      waiting.delete(entry)
    }
  }
  const run = () => {
    const list = [...waiting]
    waiting.clear()
    for (const measure of list) measure()
  }
  return { queue, run, waiting }
}

type Part = { name: string; overflowY: string; clientHeight: number; scrollHeight: number }

// A frame of the least height 600 with the elements `elements`. `change` is a
// change of its document with these records; `scans` counts the walks of its
// elements.
function watched(elements: Part[] = []) {
  const observers = new Set<(records: ChangeRecord[]) => void>()
  class Observer {
    notify: (records: ChangeRecord[]) => void
    constructor(notify: (records: ChangeRecord[]) => void) {
      this.notify = notify
    }
    observe() {
      observers.add(this.notify)
    }
    disconnect() {
      observers.delete(this.notify)
    }
  }
  const root = { overflowY: 'hidden' }
  const view = {
    ResizeObserver: Observer,
    MutationObserver: Observer,
    getComputedStyle: (element: { overflowY: string }) => element,
  } as unknown as FrameWindow
  const counts = { scans: 0 }
  const loads = new Map<string, (event: { target: unknown }) => void>()
  const document = {
    defaultView: view,
    documentElement: root,
    querySelectorAll: () => {
      counts.scans += 1
      return elements
    },
    addEventListener: (type: string, listener: (event: { target: unknown }) => void) => loads.set(type, listener),
    removeEventListener: (type: string) => loads.delete(type),
  }
  const iframe = { contentDocument: document as object | null, style: { height: '' } }
  const heights: number[] = []
  const queue = fakeQueue()
  const watch = watchHeight(
    iframe as unknown as HTMLIFrameElement,
    document as unknown as Document,
    view,
    600,
    (height) => heights.push(height),
    queue.queue,
  )
  const change = (records: ChangeRecord[] = [{ type: 'characterData', target: {} }]) =>
    observers.forEach((notify) => notify(records))
  // A `load` event of the document in the capture phase, of `target`.
  const load = (target: unknown) => loads.get('load')?.({ target })
  return { iframe, heights, watch, change, queue, counts, load }
}

describe('watchHeight', () => {
  test('a height is reported only when it is a new one, with one waiting measure at most', () => {
    const { heights, watch, change, queue } = watched()
    expect(heights).toEqual([])
    watch.measure()
    change()
    queue.run()
    expect(heights).toEqual([700])
    measured.height = 800
    change()
    change()
    change()
    expect(queue.waiting.size).toBe(1)
    queue.run()
    expect(heights).toEqual([700, 800])
    measured.height = null
    change()
    queue.run()
    expect(heights).toEqual([700, 800])
    expect(measured.least.every((least) => least === 600)).toBe(true)
  })

  test('no measure after the stop, which cancels a waiting one, or for a document that is no longer the one of the iframe', () => {
    const { iframe, heights, watch, change, queue } = watched()
    change()
    expect(queue.waiting.size).toBe(1)
    watch.stop()
    expect(queue.waiting.size).toBe(0)
    change()
    expect(queue.waiting.size).toBe(0)
    iframe.contentDocument = null
    watch.measure()
    expect(heights).toEqual([])
  })

  test('a candidate that fits and then grows through a new text is found with no new walk', () => {
    const pane: Part = { name: 'pane', overflowY: 'auto', clientHeight: 400, scrollHeight: 400 }
    const sheet: Part = { name: 'sheet', overflowY: 'hidden', clientHeight: 100, scrollHeight: 900 }
    const { watch, change, queue, counts } = watched([pane, sheet])
    watch.measure()
    expect(measured.parts.at(-1)).toEqual([])
    expect(counts.scans).toBe(1)
    pane.scrollHeight = 1200
    change([{ type: 'characterData', target: {} }])
    queue.run()
    expect(measured.parts.at(-1)).toEqual([pane])
    expect(counts.scans).toBe(1)
  })

  test('a new node or a new attribute walks the elements again', () => {
    const elements: Part[] = [{ name: 'pane', overflowY: 'visible', clientHeight: 400, scrollHeight: 900 }]
    const { watch, change, queue, counts } = watched(elements)
    watch.measure()
    expect(measured.parts.at(-1)).toEqual([])
    elements[0].overflowY = 'auto'
    change([{ type: 'attributes', target: {}, attributeName: 'data-state' }])
    queue.run()
    expect(counts.scans).toBe(2)
    expect(measured.parts.at(-1)).toEqual([elements[0]])
    elements.push({ name: 'list', overflowY: 'scroll', clientHeight: 100, scrollHeight: 300 })
    change([{ type: 'childList', target: {} }])
    queue.run()
    expect(counts.scans).toBe(3)
    expect(measured.parts.at(-1)).toHaveLength(2)
  })

  test('a stylesheet that loads walks the elements again, an image does not', () => {
    const elements: Part[] = [{ name: 'shell', overflowY: 'visible', clientHeight: 400, scrollHeight: 900 }]
    const { watch, queue, counts, load } = watched(elements)
    watch.measure()
    expect(measured.parts.at(-1)).toEqual([])
    load({ tagName: 'IMG' })
    queue.run()
    expect(counts.scans).toBe(1)
    // The rule of the overflow comes with the stylesheet, with no record.
    elements[0].overflowY = 'auto'
    load({ tagName: 'LINK' })
    queue.run()
    expect(counts.scans).toBe(2)
    expect(measured.parts.at(-1)).toEqual([elements[0]])
  })

  test('many changes give one measure through the queue', () => {
    const { watch, change, queue, counts } = watched([])
    watch.measure()
    for (let index = 0; index < 20; index += 1) change([{ type: 'childList', target: {} }])
    expect(queue.waiting.size).toBe(1)
    queue.run()
    expect(measured.parts).toHaveLength(2)
    expect(counts.scans).toBe(2)
  })
})

describe('loadsStyles', () => {
  test('a link or a style element brings styles', () => {
    expect(loadsStyles({ tagName: 'LINK' })).toBe(true)
    expect(loadsStyles({ tagName: 'STYLE' })).toBe(true)
    expect(loadsStyles({ tagName: 'IMG' })).toBe(false)
    expect(loadsStyles(null)).toBe(false)
  })
})

describe('candidatesStale', () => {
  const previewStyle = { getAttribute: (name: string) => (name === previewAttribute ? '' : null) }
  const plain = { getAttribute: () => null }

  test('a node that came or went makes the candidates stale', () => {
    expect(candidatesStale([{ type: 'childList', target: plain }])).toBe(true)
    expect(candidatesStale([{ type: 'childList', target: {} }])).toBe(true)
  })

  test('each attribute but the mark of the preview makes them stale', () => {
    for (const name of ['class', 'style', 'data-state', 'aria-expanded', 'hidden', 'open'])
      expect(candidatesStale([{ type: 'attributes', target: plain, attributeName: name }])).toBe(true)
    expect(candidatesStale([{ type: 'attributes', target: plain, attributeName: editAttribute }])).toBe(false)
  })

  test('a new text, also of the style element of the preview, keeps them', () => {
    expect(candidatesStale([{ type: 'characterData', target: plain }])).toBe(false)
    expect(candidatesStale([{ type: 'childList', target: previewStyle }])).toBe(false)
    expect(candidatesStale([])).toBe(false)
  })

  test('one record that makes them stale is enough', () => {
    expect(
      candidatesStale([
        { type: 'characterData', target: plain },
        { type: 'attributes', target: plain, attributeName: editAttribute },
        { type: 'childList', target: plain },
      ]),
    ).toBe(true)
  })
})
