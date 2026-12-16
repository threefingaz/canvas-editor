import { describe, expect, test } from 'vitest'
import type { Edit, Target } from '../../requests/format.ts'
import { commentAfter, commentOff, commentRows, controlChanges, defaultCombination, latestRead, type CommentSessionState } from './session.ts'

describe('commentAfter: the session of the comment mode', () => {
  const loading: CommentSessionState = { mode: 'loading', screen: null }
  const on: CommentSessionState = { mode: 'on', screen: 'a/one' }

  test('a toggle loads the layer, and the session starts on the screen of the page at the load', () => {
    expect(commentAfter(commentOff, { type: 'toggle', screen: 'a/one' })).toEqual({ state: loading, effects: ['load'] })
    expect(commentAfter(loading, { type: 'loaded', screen: 'a/two' })).toEqual({ state: { mode: 'on', screen: 'a/two' }, effects: ['start'] })
  })

  test('a page that is no screen takes no toggle, and a load that ends there starts nothing', () => {
    expect(commentAfter(commentOff, { type: 'toggle', screen: null })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(loading, { type: 'loaded', screen: null })).toEqual({ state: commentOff, effects: [] })
  })

  test('a toggle or Escape during the load cancels it, and a late load then changes nothing', () => {
    expect(commentAfter(loading, { type: 'toggle', screen: 'a/one' })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(loading, { type: 'leave' })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(commentOff, { type: 'loaded', screen: 'a/one' })).toEqual({ state: commentOff, effects: [] })
  })

  test('a second toggle that loads again gives one session: the second load changes nothing', () => {
    let state = commentAfter(commentOff, { type: 'toggle', screen: 'a/one' }).state
    state = commentAfter(state, { type: 'toggle', screen: 'a/one' }).state
    state = commentAfter(state, { type: 'toggle', screen: 'a/one' }).state
    const first = commentAfter(state, { type: 'loaded', screen: 'a/one' })
    expect(first.effects).toEqual(['start'])
    expect(commentAfter(first.state, { type: 'loaded', screen: 'a/one' })).toEqual({ state: first.state, effects: [] })
  })

  test('a load that failed ends the mode, and the next toggle loads again', () => {
    expect(commentAfter(loading, { type: 'failed' })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(commentOff, { type: 'toggle', screen: 'a/one' })).toEqual({ state: loading, effects: ['load'] })
    // A failure after a cancel, or of a load that a session already has, changes nothing.
    expect(commentAfter(commentOff, { type: 'failed' })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(on, { type: 'failed' })).toEqual({ state: on, effects: [] })
  })

  test('a toggle and Escape stop the session', () => {
    expect(commentAfter(on, { type: 'toggle', screen: 'a/one' })).toEqual({ state: commentOff, effects: ['stop'] })
    expect(commentAfter(on, { type: 'leave' })).toEqual({ state: commentOff, effects: ['stop'] })
    expect(commentAfter(commentOff, { type: 'leave' })).toEqual({ state: commentOff, effects: [] })
  })

  test('the session follows the screen of the address: a new screen starts a new one, a page that is no screen ends it', () => {
    expect(commentAfter(on, { type: 'address', screen: 'a/one' })).toEqual({ state: on, effects: [] })
    expect(commentAfter(on, { type: 'address', screen: 'a/two' })).toEqual({ state: loading, effects: ['stop', 'load'] })
    expect(commentAfter(on, { type: 'address', screen: null })).toEqual({ state: commentOff, effects: ['stop'] })
    // Off, or while it loads, the address changes nothing: the load reads the screen.
    expect(commentAfter(commentOff, { type: 'address', screen: 'a/two' })).toEqual({ state: commentOff, effects: [] })
    expect(commentAfter(loading, { type: 'address', screen: 'a/two' })).toEqual({ state: loading, effects: [] })
  })
})

test('latestRead: only the answer of the last read counts', () => {
  const reads = latestRead()
  const first = reads.ask()
  const second = reads.ask()
  expect(reads.holds(first)).toBe(false)
  expect(reads.holds(second)).toBe(true)
  // A second watch has its own sequence.
  expect(latestRead().holds(latestRead().ask())).toBe(false)
  const own = latestRead()
  expect(own.holds(own.ask())).toBe(true)
})

describe('the list of the comments', () => {
  const target: Target = { file: 'src/screens/a/one.tsx', line: 4, column: 7, tag: 'Button', origin: 'library', element: 'button', copies: 1, label: 'Send' }
  const edits: Edit[] = [
    { id: 'c1', target, width: 1440, change: { kind: 'comment', text: 'Make it secondary' } },
    { id: 'r1', target, width: 1440, change: { kind: 'remove' } },
    {
      id: 'c2',
      target: null,
      width: 1440,
      controls: { size: 'large', invites: 'empty' },
      change: { kind: 'comment', text: 'Shorter', quote: 'Invite your team' },
      reply: { status: 'unclear', text: 'Which part?' },
    },
  ]

  test('commentRows: each comment with its combination and its reply, in the order of the file', () => {
    expect(commentRows(edits)).toEqual([
      { id: 'c1', text: 'Make it secondary', quote: null, state: {}, combination: defaultCombination, replied: false, title: 'Make it secondary (Default state)' },
      {
        id: 'c2',
        text: 'Shorter',
        quote: 'Invite your team',
        state: { size: 'large', invites: 'empty' },
        combination: 'size: large, invites: empty',
        replied: true,
        title: '“Invite your team” Shorter (size: large, invites: empty, the agent replied)',
      },
    ])
  })

  test('controlChanges takes the controls to the combination of a comment', () => {
    const declared = [
      { name: 'size', values: ['small', 'large'] },
      { name: 'invites', values: ['some', 'empty'] },
    ]
    expect(controlChanges(declared, {}, { size: 'large', invites: 'empty' })).toEqual([
      ['size', 'large'],
      ['invites', 'empty'],
    ])
    // The other controls go to their defaults; a value that holds is no call.
    expect(controlChanges(declared, { size: 'large', invites: 'empty' }, { size: 'large' })).toEqual([['invites', 'some']])
    expect(controlChanges(declared, { size: 'large' }, {})).toEqual([['size', 'small']])
    expect(controlChanges(declared, {}, {})).toEqual([])
    // A control that mounts only in that combination is set too.
    expect(controlChanges(declared, {}, { step: 'two' })).toEqual([['step', 'two']])
    expect(controlChanges(declared, { step: 'two' }, { step: 'two' })).toEqual([])
  })

  test('controlChanges takes out the value of a control that is not mounted now and is not in the combination', () => {
    // `filter` mounts only with `view: table`; it kept `archived` after the
    // view went back to its default.
    const declared = [{ name: 'view', values: ['list', 'table'] }]
    expect(controlChanges(declared, { filter: 'archived' }, { view: 'table' })).toEqual([
      ['view', 'table'],
      ['filter', null],
    ])
    // A value of the combination stays, also of a control that is not mounted.
    expect(controlChanges(declared, { filter: 'archived' }, { view: 'table', filter: 'archived' })).toEqual([['view', 'table']])
    expect(controlChanges(declared, { filter: 'archived' }, { view: 'table', filter: 'open' })).toEqual([
      ['view', 'table'],
      ['filter', 'open'],
    ])
    // A value of a mounted control that is not one of its values is its default: no change.
    expect(controlChanges(declared, { view: 'grid' }, {})).toEqual([])
  })
})
