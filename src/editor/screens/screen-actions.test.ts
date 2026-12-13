import { describe, expect, test } from 'vitest'
import { knownControls } from '../canvas/frame-controls.ts'
import {
  deleteSummary,
  flowsOf,
  frameAfter,
  frameItems,
  idAfter,
  keysAfter,
  menuItems,
  moveAction,
  pinProblem,
  renamePreview,
  rowPlace,
  titleProblem,
  viewAfter,
  type ActionScreen,
} from './screen-actions.ts'

const screen = (id: string, fields: Partial<ActionScreen> = {}): ActionScreen => {
  const slash = id.lastIndexOf('/')
  return { id, flow: slash === -1 ? '' : id.slice(0, slash), name: id.slice(slash + 1), title: id, links: [], ...fields }
}

// The list in the sequence of the canvas: an option after its
// base.
const list: ActionScreen[] = [
  screen('onboarding/welcome', { links: ['onboarding/workspace'] }),
  screen('onboarding/welcome-option-1', { optionOf: 'onboarding/welcome', links: ['onboarding/workspace'] }),
  screen('onboarding/welcome-mobile'),
  screen('onboarding/workspace'),
  screen('onboarding/workspace-option-1', { optionOf: 'onboarding/workspace', links: ['onboarding/workspace'] }),
  screen('onboarding/done', { links: ['onboarding/workspace-option-1'] }),
  screen('billing/plans', { error: 'Unexpected token' }),
]

const labels = (items: ReturnType<typeof menuItems>) => items.map((item) => [item.action, item.off])

describe('rowPlace', () => {
  test('counts the base screens of the row at each width, in the sequence of the list', () => {
    expect(rowPlace(list, 'onboarding/welcome')).toEqual({ index: 0, count: 4 })
    expect(rowPlace(list, 'onboarding/workspace')).toEqual({ index: 2, count: 4 })
    expect(rowPlace(list, 'onboarding/done')).toEqual({ index: 3, count: 4 })
    expect(rowPlace(list, 'billing/plans')).toEqual({ index: 0, count: 1 })
  })

  test('an option and an unknown id have no place', () => {
    expect(rowPlace(list, 'onboarding/welcome-option-1')).toBeNull()
    expect(rowPlace(list, 'onboarding/nothing')).toBeNull()
  })
})

describe('menuItems', () => {
  test('a base screen has each action; a move at the end of the row is off', () => {
    expect(labels(menuItems(list, 'onboarding/welcome'))).toEqual([
      ['rename', null],
      ['title', null],
      ['flow', null],
      ['left', 'The screen is the first of its row'],
      ['right', null],
      ['delete', null],
    ])
    expect(menuItems(list, 'onboarding/done').find((item) => item.action === 'right')?.off).toBe('The screen is the last of its row')
    expect(menuItems(list, 'onboarding/welcome').map((item) => item.label)).toEqual([
      'Rename…',
      'Change the title…',
      'Move to flow…',
      'Move left',
      'Move right',
      'Delete…',
    ])
  })

  // The tool has no file to move there, and the server refuses the others.
  test('a screen of an app with its own router has only its move in the row', () => {
    const own = list.map((item) => ({ ...item, path: `/${item.id}` }))
    expect(labels(menuItems(own, 'onboarding/welcome'))).toEqual([
      ['left', 'The screen is the first of its row'],
      ['right', null],
    ])
  })

  test('an option has no move in the row and stays in its flow', () => {
    expect(labels(menuItems(list, 'onboarding/workspace-option-1'))).toEqual([
      ['rename', null],
      ['title', null],
      ['flow', 'An option stays in the flow of its base'],
      ['delete', null],
    ])
  })

  test('a file with an error can only be deleted', () => {
    const items = menuItems(list, 'billing/plans')
    expect(items.filter((item) => item.off === null).map((item) => item.action)).toEqual(['delete'])
    expect(items.find((item) => item.action === 'rename')?.off).toBe('The screen file has an error: fix it first')
  })

  test('an unknown screen has no menu', () => {
    expect(menuItems(list, 'onboarding/nothing')).toEqual([])
  })
})

