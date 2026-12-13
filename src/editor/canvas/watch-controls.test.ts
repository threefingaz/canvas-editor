import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { controlsKey, createControls, type Control } from '../../runtime/controls.ts'
import { markedPage } from '../../runtime/marks-fixtures.ts'
import type { State } from '../../runtime/state.ts'
import { enterFrame } from './frame-place.ts'
import { appPlace, pageState, watchControls, watchPage, watchPlace } from './watch-controls.ts'

const list: Control = { name: 'list', values: ['full', 'empty'] }

beforeEach(() => {
  vi.useFakeTimers()
  // The timers of the editor window.
  vi.stubGlobal('window', globalThis)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// The end of the task, in which the changes of a page join.
const taskEnd = () => vi.advanceTimersByTimeAsync(0)

// A frame with the runtime: a real store of controls on its window, the marks
// of the runtime, and an observer that `change` calls.
function frame({ state = {}, store: hasStore = true }: { state?: State; store?: boolean } = {}) {
  const page = markedPage()
  const store = createControls(state)
  const observers = new Set<() => void>()
  class MutationObserver {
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
  const nodes: object[] = []
  const window = { MutationObserver, document: { documentElement: page.root }, location: { search: '?state=list:empty' }, ...(hasStore && { [controlsKey]: store }) }
  const document = {
    defaultView: window as unknown,
    documentElement: page.root,
    body: { getElementsByTagName: () => nodes },
    location: null,
  }
  return {
    page,
    store,
    nodes,
    observers,
    raw: document,
    window: window as unknown as Parameters<typeof pageState>[0],
    document: document as unknown as Document,
    change: () => observers.forEach((notify) => notify()),
  }
}

describe('watchControls', () => {
  test('waits for the screen, and gives the controls of one task one time', async () => {
    const { document, page, store, change } = frame()
    const report = vi.fn()
    page.prototype()
    watchControls(document, 'a/one', report)
    // The shell of the app has a control, and the screen is not there yet.
    store.declare('theme', ['light', 'dark'])
    await taskEnd()
    expect(report).not.toHaveBeenCalled()
    page.ready('a/one')
    // React runs an effect two times.
    store.declare('list', list.values)()
    store.declare('list', list.values)
    change()
    await taskEnd()
    expect(report.mock.calls).toEqual([[[{ name: 'theme', values: ['light', 'dark'] }, list]]])
  })

  test('a control that comes or goes later gives a new list', async () => {
    const { document, page, store } = frame()
    const report = vi.fn()
    page.prototype()
    page.ready('a/one')
    store.declare('list', list.values)
    watchControls(document, 'a/one', report)
    await taskEnd()
    const gone = store.declare('step', ['1', '2'])
    await taskEnd()
    gone()
    await taskEnd()
    expect(report.mock.calls.map(([controls]) => controls.map((control: Control) => control.name))).toEqual([['list'], ['list', 'step'], ['list']])
  })

  test('no control is sure only after a time, in which one can come', async () => {
    const { document, store, nodes } = frame()
    const report = vi.fn()
    // An app with its own router: its first node says that it is there.
    nodes.push({ __reactFiber$test: {} })
    watchControls(document, 'a/one', report)
    await vi.advanceTimersByTimeAsync(400)
    expect(report).not.toHaveBeenCalled()
    const gone = store.declare('list', list.values)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report.mock.calls).toEqual([[[list]]])
    gone()
    await vi.advanceTimersByTimeAsync(499)
    expect(report).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(report.mock.calls[1]).toEqual([[]])
  })

  test('a screen that failed says nothing about its controls, until it works again', async () => {
    const { document, page, store, change } = frame({ state: { list: 'empty' } })
    const report = vi.fn()
    page.prototype()
    page.ready('a/one')
    const gone = store.declare('list', list.values)
    watchControls(document, 'a/one', report)
    await taskEnd()
    // The error boundary takes the screen out: its controls go first.
    gone()
    await taskEnd()
    page.error('Boom')
    change()
    await vi.advanceTimersByTimeAsync(1000)
    expect(report.mock.calls).toEqual([[[list]]])
    page.error(null)
    store.declare('list', ['full', 'empty', 'long'])
    await taskEnd()
    expect(report).toHaveBeenCalledTimes(2)
  })

  test('a stop ends the wait, the subscription and the observer', async () => {
    const { document, page, store, observers } = frame()
    const report = vi.fn()
    page.prototype()
    page.ready('a/one')
    const stop = watchControls(document, 'a/one', report)
    await taskEnd()
    expect(vi.getTimerCount()).toBe(1)
    stop()
    expect([vi.getTimerCount(), observers.size]).toEqual([0, 0])
    store.declare('list', list.values)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report).not.toHaveBeenCalled()
  })

  test('a stop before the first reading reads nothing', async () => {
    const { document, page, store } = frame()
    const report = vi.fn()
    page.prototype()
    page.ready('a/one')
    store.declare('list', list.values)
    watchControls(document, 'a/one', report)()
    await vi.advanceTimersByTimeAsync(1000)
    expect(report).not.toHaveBeenCalled()
  })

  test('a different screen in the frame gives nothing', async () => {
    const { document, page, store } = frame()
    const report = vi.fn()
    page.prototype()
    page.ready('a/two')
    store.declare('list', list.values)
    watchControls(document, 'a/one', report)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report).not.toHaveBeenCalled()
  })

  test('a different combination of the screen gives nothing: its controls are not the ones of the frame', async () => {
    const { document, raw, page, store } = frame()
    const location = { pathname: '/', search: '', hash: '#/a/one' }
    Object.assign(raw, { location })
    page.prototype()
    page.ready('a/one')
    store.declare('list', list.values)
    enterFrame(document, { operating: true, asked: true, last: null, elsewhere: () => false })
    location.search = '?state=list:empty'
    const report = vi.fn()
    watchControls(document, 'a/one', report)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report).not.toHaveBeenCalled()
  })

  test('a frame that is gone, and a page with no runtime, give nothing', async () => {
    const gone = frame()
    gone.raw.defaultView = null
    const report = vi.fn()
    watchControls(gone.document, 'a/one', report)()
    const plain = frame({ store: false })
    plain.nodes.push({ __reactFiber$test: {} })
    watchControls(plain.document, 'a/one', report)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report).not.toHaveBeenCalled()
  })
})

