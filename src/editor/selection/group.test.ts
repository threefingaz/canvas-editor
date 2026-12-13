import { describe, expect, test } from 'vitest'
import type { Edit, Target } from '../../requests/format.ts'
import { createEditsStore } from '../edits/store.ts'
import { frameIdOf } from '../canvas/frame-id.ts'
import { commentEdit, optionsEdit, removeEdit } from '../inspector/edit.ts'
import {
  groupBlock,
  groupChanges,
  mergesWith,
  noPlaceInGroup,
  optionsTotal,
  placeCount,
  screenNotListed,
  type GroupBuild,
  type Member,
} from './group.ts'

const welcomeFile = 'screens/onboarding/welcome.tsx'
const mobileFile = 'screens/onboarding/welcome-mobile.tsx'
const cardFile = 'components/PlanCard.tsx'

function target(file: string, line: number, column = 7, copies = 1): Target {
  return { file, line, column, tag: 'Button', origin: 'library', element: 'button', copies, label: 'Next' }
}

function member(screenId: string, screenFile: string, width: number, at: Target): Member {
  return { screenId, screenFile, loc: `${at.file}:${at.line}:${at.column}`, width, target: at }
}

const welcome = (at: Target) => member('onboarding/welcome', welcomeFile, 1280, at)
const mobile = (at: Target) => member('onboarding/welcome-mobile', mobileFile, 390, at)

// An edit whose id names the member that built it.
const remove: GroupBuild = (index, at, width) => removeEdit(at, width, `e${index}`)

// A style edit of a target, from the value `0px`.
function style(at: Target, properties: string[], value: string, id: string): Edit {
  return { id, target: at, width: 1280, change: { kind: 'style', properties, before: { value: '0px' }, after: { value } } }
}

describe('the frames of one screen', () => {
  const empty = frameIdOf('onboarding/welcome', { list: 'empty' })
  const narrow = frameIdOf('onboarding/welcome', {}, { width: 390 })
  const inFrame = (frameId: string, at: Target) => member(frameId, welcomeFile, 1280, at)

  test('an element in two combinations is one place with one edit', () => {
    const at = target(welcomeFile, 12)
    const members = [inFrame(empty, at), welcome(at), inFrame(narrow, target(welcomeFile, 20))]
    expect(groupChanges(members, remove).map((change) => [change.screenId, change.edit.id])).toEqual([
      [empty, 'e0'],
      [narrow, 'e2'],
    ])
    expect(placeCount(members.map(({ screenId, loc }) => ({ screenId, loc, own: false })))).toBe(2)
  })

  test('an own component with an open edit gets the next edit from a frame of that screen', () => {
    const inCard = target(cardFile, 8)
    const members = [mobile(inCard), inFrame(empty, inCard), inFrame(narrow, inCard)]
    const asked: string[] = []
    const open = (screenId: string) => {
      asked.push(screenId)
      return screenId === 'onboarding/welcome'
    }
    expect(groupChanges(members, remove, open).map((change) => [change.screenId, change.edit.id])).toEqual([[empty, 'e1']])
    // The edits are by screen: the test of an open edit gets no id of a frame.
    expect(new Set(asked)).toEqual(new Set(['onboarding/welcome-mobile', 'onboarding/welcome']))
    const later: GroupBuild = (index, at, width) => (index === 1 ? null : removeEdit(at, width, `e${index}`))
    expect(groupChanges(members, later, open).map((change) => change.screenId)).toEqual([narrow])
  })
})

