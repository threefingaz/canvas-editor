import { describe, expect, test } from 'vitest'
import type { Edit, Target } from '../../requests/format.ts'
import { tokensAt, type Token } from '../../tokens/format.ts'
import { createEditsStore } from '../edits/store.ts'
import { createScheduler } from '../issues/schedule.ts'
import { groupChanges, type Member } from '../selection/group.ts'
import {
  actionBuild,
  groupLimit,
  groupNames,
  groupReading,
  groupTitle,
  layoutBuild,
  overLimit,
  overLimitText,
  pickBuild,
  textBuild,
} from './group.ts'
import type { InspectorRow, RowState } from './model.ts'
import { sameRow, type SharedRow } from './shared.ts'

const welcomeFile = 'screens/onboarding/welcome.tsx'
const mobileFile = 'screens/onboarding/welcome-mobile.tsx'

function target(file: string, line: number, column = 7, copies = 1): Target {
  return { file, line, column, tag: 'Button', origin: 'library', element: 'button', copies, label: 'Next' }
}

function member(screenId: string, screenFile: string, width: number, at: Target): Member {
  return { screenId, screenFile, loc: `${at.file}:${at.line}:${at.column}`, width, target: at }
}

const welcome = (at: Target) => member('onboarding/welcome', welcomeFile, 1280, at)
const mobile = (at: Target) => member('onboarding/welcome-mobile', mobileFile, 390, at)

describe('overLimit', () => {
  test('a group of the limit shows its rows, and one element more does not', () => {
    expect(overLimit(2)).toBe(false)
    expect(overLimit(groupLimit)).toBe(false)
    expect(overLimit(groupLimit + 1)).toBe(true)
  })
})

// The spacing tokens of the token file: the step 2 has a value of its own in
// a narrow frame.
const narrow = '(width < 767px)'
function spacing(factor: number, media?: string): Token {
  return {
    id: `spacing.${factor}`,
    group: 'spacing',
    name: `spacing.${factor}`,
    value: `${factor * 8}px`,
    cssVar: '--spacing',
    factor,
    code: factor,
    ...(media !== undefined ? { media: [{ query: narrow, value: media }] } : {}),
  }
}
const file = [spacing(1), spacing(2, '12px'), spacing(4)]
const wide = tokensAt(file, () => false)
const small = tokensAt(file, (query) => query === narrow)
const tokenOf = (tokens: readonly Token[], id: string) => tokens.find((token) => token.id === id) as Token

const ref = (factor: number) => ({ id: `spacing.${factor}`, name: `spacing.${factor}`, code: factor })

const linked = (token: Token): RowState => ({ state: 'linked', token })
const equal = (token: Token): RowState => ({ state: 'equal', token })
const near = (token: Token | null): RowState => ({ state: 'none', nearest: token })

function gapRow(state: RowState | null, value: string, tokens: readonly Token[] = wide, extra: Partial<InspectorRow> = {}): InspectorRow {
  return {
    label: 'Gap',
    value,
    group: 'spacing',
    state,
    missing: state !== null && state.state !== 'linked' && state.state !== 'empty',
    properties: ['row-gap', 'column-gap'],
    tokens: [...tokens],
    ...extra,
  }
}

function directionRow(value: string, media?: string): InspectorRow {
  return {
    label: 'Direction',
    value,
    group: null,
    state: null,
    missing: false,
    properties: ['flex-direction'],
    tokens: [],
    ...(media !== undefined ? { media } : {}),
  }
}

function shared(...rows: InspectorRow[]): SharedRow {
  return { row: rows[0], rows, mixed: rows.some((entry) => !sameRow(entry, rows[0])) }
}

// The ids `e1`, `e2`, … in the sequence of the edits that a builder makes.
function ids(): () => string {
  let count = 0
  return () => `e${++count}`
}

const styleOf = (edit: Edit) => (edit.change.kind === 'style' ? edit.change : null)

