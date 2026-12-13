import { describe, expect, test, vi } from 'vitest'
import { frameIdOf } from '../canvas/frame-id.ts'
import { createSelectionStore, isGroup, sameElement, sameSelection, selectionKey, type Selected } from './store.ts'

// A plain object in place of a DOM node of the frame.
const node = (name: string) => ({ name }) as unknown as Element

function selected(overrides: Partial<Selected> = {}): Selected {
  return {
    screenId: 'onboarding/welcome',
    loc: 'screens/onboarding/welcome.tsx:30:11',
    index: 0,
    name: 'Button',
    node: node('a'),
    ...overrides,
  }
}

describe('sameElement', () => {
  test('the same screen, location and index are the same element', () => {
    expect(sameElement(selected(), selected({ node: node('b'), name: 'Other' }))).toBe(true)
  })

  test('a different screen is a different element', () => {
    expect(sameElement(selected(), selected({ screenId: 'onboarding/welcome-mobile' }))).toBe(false)
  })

  test('a different location is a different element', () => {
    expect(sameElement(selected(), selected({ loc: 'screens/onboarding/welcome.tsx:31:11' }))).toBe(false)
  })

  test('a different index among the elements of one location is a different element', () => {
    expect(sameElement(selected(), selected({ index: 1 }))).toBe(false)
  })

  test('null is the same as null only', () => {
    expect(sameElement(null, null)).toBe(true)
    expect(sameElement(selected(), null)).toBe(false)
    expect(sameElement(null, selected())).toBe(false)
  })
})

describe('selectionKey', () => {
  test('the same for the same element with a different node and name', () => {
    expect(selectionKey(selected())).toBe(selectionKey(selected({ node: node('b'), name: 'Other' })))
  })

  test('different for a different screen, place or index', () => {
    expect(selectionKey(selected())).not.toBe(selectionKey(selected({ screenId: 'onboarding/welcome-mobile' })))
    expect(selectionKey(selected())).not.toBe(selectionKey(selected({ loc: 'screens/onboarding/welcome.tsx:31:11' })))
    expect(selectionKey(selected())).not.toBe(selectionKey(selected({ index: 1 })))
  })
})

