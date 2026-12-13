import { describe, expect, test, vi } from 'vitest'
import { createControlsStore, createFramePages } from './frame-stores.ts'
import { frameIdOf } from './frame-id.ts'

describe('createControlsStore', () => {
  const list = { name: 'list', values: ['full', 'empty'] }

  test('the same controls again tell nobody and keep the map', () => {
    const store = createControlsStore()
    const listener = vi.fn()
    store.subscribe(listener)
    store.report('a/one', {}, [list])
    const map = store.get()
    store.report('a/one', {}, [{ name: 'list', values: ['full', 'empty'] }])
    expect(store.get()).toBe(map)
    expect(listener).toHaveBeenCalledTimes(1)
    store.report('a/one', {}, [])
    expect(store.get().get('a/one')?.controls).toEqual([])
    expect(listener).toHaveBeenCalledTimes(2)
  })

  test('a screen that declared no control is not the same as one that is not read', () => {
    const store = createControlsStore()
    store.report('a/one', {}, [])
    expect(store.get().has('a/one')).toBe(true)
    expect(store.get().has('a/two')).toBe(false)
  })

  test('a report replaces the one of the same combination only', () => {
    const store = createControlsStore()
    const sort = { name: 'sort', values: ['name', 'date'] }
    store.report('a/one', { list: 'empty' }, [list, sort])
    store.report('a/one', {}, [list])
    expect(store.get().get('a/one')?.controls).toEqual([list, sort])
    store.report('a/one', { list: 'empty' }, [list])
    expect(store.get().get('a/one')?.controls).toEqual([list])
  })

  test('a change of the code keeps only what a shown frame says again', () => {
    const store = createControlsStore()
    store.report('a/one', {}, [list])
    store.report('a/one', { list: 'empty' }, [list])
    store.report('a/two', {}, [])
    const listener = vi.fn()
    store.subscribe(listener)
    store.outdate(['a/one'], [{ screenId: 'a/one', state: {} }])
    expect(store.get().get('a/one')?.reports.map((report) => report.state)).toEqual([{}])
    expect(store.get().has('a/two')).toBe(true)
    store.outdate(null, [{ screenId: 'a/one', state: {} }])
    expect(store.get().has('a/two')).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
    store.outdate(null, [{ screenId: 'a/one', state: {} }])
    expect(listener).toHaveBeenCalledTimes(2)
  })
})

test('createFramePages has what each frame of a screen shows, and the same map until one changes', () => {
  const store = createFramePages()
  const listener = vi.fn()
  store.subscribe(listener)
  const empty = frameIdOf('a/one', { list: 'empty' })
  store.set('a/one', { state: {}, controls: [] })
  store.set(empty, { state: { list: 'empty' }, controls: null })
  const pages = store.get('a/one')
  store.set('a/one', { state: {}, controls: [] })
  store.set('a/two', { state: {}, controls: [] })
  expect(store.get('a/one')).toBe(pages)
  expect([...pages!.keys()]).toEqual(['a/one', empty])
  store.drop(empty)
  store.drop(empty)
  expect([...store.get('a/one')!.keys()]).toEqual(['a/one'])
  expect(listener).toHaveBeenCalledTimes(4)
})