describe('pickBuild', () => {
  test('two elements of two frame widths: each edit has the token value of its own frame', () => {
    const rows = shared(
      gapRow(linked(tokenOf(wide, 'spacing.1')), '8px', wide),
      gapRow(linked(tokenOf(small, 'spacing.1')), '8px', small),
    )
    // The pick is the token of the first frame; the second element takes the
    // token with that id from its own tokens.
    const build = pickBuild(rows, tokenOf(wide, 'spacing.2'), ids())
    const changes = groupChanges([welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))], build)
    expect(changes.map((change) => [change.screenId, change.edit.width, styleOf(change.edit)?.after])).toEqual([
      ['onboarding/welcome', 1280, { value: '16px', token: ref(2) }],
      ['onboarding/welcome-mobile', 390, { value: '12px', token: ref(2) }],
    ])
    expect(changes.map((change) => styleOf(change.edit)?.properties)).toEqual([
      ['row-gap', 'column-gap'],
      ['row-gap', 'column-gap'],
    ])
  })

  test('a pick on a mixed row gives no edit to the element that has the token already', () => {
    const rows = shared(
      gapRow(linked(tokenOf(wide, 'spacing.1')), '8px'),
      gapRow(linked(tokenOf(wide, 'spacing.2')), '16px'),
      gapRow(equal(tokenOf(wide, 'spacing.2')), '16px'),
    )
    expect(rows.mixed).toBe(true)
    const members = [12, 20, 30].map((line) => welcome(target(welcomeFile, line)))
    const changes = groupChanges(members, pickBuild(rows, tokenOf(wide, 'spacing.2'), ids()))
    // The second element is linked to the token. The third has only an equal
    // value: the pick links it.
    expect(changes.map((change) => change.edit.target?.line)).toEqual([12, 30])
    expect(styleOf(changes[0].edit)?.before).toEqual({ value: '8px', token: ref(1) })
    expect(styleOf(changes[1].edit)?.before).toEqual({ value: '16px', observed: true })
  })

  test('each edit has the `before` and the `media` of its own row', () => {
    const rows = shared(
      gapRow(near(tokenOf(wide, 'spacing.1')), '10px'),
      gapRow(linked(tokenOf(small, 'spacing.4')), '32px', small, { media: narrow }),
    )
    const build = pickBuild(rows, tokenOf(wide, 'spacing.1'), ids())
    const changes = groupChanges([welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))], build)
    expect(changes.map((change) => styleOf(change.edit))).toEqual([
      {
        kind: 'style',
        properties: ['row-gap', 'column-gap'],
        before: { value: '10px', observed: true },
        after: { value: '8px', token: ref(1) },
      },
      {
        kind: 'style',
        properties: ['row-gap', 'column-gap'],
        before: { value: '32px', token: ref(4) },
        after: { value: '8px', token: ref(1) },
        media: narrow,
      },
    ])
  })

  test('"None" takes each element to zero, and gives no edit to a zero element', () => {
    const rows = shared(
      gapRow(linked(tokenOf(wide, 'spacing.2')), '16px'),
      gapRow({ state: 'empty', token: null }, '0px'),
      gapRow(near(null), '5px'),
    )
    const members = [12, 20, 30].map((line) => welcome(target(welcomeFile, line)))
    const changes = groupChanges(members, pickBuild(rows, 'none', ids()))
    expect(changes.map((change) => [change.edit.target?.line, styleOf(change.edit)?.after])).toEqual([
      [12, { value: '0px' }],
      [30, { value: '0px' }],
    ])
  })

  test('"None" is the zero token of an element whose frame has one', () => {
    // A token with `media` values is zero only in the narrow frame: the
    // select of the first element has "None", and the second element has
    // the token in its place.
    const zero = { ...spacing(1), value: '0px' }
    const rows = shared(
      gapRow(linked(tokenOf(wide, 'spacing.2')), '16px', wide),
      gapRow(linked(tokenOf(small, 'spacing.2')), '12px', [zero, ...small.slice(1)]),
      gapRow({ state: 'empty', token: zero }, '0px', [zero, ...small.slice(1)]),
    )
    const members = [welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12)), mobile(target(mobileFile, 20))]
    const changes = groupChanges(members, pickBuild(rows, 'none', ids()))
    expect(changes.map((change) => [change.screenId, styleOf(change.edit)?.after])).toEqual([
      ['onboarding/welcome', { value: '0px' }],
      ['onboarding/welcome-mobile', { value: '0px', token: ref(1) }],
    ])
  })

  test('a row with no token of the id of the pick gives no edit', () => {
    const rows = shared(gapRow(linked(tokenOf(wide, 'spacing.1')), '8px'), gapRow(near(null), '5px', [spacing(1)]))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))]
    const changes = groupChanges(members, pickBuild(rows, tokenOf(wide, 'spacing.4'), ids()))
    expect(changes.map((change) => change.edit.target?.line)).toEqual([12])
  })

  test('a member with no row gives no edit', () => {
    const rows = shared(gapRow(linked(tokenOf(wide, 'spacing.1')), '8px'))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))]
    expect(groupChanges(members, pickBuild(rows, tokenOf(wide, 'spacing.2'), ids()))).toHaveLength(1)
  })
})

