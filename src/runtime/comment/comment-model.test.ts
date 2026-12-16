import { describe, expect, test, vi } from 'vitest'
import { pinSize } from '../../editor/comments/pins.ts'
import { loc, record } from '../../editor/locate/fiber-fixtures.ts'
import type { Rect } from '../../editor/canvas/viewport.ts'
import { shownMarquee } from '../../editor/selection/marquee.ts'
import type { Fiber } from '../../editor/locate/fiber.ts'
import type { FrameDocument } from '../../editor/selection/pick.ts'
import { quoteLimit, type Edit, type Target } from '../../requests/format.ts'
import {
  boxPlace,
  boxTitle,
  pageDraftKey,
  gestureAfter,
  idleGesture,
  onTextAt,
  pageComments,
  picksInside,
  selectionAfter,
  startsRectangle,
  clickPicks,
  freeAnchor,
  labelPlace,
  layerGap,
  markPlace,
  markRectOf,
  pageComment,
  pageMarks,
  pageWidth,
  holderOf,
  quotedSelection,
  shownComments,
  threadNow,
  threadAt,
  threadPlace,
  threadTitle,
  afterSend,
  boxEntries,
  layerEscape,
  openedBox,
  pressSelected,
  textMark,
  pageElementOf,
  targetsNow,
  type Gesture,
  type GestureEvent,
  type PageElement,
  type PageMark,
} from './comment-model.ts'

const target: Target = {
  file: 'src/screens/a/one.tsx',
  line: 4,
  column: 7,
  tag: 'Button',
  origin: 'library',
  element: 'button',
  copies: 1,
  label: 'Send',
}

describe('pageComment', () => {
  test('the default combination has no controls', () => {
    expect(pageComment({ target, width: 1440, state: {}, text: 'Make it secondary', id: 'a1' })).toEqual({
      id: 'a1',
      target,
      width: 1440,
      change: { kind: 'comment', text: 'Make it secondary' },
    })
  })

  test('a different combination is in the controls', () => {
    const edit = pageComment({ target, width: 390, state: { invites: 'wrong email' }, text: 'Shorter', id: 'a2' })
    expect(edit).toMatchObject({ width: 390, controls: { invites: 'wrong email' }, change: { kind: 'comment', text: 'Shorter' } })
  })

  test('a quote is in the change', () => {
    expect(pageComment({ target, width: 1440, state: {}, text: 'Shorter', quote: 'Get started', id: 'a3' }).change).toEqual({
      kind: 'comment',
      text: 'Shorter',
      quote: 'Get started',
    })
  })

  test('an edit has a new id with none given', () => {
    const one = pageComment({ target, width: 1440, state: {}, text: 'a' })
    const two = pageComment({ target, width: 1440, state: {}, text: 'a' })
    expect(one.id).toMatch(/^[0-9a-f]{12}$/)
    expect(one.id).not.toBe(two.id)
  })
})

test('pageWidth is the own width of the screen, never the width of the window', () => {
  expect(pageWidth({ width: 1440 })).toBe(1440)
  expect(pageWidth({})).toBeNull()
})

test('pageDraftKey is by screen and place', () => {
  expect(pageDraftKey('a/one', ['f.tsx:1:2'])).toBe(pageDraftKey('a/one', ['f.tsx:1:2']))
  expect(pageDraftKey('a/one', ['f.tsx:1:2'])).not.toBe(pageDraftKey('a/two', ['f.tsx:1:2']))
  expect(pageDraftKey('a', ['b:c'])).not.toBe(pageDraftKey('a:b', ['c']))
})

test('pageDraftKey of a group is by its places in any sequence', () => {
  expect(pageDraftKey('a/one', ['f:2:1', 'f:1:1'])).toBe(pageDraftKey('a/one', ['f:1:1', 'f:2:1']))
  // Two copies of one place are that place.
  expect(pageDraftKey('a/one', ['f:1:1', 'f:1:1'])).toBe(pageDraftKey('a/one', ['f:1:1']))
  expect(pageDraftKey('a/one', ['f:1:1', 'f:2:1'])).not.toBe(pageDraftKey('a/one', ['f:1:1']))
})

test('boxTitle is the name of one element, else the count', () => {
  expect(boxTitle(['Button'])).toBe('Button')
  expect(boxTitle(['Button', 'Card', 'Button'])).toBe('3 elements')
})

describe('pageComments: the comments of a group', () => {
  const other: Target = { ...target, line: 9, tag: 'Typography', element: 'p', label: 'Hello' }
  const own: Target = { ...target, file: 'src/components/Avatar.tsx', line: 2, tag: 'img', origin: 'local', element: 'img', label: '' }
  const comment = { screen: 'a/one', width: 1440, state: { invites: 'none' }, text: 'Align these' }

  test('one comment for each place, with the same text, the state and the width of the screen', () => {
    const edits = pageComments(
      [
        { loc: 'src/screens/a/one.tsx:4:7', target },
        { loc: 'src/screens/a/one.tsx:9:7', target: other },
        { loc: 'src/components/Avatar.tsx:2:5', target: own },
      ],
      comment,
    )
    expect(edits.map((edit) => edit.target)).toEqual([target, other, own])
    for (const edit of edits) {
      expect(edit).toMatchObject({ width: 1440, controls: { invites: 'none' }, change: { kind: 'comment', text: 'Align these' } })
    }
    expect(new Set(edits.map((edit) => edit.id)).size).toBe(3)
  })

  test('two copies of one place are one comment', () => {
    const edits = pageComments(
      [
        { loc: 'src/screens/a/one.tsx:4:7', target },
        { loc: 'src/screens/a/one.tsx:4:7', target: { ...target, copies: 2 } },
      ],
      { ...comment, state: {} },
    )
    expect(edits).toHaveLength(1)
    expect(edits[0].controls).toBeUndefined()
  })

  test('a quote goes into the comment', () => {
    const edits = pageComments([{ loc: 'src/screens/a/one.tsx:4:7', target }], { ...comment, quote: 'Send' })
    expect(edits[0].change).toEqual({ kind: 'comment', text: 'Align these', quote: 'Send' })
  })

  test('the ids of an earlier write go to the same comments, thus a second write adds no copy', () => {
    const places = [
      { loc: 'src/screens/a/one.tsx:4:7', target },
      { loc: 'src/screens/a/one.tsx:9:7', target: other },
    ]
    const first = pageComments(places, comment)
    const again = pageComments(places, comment, first.map((edit) => edit.id))
    expect(again).toEqual(first)
    expect(pageComments(places, comment, ['x1']).map((edit) => edit.id)).toEqual(['x1', expect.not.stringMatching(/^x1$/)])
  })
})