describe('moveAction', () => {
  test('gives the next position in the row', () => {
    expect(moveAction(list, 'onboarding/workspace', -1)).toEqual({ action: 'reorder', screen: 'onboarding/workspace', to: 1 })
    expect(moveAction(list, 'onboarding/workspace', 1)).toEqual({ action: 'reorder', screen: 'onboarding/workspace', to: 3 })
  })

  test('none at the end of the row, and none for an option', () => {
    expect(moveAction(list, 'onboarding/welcome', -1)).toBeNull()
    expect(moveAction(list, 'onboarding/done', 1)).toBeNull()
    expect(moveAction(list, 'onboarding/workspace-option-1', 1)).toBeNull()
  })
})

describe('renamePreview', () => {
  test('the options follow the new name', () => {
    expect(renamePreview(list, 'onboarding/workspace', { flow: 'onboarding', name: 'team' })).toEqual({
      id: 'onboarding/team',
      changes: [
        { from: 'onboarding/workspace', to: 'onboarding/team' },
        { from: 'onboarding/workspace-option-1', to: 'onboarding/team-option-1' },
      ],
      problem: null,
    })
  })

  test('a move to a different flow takes the group with it', () => {
    const preview = renamePreview(list, 'onboarding/welcome', { flow: 'start', name: 'welcome' })
    expect(preview.id).toBe('start/welcome')
    expect(preview.changes).toEqual([
      { from: 'onboarding/welcome', to: 'start/welcome' },
      { from: 'onboarding/welcome-option-1', to: 'start/welcome-option-1' },
    ])
    expect(preview.problem).toBeNull()
  })

  test('refuses an id that exists, also for a member', () => {
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: 'done' }).problem).toBe(
      "A screen with the id 'onboarding/done' exists",
    )
    const withTaken = [...list, screen('onboarding/team-option-1')]
    expect(renamePreview(withTaken, 'onboarding/workspace', { flow: 'onboarding', name: 'team' }).problem).toBe(
      "A screen with the id 'onboarding/team-option-1' exists",
    )
  })

  test('refuses a flow or an id that differs from one that exists only in its case, as the server does', () => {
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'Onboarding', name: 'hello' }).problem).toMatch(/^The flow 'onboarding' exists/)
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: 'Done' }).problem).toBe(
      "A screen with the id 'onboarding/done' exists",
    )
    // A screen may change only the case of its own name.
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: 'Welcome' }).problem).toBeNull()
  })

  test('refuses a name or a flow that is not valid, the same id, and an option in a different flow', () => {
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: '' }).problem).toBe('The name is empty')
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: 'a b' }).problem).toMatch(/is not a valid name/)
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'a//b', name: 'welcome' }).problem).toMatch(/is not a valid flow/)
    expect(renamePreview(list, 'onboarding/welcome', { flow: 'onboarding', name: 'welcome' }).problem).toBe(
      'This is the id of the screen now',
    )
    expect(renamePreview(list, 'onboarding/workspace-option-1', { flow: 'other', name: 'x' }).problem).toBe(
      'An option stays in the flow of its base',
    )
  })

  test('a screen in the screens folder itself', () => {
    expect(renamePreview(list, 'onboarding/done', { flow: '', name: 'done' })).toMatchObject({ id: 'done', problem: null })
  })
})

describe('deleteSummary', () => {
  test('names the options that go with the screen, and the screens that link to them', () => {
    const summary = deleteSummary(list, 'onboarding/workspace')
    expect(summary.members.map((item) => item.id)).toEqual(['onboarding/workspace-option-1'])
    // The option links to its base, but goes with it.
    expect(summary.linkedBy.map((item) => item.id)).toEqual(['onboarding/welcome', 'onboarding/welcome-option-1', 'onboarding/done'])
  })

  test('a screen with no group and no link', () => {
    expect(deleteSummary(list, 'onboarding/welcome-mobile')).toEqual({ members: [], linkedBy: [] })
  })
})

describe('titleProblem', () => {
  test('refuses an empty title and the same title', () => {
    expect(titleProblem('  ', 'Welcome')).toBe('The title is empty')
    expect(titleProblem('Welcome', 'Welcome')).toBe('This is the title of the screen now')
    expect(titleProblem('Hello "you"', 'Welcome')).toBeNull()
  })
})

describe('flowsOf', () => {
  test('each flow one time, in the sequence of the list', () => {
    expect(flowsOf(list)).toEqual(['onboarding', 'billing'])
  })
})

