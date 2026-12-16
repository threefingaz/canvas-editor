import { describe, expect, test } from 'vitest'
import {
  dragHandle,
  dragStarts,
  draggedTo,
  edgeMargin,
  firstState,
  onScrollbar,
  overlayScrollbar,
  parseState,
  placeOf,
  popoverGap,
  popoverPlace,
  positionOf,
  pressEnd,
  type Place,
} from './panel-place.ts'

const view = { width: 1200, height: 800 }
const bar = { width: 400, height: 44 }
const button = { width: 44, height: 44 }

describe('positionOf', () => {
  test('at first the panel is at the bottom right corner', () => {
    expect(positionOf(firstState.place, bar, view)).toEqual({ left: 1200 - 400 - 16, top: 800 - 44 - 16 })
    expect(firstState.form).toBe('open')
  })

  test('a new form keeps its corner: the round button and the bar end at the same edges', () => {
    const place: Place = { x: 16, y: 16, right: true, bottom: true }
    const closed = positionOf(place, button, view)
    const open = positionOf(place, bar, view)
    expect(closed.left + button.width).toBe(open.left + bar.width)
    expect(closed.top + button.height).toBe(open.top + bar.height)
  })

  test('a place from the top left corner', () => {
    expect(positionOf({ x: 30, y: 40, right: false, bottom: false }, bar, view)).toEqual({ left: 30, top: 40 })
  })

  test('a smaller window keeps the panel at its corner and inside', () => {
    const place: Place = { x: 16, y: 16, right: true, bottom: true }
    expect(positionOf(place, bar, { width: 600, height: 300 })).toEqual({ left: 600 - 400 - 16, top: 300 - 44 - 16 })
    // A place far from the left edge in a window that is now narrow.
    expect(positionOf({ x: 900, y: 700, right: false, bottom: false }, bar, { width: 600, height: 300 })).toEqual({
      left: 600 - 400 - edgeMargin,
      top: 300 - 44 - edgeMargin,
    })
  })

  test('a panel wider than the window stays at its left and top edges', () => {
    expect(positionOf(firstState.place, bar, { width: 300, height: 40 })).toEqual({ left: edgeMargin, top: edgeMargin })
  })
})

describe('placeOf', () => {
  test('takes the corner nearest to the middle of the panel', () => {
    expect(placeOf({ left: 20, top: 30 }, bar, view)).toEqual({ x: 20, y: 30, right: false, bottom: false })
    expect(placeOf({ left: 700, top: 700 }, bar, view)).toEqual({ x: 100, y: 56, right: true, bottom: true })
    expect(placeOf({ left: 100, top: 700 }, bar, view)).toEqual({ x: 100, y: 56, right: false, bottom: true })
  })

  test('the place of a position gives that position again', () => {
    for (const position of [{ left: 20, top: 30 }, { left: 700, top: 700 }, { left: 500, top: 100 }]) {
      expect(positionOf(placeOf(position, bar, view), bar, view)).toEqual(position)
    }
  })

  test('a position out of the window is the nearest one inside', () => {
    expect(placeOf({ left: -50, top: 2000 }, bar, view)).toEqual({ x: edgeMargin, y: edgeMargin, right: false, bottom: true })
  })
})

describe('the drag', () => {
  test('starts at the threshold, not before', () => {
    expect(dragStarts({ x: 10, y: 10 }, { x: 12, y: 11 })).toBe(false)
    expect(dragStarts({ x: 10, y: 10 }, { x: 14, y: 10 })).toBe(true)
    expect(dragStarts({ x: 10, y: 10 }, { x: 13, y: 13 })).toBe(true)
  })

  test('moves the panel with the pointer and keeps it inside the window', () => {
    const start = { left: 784, top: 740 }
    expect(draggedTo(start, { x: 900, y: 760 }, { x: 600, y: 400 }, bar, view)).toEqual({ left: 484, top: 380 })
    expect(draggedTo(start, { x: 900, y: 760 }, { x: 2000, y: 2000 }, bar, view)).toEqual({
      left: 1200 - 400 - edgeMargin,
      top: 800 - 44 - edgeMargin,
    })
    expect(draggedTo(start, { x: 900, y: 760 }, { x: -500, y: -500 }, bar, view)).toEqual({ left: edgeMargin, top: edgeMargin })
  })
})

