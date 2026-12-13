import { describe, expect, test, vi } from 'vitest'
import { controlsKey } from './controls.ts'
import { pageStore, type PageWindow } from './page-store.ts'

// A window at an address, with the one listener of the history.
function page(address: string, refuses = false) {
  const location = { pathname: '', search: '', hash: '' }
  const go = (to: string) => {
    const { pathname, search, hash } = new URL(to, 'http://app')
    Object.assign(location, { pathname, search, hash })
  }
  go(address)
  const listeners: (() => void)[] = []
  const replaceState = vi.fn((_state: unknown, _title: string, to?: string | URL | null) => {
    if (refuses) throw new Error('SecurityError')
    go(String(to))
  })
  const window: PageWindow = {
    location,
    history: { state: { key: 'router' }, replaceState },
    addEventListener: (type, listener) => void (type === 'popstate' && listeners.push(listener)),
  }
  const back = (to: string) => {
    go(to)
    for (const listener of listeners) listener()
  }
  return { window, location, replaceState, back, listeners }
}

const sizes = ['small', 'large'] as const

describe('the store of a page', () => {
  test('reads the state of the address, and writes a value there with the other parameters and the hash', () => {
    const { window, location, replaceState } = page('/app?tab=open&state=size:large#/a/one')
    const store = pageStore(window)
    store.declare('size', sizes)
    expect(store.value('size', sizes)).toBe('large')
    store.set('list', 'empty')
    expect([location.pathname, location.hash]).toEqual(['/app', '#/a/one'])
    const parameters = new URLSearchParams(location.search)
    expect([parameters.get('tab'), parameters.get('state')]).toEqual(['open', 'list:empty;size:large'])
    // The state that a router of the app keeps in the history stays.
    expect(replaceState.mock.calls[0][0]).toEqual({ key: 'router' })
    store.set('list', 'full')
    store.set('size', 'small')
    expect(new URLSearchParams(location.search).get('state')).toBe('list:full')
  })

  test('takes the state of the address after a way back, and nothing for a link to a hash', () => {
    const { window, back } = page('/?state=size:large')
    const store = pageStore(window)
    const listener = vi.fn()
    store.subscribe(listener)
    back('/?state=size:large#/a/two')
    expect(listener).not.toHaveBeenCalled()
    back('/')
    expect(store.value('size', sizes)).toBe('small')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a value that the browser refused for the address holds, also after a link to a hash', () => {
    const { window, back } = page('/', true)
    const store = pageStore(window)
    store.set('size', 'large')
    back('/#/a/two')
    expect(store.value('size', sizes)).toBe('large')
  })

  test('a second load of the module finds the same store on the window', () => {
    const { window, listeners } = page('/')
    const store = pageStore(window)
    expect(pageStore(window)).toBe(store)
    expect((window as unknown as Record<string, unknown>)[controlsKey]).toBe(store)
    expect(listeners).toHaveLength(1)
  })
})