describe('selectionAfter', () => {
  const a = { loc: 'f:1:1', index: 0 }
  const a2 = { loc: 'f:1:1', index: 1 }
  const b = { loc: 'f:2:1', index: 0 }

  test('a plain click selects its element, and with none there closes the box', () => {
    expect(selectionAfter([a, b], { kind: 'click', add: false, picked: a2 })).toEqual([a2])
    expect(selectionAfter([a, b], { kind: 'click', add: false, picked: null })).toEqual([])
  })

  test('a click with a modifier adds its element or takes it out, and with none there changes nothing', () => {
    expect(selectionAfter([a], { kind: 'click', add: true, picked: b })).toEqual([a, b])
    // A different copy of a place is a different element.
    expect(selectionAfter([a, b], { kind: 'click', add: true, picked: a2 })).toEqual([a, b, a2])
    expect(selectionAfter([a, b], { kind: 'click', add: true, picked: { ...a } })).toEqual([b])
    expect(selectionAfter([a], { kind: 'click', add: true, picked: { ...a } })).toEqual([])
    expect(selectionAfter([a], { kind: 'click', add: true, picked: null })).toBeNull()
  })

  test('a rectangle selects its elements, or adds them with a modifier', () => {
    expect(selectionAfter([a], { kind: 'rectangle', add: false, picked: [b, a2, b] })).toEqual([b, a2])
    expect(selectionAfter([a], { kind: 'rectangle', add: true, picked: [a, b] })).toEqual([a, b])
  })

  test('a rectangle with nothing closes the box, and with a modifier changes nothing', () => {
    expect(selectionAfter([a], { kind: 'rectangle', add: false, picked: [] })).toEqual([])
    expect(selectionAfter([a], { kind: 'rectangle', add: true, picked: [] })).toBeNull()
    expect(selectionAfter([a], { kind: 'rectangle', add: true, picked: [a] })).toBeNull()
  })
})