describe('actionBuild', () => {
  test('"Link" gives each element the token that its own value is equal to', () => {
    const rows = shared(
      gapRow(equal(tokenOf(wide, 'spacing.2')), '16px', wide),
      gapRow(equal(tokenOf(small, 'spacing.2')), '12px', small),
    )
    const changes = groupChanges([welcome(target(welcomeFile, 12)), mobile(target(mobileFile, 12))], actionBuild(rows, ids()))
    expect(changes.map((change) => [change.edit.id, styleOf(change.edit)?.before, styleOf(change.edit)?.after])).toEqual([
      ['e1', { value: '16px', observed: true }, { value: '16px', token: ref(2) }],
      ['e2', { value: '12px', observed: true }, { value: '12px', token: ref(2) }],
    ])
  })

  test('"Use nearest" gives each element its own nearest token', () => {
    const rows = shared(gapRow(near(tokenOf(wide, 'spacing.1')), '10px'), gapRow(near(tokenOf(wide, 'spacing.2')), '14px'))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))]
    const changes = groupChanges(members, actionBuild(rows, ids()))
    expect(changes.map((change) => styleOf(change.edit)?.after?.token?.id)).toEqual(['spacing.1', 'spacing.2'])
  })

  test('a linked row gives no edit', () => {
    const rows = shared(gapRow(linked(tokenOf(wide, 'spacing.1')), '8px'), gapRow(equal(tokenOf(wide, 'spacing.1')), '8px'))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))]
    expect(groupChanges(members, actionBuild(rows, ids())).map((change) => change.edit.target?.line)).toEqual([20])
  })
})

describe('layoutBuild', () => {
  test('a layout value goes to each element but the one that has it already', () => {
    const rows = shared(directionRow('row'), directionRow('column'), directionRow('row-reverse', narrow))
    const members = [12, 20, 30].map((line) => welcome(target(welcomeFile, line)))
    const changes = groupChanges(members, layoutBuild(rows, 'flex-direction', 'column', ids()))
    expect(changes.map((change) => [change.edit.target?.line, styleOf(change.edit)])).toEqual([
      [12, { kind: 'style', properties: ['flex-direction'], before: { value: 'row', observed: true }, after: { value: 'column' } }],
      [
        30,
        {
          kind: 'style',
          properties: ['flex-direction'],
          before: { value: 'row-reverse', observed: true },
          after: { value: 'column' },
          media: narrow,
        },
      ],
    ])
  })

  test('a value that is no keyword of the property gives no edit', () => {
    const rows = shared(directionRow('row'), directionRow('column'))
    const members = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20))]
    expect(groupChanges(members, layoutBuild(rows, 'flex-direction', 'sideways', ids()))).toEqual([])
    expect(groupChanges(members, layoutBuild(rows, 'display', 'grid', ids()))).toEqual([])
  })
})

