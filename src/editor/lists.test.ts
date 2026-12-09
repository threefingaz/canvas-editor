import { describe, expect, test } from 'vitest'
import { cached, groupBy } from './lists.ts'

describe('groupBy', () => {
  test('gives the entries of each key, in the sequence of the first entry of each key', () => {
    const groups = groupBy(['b1', 'a1', 'b2', 'c1', 'a2'], (entry) => entry[0])
    expect([...groups]).toEqual([
      ['b', ['b1', 'b2']],
      ['a', ['a1', 'a2']],
      ['c', ['c1']],
    ])
  })

  test('an empty list gives no key', () => {
    expect(groupBy([], () => 'a').size).toBe(0)
  })

  test('a key can be an object', () => {
    const one = {}
    const two = {}
    const groups = groupBy([{ of: one }, { of: two }, { of: one }], (entry) => entry.of)
    expect(groups.get(one)).toHaveLength(2)
    expect(groups.get(two)).toHaveLength(1)
  })
})

describe('cached', () => {
  test('makes the value of a key one time', () => {
    const map = new Map<string, number>()
    let made = 0
    const make = () => ++made
    expect(cached(map, 'a', make)).toBe(1)
    expect(cached(map, 'a', make)).toBe(1)
    expect(cached(map, 'b', make)).toBe(2)
    expect(made).toBe(2)
  })

  test('keeps a value that is undefined or null', () => {
    const map = new Map<string, null>()
    let made = 0
    const make = () => {
      made += 1
      return null
    }
    cached(map, 'a', make)
    cached(map, 'a', make)
    expect(made).toBe(1)
  })
})