describe('a press, a move and a release', () => {
  test('a press can start a rectangle with the main button, not on a part of the tool, not on a text but with a key that adds', () => {
    const press = { button: 0, inLayer: false, onText: false, adds: false }
    expect(startsRectangle(press)).toBe(true)
    expect(startsRectangle({ ...press, button: 2 })).toBe(false)
    expect(startsRectangle({ ...press, inLayer: true })).toBe(false)
    expect(startsRectangle({ ...press, onText: true })).toBe(false)
    expect(startsRectangle({ ...press, onText: true, adds: true })).toBe(true)
  })

  test('a press with Shift, Ctrl or Cmd on a text selects no text: a slip of a click that adds is no quote', () => {
    const press = { button: 0, inLayer: false, onText: true, adds: true }
    const starts = startsRectangle(press)
    expect(starts).toBe(true)
    expect(startsRectangle({ ...press, inLayer: true })).toBe(false)
    expect(startsRectangle({ ...press, button: 2 })).toBe(false)
    // The press arms no text, thus its release gives no quote, and its click adds.
    let state = gestureAfter(idleGesture, { type: 'press', point: { x: 0, y: 0 }, pointer: 1, starts, text: true }).state
    expect(state.text).toBeNull()
    state = gestureAfter(state, { type: 'move', point: { x: 2, y: 1 }, pointer: 1, down: true }).state
    const released = gestureAfter(state, { type: 'release', pointer: 1, add: true, quoted: true })
    expect(released.action).toBeNull()
    expect(gestureAfter(released.state, { type: 'click', point: { x: 2, y: 1 }, add: true }).action).toEqual({ kind: 'click', point: { x: 2, y: 1 }, add: true })
  })

  test('pressSelected: only a text that the press selected is a quote, not one that was selected before it', () => {
    const a = {}
    const b = {}
    const ends = (anchor: object, anchorOffset: number, focus: object, focusOffset: number, isCollapsed = false) => ({
      isCollapsed,
      rangeCount: 1,
      anchorNode: anchor,
      anchorOffset,
      focusNode: focus,
      focusOffset,
    })
    expect(textMark(null)).toBeNull()
    expect(textMark(ends(a, 2, a, 2, true))).toBeNull()
    expect(textMark({ ...ends(a, 0, a, 4), rangeCount: 0 })).toBeNull()
    const old = textMark(ends(a, 0, a, 4))
    expect(old).toEqual({ anchor: a, anchorOffset: 0, focus: a, focusOffset: 4 })
    // A plain click in the old text: the text is still there at the release.
    expect(pressSelected(old, textMark(ends(a, 0, a, 4)))).toBe(false)
    // A drag selected a new text.
    expect(pressSelected(old, textMark(ends(a, 0, a, 2)))).toBe(true)
    expect(pressSelected(old, textMark(ends(a, 0, b, 4)))).toBe(true)
    expect(pressSelected(null, textMark(ends(b, 1, b, 3)))).toBe(true)
    // No text at the release.
    expect(pressSelected(old, null)).toBe(false)
    expect(pressSelected(null, null)).toBe(false)
  })

  test('onTextAt: the point is in a rectangle of the text node', () => {
    const rects = [{ x: 10, y: 10, width: 100, height: 16 }, { x: 10, y: 26, width: 40, height: 16 }]
    expect(onTextAt({ x: 20, y: 30 }, rects)).toBe(true)
    // The caret of the browser is the nearest one, also far from the text.
    expect(onTextAt({ x: 80, y: 30 }, rects)).toBe(false)
    expect(onTextAt({ x: 20, y: 30 }, [])).toBe(false)
    expect(onTextAt({ x: 10, y: 10 }, [{ x: 10, y: 10, width: 0, height: 16 }])).toBe(false)
  })

  const run = (events: GestureEvent[]) => {
    let state: Gesture = idleGesture
    const actions = []
    for (const event of events) {
      const result = gestureAfter(state, event)
      state = result.state
      actions.push(result.action)
    }
    return { state, actions: actions.filter((action) => action !== null) }
  }
  const at = { x: 100, y: 100 }

  test('a press and a release with no move is a click', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 102, y: 101 }, pointer: 1, down: true },
      { type: 'release', pointer: 1, add: false },
      { type: 'click', point: at, add: false },
    ])
    expect(actions).toEqual([{ kind: 'click', point: at, add: false }])
  })

  test('a click with a modifier is a click that adds', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'release', pointer: 1, add: true },
      { type: 'click', point: at, add: true },
    ])
    expect(actions).toEqual([{ kind: 'click', point: at, add: true }])
  })

  test('a drag gives a rectangle at the release, and the click of the release picks nothing', () => {
    const { state, actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 160, y: 40 }, pointer: 1, down: true },
      { type: 'move', point: { x: 200, y: 50 }, pointer: 1, down: true },
      { type: 'release', pointer: 1, add: true },
      { type: 'click', point: { x: 200, y: 50 }, add: true },
    ])
    expect(actions).toEqual([{ kind: 'rectangle', area: { x: 100, y: 50, width: 100, height: 50 }, add: true }])
    expect(state).toEqual(idleGesture)
  })

  test('the rectangle shows while it runs', () => {
    const { state } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 60, y: 130 }, pointer: 1, down: true },
    ])
    expect(shownMarquee(state.marquee)).toEqual({ x: 60, y: 100, width: 40, height: 30 })
    expect(shownMarquee(idleGesture.marquee)).toBeNull()
  })

  test('a press that cannot start a rectangle stays a click after a move (a text)', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: false },
      { type: 'move', point: { x: 200, y: 200 }, pointer: 1, down: true },
      { type: 'release', pointer: 1, add: false },
      { type: 'click', point: at, add: false },
    ])
    expect(actions).toEqual([{ kind: 'click', point: at, add: false }])
  })

  test('a canceled rectangle selects nothing, and its click picks nothing', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 200, y: 200 }, pointer: 1, down: true },
      { type: 'cancel' },
      { type: 'release', pointer: 1, add: false },
      { type: 'click', point: at, add: false },
    ])
    expect(actions).toEqual([])
  })

  test('a rectangle with no click after it does not stop a later click', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 200, y: 200 }, pointer: 1, down: true },
      { type: 'release', pointer: 1, add: false },
      { type: 'settled' },
      { type: 'click', point: at, add: false },
    ])
    expect(actions.map((action) => action.kind)).toEqual(['rectangle', 'click'])
  })

  test('a press on a text that selected a text opens the box with its quote, and the click of the release picks nothing', () => {
    const { state, actions } = run([
      { type: 'press', point: at, pointer: 1, starts: false, text: true },
      { type: 'move', point: { x: 200, y: 104 }, pointer: 1, down: true },
      { type: 'release', pointer: 1, add: false, quoted: true },
      { type: 'click', point: { x: 200, y: 104 }, add: false },
    ])
    expect(actions).toEqual([{ kind: 'text' }])
    expect(state).toEqual(idleGesture)
  })

  test('a text with no click after it does not stop a later click', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: false, text: true },
      { type: 'release', pointer: 1, add: false, quoted: true },
      { type: 'settled' },
      { type: 'click', point: at, add: false },
    ])
    expect(actions).toEqual([{ kind: 'text' }, { kind: 'click', point: at, add: false }])
  })

  test('a press on a text with no selection at the release stays a click on the element', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: false, text: true },
      { type: 'release', pointer: 1, add: false, quoted: false },
      { type: 'click', point: at, add: false },
    ])
    expect(actions).toEqual([{ kind: 'click', point: at, add: false }])
  })

  test('a selection counts only after a press that can select a text', () => {
    // A press that starts a rectangle selects no text: an old selection of
    // the page is no quote.
    expect(
      run([
        { type: 'press', point: at, pointer: 1, starts: true, text: true },
        { type: 'release', pointer: 1, add: false, quoted: true },
        { type: 'click', point: at, add: false },
      ]).actions,
    ).toEqual([{ kind: 'click', point: at, add: false }])
    // A press on a part of the tool, or with a different button.
    expect(
      run([
        { type: 'press', point: at, pointer: 1, starts: false, text: false },
        { type: 'release', pointer: 1, add: false, quoted: true },
      ]).actions,
    ).toEqual([])
    // A release of a different pointer, and a release whose press ended out
    // of the window.
    expect(
      run([
        { type: 'press', point: at, pointer: 1, starts: false, text: true },
        { type: 'release', pointer: 2, add: false, quoted: true },
        { type: 'release', pointer: 1, add: false, quoted: true },
      ]).actions,
    ).toEqual([])
    expect(
      run([
        { type: 'press', point: at, pointer: 1, starts: false, text: true },
        { type: 'move', point: { x: 200, y: 104 }, pointer: 1, down: false },
        { type: 'release', pointer: 1, add: false, quoted: true },
      ]).actions,
    ).toEqual([])
    expect(
      run([
        { type: 'press', point: at, pointer: 1, starts: false, text: true },
        { type: 'cancel' },
        { type: 'release', pointer: 1, add: false, quoted: true },
      ]).actions,
    ).toEqual([])
  })

  test('an event that changes nothing keeps the state', () => {
    expect(gestureAfter(idleGesture, { type: 'move', point: at, pointer: 1, down: false }).state).toBe(idleGesture)
    expect(gestureAfter(idleGesture, { type: 'settled' }).state).toBe(idleGesture)
  })

  test('a move with no button down ends the rectangle (the release was out of the window)', () => {
    const { actions } = run([
      { type: 'press', point: at, pointer: 1, starts: true },
      { type: 'move', point: { x: 200, y: 200 }, pointer: 1, down: true },
      { type: 'move', point: { x: 210, y: 200 }, pointer: 1, down: false },
      { type: 'release', pointer: 1, add: false },
    ])
    expect(actions).toEqual([])
  })
})

