import { describe, expect, test, vi } from 'vitest'
import { createOperateStore, previewLabel } from './operate.ts'

describe('createOperateStore', () => {
  test('the switch starts off', () => {
    expect(createOperateStore().get()).toBe(false)
  })

  test('toggle turns the switch on and off again', () => {
    const store = createOperateStore()
    store.toggle()
    expect(store.get()).toBe(true)
    store.toggle()
    expect(store.get()).toBe(false)
  })

  test('each toggle calls the listeners, until they unsubscribe', () => {
    const store = createOperateStore()
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)
    store.toggle()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    store.toggle()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('two stores are separate', () => {
    const one = createOperateStore()
    const two = createOperateStore()
    one.toggle()
    expect(two.get()).toBe(false)
  })
})

describe('previewLabel', () => {
  test('the words of the button with an icon only, in the two states', () => {
    expect(previewLabel(false)).toBe('Use the app in the frames')
    expect(previewLabel(true)).toBe('Stop')
  })
})