describe('groupChanges', () => {
  test('gives one edit for each element, in the sequence of the members', () => {
    const changes = groupChanges([welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))], remove)
    expect(changes.map((change) => [change.screenId, change.edit.id, change.edit.target?.line])).toEqual([
      ['onboarding/welcome', 'e0', 12],
      ['onboarding/welcome', 'e1', 20],
    ])
  })

  test('two copies of one place give one edit', () => {
    const copy = target(welcomeFile, 12, 7, 2)
    const changes = groupChanges([welcome(copy), welcome(copy), welcome(target(welcomeFile, 20))], remove)
    expect(changes.map((change) => change.edit.id)).toEqual(['e0', 'e2'])
    expect(changes[0].edit.target).toEqual(copy)
  })

  test('a null edit is left out', () => {
    const build: GroupBuild = (index, at, width) => (index === 1 ? null : removeEdit(at, width, `e${index}`))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20)), welcome(target(welcomeFile, 30))]
    expect(groupChanges(members, build).map((change) => change.edit.id)).toEqual(['e0', 'e2'])
    expect(groupChanges(members, () => null)).toEqual([])
  })

  test('a place with a null edit stays free: a later copy of it can give the edit', () => {
    const calls: number[] = []
    const none: GroupBuild = (index) => {
      calls.push(index)
      return null
    }
    const copy = target(welcomeFile, 12, 7, 2)
    expect(groupChanges([welcome(copy), welcome(copy)], none)).toEqual([])
    expect(calls).toEqual([0, 1])
    const second: GroupBuild = (index, at, width) => (index === 0 ? null : removeEdit(at, width, `e${index}`))
    expect(groupChanges([welcome(copy), welcome(copy), welcome(copy)], second).map((change) => change.edit.id)).toEqual(['e1'])
  })

  // The first screen has the picked token already (a null edit), the second
  // one does not: the place of the component still gets its edit.
  test('a place of an own component gets its edit from the first screen that gives one', () => {
    const inCard = target(cardFile, 8)
    const build: GroupBuild = (index, at, width) => (index === 0 ? null : removeEdit(at, width, `e${index}`))
    const changes = groupChanges([welcome(inCard), mobile(inCard), mobile(inCard)], build)
    expect(changes.map((change) => [change.screenId, change.edit.id, change.edit.width])).toEqual([
      ['onboarding/welcome-mobile', 'e1', 390],
    ])
  })

  // The first change of the group made the edit of the place in the first
  // screen, and only that screen shows it. The same pick again is a null edit
  // there: the second screen gives no second edit of the same line.
  test('a place of an own component with an open edit in a screen gets no edit in a different screen', () => {
    const inCard = target(cardFile, 8)
    const store = createEditsStore()
    const open = (screenId: string, edit: Edit) => mergesWith(store.get(screenId), edit)
    const members = [welcome(inCard), mobile(inCard)]
    expect(store.applyAll(groupChanges(members, remove, open))).toBe(true)
    const again: GroupBuild = (index, at, width) => (index === 0 ? null : removeEdit(at, width, `e${index}`))
    expect(groupChanges(members, again, open)).toEqual([])
    expect(store.get('onboarding/welcome-mobile')).toEqual([])
  })

  test('the edit of such a place goes to the screen with the open edit, not to the first screen of the group', () => {
    const inCard = target(cardFile, 8)
    const open = (screenId: string) => screenId === 'onboarding/welcome-mobile'
    const changes = groupChanges([welcome(inCard), mobile(inCard), mobile(inCard)], remove, open)
    expect(changes.map((change) => [change.screenId, change.edit.id])).toEqual([['onboarding/welcome-mobile', 'e1']])
    const second: GroupBuild = (index, at, width) => (index === 1 ? null : removeEdit(at, width, `e${index}`))
    expect(groupChanges([welcome(inCard), mobile(inCard), mobile(inCard)], second, open).map((change) => change.edit.id)).toEqual(['e2'])
  })

  test('an open edit of a place in a screen file takes no place of a different screen', () => {
    const members = [welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))]
    expect(groupChanges(members, remove, (screenId) => screenId === 'onboarding/welcome')).toHaveLength(2)
  })

  // The first screen has a comment on the place and an edit of a different
  // property, and the picked value already: the second screen still gives
  // the edit of the place.
  test('an item of the place that the edit does not merge with takes the place for no screen', () => {
    const inCard = target(cardFile, 8)
    const store = createEditsStore()
    store.apply('onboarding/welcome', commentEdit(inCard, 1280, 'Make it smaller', 'c1'))
    store.apply('onboarding/welcome', style(inCard, ['color'], 'blue', 's1'))
    const open = (screenId: string, edit: Edit) => mergesWith(store.get(screenId), edit)
    const pick: GroupBuild = (index, at) => (index === 0 ? null : style(at, ['padding-top'], '8px', `e${index}`))
    const members = [welcome(inCard), mobile(inCard)]
    const changes = groupChanges(members, pick, open)
    expect(changes.map((change) => [change.screenId, change.edit.id])).toEqual([['onboarding/welcome-mobile', 'e1']])
    // The next pick of that property merges in the second screen, also when
    // the first screen gives an edit.
    expect(store.applyAll(changes)).toBe(true)
    const next: GroupBuild = (index, at) => style(at, ['padding-top'], '16px', `n${index}`)
    expect(groupChanges(members, next, open).map((change) => [change.screenId, change.edit.id])).toEqual([
      ['onboarding/welcome-mobile', 'n1'],
    ])
  })

  test('mergesWith: an item of the place with a preview, of the same kind and property', () => {
    const inCard = target(cardFile, 8)
    const item = { edit: removeEdit(inCard, 1280, 'e0') }
    const again = removeEdit(inCard, 390, 'e1')
    expect(mergesWith([item], again)).toBe(true)
    expect(mergesWith([item], removeEdit(target(cardFile, 9), 390, 'e1'))).toBe(false)
    expect(mergesWith([{ ...item, stale: true }], again)).toBe(false)
    expect(mergesWith([{ edit: { ...item.edit, reply: { status: 'unclear', text: 'No' } } }], again)).toBe(false)
    expect(mergesWith([], again)).toBe(false)
    // A comment and an `options` item never merge.
    const comment = commentEdit(inCard, 1280, 'Duplicate', 'c1')
    expect(mergesWith([item], comment)).toBe(false)
    expect(mergesWith([{ edit: comment }], commentEdit(inCard, 390, 'Duplicate', 'c2'))).toBe(false)
    expect(mergesWith([{ edit: comment }], again)).toBe(false)
    // A style edit merges with a style edit of one of its properties.
    const padding = { edit: style(inCard, ['padding-top', 'padding-bottom'], '8px', 's1') }
    expect(mergesWith([padding], style(inCard, ['padding-top'], '16px', 's2'))).toBe(true)
    expect(mergesWith([padding], style(inCard, ['color'], 'blue', 's2'))).toBe(false)
    expect(mergesWith([padding], again)).toBe(false)
  })

  test('each edit has the screen and the width of its own element', () => {
    const changes = groupChanges([welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))], remove)
    expect(changes.map((change) => [change.screenId, change.edit.width, change.edit.target?.file])).toEqual([
      ['onboarding/welcome', 1280, welcomeFile],
      ['onboarding/welcome-mobile', 390, mobileFile],
    ])
  })

  test('the same line and column in two screen files are two places', () => {
    const changes = groupChanges([welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))], remove)
    expect(changes).toHaveLength(2)
  })

  test('one place of an own component in two screens gives one edit in the first screen', () => {
    const inCard = target(cardFile, 8)
    const changes = groupChanges([mobile(inCard), welcome(inCard), welcome(target(welcomeFile, 12))], remove)
    expect(changes.map((change) => [change.screenId, change.edit.id, change.edit.width])).toEqual([
      ['onboarding/welcome-mobile', 'e0', 390],
      ['onboarding/welcome', 'e2', 1280],
    ])
    expect(changes[0].edit.target?.file).toBe(cardFile)
  })

  test('two places of an own component are two edits', () => {
    const changes = groupChanges([welcome(target(cardFile, 8)), mobile(target(cardFile, 9))], remove)
    expect(changes.map((change) => change.screenId)).toEqual(['onboarding/welcome', 'onboarding/welcome-mobile'])
  })

  test('the changes go into the edits store as one history record', () => {
    const store = createEditsStore()
    const inCard = target(cardFile, 8)
    const members = [welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12)), welcome(inCard), mobile(inCard)]
    expect(store.applyAll(groupChanges(members, remove))).toBe(true)
    const idsOf = (screenId: string) => store.get(screenId).map((item: { edit: Edit }) => item.edit.id)
    expect(idsOf('onboarding/welcome')).toEqual(['e0', 'e2'])
    expect(idsOf('onboarding/welcome-mobile')).toEqual(['e1'])
    store.undo()
    expect(store.screens()).toEqual({})
  })
})