describe('picksInside: the elements of a rectangle, with the rule of the canvas', () => {
  type Node = { name: string; parentNode: Node | null }
  const root: Node = { name: 'root', parentNode: null }
  const card: Node = { name: 'card', parentNode: root }
  const button: Node = { name: 'button', parentNode: card }
  const text: Node = { name: 'text', parentNode: card }
  const rects: Record<string, { x: number; y: number; width: number; height: number }> = {
    root: { x: 0, y: 0, width: 1000, height: 800 },
    card: { x: 100, y: 100, width: 300, height: 200 },
    button: { x: 120, y: 240, width: 80, height: 32 },
    text: { x: 120, y: 120, width: 200, height: 20 },
  }
  const site = (loc: string, tag: string) => ({ loc, tag })
  const entries = [
    { node: root, site: site('f:1:1', 'Stack'), index: 0 },
    { node: card, site: site('f:2:1', 'Card'), index: 0 },
    { node: text, site: site('f:3:1', 'Typography'), index: 0 },
    { node: button, site: site('f:4:1', 'Button'), index: 0 },
  ]
  const rectOf = (node: Node) => rects[node.name]

  test('the outermost elements whole inside it', () => {
    expect(picksInside(entries, rectOf, { x: 90, y: 90, width: 320, height: 220 }).map((pick) => pick.name)).toEqual(['Card'])
    expect(picksInside(entries, rectOf, { x: 110, y: 110, width: 220, height: 170 }).map((pick) => pick.name)).toEqual([
      'Typography',
      'Button',
    ])
  })

  test('an element that it cuts is not selected, and a rectangle around nothing selects nothing', () => {
    expect(picksInside(entries, rectOf, { x: 110, y: 230, width: 50, height: 50 })).toEqual([])
    expect(picksInside(entries, rectOf, { x: 600, y: 600, width: 50, height: 50 })).toEqual([])
  })

  test('each pick has its place and the index of its copy', () => {
    expect(picksInside(entries, rectOf, { x: 110, y: 230, width: 100, height: 50 })).toEqual([
      { node: button, loc: 'f:4:1', name: 'Button', index: 0 },
    ])
  })
})

describe('boxPlace', () => {
  const view = { width: 1000, height: 800 }
  const box = { width: 288, height: 160 }

  test('below the element, from its start', () => {
    expect(boxPlace({ x: 100, y: 100, width: 80, height: 30 }, box, view)).toEqual({ left: 100, top: 130 + layerGap })
  })

  test('above it with no room below', () => {
    expect(boxPlace({ x: 100, y: 700, width: 80, height: 30 }, box, view)).toEqual({ left: 100, top: 700 - layerGap - 160 })
  })

  test('at its side when it is tall, else over it; always in the window', () => {
    expect(boxPlace({ x: 100, y: 50, width: 200, height: 700 }, box, view)).toEqual({ left: 300 + layerGap, top: 50 })
    expect(boxPlace({ x: 600, y: 50, width: 200, height: 700 }, box, view)).toEqual({ left: 600 - layerGap - 288, top: 50 })
    expect(boxPlace({ x: 0, y: 0, width: 1000, height: 800 }, box, view)).toEqual({ left: layerGap, top: layerGap })
  })

  test('an element scrolled out of the window keeps the box inside it', () => {
    expect(boxPlace({ x: 100, y: -400, width: 80, height: 30 }, box, view).top).toBe(layerGap)
    expect(boxPlace({ x: 100, y: 1200, width: 80, height: 30 }, box, view).top).toBe(800 - 160 - layerGap)
  })

  test('a tall element scrolled out sideways keeps the box inside the window', () => {
    expect(boxPlace({ x: -600, y: 50, width: 200, height: 700 }, box, view).left).toBe(layerGap)
    expect(boxPlace({ x: 1600, y: 50, width: 200, height: 700 }, box, view).left).toBe(1000 - 288 - layerGap)
  })

  test('an element at the right edge keeps the box in the window', () => {
    expect(boxPlace({ x: 950, y: 100, width: 40, height: 20 }, box, view).left).toBe(1000 - 288 - layerGap)
  })
})

