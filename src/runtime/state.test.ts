import { describe, expect, test } from 'vitest'
import { parseState, searchOf, stateOf, stateText, valueOf } from './state.ts'

describe('the state in the address', () => {
  test('one state has one text, in the sequence of the names', () => {
    expect(stateText({ size: 'large', case: 'none' })).toBe('case:none;size:large')
    expect(stateText({ case: 'none', size: 'large' })).toBe('case:none;size:large')
    expect(stateText({})).toBe('')
  })

  test('reads back what it wrote, also with the signs of the codec', () => {
    const state = { 'a;b': 'c:d', 'the size': 'not started & more', имя: '100%', empty: '' }
    expect(parseState(stateText(state))).toEqual(state)
    expect(stateOf(searchOf(state))).toEqual(state)
  })

  test('leaves out a part that it cannot read', () => {
    expect(parseState('size;:large;;case:%E0%A4%A;ok:1')).toEqual({ ok: '1' })
    expect(stateOf('')).toEqual({})
    expect(stateOf('?state=')).toEqual({})
  })

  test('keeps a name of an object member as a usual key', () => {
    const state = parseState('__proto__:a;constructor:b')
    expect(Object.keys(state).sort()).toEqual(['__proto__', 'constructor'])
    expect(valueOf({}, 'constructor', ['x', 'y'])).toBe('x')
  })

  test('keeps the other parameters of the address', () => {
    expect(searchOf({ size: 'large' }, '?tab=2')).toBe('?tab=2&state=size%3Alarge')
    expect(searchOf({}, '?tab=2&state=size%3Alarge')).toBe('?tab=2')
    expect(searchOf({}, '?state=size%3Alarge')).toBe('')
  })
})

describe('valueOf', () => {
  test('gives the value of the state, or the default', () => {
    expect(valueOf({ size: 'large' }, 'size', ['small', 'large'])).toBe('large')
    expect(valueOf({ size: 'huge' }, 'size', ['small', 'large'])).toBe('small')
    expect(valueOf({}, 'size', ['small', 'large'])).toBe('small')
  })
})
