import { describe, expect, test, vi } from 'vitest'
import type { Issue, Target } from '../../requests/format.ts'
import { frameIdOf } from '../canvas/frame-id.ts'
import { createIssuesStore, createScreenIssues, keepFrames, mergedIssues, sameIssues } from './store.ts'

const target: Target = {
  file: 'screens/onboarding/welcome.tsx',
  line: 12,
  column: 7,
  tag: 'div',
  origin: 'host',
  element: 'div',
  copies: 1,
  label: 'Footer',
}

const notLibrary: Issue = { kind: 'not-library', target }
const gap: Issue = { kind: 'no-token', target, property: 'gap', value: '16px', state: 'none' }

describe('sameIssues', () => {
  test('compares the content of two lists', () => {
    expect(sameIssues([notLibrary, gap], [{ ...notLibrary }, { ...gap }])).toBe(true)
    expect(sameIssues([notLibrary, gap], [gap, notLibrary])).toBe(false)
    expect(sameIssues([gap], [{ ...gap, value: '17px' }])).toBe(false)
    expect(sameIssues([], [])).toBe(true)
    expect(sameIssues([gap], [])).toBe(false)
  })
})

describe('createIssuesStore', () => {
  test('keeps the issues of each screen', () => {
    const store = createIssuesStore()
    expect(store.get('one')).toBeUndefined()
    store.set('one', [notLibrary])
    store.set('two', [gap])
    expect(store.get('one')).toEqual([notLibrary])
    expect(store.get('two')).toEqual([gap])
    expect(Object.keys(store.screens())).toEqual(['one', 'two'])
  })

  test('a screen id that is the name of a property of each object has no issues until it gets some', () => {
    const store = createIssuesStore()
    expect(store.get('constructor')).toBeUndefined()
    const listener = vi.fn()
    store.subscribe(listener)
    store.drop('toString')
    expect(listener).not.toHaveBeenCalled()
    store.set('constructor', [gap])
    expect(store.get('constructor')).toEqual([gap])
  })

  test('a new list calls the subscribers and gives a new map of screens', () => {
    const store = createIssuesStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.set('one', [notLibrary])
    const first = store.screens()
    store.set('one', [notLibrary, gap])
    expect(listener).toHaveBeenCalledTimes(2)
    expect(store.screens()).not.toBe(first)
    expect(store.get('one')).toEqual([notLibrary, gap])
  })

  test('equal content causes no call of the subscribers and keeps the lists', () => {
    const store = createIssuesStore()
    store.set('one', [notLibrary, gap])
    const list = store.get('one')
    const screens = store.screens()
    const listener = vi.fn()
    store.subscribe(listener)
    store.set('one', [{ ...notLibrary }, { ...gap }])
    expect(listener).not.toHaveBeenCalled()
    expect(store.get('one')).toBe(list)
    expect(store.screens()).toBe(screens)
  })

  test('an empty list is kept: the screen has no issues', () => {
    const store = createIssuesStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.set('one', [])
    expect(store.get('one')).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
    store.set('one', [])
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('drop takes the issues of a screen out and calls the subscribers; an unknown screen changes nothing', () => {
    const store = createIssuesStore()
    store.set('a', [])
    store.set('b', [])
    const listener = vi.fn()
    store.subscribe(listener)
    store.drop('a')
    expect(store.get('a')).toBeUndefined()
    expect(Object.keys(store.screens())).toEqual(['b'])
    expect(listener).toHaveBeenCalledTimes(1)
    store.drop('missing')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a subscriber that unsubscribes gets no more calls', () => {
    const store = createIssuesStore()
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    stop()
    store.set('one', [gap])
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('mergedIssues', () => {
  const empty = frameIdOf('a/one', { list: 'empty' })

  test('an issue of a different combination has its values; the same issue in a second frame is one', () => {
    expect(
      mergedIssues([
        { id: 'a/one', issues: [notLibrary] },
        { id: empty, issues: [notLibrary, gap] },
      ]),
    ).toEqual([notLibrary, { ...gap, controls: { list: 'empty' } }])
  })

  test('two equal issues of one frame stay two', () => {
    expect(mergedIssues([{ id: 'a/one', issues: [gap, gap] }])).toEqual([gap, gap])
  })
})

describe('createScreenIssues', () => {
  const empty = frameIdOf('a/one', { list: 'empty' })
  const setup = () => {
    const frames = createIssuesStore()
    return { frames, screens: createScreenIssues(frames) }
  }

  test('one list for each screen, the main frame first in each sequence of the readings', () => {
    const { frames, screens } = setup()
    frames.set(empty, [gap])
    frames.set('a/one', [notLibrary])
    frames.set('a/two', [])
    expect(screens.screens()).toEqual({ 'a/one': [notLibrary, { ...gap, controls: { list: 'empty' } }], 'a/two': [] })
  })

  test('keeps the list of a screen that did not change, and the whole map when no list changed', () => {
    const { frames, screens } = setup()
    frames.set('a/one', [gap])
    frames.set('a/two', [gap])
    const before = screens.screens()
    expect(screens.screens()).toBe(before)
    frames.set('a/two', [])
    expect(screens.screens()).not.toBe(before)
    expect(screens.screens()['a/one']).toBe(before['a/one'])
    const now = screens.screens()
    // The frame adds nothing to the list of its screen.
    frames.set(frameIdOf('a/one', {}, { width: 390 }), [gap])
    expect(screens.screens()).toBe(now)
  })

  test('the frame of the view of one frame gives no list: the canvas reads each combination', () => {
    const { frames, screens } = setup()
    frames.set(frameIdOf('a/one', {}, { one: true }), [gap])
    expect(screens.screens()).toEqual({})
  })

  test('drop takes each frame of the screen out', () => {
    const { frames, screens } = setup()
    frames.set('a/one', [gap])
    frames.set(empty, [gap])
    frames.set('a/one-b', [gap])
    screens.drop('a/one')
    expect(Object.keys(frames.screens())).toEqual(['a/one-b'])
  })

  test('keepFrames takes out the frames that the canvas does not show', () => {
    const { frames } = setup()
    frames.set('a/one', [gap])
    frames.set(empty, [gap])
    keepFrames(frames, new Set(['a/one']))
    expect(Object.keys(frames.screens())).toEqual(['a/one'])
  })
})