describe('threadPlace: the thread of a mark at the mark', () => {
  const box = { width: 288, height: 160 }
  const view = { width: 1000, height: 800 }
  const mark = (x: number, y: number, width = pinSize): Rect => ({ x, y, width, height: pinSize })

  test('below the mark, aligned with its right edge', () => {
    expect(threadPlace(mark(500, 100), box, view)).toEqual({ left: 500 + pinSize - 288, top: 100 + pinSize + layerGap })
  })

  test('above the mark at the bottom of the window', () => {
    expect(threadPlace(mark(500, 700), box, view)).toEqual({ left: 500 + pinSize - 288, top: 700 - layerGap - 160 })
  })

  test('a mark near the left edge: the thread stays in the window', () => {
    expect(threadPlace(mark(20, 100), box, view)).toEqual({ left: layerGap, top: 100 + pinSize + layerGap })
  })

  test('a mark near the right edge: the thread ends at the mark, inside the window', () => {
    expect(threadPlace(mark(1000 - pinSize / 2, 100), box, view).left).toBe(1000 - 288 - layerGap)
    expect(threadPlace(mark(900, 100), box, view).left).toBe(900 + pinSize - 288)
  })

  test('a window smaller than the thread: at its start, over the mark', () => {
    const small = { width: 200, height: 120 }
    expect(threadPlace(mark(150, 50), box, small)).toEqual({ left: layerGap, top: layerGap })
  })

  test('no room below or above: over the mark, inside the window', () => {
    const tall = { width: 288, height: 700 }
    expect(threadPlace(mark(500, 300), tall, view)).toEqual({ left: 500 + pinSize - 288, top: 800 - 700 - layerGap })
  })

  test('an exact fit below the mark, and an exact fit above it', () => {
    // Below: its bottom at the gap from the bottom edge.
    const fitsBelow = 800 - layerGap - 160 - layerGap - pinSize
    expect(threadPlace(mark(500, fitsBelow), box, view).top).toBe(fitsBelow + pinSize + layerGap)
    // One more pixel: above, at the gap from the top edge.
    const fitsAbove = layerGap + 160 + layerGap
    expect(threadPlace(mark(500, fitsAbove), { ...box, height: 160 }, { ...view, height: fitsAbove + pinSize + layerGap + 160 + layerGap - 1 }).top).toBe(layerGap)
  })

  test('a mark scrolled out of the window: the thread stays inside it', () => {
    expect(threadPlace(mark(500, -300), box, view).top).toBe(layerGap)
    expect(threadPlace(mark(500, 1200), box, view).top).toBe(800 - 160 - layerGap)
  })

  test('threadAt: at the node of the mark, else at the top of the window, in the middle', () => {
    expect(threadAt(mark(500, 100), box, view)).toEqual(threadPlace(mark(500, 100), box, view))
    expect(threadAt(null, box, view)).toEqual({ left: (1000 - 288) / 2, top: layerGap })
  })

  test('a mark wider than a pin (several comments): aligned with its own right edge', () => {
    const wide = mark(500, 100, 40)
    expect(threadPlace(wide, box, view)).toEqual({ left: 540 - 288, top: 100 + pinSize + layerGap })
    expect(threadPlace(wide, box, view).left).not.toBe(threadPlace(mark(500, 100), box, view).left)
  })
})

describe('markRectOf: the thread at the record of its mark', () => {
  const box = { width: 288, height: 160 }
  const view = { width: 1000, height: 800 }
  const pin = { width: pinSize, height: pinSize }
  const element = (x: number, y: number): Rect => ({ x, y, width: 100, height: 40 })

  test('the mark at the top right corner of its element, with the size of its node', () => {
    const { left, top } = markPlace(element(400, 200))
    expect(markRectOf(element(400, 200), pin)).toEqual({ x: left, y: top, width: pinSize, height: pinSize })
    expect(markRectOf(element(400, 200), { width: 40, height: pinSize }).width).toBe(40)
  })

  test('below the mark, aligned with its right edge', () => {
    const mark = markRectOf(element(400, 200), pin)
    expect(threadAt(mark, box, view)).toEqual({ left: mark.x + pinSize - 288, top: mark.y + pinSize + layerGap })
  })

  test('above the mark at the bottom of the window', () => {
    const mark = markRectOf(element(400, 700), pin)
    expect(threadAt(mark, box, view)).toEqual({ left: mark.x + pinSize - 288, top: mark.y - layerGap - 160 })
  })

  test('a mark of several comments: the thread ends at its own right edge', () => {
    const mark = markRectOf(element(400, 200), { width: 40, height: pinSize })
    expect(threadAt(mark, box, view).left).toBe(mark.x + 40 - 288)
  })

  test('an element scrolled out of the window: the thread stays in it', () => {
    expect(threadAt(markRectOf(element(400, -500), pin), box, view).top).toBe(layerGap)
    expect(threadAt(markRectOf(element(400, 1500), pin), box, view).top).toBe(800 - 160 - layerGap)
    expect(threadAt(markRectOf(element(-300, 200), pin), box, view).left).toBe(layerGap)
  })
})

describe('labelPlace', () => {
  const label = { width: 60, height: 16 }
  const view = { width: 1000, height: 800 }

  test('above the corner, or inside at the top with no room above', () => {
    expect(labelPlace({ x: 100, y: 100, width: 50, height: 20 }, label, view)).toEqual({ left: 100, top: 84 })
    expect(labelPlace({ x: 100, y: 4, width: 50, height: 20 }, label, view)).toEqual({ left: 100, top: 4 })
    expect(labelPlace({ x: 100, y: -40, width: 50, height: 200 }, label, view)).toEqual({ left: 100, top: 0 })
  })

  test('stays in the window at the right edge', () => {
    expect(labelPlace({ x: 980, y: 100, width: 20, height: 20 }, label, view).left).toBe(940)
  })
})

