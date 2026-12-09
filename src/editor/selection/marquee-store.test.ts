import { describe, expect, test } from 'vitest'
import { createMarqueeStore } from './marquee-store.ts'
import type { MarqueeEvent } from './marquee.ts'

const press: MarqueeEvent = { type: 'press', point: { x: 0, y: 0 }, pointer: 1, starts: true }
const move = (x: number, y: number): MarqueeEvent => ({ type: 'move', point: { x, y }, pointer: 1, down: true })
const release: MarqueeEvent = { type: 'release', pointer: 1 }

describe('createMarqueeStore', () => {
  test('starts idle with no rectangle', () => {
    const store = createMarqueeStore()
    expect(store.get()).toEqual({ marquee: { kind: 'idle', guard: false }, rect: null })
    expect(store.running()).toBe(false)
    expect(store.guarded()).toBe(false)
  })

  test('a press is no rectangle yet; a move past the threshold is, and the rectangle follows the pointer', () => {
    const store = createMarqueeStore()
    store.send(press)
    expect(store.running()).toBe(false)
    expect(store.get().rect).toBeNull()
    store.send(move(30, 20))
    expect(store.running()).toBe(true)
    expect(store.get().rect).toEqual({ x: 0, y: 0, width: 30, height: 20 })
    store.send(move(-10, 40))
    expect(store.get().rect).toEqual({ x: -10, y: 0, width: 10, height: 40 })
  })

  test('a release gives the rectangle, shows none, and the click after it is stopped', () => {
    const store = createMarqueeStore()
    store.send(press)
    store.send(move(30, 20))
    expect(store.send(release)).toEqual({ selected: { x: 0, y: 0, width: 30, height: 20 }, stopClick: false })
    expect(store.get().rect).toBeNull()
    expect(store.running()).toBe(false)
    expect(store.guarded()).toBe(true)
    expect(store.send({ type: 'click' })).toEqual({ selected: null, stopClick: true })
    expect(store.guarded()).toBe(false)
  })

  test('a cancel ends the rectangle with nothing to select', () => {
    const store = createMarqueeStore()
    store.send(press)
    store.send(move(30, 20))
    expect(store.send({ type: 'cancel' })).toEqual({ selected: null, stopClick: false })
    expect(store.running()).toBe(false)
    expect(store.get().rect).toBeNull()
    expect(store.send(release)).toEqual({ selected: null, stopClick: false })
    expect(store.guarded()).toBe(true)
    store.send({ type: 'settled' })
    expect(store.guarded()).toBe(false)
  })

  test('a press with less movement than the threshold selects nothing and sets no guard', () => {
    const store = createMarqueeStore()
    store.send(press)
    store.send(move(1, 1))
    expect(store.send(release)).toEqual({ selected: null, stopClick: false })
    expect(store.guarded()).toBe(false)
    expect(store.send({ type: 'click' })).toEqual({ selected: null, stopClick: false })
  })

  test('notifies only on a change, and the snapshot stays the same with none', () => {
    const store = createMarqueeStore()
    let count = 0
    const unsubscribe = store.subscribe(() => count++)
    const before = store.get()
    store.send({ type: 'click' })
    store.send({ type: 'settled' })
    store.send(move(50, 50))
    expect(count).toBe(0)
    expect(store.get()).toBe(before)
    store.send(press)
    expect(count).toBe(1)
    store.send(move(1, 1))
    expect(count).toBe(1)
    store.send(move(30, 20))
    expect(count).toBe(2)
    const running = store.get()
    store.send(move(30, 20))
    expect(count).toBe(2)
    expect(store.get()).toBe(running)
    unsubscribe()
    store.send(release)
    expect(count).toBe(2)
  })
})

describe('the predicates of the marquee store', () => {
  test('idle, pressed, running and the pointer follow the state', () => {
    const store = createMarqueeStore()
    expect([store.idle(), store.pressed(), store.running(), store.pointer()]).toEqual([true, false, false, null])
    store.send(press)
    expect([store.idle(), store.pressed(), store.running(), store.pointer()]).toEqual([false, true, false, 1])
    store.send(move(30, 20))
    expect([store.idle(), store.pressed(), store.running(), store.pointer()]).toEqual([false, false, true, 1])
    store.send(release)
    expect([store.idle(), store.pressed(), store.running(), store.pointer()]).toEqual([true, false, false, null])
  })
})
