import { describe, expect, test } from 'vitest'
import type { Issue } from '../../requests/format.ts'
import { createMarkerRectsStore, sameMarkerRects, type MarkerRects } from './marker-rects.ts'
import type { Marker } from './markers.ts'

const document = {} as Document
const issues: Issue[] = []
const marker = (key: string, x = 0): Marker => ({ key, tag: 'div', kind: 'element', rect: { x, y: 0, width: 10, height: 10 } })
const entry = (markers: Marker[], list = issues, doc = document): MarkerRects => ({ document: doc, issues: list, markers })

describe('sameMarkerRects', () => {
  test('the same document, list and markers are the same', () => {
    expect(sameMarkerRects(entry([marker('a')]), entry([marker('a')]))).toBe(true)
    expect(sameMarkerRects(entry([]), entry([]))).toBe(true)
  })

  test('no entry, a new document, a new list, a new marker, a new badge or a moved marker differ', () => {
    expect(sameMarkerRects(undefined, entry([]))).toBe(false)
    expect(sameMarkerRects(entry([]), entry([], issues, {} as Document))).toBe(false)
    expect(sameMarkerRects(entry([]), entry([], []))).toBe(false)
    expect(sameMarkerRects(entry([marker('a')]), entry([marker('a'), marker('b')]))).toBe(false)
    expect(sameMarkerRects(entry([marker('a')]), entry([marker('b')]))).toBe(false)
    expect(sameMarkerRects(entry([marker('a')]), entry([{ ...marker('a'), tag: 'gap 16px' }]))).toBe(false)
    expect(sameMarkerRects(entry([marker('a')]), entry([marker('a', 4)]))).toBe(false)
  })
})

describe('createMarkerRectsStore', () => {
  test('a new measure notifies, an equal one keeps the entry, a delete of no entry does not notify', () => {
    const store = createMarkerRectsStore()
    let calls = 0
    store.subscribe(() => calls++)
    const first = entry([marker('a')])
    store.set('s', first)
    store.set('s', entry([marker('a')]))
    expect(store.get('s')).toBe(first)
    expect(calls).toBe(1)
    store.set('s', entry([marker('a', 3)]))
    expect(calls).toBe(2)
    store.delete('s')
    store.delete('s')
    expect(store.get('s')).toBeUndefined()
    expect(calls).toBe(3)
  })
})