describe('the marks of the page', () => {
  const at = (line: number, tag: string, label: string): Target => ({ ...target, line, tag, label })
  const button = at(4, 'Button', 'Send')
  const title = at(2, 'Typography', 'Invite your team')
  const comment = (id: string, on: Target | null, fields: Partial<Edit> = {}): Edit => ({
    id,
    target: on,
    width: 1440,
    change: { kind: 'comment', text: `Text ${id}` },
    ...fields,
  })
  const rect = (top: number): Rect => ({ x: 10, y: top, width: 100, height: 20 })
  // The page: the first copy of each place, with its look and its rectangle.
  const page = (elements: Record<number, Partial<PageElement['element']> & { rect?: Rect | null }>) => (on: Target): PageElement | null => {
    const found = elements[on.line]
    if (found === undefined) return null
    const { rect: box = rect(on.line * 100), ...look } = found
    return { element: { file: on.file, line: on.line, column: on.column, tag: on.tag, label: on.label, ...look }, rect: box }
  }
  const both = page({ 2: {}, 4: {} })
  const marksOf = (edits: Edit[], elementAt = both, state = {}) => pageMarks(shownComments(edits, state), elementAt)

  test('shownComments: the comments of the combination that the page shows', () => {
    const edits = [
      comment('a', button),
      comment('b', button, { controls: { size: 'large' } }),
      { id: 'r', target: button, width: 1440, change: { kind: 'remove' as const } },
    ]
    expect(shownComments(edits, {}).map((item) => item.edit.id)).toEqual(['a'])
    expect(shownComments(edits, { size: 'large' }).map((item) => item.edit.id)).toEqual(['b'])
    expect(shownComments(edits, { size: 'small', other: 'x' })).toEqual([])
  })

  test('one mark for each element, numbered in the order of the code, with its comments in the order of the file', () => {
    const marks = marksOf([comment('a', button), comment('b', title), comment('c', button)])
    expect(marks).toEqual<PageMark[]>([
      { key: 'src/screens/a/one.tsx:2:7', number: 1, ids: ['b'], replied: false, rect: rect(200), title: 'Mark 1: 1 comment. Click to open.' },
      { key: 'src/screens/a/one.tsx:4:7', number: 2, ids: ['a', 'c'], replied: false, rect: rect(400), title: 'Mark 2: 2 comments. Click to open.' },
    ])
  })

  test('a comment on the screen, and one of a different combination, have no mark', () => {
    expect(marksOf([comment('s', null), comment('b', button, { controls: { size: 'large' } })])).toEqual([])
  })

  test('an element that is gone, or has no size, gives no mark; the others keep their numbers in a row', () => {
    const edits = [comment('a', button), comment('b', title)]
    expect(marksOf(edits, page({ 4: {} })).map(({ key, number }) => [key, number])).toEqual([['src/screens/a/one.tsx:4:7', 1]])
    expect(marksOf(edits, page({ 2: { rect: null }, 4: {} })).map(({ number, ids }) => [number, ids])).toEqual([[1, ['a']]])
  })

  test('a different element at the old place gives no mark: a different tag or label', () => {
    const edits = [comment('a', button)]
    expect(marksOf(edits, page({ 4: { label: 'Cancel' } }))).toEqual([])
    expect(marksOf(edits, page({ 4: { tag: 'Link' } }))).toEqual([])
    // An empty label of the target needs only the tag.
    expect(marksOf([comment('a', at(4, 'Button', ''))], page({ 4: { label: 'Anything' } }))).toHaveLength(1)
  })

  test('each comment of a place is checked by itself: one that does not agree neither hides nor joins the mark of one that does', () => {
    const old = at(4, 'Button', 'Cancel')
    // The page draws the Send button at the place.
    const page4 = page({ 4: { tag: 'Button', label: 'Send' } })
    // An older comment of a different element at the place comes first.
    expect(marksOf([comment('old', old, { reply: { status: 'unclear', text: '?' } }), comment('a', button)], page4)).toEqual<PageMark[]>([
      { key: 'src/screens/a/one.tsx:4:7', number: 1, ids: ['a'], replied: false, rect: rect(400), title: 'Mark 1: 1 comment. Click to open.' },
    ])
    // It comes after: the mark has only the comment that agrees, and no reply.
    expect(marksOf([comment('a', button), comment('old', old, { reply: { status: 'unclear', text: '?' } })], page4)).toEqual<PageMark[]>([
      { key: 'src/screens/a/one.tsx:4:7', number: 1, ids: ['a'], replied: false, rect: rect(400), title: 'Mark 1: 1 comment. Click to open.' },
    ])
  })

  test('the element of a place is read once for its comments', () => {
    let reads = 0
    const counting = (on: Target) => {
      reads += 1
      return both(on)
    }
    marksOf([comment('a', button), comment('b', button), comment('c', title)], counting)
    expect(reads).toBe(2)
  })

  test('a reply of the agent marks its mark, and a comment added to the file gets a mark in the order of the code', () => {
    const before = [comment('a', button)]
    expect(marksOf(before)[0].replied).toBe(false)
    const after = [comment('a', button, { reply: { status: 'unclear', text: 'Which button?' } }), comment('b', title)]
    expect(marksOf(after).map(({ number, replied }) => [number, replied])).toEqual([
      [1, false],
      [2, true],
    ])
    expect(marksOf(after)[1].title).toBe('Mark 2: 1 comment, the agent replied. Click to open.')
  })

  test('markPlace: the middle of the mark at the top right corner of the element', () => {
    expect(markPlace({ x: 10, y: 100, width: 100, height: 20 })).toEqual({ left: 110 - pinSize / 2, top: 100 - pinSize / 2 })
  })
})

describe('the thread of a mark', () => {
  const mark = (key: string, ids: string[]): PageMark => ({ key, number: 1, ids, replied: false, rect: { x: 0, y: 0, width: 10, height: 10 }, title: '' })
  const edit = (id: string, on: Target | null = target): Edit => ({ id, target: on, width: 1440, change: { kind: 'comment', text: id } })

  test('follows the comments of its mark', () => {
    const marks = [mark('k', ['a', 'b'])]
    expect(threadNow({ key: 'k', ids: ['a'] }, marks, [edit('a'), edit('b')])).toEqual({ thread: { key: 'k', ids: ['a', 'b'] }, anchor: marks[0].rect })
  })

  test('with no mark it keeps the comments that are left, and closes with none', () => {
    expect(threadNow({ key: 'k', ids: ['a', 'b'] }, [], [edit('b')])).toEqual({ thread: { key: 'k', ids: ['b'] }, anchor: null })
    expect(threadNow({ key: 'k', ids: ['a'] }, [], [])).toBeNull()
  })

  test('a comment that the list opened takes the mark that has it, once there is one', () => {
    expect(threadNow({ key: null, ids: ['b'] }, [], [edit('b')])).toEqual({ thread: { key: null, ids: ['b'] }, anchor: null })
    const marks = [mark('k', ['a', 'b'])]
    expect(threadNow({ key: null, ids: ['b'] }, marks, [edit('a'), edit('b')])).toMatchObject({ thread: { key: 'k', ids: ['a', 'b'] } })
  })

  test('threadTitle names the element, the screen, or an element that is not on the page', () => {
    expect(threadTitle([edit('a')], true)).toBe('Comments on Button')
    expect(threadTitle([edit('a', null)], false)).toBe('Comments on the screen')
    expect(threadTitle([edit('a')], false)).toBe('Comments whose element is not on the page')
  })

  test('freeAnchor puts a thread with no mark at the top of the window, in the middle', () => {
    const box = { width: 320, height: 200 }
    const view = { width: 1000, height: 800 }
    expect(boxPlace(freeAnchor(box, view), box, view)).toEqual({ left: 340, top: layerGap })
  })
})