describe('parseState', () => {
  test('reads a kept state', () => {
    const state = { form: 'closed', place: { x: 10, y: 20, right: false, bottom: true } }
    expect(parseState(JSON.stringify(state))).toEqual(state)
  })

  test('nothing, or a text that is not a state, is null', () => {
    expect(parseState(null)).toBeNull()
    expect(parseState('1')).toBeNull()
    expect(parseState('{')).toBeNull()
    expect(parseState(JSON.stringify({ form: 'half', place: { x: 1, y: 1, right: true, bottom: true } }))).toBeNull()
    expect(parseState(JSON.stringify({ form: 'open', place: { x: -1, y: 1, right: true, bottom: true } }))).toBeNull()
    expect(parseState(JSON.stringify({ form: 'open', place: { x: 1, y: 1, right: 'yes', bottom: true } }))).toBeNull()
    expect(parseState(JSON.stringify({ form: 'open' }))).toBeNull()
  })
})

describe('dragHandle', () => {
  // A node of the panel as a plain object: its selectors, and its parent.
  type Node = { name: string; matches: string[]; parent: Node | null; closest(selector: string): Node | null }
  const closestOf = (from: Node, selector: string): Node | null => {
    const parts = selector.split(',').map((part) => part.trim())
    return from.matches.some((entry) => parts.includes(entry)) ? from : from.parent === null ? null : closestOf(from.parent, selector)
  }
  const node = (name: string, matches: string[], parent: Node | null): Node => {
    const made: Node = { name, matches, parent, closest: (selector) => closestOf(made, selector) }
    return made
  }
  const panel = node('panel', ['.panel'], null)
  const grip = node('grip', ['[data-drag]'], panel)
  const gripIcon = node('icon', ['svg'], grip)
  const toggle = node('toggle', ['button', '[data-drag]'], panel)
  const row = node('row', ['.row'], panel)
  const switcher = node('switcher', ['button'], row)
  const choices = node('choices', ['select'], row)
  const link = node('link', ['a'], panel)
  const list = node('list', ['ul', '[data-own-press]'], panel)
  const item = node('item', ['li'], list)
  const itemButton = node('item button', ['button'], item)
  const failed = node('failed', ['p', '[data-own-press]'], panel)
  const sentence = node('sentence', ['span'], failed)

  test('the grip and the round button drag with themselves, the bar with the panel', () => {
    expect(dragHandle(grip, panel)).toBe(grip)
    expect(dragHandle(gripIcon, panel)).toBe(grip)
    expect(dragHandle(toggle, panel)).toBe(toggle)
    expect(dragHandle(panel, panel)).toBe(panel)
    expect(dragHandle(row, panel)).toBe(panel)
  })

  test('a switcher, a list of choices and a link keep their press', () => {
    expect(dragHandle(switcher, panel)).toBeNull()
    expect(dragHandle(choices, panel)).toBeNull()
    expect(dragHandle(link, panel)).toBeNull()
  })

  test('the list of the comments (its scroll bar, its rows) and the sentence of a refused copy keep their press', () => {
    expect(dragHandle(list, panel)).toBeNull()
    expect(dragHandle(item, panel)).toBeNull()
    expect(dragHandle(itemButton, panel)).toBeNull()
    expect(dragHandle(failed, panel)).toBeNull()
    expect(dragHandle(sentence, panel)).toBeNull()
  })

  test('a press on no element drags nothing', () => {
    expect(dragHandle(null, panel)).toBeNull()
  })
})

describe('onScrollbar', () => {
  // The switchers: they scroll sideways, and a scroll bar takes its own place.
  const client = { clientWidth: 200, clientHeight: 34, scrollWidth: 200, scrollHeight: 34 }

  test('a press in the client area of the switchers is no press on their scroll bar', () => {
    expect(onScrollbar({ x: 0, y: 0 }, client)).toBe(false)
    expect(onScrollbar({ x: 199, y: 33 }, client)).toBe(false)
  })

  test('a press below or at the right of the client area is on the scroll bar', () => {
    expect(onScrollbar({ x: 20, y: 34 }, client)).toBe(true)
    expect(onScrollbar({ x: 200, y: 10 }, client)).toBe(true)
  })

  test('a scroll bar over the content (macOS): a press at the bottom edge of a part that scrolls sideways is on it', () => {
    const wide = { ...client, clientHeight: 40, scrollWidth: 600 }
    expect(onScrollbar({ x: 20, y: 40 - overlayScrollbar }, wide)).toBe(true)
    expect(onScrollbar({ x: 20, y: 39 }, wide)).toBe(true)
    expect(onScrollbar({ x: 20, y: 40 - overlayScrollbar - 1 }, wide)).toBe(false)
    // A part that does not scroll sideways has no such band.
    expect(onScrollbar({ x: 20, y: 39 }, { ...client, clientHeight: 40, scrollHeight: 40 })).toBe(false)
  })

  test('the same at the right edge of a part that scrolls down', () => {
    const tall = { ...client, scrollHeight: 300 }
    expect(onScrollbar({ x: 200 - overlayScrollbar, y: 10 }, tall)).toBe(true)
    expect(onScrollbar({ x: 200 - overlayScrollbar - 1, y: 10 }, tall)).toBe(false)
  })
})