describe('watchPage', () => {
  const opened = (state: State, options: { store?: boolean } = {}) => {
    const made = frame({ state, ...options })
    made.page.prototype()
    made.page.ready('a/one')
    const report = vi.fn()
    return { ...made, report, watch: () => watchPage(made.document, 'a/one', report) }
  }

  test('gives the combination of the page, and the new one when the person changes it there', async () => {
    const { store, report, watch } = opened({ list: 'empty' })
    store.declare('list', list.values)
    watch()
    await taskEnd()
    store.set('list', 'full')
    await taskEnd()
    expect(report.mock.calls).toEqual([[{ state: { list: 'empty' }, controls: [list] }], [{ state: {}, controls: [list] }]])
  })

  test('a value of a control that is not there says nothing at first: the control can still come', async () => {
    const { store, report, watch } = opened({ list: 'empty' })
    store.declare('theme', ['light', 'dark'])
    watch()
    await vi.advanceTimersByTimeAsync(400)
    expect(report).not.toHaveBeenCalled()
    store.declare('list', list.values)
    await vi.advanceTimersByTimeAsync(1000)
    expect(report.mock.calls.map(([page]) => page.state)).toEqual([{ list: 'empty' }])
  })

  test('after a time it is a control that the code no longer has, also at the next change', async () => {
    const { store, report, watch } = opened({ list: 'empty' })
    store.declare('theme', ['light', 'dark'])
    watch()
    await vi.advanceTimersByTimeAsync(500)
    store.set('theme', 'dark')
    await taskEnd()
    expect(report.mock.calls.map(([page]) => page.state)).toEqual([{}, { theme: 'dark' }])
  })

  test('a page with no control is the default combination at once, and has no control only after a time', async () => {
    const { report, watch } = opened({})
    watch()
    await taskEnd()
    expect(report.mock.calls).toEqual([[{ state: {}, controls: null }]])
    await vi.advanceTimersByTimeAsync(500)
    expect(report.mock.calls[1]).toEqual([{ state: {}, controls: [] }])
  })

  test('a page with no runtime shows the combination of its address', async () => {
    const { report, watch } = opened({}, { store: false })
    watch()
    await taskEnd()
    expect(report.mock.calls).toEqual([[{ state: { list: 'empty' }, controls: null }]])
  })
})