describe('the quote of a selected text', () => {
  // Plain objects in place of DOM nodes: a node has the key of its record, as
  // React gives it, and its parent node; a text node has neither.
  function host(tag: string, parent: Fiber, parentNode: object | null): { fiber: Fiber; node: Element } {
    const fiber = record(tag, null, parent)
    const node = { tag, parentNode, __reactFiber$test: fiber } as unknown as Element
    fiber.stateNode = node
    return { fiber, node }
  }
  const textNode = (parentNode: object) => ({ parentNode })
  function StackRoot() {}
  function ButtonRoot() {}

  // A Stack (a `div`) with a Typography (a `p` with a `strong`) and two
  // Buttons from one line (a `map`).
  function page() {
    const root = record(null, null, null)
    const stack = record(StackRoot, loc('f:1:1', 'Stack', 'library'), root)
    const stackDiv = host('div', stack, null)
    const typography = record('p', loc('f:2:3', 'Typography', 'library'), stackDiv.fiber)
    typography.stateNode = { tag: 'p', parentNode: stackDiv.node, __reactFiber$test: typography }
    const p = typography.stateNode as Element
    const strong = host('strong', typography, p)
    const buttons = [0, 1].map(() => {
      const button = record(ButtonRoot, loc('f:3:5', 'Button', 'library'), stackDiv.fiber)
      return host('button', button, stackDiv.node).node
    })
    const nodes = [stackDiv.node, p, strong.node, ...buttons]
    const document: FrameDocument = {
      documentElement: { hasAttribute: () => false },
      elementFromPoint: () => null,
      body: { getElementsByTagName: () => nodes },
    }
    return { document, nodes, stackDiv: stackDiv.node, p, strong: strong.node, buttons }
  }

  const selection = (text: string, common: object, collapsed = false) => ({
    isCollapsed: collapsed,
    rangeCount: 1,
    toString: () => text,
    getRangeAt: () => ({ commonAncestorContainer: common }),
  })

  test('a text of one node is a quote of the element that has the node', () => {
    const { document, buttons } = page()
    expect(quotedSelection(document, selection('Send', textNode(buttons[1])))).toEqual({
      picked: { node: buttons[1], loc: 'f:3:5', name: 'Button', index: 1 },
      quote: 'Send',
    })
  })

  test('a text of two nodes of one element is a quote of that element', () => {
    const { document, p, strong } = page()
    // The text node of the `p` and the one of its `strong`: the common node is the `p`.
    expect(holderOf(document, p)).toMatchObject({ node: p, name: 'Typography' })
    expect(holderOf(document, textNode(strong))).toMatchObject({ node: p, name: 'Typography' })
  })

  test('a text across two screen elements is a quote of the element that has the two', () => {
    const { document, stackDiv } = page()
    expect(quotedSelection(document, selection('Hello Send', stackDiv))).toMatchObject({ picked: { node: stackDiv, name: 'Stack' }, quote: 'Hello Send' })
  })

  test('the white space is joined and the quote is cut', () => {
    const { document, p } = page()
    expect(quotedSelection(document, selection('  Get\n\n  started\t now ', p))?.quote).toBe('Get started now')
    expect(quotedSelection(document, selection('a'.repeat(quoteLimit + 50), p))?.quote).toBe('a'.repeat(quoteLimit))
  })

  test('an element whose first node does not hold the text gives the element above it that holds it', () => {
    const { document, nodes, stackDiv } = page()
    function PairRoot() {}
    // A component that renders two nodes (a fragment): its first node is the
    // first `span`, thus a text of the second one is not of its first node.
    const stack = (stackDiv as unknown as { __reactFiber$test: Fiber }).__reactFiber$test
    const pair = record(PairRoot, loc('f:4:1', 'Pair', 'local'), stack)
    const [first, second] = [0, 1].map(() => host('span', pair, stackDiv).node)
    nodes.push(first, second)
    expect(holderOf(document, textNode(first))).toMatchObject({ node: first, name: 'Pair' })
    expect(holderOf(document, textNode(second))).toMatchObject({ node: stackDiv, name: 'Stack' })
  })

  test('no selection, a selection of white space, and a node with no screen element give no quote', () => {
    const { document, p } = page()
    expect(quotedSelection(document, null)).toBeNull()
    expect(quotedSelection(document, selection('', p, true))).toBeNull()
    expect(quotedSelection(document, { ...selection('Hello', p), rangeCount: 0 })).toBeNull()
    // A selection of several ranges (Firefox) has no one element.
    expect(quotedSelection(document, { ...selection('Hello', p), rangeCount: 2 })).toBeNull()
    expect(quotedSelection(document, selection(' \n ', p))).toBeNull()
    expect(quotedSelection(document, selection('Hello', { parentNode: null }))).toBeNull()
  })
})