describe('groupChanges with a request for options', () => {
  const members = [welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 9))]
  const ask = (count: number, note = ''): GroupBuild => {
    let next = 0
    return (_, at, width) => optionsEdit(at, width, count, note, `o${next++}`)
  }

  test('gives one options item for each element, with its own target and width', () => {
    const change = { kind: 'options', count: 3, note: 'shorter labels' }
    expect(groupChanges(members, ask(3, '  shorter labels '))).toEqual([
      { screenId: 'onboarding/welcome', edit: { id: 'o0', target: members[0].target, width: 1280, change } },
      { screenId: 'onboarding/welcome-mobile', edit: { id: 'o1', target: members[1].target, width: 390, change } },
    ])
  })

  test('a count out of range gives no edit', () => {
    expect(groupChanges(members, ask(0))).toEqual([])
    expect(groupChanges(members, ask(11))).toEqual([])
    expect(groupChanges(members, ask(2.5))).toEqual([])
  })

  test('two copies of one place give one item', () => {
    const copy = target(welcomeFile, 12, 7, 2)
    expect(groupChanges([welcome(copy), welcome(copy)], ask(5))).toHaveLength(1)
  })

  test('the items go to the store in one step of the history', () => {
    const store = createEditsStore()
    expect(store.applyAll(groupChanges(members, ask(3)))).toBe(true)
    expect(store.get('onboarding/welcome').map((item) => item.edit.change.kind)).toEqual(['options'])
    expect(store.get('onboarding/welcome-mobile').map((item) => item.edit.change.kind)).toEqual(['options'])
    store.undo()
    expect(store.get('onboarding/welcome')).toEqual([])
    expect(store.get('onboarding/welcome-mobile')).toEqual([])
  })
})