describe('pressEnd', () => {
  test('a draw that waited runs now after a drag, after the click of a plain press, and with none the panel is only placed', () => {
    expect(pressEnd(true, true)).toBe('draw')
    expect(pressEnd(false, true)).toBe('later')
    expect(pressEnd(true, false)).toBe('place')
    expect(pressEnd(false, false)).toBe('place')
  })
})

describe('popoverPlace', () => {
  const popover = { width: 240, height: 160 }
  const button = (x: number, y: number) => ({ x, y, width: 100, height: 28 })
  // The room above a button at `y`, and below it.
  const above = (y: number) => y - popoverGap - edgeMargin
  const below = (y: number) => view.height - edgeMargin - (y + 28 + popoverGap)

  test('a panel at the bottom right corner: the popover is above the button, up to its right edge', () => {
    const at = button(1000, 750)
    expect(popoverPlace(at, popover, view)).toEqual({ left: 1100 - 240, top: 750 - popoverGap - 160, maxHeight: above(750) })
  })

  test('a panel at the bottom left corner: above the button, from its left edge', () => {
    expect(popoverPlace(button(20, 750), popover, view)).toEqual({ left: 20, top: 750 - popoverGap - 160, maxHeight: above(750) })
  })

  test('a panel at the top left corner: below the button, from its left edge', () => {
    expect(popoverPlace(button(20, 14), popover, view)).toEqual({ left: 20, top: 14 + 28 + popoverGap, maxHeight: below(14) })
  })

  test('a panel at the top right corner: below the button, up to its right edge', () => {
    expect(popoverPlace(button(1000, 14), popover, view)).toEqual({ left: 1100 - 240, top: 14 + 28 + popoverGap, maxHeight: below(14) })
  })

  test('a button exactly at the middle of the window: below it and from its left edge', () => {
    const middle = { x: view.width / 2 - 50, y: view.height / 2 - 14, width: 100, height: 28 }
    expect(popoverPlace(middle, popover, view)).toMatchObject({ left: middle.x, top: middle.y + 28 + popoverGap })
  })

  test('the popover stays inside the window', () => {
    // A popover wider than the room left of the button's right edge stays at the left margin.
    expect(popoverPlace(button(700, 750), { width: 900, height: 160 }, view)).toMatchObject({ left: edgeMargin, top: 750 - popoverGap - 160 })
    // From the left edge of a button in the left half, a wide popover stops at the right margin.
    expect(popoverPlace(button(400, 14), { width: 900, height: 160 }, view).left).toBe(view.width - 900 - edgeMargin)
  })

  test('a tall popover is cut to the room on its side, which has the more room: it never covers its button', () => {
    const at = button(1000, 410)
    expect(above(410)).toBeGreaterThan(below(410))
    expect(popoverPlace(at, { width: 240, height: 600 }, view)).toEqual({ left: 1100 - 240, top: edgeMargin, maxHeight: above(410) })
    // A popover that fits is not cut.
    expect(popoverPlace(button(1000, 450), { width: 240, height: 300 }, view)).toMatchObject({ top: 450 - popoverGap - 300 })
  })

  test('a popover below the button stays inside the bottom of the window', () => {
    const at = popoverPlace(button(20, 300), { width: 240, height: 800 }, view)
    expect(at.top + at.maxHeight).toBe(view.height - edgeMargin)
    expect(at.top).toBe(300 + 28 + popoverGap)
  })

  test('a window smaller than the popover: at its left edge, cut to the room on its side', () => {
    const small = { width: 200, height: 120 }
    expect(popoverPlace({ x: 150, y: 90, width: 40, height: 24 }, popover, small)).toEqual({ left: edgeMargin, top: edgeMargin, maxHeight: 90 - popoverGap - edgeMargin })
    expect(popoverPlace({ x: 10, y: 10, width: 40, height: 24 }, popover, small)).toEqual({ left: edgeMargin, top: 10 + 24 + popoverGap, maxHeight: 120 - edgeMargin - (10 + 24 + popoverGap) })
  })
})
