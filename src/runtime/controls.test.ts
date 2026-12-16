import { describe, expect, test, vi } from 'vitest'
import { createControls, declaredState } from './controls.ts'

const small = { name: 'size', values: ['small', 'large'] }

describe('the store of the controls', () => {
  test('a control is in the list while a component declares it', () => {
    const store = createControls({})
    const listener = vi.fn()
    store.subscribe(listener)
    const remove = store.declare('size', ['small', 'large'])
    expect(store.controls()).toEqual([small])
    remove()
    expect(store.controls()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(2)
  })

  test('two declarations of one name are one control with the values of the two', () => {
    const store = createControls({})
    const first = store.declare('size', ['small', 'large'])
    const second = store.declare('size', ['large', 'huge'])
    expect(store.controls()).toEqual([{ name: 'size', values: ['small', 'large', 'huge'] }])
    first()
    expect(store.controls()).toEqual([{ name: 'size', values: ['large', 'huge'] }])
    second()
    expect(store.controls()).toEqual([])
  })

  test('two components with a different first value have one value: the default is the one of the first declaration', () => {
    const store = createControls({})
    store.declare('theme', ['light', 'dark'])
    const second = store.declare('theme', ['dark', 'light'])
    const both = () => [store.value('theme', ['light', 'dark']), store.value('theme', ['dark', 'light'])]
    expect(both()).toEqual(['light', 'light'])
    store.set('theme', 'dark')
    expect(both()).toEqual(['dark', 'dark'])
    store.set('theme', 'light')
    expect(store.state()).toEqual({})
    expect(both()).toEqual(['light', 'light'])
    second()
    expect(both()).toEqual(['light', 'light'])
  })

  test('a component never gets a value that it does not declare', () => {
    const store = createControls({})
    store.declare('size', ['small', 'large'])
    store.declare('size', ['large', 'huge'])
    expect(store.value('size', ['large', 'huge'])).toBe('large')
    store.set('size', 'huge')
    expect(store.value('size', ['small', 'large'])).toBe('small')
    expect(store.value('size', ['large', 'huge'])).toBe('huge')
  })

  test('a second declaration with the same values notifies nobody', () => {
    const store = createControls({})
    store.declare('size', ['small', 'large'])
    const list = store.controls()
    const listener = vi.fn()
    store.subscribe(listener)
    store.declare('size', ['small', 'large'])()
    expect(store.controls()).toBe(list)
    expect(listener).not.toHaveBeenCalled()
  })

  test('a change of a value goes to the address and to the listeners, one time', () => {
    const write = vi.fn()
    const store = createControls({}, write)
    store.declare('size', ['small', 'large'])
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    store.set('size', 'large')
    store.set('size', 'large')
    expect(store.value('size', small.values)).toBe('large')
    expect(write.mock.calls).toEqual([[{ size: 'large' }]])
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    store.set('size', 'small')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('a browser that refuses the new address does not stop the change', () => {
    const store = createControls({}, () => {
      throw new Error('SecurityError')
    })
    store.declare('size', ['small', 'large'])
    const listener = vi.fn()
    store.subscribe(listener)
    store.set('size', 'large')
    expect(store.value('size', small.values)).toBe('large')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('the default leaves the state, and the values of other controls stay', () => {
    const store = createControls({ size: 'large', later: 'x' })
    store.declare('size', ['small', 'large'])
    store.set('size', 'small')
    expect(store.state()).toEqual({ later: 'x' })
  })

  test('unset takes a value out of the state, also of a control that is not mounted, and writes the address', () => {
    const write = vi.fn()
    const store = createControls({ size: 'large', later: 'x' }, write)
    const listener = vi.fn()
    store.subscribe(listener)
    store.unset('later')
    expect(store.state()).toEqual({ size: 'large' })
    expect(write.mock.calls).toEqual([[{ size: 'large' }]])
    expect(listener).toHaveBeenCalledTimes(1)
    // A value that is not there is no change.
    store.unset('later')
    expect(write).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test('an unknown value gives the default', () => {
    const store = createControls({ size: 'huge' })
    expect(store.value('size', small.values)).toBe('small')
  })

  test('a new state from the address writes nothing back', () => {
    const write = vi.fn()
    const store = createControls({ size: 'large' }, write)
    const listener = vi.fn()
    store.subscribe(listener)
    store.replace({})
    store.replace({})
    expect(store.state()).toEqual({})
    expect(listener).toHaveBeenCalledTimes(1)
    expect(write).not.toHaveBeenCalled()
  })
})

describe('declaredState', () => {
  test('leaves out a default, a value that the control does not have, and a control of a different screen', () => {
    const theme = { name: 'theme', values: ['light', 'dark'] }
    expect(declaredState({ size: 'large', theme: 'light', other: 'x' }, [small, theme])).toEqual({ size: 'large' })
    expect(declaredState({ size: 'huge' }, [small])).toEqual({})
    expect(declaredState({ size: 'large' }, [])).toEqual({})
  })
})