describe('optionsTotal', () => {
  test('says the elements, the options of each, and the option screens', () => {
    expect(optionsTotal(3, 3)).toBe('3 elements × 3 options: 9 option screens')
    expect(optionsTotal(2, 10)).toBe('2 elements × 10 options: 20 option screens')
  })

  test('uses the word of one for a count of one', () => {
    expect(optionsTotal(2, 1)).toBe('2 elements × 1 option: 2 option screens')
    expect(optionsTotal(1, 1)).toBe('1 element × 1 option: 1 option screen')
  })
})

describe('groupBlock', () => {
  const keep = 'The screen has an open request to keep an option. Apply or discard it first.'

  test('a group whose screens take edits and whose elements have a place is not blocked', () => {
    expect(groupBlock([{ title: 'Welcome', block: null, listed: true }, { title: 'Workspace', block: null, listed: true }], true)).toBeNull()
    expect(groupBlock([], true)).toBeNull()
  })

  test('one blocked screen blocks the group, with the title of that screen', () => {
    const blocks = [{ title: 'Welcome', block: null, listed: true }, { title: 'Workspace', block: keep, listed: true }]
    expect(groupBlock(blocks, true)).toBe(`Workspace: ${keep}`)
  })

  test('with two blocked screens the reason names the first', () => {
    const blocks = [{ title: 'Welcome', block: keep, listed: true }, { title: 'Workspace', block: keep, listed: true }]
    expect(groupBlock(blocks, true)).toBe(`Welcome: ${keep}`)
  })

  test('an element with no place in the code blocks the group, before the reason of a screen', () => {
    expect(groupBlock([{ title: 'Welcome', block: null, listed: true }], false)).toBe(noPlaceInGroup)
    expect(groupBlock([{ title: 'Welcome', block: keep, listed: true }], false)).toBe(noPlaceInGroup)
  })
})

describe('groupBlock of a screen that left the list', () => {
  test('blocks the group, with the title of that screen', () => {
    const blocks = [
      { title: 'Welcome', block: null, listed: true },
      { title: 'onboarding/old', block: null, listed: false },
    ]
    expect(groupBlock(blocks, true)).toBe(`onboarding/old: ${screenNotListed}`)
  })
})

describe('placeCount', () => {
  const place = (screenId: string, loc: string, own = false) => ({ screenId, loc, own })

  test('counts each place one time: two copies of a place are one', () => {
    expect(placeCount([place('a', 'x:1:1'), place('a', 'x:1:1'), place('a', 'x:2:1')])).toBe(2)
    expect(placeCount([])).toBe(0)
  })

  test('the same location in two screens is two places, and one for an own component', () => {
    expect(placeCount([place('a', 'x:1:1'), place('b', 'x:1:1')])).toBe(2)
    expect(placeCount([place('a', 'c:1:1', true), place('b', 'c:1:1', true)])).toBe(1)
  })

  test('is the count of the changes of the group', () => {
    const inCard = target(cardFile, 8)
    const copy = target(welcomeFile, 12, 7, 2)
    const members = [welcome(copy), welcome(copy), welcome(inCard), mobile(inCard), mobile(target(mobileFile, 12))]
    const places = members.map((entry) => ({ screenId: entry.screenId, loc: entry.loc, own: entry.target.file !== entry.screenFile }))
    expect(placeCount(places)).toBe(groupChanges(members, remove).length)
  })
})