describe('createSelectionStore', () => {
  test('starts with no selection', () => {
    expect(createSelectionStore().get()).toBeNull()
  })

  test('select keeps the element and tells the listeners', () => {
    const store = createSelectionStore()
    const listener = vi.fn()
    store.subscribe(listener)
    const value = selected()
    store.select(value)
    expect(store.get()).toBe(value)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('clear removes the selection and tells the listeners', () => {
    const store = createSelectionStore()
    store.select(selected())
    const listener = vi.fn()
    store.subscribe(listener)
    store.clear()
    expect(store.get()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('clear with no selection does not tell the listeners', () => {
    const store = createSelectionStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.clear()
    expect(listener).not.toHaveBeenCalled()
  })

  test('the same element with the same node does not tell the listeners', () => {
    const store = createSelectionStore()
    const value = selected()
    store.select(value)
    const listener = vi.fn()
    store.subscribe(listener)
    store.select({ ...value })
    expect(store.get()).toBe(value)
    expect(listener).not.toHaveBeenCalled()
  })

  test('the same element with a new node replaces the selection', () => {
    const store = createSelectionStore()
    store.select(selected())
    const listener = vi.fn()
    store.subscribe(listener)
    const next = selected({ node: node('new document') })
    store.select(next)
    expect(store.get()).toBe(next)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a listener stops after unsubscribe', () => {
    const store = createSelectionStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    unsubscribe()
    store.select(selected())
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('sameSelection', () => {
  const a = selected()
  const b = selected({ loc: 'screens/onboarding/welcome.tsx:31:11' })

  test('the same elements in the same sequence, also with new nodes', () => {
    expect(sameSelection([a, b], [{ ...a, node: node('new') }, { ...b, node: node('new') }])).toBe(true)
    expect(sameSelection([], [])).toBe(true)
  })

  test('a different sequence, count or element is a different selection', () => {
    expect(sameSelection([a, b], [b, a])).toBe(false)
    expect(sameSelection([a, b], [a])).toBe(false)
    expect(sameSelection([a], [b])).toBe(false)
    expect(sameSelection([], [a])).toBe(false)
  })
})

describe('a selection of more than one element', () => {
  const a = selected()
  const b = selected({ loc: 'screens/onboarding/welcome.tsx:31:11' })
  const c = selected({ loc: 'screens/onboarding/welcome.tsx:32:11' })
  const mobile = selected({ screenId: 'onboarding/welcome-mobile', loc: 'screens/onboarding/welcome-mobile.tsx:30:11' })

  // A store with a listener that counts.
  function withListener(...start: Selected[]) {
    const store = createSelectionStore()
    store.set(start, false)
    const listener = vi.fn()
    store.subscribe(listener)
    return { store, listener }
  }

  test('one element is the one element and a list of one', () => {
    const { store } = withListener()
    expect(store.list()).toEqual([])
    store.select(a)
    expect(store.get()).toBe(a)
    expect(store.list()).toEqual([a])
  })

  test('select replaces a group with one element', () => {
    const { store } = withListener(a, b)
    store.select(a)
    expect(store.list()).toEqual([a])
    expect(store.get()).toBe(a)
  })

  test('toggle adds an element, and get is null for a group', () => {
    const { store, listener } = withListener(a)
    store.toggle(b)
    expect(store.list()).toEqual([a, b])
    expect(store.get()).toBeNull()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('toggle takes an element out, and the one that is left is the one element', () => {
    const { store } = withListener(a, b)
    store.toggle({ ...a, node: node('other') })
    expect(store.list()).toEqual([b])
    expect(store.get()).toBe(b)
    store.toggle(b)
    expect(store.list()).toEqual([])
    expect(store.get()).toBeNull()
  })

  test('toggle with no selection selects the element', () => {
    const { store } = withListener()
    store.toggle(a)
    expect(store.get()).toBe(a)
  })

  test('toggle adds an element of a second screen', () => {
    const { store } = withListener(a)
    store.toggle(mobile)
    expect(store.list()).toEqual([a, mobile])
    store.toggle(a)
    expect(store.list()).toEqual([mobile])
  })

  test('set without add is the new selection', () => {
    const { store, listener } = withListener(a)
    store.set([b, mobile], false)
    expect(store.list()).toEqual([b, mobile])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('set with add keeps the selection and adds the new elements after it', () => {
    const { store } = withListener(a, b)
    store.set([b, c, mobile], true)
    expect(store.list()).toEqual([a, b, c, mobile])
  })

  test('set takes an element twice only one time', () => {
    const { store } = withListener()
    const again = { ...a, node: node('copy') }
    store.set([a, b, again], false)
    expect(store.list()).toEqual([a, b])
    store.set([again, c, c], true)
    expect(store.list()).toEqual([a, b, c])
    expect(store.list()[0]).toBe(a)
  })

  // The selection keeps its entry, also with an older node: the follower of
  // the frame (`Follow`) gives each element its new node.
  test('set with add and a new node of a selected element keeps the entry of the selection', () => {
    const { store, listener } = withListener(a, b)
    const before = store.list()
    store.set([{ ...a, node: node('new document') }], true)
    expect(store.list()).toBe(before)
    expect(store.list()[0].node).toBe(a.node)
    expect(listener).not.toHaveBeenCalled()
  })

  test('set with an empty list clears, and with add changes nothing', () => {
    const { store, listener } = withListener(a, b)
    const before = store.list()
    store.set([], true)
    expect(store.list()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
    store.set([], false)
    expect(store.list()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('replaceAll gives an element its new node and keeps the others and the sequence', () => {
    const { store, listener } = withListener(a, b, c)
    const next = { ...b, node: node('new document') }
    store.replaceAll([[b, next]])
    expect(store.list()).toEqual([a, next, c])
    expect(store.list()[1]).toBe(next)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('replaceAll moves an element to a new place', () => {
    const { store } = withListener(a, b)
    const moved = { ...a, loc: 'screens/onboarding/welcome.tsx:40:11' }
    store.replaceAll([[a, moved]])
    expect(store.list()).toEqual([moved, b])
  })

  test('replaceAll to an element that is there keeps the first of the two', () => {
    const { store } = withListener(a, b, c)
    const next = { ...c, node: node('new') }
    store.replaceAll([[a, next]])
    expect(store.list()).toEqual([next, b])
    expect(store.list()[0]).toBe(next)
  })

  // The agent added one line above two siblings: `a` is now at the old place
  // of `b`, and `b` at a new place. Each is found in the list as it was.
  test('replaceAll moves two elements at once, one to the old place of the other', () => {
    const third = { ...c, loc: 'screens/onboarding/welcome.tsx:99:7' }
    const { store, listener } = withListener(a, b, third)
    const first = { ...a, loc: b.loc, node: node('a moved') }
    const second = { ...b, loc: third.loc, node: node('b moved') }
    const last = { ...third, loc: 'screens/onboarding/welcome.tsx:100:7', node: node('c moved') }
    store.replaceAll([
      [a, first],
      [b, second],
      [third, last],
    ])
    expect(store.list()).toEqual([first, second, last])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('replaceAll takes out each element that is gone, in one change', () => {
    const { store, listener } = withListener(a, b, c)
    store.replaceAll([
      [a, null],
      [c, null],
    ])
    expect(store.list()).toEqual([b])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('replaceAll to null takes the element out', () => {
    const { store } = withListener(a, b)
    store.replaceAll([[a, null]])
    expect(store.list()).toEqual([b])
    expect(store.get()).toBe(b)
  })

  test('replaceAll of an element that is not selected changes nothing', () => {
    const { store, listener } = withListener(a)
    const before = store.list()
    store.replaceAll([[b, c]])
    store.replaceAll([[b, null]])
    expect(store.list()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
  })

  test('dropScreens takes out the elements of the screens', () => {
    const { store, listener } = withListener(a, mobile, b)
    store.dropScreens(new Set(['onboarding/welcome']))
    expect(store.list()).toEqual([mobile])
    expect(listener).toHaveBeenCalledTimes(1)
    store.dropScreens(new Set(['onboarding/welcome-mobile', 'onboarding/workspace']))
    expect(store.list()).toEqual([])
  })

  test('dropScreens takes out the elements of each frame of a screen', () => {
    const { store } = withListener({ ...a, screenId: frameIdOf('onboarding/welcome', { list: 'empty' }) }, mobile, { ...b, screenId: frameIdOf('onboarding/welcome', {}, { width: 390 }) })
    store.dropScreens(new Set(['onboarding/welcome']))
    expect(store.list()).toEqual([mobile])
  })

  test('clear removes a group', () => {
    const { store, listener } = withListener(a, mobile)
    store.clear()
    expect(store.list()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a call that changes nothing keeps the same list and tells no listener', () => {
    const { store, listener } = withListener(a, b)
    const before = store.list()
    expect(store.list()).toBe(before)
    store.replaceAll([[a, { ...a }]])
    store.set([{ ...a }, { ...b }], false)
    store.set([{ ...b }], true)
    store.dropScreens(new Set(['onboarding/workspace']))
    store.dropScreens(new Set())
    expect(store.list()).toBe(before)
    expect(listener).not.toHaveBeenCalled()
  })

  test('the list with no selection is the same list each time', () => {
    const store = createSelectionStore()
    const empty = store.list()
    store.select(a)
    store.clear()
    expect(store.list()).toBe(empty)
    store.set([], false)
    store.clear()
    expect(store.list()).toBe(empty)
  })

  test('set with the same elements and a new node replaces the list', () => {
    const { store, listener } = withListener(a, b)
    const next = { ...b, node: node('new document') }
    store.set([a, next], false)
    expect(store.list()[1]).toBe(next)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})

describe('isGroup', () => {
  test('more than one element is a group', () => {
    expect(isGroup(0)).toBe(false)
    expect(isGroup(1)).toBe(false)
    expect(isGroup(2)).toBe(true)
    expect(isGroup(50)).toBe(true)
  })
})
