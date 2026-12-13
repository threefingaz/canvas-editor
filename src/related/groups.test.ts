import { describe, expect, test } from 'vitest'
import { optionTotals, isBase, optionsOf, screenGroups, takesOptions, type RelatedScreen, type ScreenGroup } from './groups.ts'

// A plain screen: the flow is the path before the last `/`.
function screen(id: string, optionOf?: string): RelatedScreen {
  const slash = id.lastIndexOf('/')
  return { id, flow: slash === -1 ? '' : id.slice(0, slash), ...(optionOf === undefined ? {} : { optionOf }) }
}

// The ids of each group: the base, then its options.
const shape = (groups: ScreenGroup[]) => groups.map((group) => [group.screen.id, ...group.options.map((option) => option.id)])

const list = [
  screen('a/welcome'),
  screen('a/welcome-option-2', 'a/welcome'),
  screen('a/workspace'),
  screen('a/welcome-option-1', 'a/welcome'),
]

test('isBase is false for an option', () => {
  expect(list.slice(0, 2).map(isBase)).toEqual([true, false])
})

test('optionsOf gives the options of one screen in the order of the list', () => {
  expect(optionsOf(list, 'a/welcome').map((s) => s.id)).toEqual(['a/welcome-option-2', 'a/welcome-option-1'])
  expect(optionsOf(list, 'a/workspace')).toEqual([])
})

test('optionTotals gives the count of the options of each screen that has options', () => {
  expect(optionTotals(list)).toEqual(new Map([['a/welcome', 2]]))
  expect(optionTotals([screen('a/welcome')])).toEqual(new Map())
})

describe('screenGroups', () => {
  test('gives no group for an empty list', () => {
    expect(screenGroups([])).toEqual([])
  })

  test('one group for each base, in the order of the list, with the screens as they are', () => {
    const groups = screenGroups(list)
    expect(shape(groups)).toEqual([['a/welcome', 'a/welcome-option-2', 'a/welcome-option-1'], ['a/workspace']])
    expect(groups[0].screen).toBe(list[0])
  })

  test('a relation that breaks the rules of the list is a group of its own, at its place', () => {
    const screens = [
      screen('a/lost-option-1', 'a/lost'),
      screen('a/welcome'),
      screen('a/welcome-option-1', 'a/welcome'),
      screen('a/welcome-option-1-option-1', 'a/welcome-option-1'),
      screen('a/self', 'a/self'),
      screen('b/other', 'a/welcome'),
    ]
    expect(shape(screenGroups(screens))).toEqual([
      ['a/lost-option-1'],
      ['a/welcome', 'a/welcome-option-1'],
      ['a/welcome-option-1-option-1'],
      ['a/self'],
      ['b/other'],
    ])
  })
})

describe('takesOptions', () => {
  test('a base screen with a file only: not an option, and not a screen of an app with its own router', () => {
    expect(takesOptions({})).toBe(true)
    expect(takesOptions({ optionOf: 'a/welcome' })).toBe(false)
    expect(takesOptions({ path: '/clients' })).toBe(false)
  })
})