describe('pageState', () => {
  test('is the state of the store, with the controls of the page only', () => {
    const { window, store } = frame({ state: { list: 'empty', other: 'x' } })
    store.declare('list', list.values)
    expect(pageState(window)).toEqual({ list: 'empty' })
  })

  test('of a screen that failed is the state that it failed in', () => {
    const { window, page } = frame({ state: { list: 'empty' } })
    page.error('Boom')
    expect(pageState(window)).toEqual({ list: 'empty' })
  })

  test('with no store it is the one of the address', () => {
    expect(pageState(frame({ store: false }).window)).toEqual({ list: 'empty' })
  })
})

describe('watchPlace', () => {
  const screens = [{ id: 'a/one' }, { id: 'a/two' }]

  // A frame whose window has an address and events.
  const opened = () => {
    const made = frame()
    const listeners = new Map<string, () => void>()
    const location = {
      pathname: '/',
      search: '',
      hash: '#/a/one',
      get href() {
        return `${this.pathname}${this.search}${this.hash}`
      },
    }
    Object.assign(made.window, {
      location,
      requestAnimationFrame: (run: () => void) => setTimeout(run, 16),
      addEventListener: (type: string, listener: () => void, { signal }: { signal: AbortSignal }) => {
        listeners.set(type, listener)
        signal.addEventListener('abort', () => listeners.delete(type))
      },
    })
    const report = vi.fn()
    return { ...made, location, listeners, report, watch: () => watchPlace(made.document, (view) => appPlace(view, screens, '/'), report) }
  }

  test('gives the screen and the combination of the app after each change, one time', async () => {
    const { location, listeners, page, store, report, watch, change } = opened()
    page.prototype()
    page.ready('a/one')
    store.declare('list', list.values)
    watch()
    await taskEnd()
    store.set('list', 'empty')
    await taskEnd()
    listeners.get('popstate')!()
    await taskEnd()
    expect(report.mock.calls).toEqual([[{ screen: 'a/one', state: {} }], [{ screen: 'a/one', state: { list: 'empty' } }]])
    location.hash = '#/a/two'
    // The mark is still the one of the screen before.
    listeners.get('hashchange')!()
    await taskEnd()
    expect(report).toHaveBeenCalledTimes(2)
    // The new screen is a change of the nodes.
    page.ready('a/two')
    change()
    await taskEnd()
    expect(report.mock.calls[2]).toEqual([{ screen: 'a/two', state: { list: 'empty' } }])
    // A page that is no screen of the list: the last screen holds.
    location.hash = '#/'
    listeners.get('hashchange')!()
    await taskEnd()
    expect(report).toHaveBeenCalledTimes(3)
  })

  test('a router that changes the address with no event: the new nodes say it', async () => {
    const { location, nodes, report, watch, change } = opened()
    nodes.push({ __reactFiber$test: {} })
    watch()
    await taskEnd()
    location.hash = '#/a/two'
    change()
    await taskEnd()
    expect(report.mock.calls.map(([place]) => place.screen)).toEqual(['a/one', 'a/two'])
  })

  test('a router that changes only the address: the event of the Navigation API says it', async () => {
    const { window, location, nodes, report, watch } = opened()
    let changed = () => {}
    const navigation = { oncurrententrychange: null, addEventListener: (_type: string, listener: () => void) => void (changed = listener) }
    Object.assign(window, { navigation })
    nodes.push({ __reactFiber$test: {} })
    watch()
    await taskEnd()
    location.hash = '#/a/two'
    changed()
    await taskEnd()
    expect(report.mock.calls.map(([place]) => place.screen)).toEqual(['a/one', 'a/two'])
  })

  test('a stop ends each listener', async () => {
    const { listeners, observers, report, watch } = opened()
    watch()()
    await taskEnd()
    expect([listeners.size, observers.size, report.mock.calls.length]).toEqual([0, 0, 0])
  })
})
