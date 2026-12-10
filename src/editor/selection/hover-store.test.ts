import { describe, expect, test } from 'vitest'
import { createHoverStore } from './hover-store.ts'
import type { Hovered } from './pick.ts'

const node = {} as Element
const hovered = (over: Partial<Hovered> = {}): Hovered => ({ node, loc: 'a.tsx:1:1', name: 'Button', screenId: 's', ...over })

describe('createHoverStore', () => {
  test('a new element notifies; the same element and the same null do not', () => {
    const store = createHoverStore()
    let calls = 0
    store.subscribe(() => calls++)
    store.set(null)
    expect(calls).toBe(0)
    const first = hovered()
    store.set(first)
    store.set(hovered())
    expect(store.get()).toBe(first)
    expect(calls).toBe(1)
    store.set(hovered({ screenId: 't' }))
    store.set(hovered({ screenId: 't', node: {} as Element }))
    store.set(hovered({ screenId: 't', node: store.get()!.node, name: 'Card' }))
    expect(calls).toBe(4)
    store.set(null)
    expect(store.get()).toBeNull()
    expect(calls).toBe(5)
  })
})
