import { describe, expect, test } from 'vitest'
import { isFrameState, samePin, sameState } from './pins.ts'

describe('isFrameState', () => {
  test('an object whose values are texts', () => {
    expect(isFrameState({})).toBe(true)
    expect(isFrameState({ list: 'empty' })).toBe(true)
    for (const value of [null, 'empty', ['empty'], { list: 1 }, undefined]) expect(isFrameState(value)).toBe(false)
  })
})

describe('sameState and samePin', () => {
  test('the sequence of the names does not count, each value does', () => {
    expect(sameState({ a: '1', b: '2' }, { b: '2', a: '1' })).toBe(true)
    expect(sameState({ a: '1' }, { a: '2' })).toBe(false)
    expect(sameState({ a: '1' }, { a: '1', b: '2' })).toBe(false)
    expect(sameState({}, {})).toBe(true)
  })

  test('a name of a property of each object is a name', () => {
    expect(sameState({ toString: 'x' }, { other: 'x' })).toBe(false)
  })

  test('a pin has its width too', () => {
    expect(samePin({ state: { a: '1' }, width: 390 }, { state: { a: '1' }, width: 390 })).toBe(true)
    expect(samePin({ state: {}, width: 390 }, { state: {}, width: 1440 })).toBe(false)
  })
})