describe('textBuild', () => {
  const ids = () => {
    let count = 0
    return () => `t${++count}`
  }
  const three = [welcome(target(welcomeFile, 12)), welcome(target(welcomeFile, 20)), mobile(target(mobileFile, 9))]
  const textsOf = (changes: readonly { screenId: string; edit: Edit }[]) =>
    changes.map(({ screenId, edit }) => [screenId, edit.target?.line, edit.change])

  test('different texts before: each element gets the text, from its own text', () => {
    const changes = groupChanges(three, textBuild(['Next', ' Continue ', 'Go on'], ' Start ', ids()))
    expect(textsOf(changes)).toEqual([
      ['onboarding/welcome', 12, { kind: 'text', before: 'Next', after: 'Start' }],
      ['onboarding/welcome', 20, { kind: 'text', before: 'Continue', after: 'Start' }],
      ['onboarding/welcome-mobile', 9, { kind: 'text', before: 'Go on', after: 'Start' }],
    ])
    expect(changes.map((change) => [change.edit.id, change.edit.width])).toEqual([
      ['t1', 1280],
      ['t2', 1280],
      ['t3', 390],
    ])
  })

  test('an element that has the text already gets no edit', () => {
    const changes = groupChanges(three, textBuild(['Next', 'Start', 'Go on'], 'Start', ids()))
    expect(textsOf(changes)).toEqual([
      ['onboarding/welcome', 12, { kind: 'text', before: 'Next', after: 'Start' }],
      ['onboarding/welcome-mobile', 9, { kind: 'text', before: 'Go on', after: 'Start' }],
    ])
    expect(groupChanges(three, textBuild(['Start', 'Start', 'Start'], 'Start'))).toEqual([])
  })

  test('an empty text gives no edit', () => {
    expect(groupChanges(three, textBuild(['Next', 'Continue', 'Go on'], ''))).toEqual([])
    expect(groupChanges(three, textBuild(['Next', 'Continue', 'Go on'], '   '))).toEqual([])
  })

  test('two elements of one place give one edit', () => {
    const copy = target(welcomeFile, 12, 7, 2)
    const changes = groupChanges(
      [welcome(copy), welcome(copy), welcome(target(welcomeFile, 20))],
      textBuild(['Next', 'Next', 'Continue'], 'Start', ids()),
    )
    expect(textsOf(changes)).toEqual([
      ['onboarding/welcome', 12, { kind: 'text', before: 'Next', after: 'Start' }],
      ['onboarding/welcome', 20, { kind: 'text', before: 'Continue', after: 'Start' }],
    ])
    expect(changes[0].edit.target?.copies).toBe(2)
  })

  test('an element with no text of its own, and one out of the list, get no edit', () => {
    const changes = groupChanges(three, textBuild(['Next', null], 'Start', ids()))
    expect(textsOf(changes)).toEqual([['onboarding/welcome', 12, { kind: 'text', before: 'Next', after: 'Start' }]])
  })

  test('the edits go into the store as one history record', () => {
    const store = createEditsStore()
    expect(store.applyAll(groupChanges(three, textBuild(['Next', 'Continue', 'Go on'], 'Start', ids())))).toBe(true)
    expect(store.get('onboarding/welcome').map((item) => item.edit.change)).toEqual([
      { kind: 'text', before: 'Next', after: 'Start' },
      { kind: 'text', before: 'Continue', after: 'Start' },
    ])
    expect(store.get('onboarding/welcome-mobile')).toHaveLength(1)
    store.undo()
    expect(store.get('onboarding/welcome')).toEqual([])
    expect(store.get('onboarding/welcome-mobile')).toEqual([])
  })
})

describe('the header of a group', () => {
  test('the names: each tag one time, with its count', () => {
    expect(groupNames(['Button', 'Typography', 'Button', 'Button'])).toBe('3 Button, Typography')
    expect(groupNames(['Button', 'Card.Header'])).toBe('Button, Card.Header')
    expect(groupNames([])).toBe('')
  })

  test('the title names the screens only when there is more than one', () => {
    expect(groupTitle(3, 1)).toBe('3 elements')
    expect(groupTitle(3, 2)).toBe('3 elements in 2 screens')
  })

  test('the message over the limit names the limit and the count', () => {
    expect(overLimitText(120)).toContain(`${groupLimit} elements or fewer; 120 are selected`)
  })
})

