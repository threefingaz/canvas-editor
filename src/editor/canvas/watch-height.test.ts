import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { FrameWindow } from '../frame-window.ts'
import { watchHeight } from './watch-height.ts'

// The animation frames of the editor window.
let frames: Map<number, () => void>
const nextFrame = () => {
  const waiting = [...frames.values()]
  frames.clear()
  for (const run of waiting) run()
}

beforeEach(() => {
  frames = new Map()
  let last = 0
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    frames.set(++last, run)
    return last
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
})

afterEach(() => vi.unstubAllGlobals())

// A frame that keeps its least height (`fixed`), thus the measure reads no
// layout. `change` is a change of its document.
function watched() {
  const observers = new Set<() => void>()
  class Observer {
    notify: () => void
    constructor(notify: () => void) {
      this.notify = notify
    }
    observe() {
      observers.add(this.notify)
    }
    disconnect() {
      observers.delete(this.notify)
    }
  }
  const view = { ResizeObserver: Observer, MutationObserver: Observer } as unknown as FrameWindow
  const document = { defaultView: view, documentElement: {}, addEventListener: () => {}, removeEventListener: () => {} }
  const iframe = { contentDocument: document as object | null, style: { height: '' } }
  const least = { leastHeight: 700, fixed: true }
  const heights: number[] = []
  const watch = watchHeight(
    iframe as unknown as HTMLIFrameElement,
    document as unknown as Document,
    view,
    () => least,
    (height) => heights.push(height),
  )
  return { iframe, least, heights, watch, change: () => observers.forEach((notify) => notify()) }
}

test('a height is reported only when it is a new one, and the least height is read at each measure', () => {
  const { iframe, least, heights, watch, change } = watched()
  expect(heights).toEqual([])
  watch.measure()
  change()
  nextFrame()
  expect(heights).toEqual([700])
  least.leastHeight = 800
  change()
  expect(frames.size).toBe(1)
  nextFrame()
  expect(heights).toEqual([700, 800])
  expect(iframe.style.height).toBe('800px')
})

test('no measure after the stop, or for a document that is no longer the one of the iframe', () => {
  const { iframe, heights, watch, change } = watched()
  change()
  watch.stop()
  expect(frames.size).toBe(0)
  change()
  expect(frames.size).toBe(0)
  iframe.contentDocument = null
  watch.measure()
  expect(heights).toEqual([])
})