describe('viewAfter', () => {
  const changes = [
    { from: 'a/one', to: 'a/two' },
    { from: 'a/gone', to: null },
    { from: null, to: 'a/back' },
  ]

  test('the listed frame follows the new id of its screen with its combination and its width, or clears when it was deleted', () => {
    expect(frameAfter(changes, 'a/one')).toBe('a/two')
    expect(frameAfter(changes, 'a/one?w=390&state=people%3Anone')).toBe('a/two?w=390&state=people%3Anone')
    expect(frameAfter(changes, 'a/gone?w=390')).toBeNull()
    // An action that moves no id (a new title, a new frame) keeps the frame.
    expect(frameAfter(changes, 'a/other?state=people%3Anone')).toBe('a/other?state=people%3Anone')
  })

  test('the view of one frame and the frames for now follow the new id; a deleted one goes', () => {
    expect(['a/one', 'a/gone', 'a/other'].map((id) => idAfter(changes, id))).toEqual(['a/two', null, 'a/other'])
    const visits = new Map([['a/one', 1], ['a/gone', 2], ['a/other', 3]])
    expect([...keysAfter(changes, visits)]).toEqual([['a/two', 1], ['a/other', 3]])
  })

  test('the selection and the bubble of a moved or deleted screen clear', () => {
    expect(viewAfter(changes, { selected: ['a/one'], bubble: 'a/gone' })).toEqual({
      dropSelection: ['a/one'],
      closeBubble: true,
    })
    expect(viewAfter(changes, { selected: ['a/other'], bubble: 'a/other' })).toEqual({
      dropSelection: [],
      closeBubble: false,
    })
  })

  test('of a group of more than one screen, only the elements of the moved screens go', () => {
    const selected = ['a/one', 'a/other', 'a/one', 'a/gone', 'a/back']
    expect(viewAfter(changes, { selected, bubble: null }).dropSelection).toEqual(['a/one', 'a/gone'])
    expect(viewAfter(changes, { selected: ['a/other', 'a/back'], bubble: null }).dropSelection).toEqual([])
    expect(viewAfter(changes, { selected: [], bubble: null }).dropSelection).toEqual([])
  })
})

describe('frameItems', () => {
  const actions = (kind: 'main' | 'value' | 'visit' | 'pin', error?: string) => frameItems({ kind, error }).map((item) => item.action)

  test('each frame can make a new one; a pinned one goes away, and one that is there only for now can stay', () => {
    expect(actions('main')).toEqual(['add-frame'])
    expect(actions('value')).toEqual(['add-frame'])
    expect(actions('visit')).toEqual(['add-frame', 'keep-frame'])
    expect(actions('pin')).toEqual(['add-frame', 'remove-frame'])
  })

  test('a file with an error has none', () => {
    expect(actions('main', 'no meta')).toEqual([])
  })
})

describe('pinProblem', () => {
  const entry = { id: 'a/one', flow: 'a', name: 'one', title: 'One', width: 1440, file: 'src/screens/a/one.tsx', links: [], pins: [{ state: {}, width: 390 }] }
  const controls = knownControls([
    {
      state: {},
      controls: [
        { name: 'list', values: ['full', 'empty'] },
        { name: 'theme', values: ['light', 'dark'] },
      ],
    },
  ])

  test('a new combination or a new width is fine', () => {
    expect(pinProblem(entry, { state: { list: 'empty', theme: 'dark' }, width: 1440 }, controls)).toBeNull()
    expect(pinProblem(entry, { state: {}, width: 1024 }, controls)).toBeNull()
  })

  test('a frame that the canvas has already', () => {
    const there = 'The canvas has this frame already: choose a different value or width'
    expect(pinProblem(entry, { state: {}, width: 1440 }, controls)).toBe(there)
    expect(pinProblem(entry, { state: { list: 'empty' }, width: 1440 }, controls)).toBe(there)
    expect(pinProblem(entry, { state: {}, width: 390 }, controls)).toBe(there)
  })

  test('a width that is no width, and a screen that is gone', () => {
    for (const width of [0, 199, 4001, 390.5, Number.NaN]) {
      expect(pinProblem(entry, { state: {}, width }, controls)).toBe('The width is a whole number from 200 to 4000')
    }
    expect(pinProblem(undefined, { state: {}, width: 390 }, controls)).toBe('The screen is no longer in the list')
  })
})
