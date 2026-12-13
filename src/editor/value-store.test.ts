import { expect, test } from 'vitest'
import { createValueStore } from './value-store.ts'

test('the listeners are called only for a different value', () => {
  const store = createValueStore(1)
  let calls = 0
  const stop = store.subscribe(() => calls++)
  store.set(1)
  expect([store.get(), calls]).toEqual([1, 0])
  store.set(2)
  expect([store.get(), calls]).toEqual([2, 1])
  stop()
  store.set(3)
  expect([store.get(), calls]).toEqual([3, 1])
})