describe('the box of a new comment', () => {
  type Entry = { picked: string; site: string }

  test('boxEntries: an element of the box keeps its entry, a new one gets one, one with no place is left out', () => {
    const kept: Entry = { picked: 'a', site: 'kept' }
    const fresh = (picked: string): Entry | null => (picked === 'none' ? null : { picked, site: 'new' })
    expect(boxEntries([kept], ['b', 'a', 'none'], fresh)).toEqual([{ picked: 'b', site: 'new' }, kept])
    expect(boxEntries<string, Entry>([], [], fresh)).toEqual([])
  })

  test('openedBox: the same places keep the text and the ids, new places show their draft', () => {
    expect(openedBox({ key: 'k', ids: ['c1'] }, 'k', undefined, 'draft')).toEqual({ field: null, ids: ['c1'], same: true })
    expect(openedBox({ key: 'k', quote: 'Send', ids: ['c1'] }, 'k', 'Send', 'draft')).toEqual({ field: null, ids: ['c1'], same: true })
    expect(openedBox({ key: 'k', ids: ['c1'] }, 'other', undefined, 'draft')).toEqual({ field: 'draft', ids: [], same: false })
    expect(openedBox(null, 'k', undefined, undefined)).toEqual({ field: '', ids: [], same: false })
  })

  test('openedBox: a different quote of the same places keeps the text, and is a new comment with no ids', () => {
    expect(openedBox({ key: 'k', quote: 'Send', ids: ['c1'] }, 'k', 'Cancel', 'draft')).toEqual({ field: null, ids: [], same: false })
    expect(openedBox({ key: 'k', quote: 'Send', ids: ['c1'] }, 'k', undefined, 'draft')).toEqual({ field: null, ids: [], same: false })
    expect(openedBox({ key: 'k', ids: ['c1'] }, 'k', 'Send', 'draft')).toEqual({ field: null, ids: [], same: false })
  })

  test('targetsNow: an element on the page gets its target now, one that the app took out keeps its own', () => {
    const now = { ...target, copies: 2 }
    const on = { picked: { node: { isConnected: true }, loc: 'f:1:1' }, site: 's', target: null }
    const gone = { picked: { node: { isConnected: false }, loc: 'f:2:1' }, site: 's', target }
    const copies = new Map([['f:1:1', [1, 2]]])
    const read: string[] = []
    const targetOf = (picked: { loc: string }, _: string, count: number) => {
      read.push(`${picked.loc} ${count}`)
      return { ...now, copies: count }
    }
    expect(targetsNow([on, gone], () => copies, targetOf)).toEqual([now, target])
    expect(read).toEqual(['f:1:1 2'])
    // With no element on the page the copies are not counted.
    const walk = vi.fn(() => copies)
    expect(targetsNow([gone], walk, targetOf)).toEqual([target])
    expect(walk).not.toHaveBeenCalled()
  })

  test('afterSend: a saved comment drops its draft and closes its box; a failure keeps the text and says why', () => {
    const k = { key: 'k' }
    expect(afterSend(k, k, true)).toEqual({ dropDraft: true, close: true, error: false })
    // A different selection during the write keeps its own box.
    expect(afterSend(k, { key: 'other' }, true)).toEqual({ dropDraft: true, close: false, error: false })
    expect(afterSend(k, null, true)).toEqual({ dropDraft: true, close: false, error: false })
    expect(afterSend(k, k, false)).toEqual({ dropDraft: false, close: false, error: true })
    expect(afterSend(k, { key: 'other' }, false)).toEqual({ dropDraft: false, close: false, error: false })
    expect(afterSend({ key: 'k', quote: 'Send' }, { key: 'k', quote: 'Send' }, true)).toEqual({ dropDraft: true, close: true, error: false })
  })

  test('afterSend: the same places with a different quote are a different box, which stays with its text and gets no error of the write', () => {
    const sent = { key: 'k', quote: 'Send' }
    // A quote, a different quote, or none, selected during the write.
    for (const now of [{ key: 'k', quote: 'Cancel' }, { key: 'k' }]) {
      expect(afterSend(sent, now, true)).toEqual({ dropDraft: false, close: false, error: false })
      expect(afterSend(sent, now, false)).toEqual({ dropDraft: false, close: false, error: false })
    }
    expect(afterSend({ key: 'k' }, sent, true)).toEqual({ dropDraft: false, close: false, error: false })
  })

  test('layerEscape: the rectangle, then the open text, then the thread, then the box', () => {
    const open = { rectangle: true, text: true, thread: true, box: true }
    expect(layerEscape(open)).toBe('rectangle')
    expect(layerEscape({ ...open, rectangle: false })).toBe('text')
    expect(layerEscape({ ...open, rectangle: false, text: false })).toBe('thread')
    expect(layerEscape({ rectangle: false, text: false, thread: false, box: true })).toBe('box')
    expect(layerEscape({ rectangle: false, text: false, thread: false, box: false })).toBeNull()
  })
})


describe('pageElementOf: the element of a place on the page', () => {
  function ButtonRoot() {}
  const button = () => {
    const root = record(null, null, null)
    const component = record(ButtonRoot, loc('src/screens/a/one.tsx:4:7', 'Button', 'library'), root)
    const fiber = record('button', null, component)
    const node = { isConnected: true, __reactFiber$test: fiber }
    fiber.stateNode = node
    return node
  }
  const text = () => 'Send  now'
  const rect = { x: 1, y: 2, width: 30, height: 10 }

  test('its place and tag in the code, its text as a label, and its rectangle', () => {
    expect(pageElementOf(button(), 'src/screens/a/one.tsx:4:7', text, () => rect)).toEqual({
      element: { file: 'src/screens/a/one.tsx', line: 4, column: 7, tag: 'Button', label: 'Send now' },
      rect,
    })
  })

  test('no rectangle with no size; none for a node that is gone, a node of no place, or a different place', () => {
    expect(pageElementOf(button(), 'src/screens/a/one.tsx:4:7', text, () => ({ x: 5, y: 5, width: 0, height: 0 }))?.rect).toBeNull()
    expect(pageElementOf({ ...button(), isConnected: false }, 'src/screens/a/one.tsx:4:7', text, () => rect)).toBeNull()
    expect(pageElementOf(undefined, 'src/screens/a/one.tsx:4:7', text, () => rect)).toBeNull()
    expect(pageElementOf(button(), 'src/screens/a/one.tsx:9:1', text, () => rect)).toBeNull()
  })
})

describe('clickPicks', () => {
  const click = { button: 0, detail: 1, inLayer: false }

  test('a click of the main button on the page after a press on the page picks', () => {
    expect(clickPicks(click, false)).toBe(true)
  })

  test('a click of a different button, of a key, or on a part of the tool picks nothing', () => {
    expect(clickPicks({ ...click, button: 1 }, false)).toBe(false)
    expect(clickPicks({ ...click, detail: 0 }, false)).toBe(false)
    expect(clickPicks({ ...click, inLayer: true }, false)).toBe(false)
  })

  test('a press on the panel or the layer that ends on the page picks nothing', () => {
    expect(clickPicks(click, true)).toBe(false)
  })
})
