import { expect, test, vi } from 'vitest'
import { watchAddress, type AddressWindow } from './watch-address.ts'

// The listeners of a target by their event.
function target() {
  const listeners = new Map<string, () => void>()
  return {
    listeners,
    addEventListener: (type: string, listener: () => void, { signal }: { signal: AbortSignal }) => {
      listeners.set(type, listener)
      signal.addEventListener('abort', () => listeners.delete(type))
    },
  }
}

// A window whose document changes with `mutate`, and whose next animation frame
// is `paint`.
function page(navigation?: unknown) {
  const events = target()
  const location = { href: '/clients' }
  const observed: unknown[] = []
  let mutate = () => {}
  let frames: (() => void)[] = []
  class MutationObserver {
    constructor(run: () => void) {
      mutate = run
    }
    observe(_node: unknown, options: unknown) {
      observed.push(options)
    }
    disconnect() {
      mutate = () => {}
    }
  }
  const requestAnimationFrame = vi.fn((run: () => void) => frames.push(run))
  const window = {
    ...events,
    location,
    navigation,
    document: { documentElement: {} },
    MutationObserver,
    requestAnimationFrame,
  } as unknown as AddressWindow
  const paint = () => {
    const now = frames
    frames = []
    for (const run of now) run()
  }
  return { window, location, observed, requestAnimationFrame, listeners: events.listeners, mutate: () => mutate(), paint }
}

test('with the Navigation API its event says a new address, with no look at the nodes', () => {
  const navigation = { ...target(), oncurrententrychange: null }
  const { window, location, observed, listeners } = page(navigation)
  const run = vi.fn()
  const stop = watchAddress(window, run)
  const changed = navigation.listeners.get('currententrychange')!
  // `replaceState` with the same address.
  changed()
  expect(run).not.toHaveBeenCalled()
  location.href = '/clients/42'
  changed()
  // The same change of a hash gives this event too.
  listeners.get('hashchange')!()
  expect(run).toHaveBeenCalledTimes(1)
  expect(observed).toEqual([])
  stop()
  expect([navigation.listeners.size, listeners.size]).toEqual([0, 0])
})

test('with none, a change of a text or an attribute gives one look in each animation frame', () => {
  // An element with the id `navigation`, by its name on the window.
  const { window, location, observed, requestAnimationFrame, mutate, paint } = page({ ...target(), id: 'navigation' })
  const run = vi.fn()
  watchAddress(window, run)
  expect(observed).toEqual([{ childList: true, subtree: true, attributes: true, characterData: true }])
  mutate()
  // The router can write the address after the page.
  location.href = '/clients/42'
  mutate()
  expect(requestAnimationFrame).toHaveBeenCalledTimes(1)
  expect(run).not.toHaveBeenCalled()
  paint()
  expect(run).toHaveBeenCalledTimes(1)
  mutate()
  paint()
  expect([requestAnimationFrame.mock.calls.length, run.mock.calls.length]).toEqual([2, 1])
})

test('a stop ends the listeners, the observer and the look that waits', () => {
  const { window, location, listeners, requestAnimationFrame, mutate, paint } = page()
  const run = vi.fn()
  const stop = watchAddress(window, run)
  location.href = '/clients/42'
  mutate()
  stop()
  paint()
  mutate()
  expect([listeners.size, run.mock.calls.length, requestAnimationFrame.mock.calls.length]).toEqual([0, 0, 1])
})

test.each([['the Navigation API', { ...target(), oncurrententrychange: null }], ['none of it', undefined]])(
  'a stop works with %s when the window has a page of a different origin',
  (_name, navigation) => {
    const { window, mutate } = page(navigation)
    let foreign = false
    const proxy = new Proxy(window, {
      get(from, key) {
        if (foreign) throw new Error('SecurityError')
        return Reflect.get(from, key)
      },
    })
    const stop = watchAddress(proxy, vi.fn())
    mutate()
    foreign = true
    expect(stop).not.toThrow()
  },
)
