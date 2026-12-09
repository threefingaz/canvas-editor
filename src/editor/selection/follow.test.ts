import { describe, expect, test } from 'vitest'
import { applyFollow, followChange, goneChange } from './follow.ts'
import type { Refind } from './pick.ts'
import { createSelectionStore, selectionKey, type Selected } from './store.ts'

const screenId = 'onboarding/welcome'
const file = 'screens/onboarding/welcome.tsx'

const at = (line: number): Selected => ({
  screenId,
  loc: `${file}:${line}:7`,
  index: 0,
  name: 'Button',
  node: { line } as unknown as Element,
})

// The result of `refind` for an element that is now at `line`.
const found = (line: number): Refind => {
  const { node, loc, name, index } = at(line)
  return { action: 'select', picked: { node, loc, name, index } }
}

describe('followChange', () => {
  test('an element that is kept or waits changes nothing', () => {
    expect(followChange([at(10), at(11)], [{ action: 'keep' }, { action: 'wait' }], false)).toEqual({ changes: [], events: [] })
  })

  test('the one selected element at a new place sends moved, and takes its new place', () => {
    const change = followChange([at(10)], [found(12)], true)
    expect(change.events).toEqual([{ type: 'moved', screenId, from: at(10).loc, to: at(12).loc }])
    expect(change.changes).toEqual([[at(10), at(12)]])
  })

  test('the one selected element at the same place, with a new node, sends no event', () => {
    expect(followChange([at(10)], [found(10)], true).events).toEqual([])
  })

  test('the one selected element that is gone sends gone, and leaves', () => {
    const change = followChange([at(10)], [{ action: 'clear' }], true)
    expect(change.events).toEqual([{ type: 'gone', screenId, loc: at(10).loc }])
    expect(change.changes).toEqual([[at(10), null]])
  })

  test('the elements of a group send no event', () => {
    const change = followChange([at(10), at(11)], [found(12), { action: 'clear' }], false)
    expect(change.events).toEqual([])
    expect(change.changes).toEqual([
      [at(10), at(12)],
      [at(11), null],
    ])
  })

  test('goneChange takes each element out', () => {
    expect(goneChange([at(10), at(11)], false)).toEqual({
      changes: [
        [at(10), null],
        [at(11), null],
      ],
      events: [],
    })
    expect(goneChange([at(10)], true).events).toEqual([{ type: 'gone', screenId, loc: at(10).loc }])
  })
})

describe('applyFollow', () => {
  const moves: [readonly string[], readonly string[]][] = []
  const move = (from: readonly string[], to: readonly string[]) => void moves.push([from, to])
  const keyOf = (line: number) => selectionKey(at(line))
  const bubbleOf = () => {
    const log: string[] = []
    return {
      log,
      send: (event: { type: string }) => log.push(event.type),
      keepOpen: (change: () => void) => {
        log.push('keepOpen')
        change()
      },
    }
  }

  // The agent added one line above three siblings on the lines 10, 11 and
  // 12: each is now where the next one was.
  test('siblings that each move to the old place of the next one all stay, in one change', () => {
    const selection = createSelectionStore()
    selection.set([at(10), at(11), at(12)], false)
    let calls = 0
    selection.subscribe(() => calls++)
    const bubble = bubbleOf()
    applyFollow(followChange(selection.list(), [found(11), found(12), found(13)], false), bubble, selection, move)
    expect(selection.list()).toEqual([at(11), at(12), at(13)])
    expect(calls).toBe(1)
    expect(bubble.log).toEqual(['keepOpen'])
    // The drafts of the group go to the key of the group as it is now.
    expect(moves.splice(0)).toEqual([[[10, 11, 12].map(keyOf), [11, 12, 13].map(keyOf)]])
  })

  test('the drafts of a group move only for a group whose keys changed and that is still a group', () => {
    const selection = createSelectionStore()
    selection.set([at(10), at(11), at(12)], false)
    // New nodes at the same places: the same keys.
    const again = (line: number): Refind => ({ action: 'select', picked: { ...at(line), node: {} as Element } })
    applyFollow(followChange(selection.list(), [again(10), again(11), again(12)], false), bubbleOf(), selection, move)
    expect(moves).toEqual([])
    // One element is gone: still a group.
    applyFollow(followChange(selection.list(), [{ action: 'keep' }, { action: 'keep' }, { action: 'clear' }], false), bubbleOf(), selection, move)
    expect(moves.splice(0)).toEqual([[[10, 11, 12].map(keyOf), [10, 11].map(keyOf)]])
    // One element is left: no group, and its drafts stay at the old key.
    applyFollow(followChange(selection.list(), [{ action: 'keep' }, { action: 'clear' }], false), bubbleOf(), selection, move)
    expect(selection.list()).toHaveLength(1)
    expect(moves).toEqual([])
  })

  test('the events go out before the change of the selection, and no change writes nothing', () => {
    const selection = createSelectionStore()
    selection.select(at(10))
    const bubble = bubbleOf()
    applyFollow(followChange(selection.list(), [found(12)], true), bubble, selection, move)
    expect(bubble.log).toEqual(['moved', 'keepOpen'])
    expect(selection.get()).toEqual(at(12))
    const idle = bubbleOf()
    applyFollow(followChange(selection.list(), [{ action: 'keep' }], true), idle, selection, move)
    expect(idle.log).toEqual([])
    // One element is no group.
    expect(moves).toEqual([])
  })
})