describe('groupReading', () => {
  // A clock whose time moves only by the readings of the elements, and whose
  // next tasks run when the test says so.
  function testClock() {
    let time = 0
    const tasks: (() => void)[] = []
    return {
      clock: { now: () => time, later: (slice: () => void) => void tasks.push(slice) },
      advance: (ms: number) => void (time += ms),
      // Runs the next task; false when there is none.
      runTask: () => {
        const task = tasks.shift()
        task?.()
        return task !== undefined
      },
    }
  }

  // A group whose elements cost 4 ms each. `log` has each reading.
  function setup(options: { holds?: () => boolean; live?: () => boolean; open?: boolean; throwAt?: string } = {}) {
    const timer = testClock()
    const log: string[] = []
    const out: { done: string[][]; failed: unknown[]; opens: number } = { done: [], failed: [], opens: 0 }
    const open = () => {
      out.opens += 1
      if (options.open === false) return null
      return {
        read: (node: string) => {
          if (node === options.throwAt) throw new Error(`${node} broke`)
          timer.advance(4)
          log.push(node)
          return node.toUpperCase()
        },
        holds: options.holds ?? (() => true),
        live: options.live ?? (() => true),
      }
    }
    const reading = (nodes: readonly string[]) =>
      groupReading(nodes, open, { done: (result) => void out.done.push(result), failed: (error) => void out.failed.push(error) })
    return { ...timer, log, out, reading, scheduler: createScheduler(timer.clock, 10) }
  }

  test('reads the elements in slices of the budget, and gives the result of each in their sequence', () => {
    const { scheduler, reading, runTask, log, out } = setup()
    scheduler.start('group', reading(['a', 'b', 'c', 'd', 'e']))
    // Nothing is read in the task of the start.
    expect(log).toEqual([])
    expect(runTask()).toBe(true)
    expect(log).toEqual(['a', 'b', 'c'])
    expect(out.done).toEqual([])
    expect(runTask()).toBe(true)
    expect(out.done).toEqual([['A', 'B', 'C', 'D', 'E']])
    expect(out.opens).toBe(1)
  })

  test('a group of no element gives an empty result', () => {
    const { scheduler, reading, runTask, out } = setup()
    scheduler.start('group', reading([]))
    runTask()
    expect(out.done).toEqual([[]])
  })

  test('a reading that does not hold starts again with a new opening', () => {
    let holds = true
    const { scheduler, reading, runTask, log, out } = setup({ holds: () => holds })
    scheduler.start('group', reading(['a', 'b', 'c', 'd']))
    runTask()
    holds = false
    runTask()
    holds = true
    while (runTask());
    expect(out.opens).toBe(2)
    expect(log.slice(0, 3)).toEqual(['a', 'b', 'c'])
    expect(log.slice(3, 6)).toEqual(['a', 'b', 'c'])
    expect(out.done).toEqual([['A', 'B', 'C', 'D']])
  })

  test('an element that is not in a live frame at the start gives no result', () => {
    const { scheduler, reading, runTask, log, out } = setup({ open: false })
    scheduler.start('group', reading(['a', 'b']))
    while (runTask());
    expect(log).toEqual([])
    expect(out.done).toEqual([])
    expect(out.failed).toEqual([])
  })

  test('a frame that goes away between two slices ends the reading with no result', () => {
    let live = true
    const { scheduler, reading, runTask, out } = setup({ live: () => live })
    scheduler.start('group', reading(['a', 'b', 'c', 'd']))
    runTask()
    live = false
    while (runTask());
    expect(out.done).toEqual([])
    expect(out.failed).toEqual([])
  })

  test('an error of a reading goes to `failed`', () => {
    const { scheduler, reading, runTask, out } = setup({ throwAt: 'b' })
    scheduler.start('group', reading(['a', 'b', 'c']))
    while (runTask());
    expect(out.done).toEqual([])
    expect(out.failed.map((error) => (error as Error).message)).toEqual(['b broke'])
  })

  test('a stopped reading gives no result, and a new start of its key reads the new elements', () => {
    const { scheduler, reading, runTask, out } = setup()
    scheduler.start('group', reading(['a', 'b', 'c', 'd']))
    runTask()
    scheduler.stop('group')
    scheduler.start('group', reading(['x', 'y']))
    while (runTask());
    expect(out.done).toEqual([['X', 'Y']])
  })
})
