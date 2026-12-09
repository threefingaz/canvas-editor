import { describe, expect, test } from 'vitest'
import type { Rect } from '../canvas/viewport.ts'
import {
  candidatesOf,
  crossed,
  idleMarquee,
  insideOf,
  marqueeAfter,
  marqueePicks,
  marqueeRect,
  shownMarquee,
  uncut,
  uncutNode,
  type Candidate,
  type Marquee,
  type MarqueeEvent,
} from './marquee.ts'
import { dragThreshold } from './move-drag.ts'

const box = (x: number, y: number, width: number, height: number): Rect => ({ x, y, width, height })

describe('marqueeRect', () => {
  test('a drag to the right and down', () => {
    expect(marqueeRect({ x: 10, y: 20 }, { x: 50, y: 80 })).toEqual(box(10, 20, 40, 60))
  })

  test('a drag to the left and up gives the same rectangle', () => {
    expect(marqueeRect({ x: 50, y: 80 }, { x: 10, y: 20 })).toEqual(box(10, 20, 40, 60))
  })

  test('no movement gives a rectangle with no size', () => {
    expect(marqueeRect({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual(box(5, 5, 0, 0))
  })
})

describe('crossed', () => {
  const view = { x: 0, y: 0, scale: 1 }
  const marquee = box(100, 100, 200, 200)

  test('a frame inside the rectangle, and a frame that the rectangle cuts, are crossed', () => {
    const inside = box(150, 150, 50, 50)
    const cut = box(250, 250, 400, 400)
    const around = box(0, 0, 1000, 1000)
    expect(crossed(marquee, [inside, cut, around], view)).toEqual([inside, cut, around])
  })

  test('a frame that the rectangle only touches at an edge is not crossed', () => {
    expect(crossed(marquee, [box(300, 100, 100, 100), box(100, 0, 100, 100)], view)).toEqual([])
  })

  test('a frame with a crop is crossed only at the part that shows', () => {
    // The box of the iframe meets the rectangle, its crop does not.
    const away = { ...box(0, 0, 400, 800), crop: box(0, 400, 400, 100) }
    // The crop meets the rectangle.
    const shown = { ...box(0, 0, 400, 800), crop: box(0, 250, 400, 100) }
    expect(crossed(marquee, [away, shown], view)).toEqual([shown])
  })

  test('the boxes are in world coordinates, the rectangle in canvas coordinates', () => {
    // At the scale 2 with a shift the frame shows at 120, 120 with 100 by 100.
    const frame = box(10, 10, 50, 50)
    expect(crossed(marquee, [frame], { x: 100, y: 100, scale: 2 })).toEqual([frame])
    expect(crossed(marquee, [frame], { x: 400, y: 100, scale: 2 })).toEqual([])
  })

  test('no frame, and no frame that the rectangle meets', () => {
    expect(crossed(marquee, [], view)).toEqual([])
    expect(crossed(marquee, [box(500, 500, 100, 100)], view)).toEqual([])
  })
})

// A candidate with no parent, or with the candidate at `parent` above it.
const candidate = (rect: Rect, parent: number | null = null, entry = 0): Candidate => ({ rect, parent, entry })

describe('marqueePicks', () => {
  const entry = (name: string, loc: string, index: number | null) => ({ node: nodeOf(name), site: { loc, tag: 'Chip' }, index })
  const made = new Map<string, { name: string; parentNode?: unknown }>()
  // One node for each name.
  const nodeOf = (name: string) => made.get(name) ?? made.set(name, { name }).get(name)!

  test('gives the element of each selected candidate with the index of its copy', () => {
    // Three copies of one place; the candidates are the second and the third.
    const entries = [entry('a', 'x:1:1', 0), entry('b', 'x:1:1', 1), entry('c', 'x:1:1', 2)]
    const candidates = [candidate(box(0, 0, 10, 10), null, 1), candidate(box(20, 0, 10, 10), null, 2)]
    expect(marqueePicks(entries, candidates, [0, 1])).toEqual([
      { node: nodeOf('b'), loc: 'x:1:1', name: 'Chip', index: 1 },
      { node: nodeOf('c'), loc: 'x:1:1', name: 'Chip', index: 2 },
    ])
    expect(marqueePicks(entries, candidates, [1])).toEqual([{ node: nodeOf('c'), loc: 'x:1:1', name: 'Chip', index: 2 }])
    expect(marqueePicks(entries, candidates, [])).toEqual([])
  })

  test('the outer element of a node that it shares with an inner element has its own place and index', () => {
    const entries = [entry('a', 'card:1:1', 0), entry('a', 'row:1:1', 0), entry('b', 'card:1:1', 1), entry('b', 'row:1:1', 1)]
    const candidates = candidatesOf(entries, () => box(0, 0, 10, 10))
    expect(marqueePicks(entries, candidates, [1])).toEqual([{ node: nodeOf('b'), loc: 'row:1:1', name: 'Chip', index: 1 }])
  })

  test('an outer element that repeats the place of an inner element of its node has the index of that copy', () => {
    // The outer element of each node gives its place to its inner one: two
    // copies, and the last entry of each node has no index of its own.
    const entries = [entry('a', 'x:1:1', 0), entry('a', 'x:1:1', null), entry('b', 'x:1:1', 1), entry('b', 'y:1:1', 0), entry('b', 'x:1:1', null)]
    const candidates = candidatesOf(entries, () => box(0, 0, 10, 10))
    expect(marqueePicks(entries, candidates, [0, 1])).toEqual([
      { node: nodeOf('a'), loc: 'x:1:1', name: 'Chip', index: 0 },
      { node: nodeOf('b'), loc: 'x:1:1', name: 'Chip', index: 1 },
    ])
  })

  test('an entry with no index and no inner element with its place, and an index of no candidate, give nothing', () => {
    // The entry before is of a different node.
    const entries = [entry('a', 'x:1:1', 0), entry('b', 'x:1:1', null)]
    const candidates = [candidate(box(0, 0, 10, 10), null, 1)]
    expect(marqueePicks(entries, candidates, [0, 5])).toEqual([])
  })
})

describe('insideOf', () => {
  const marquee = box(100, 100, 200, 200)

  test('an element that is whole inside is selected, its edges on the edges of the rectangle too', () => {
    expect(insideOf(marquee, [candidate(box(120, 120, 50, 50))])).toEqual([0])
    expect(insideOf(marquee, [candidate(box(100, 100, 200, 200))])).toEqual([0])
  })

  test('an element that the rectangle only touches or cuts is not selected', () => {
    // It lies next to the rectangle, with one shared edge.
    expect(insideOf(marquee, [candidate(box(300, 120, 50, 50))])).toEqual([])
    // The rectangle cuts it at each of the four sides.
    expect(insideOf(marquee, [candidate(box(90, 120, 50, 50))])).toEqual([])
    expect(insideOf(marquee, [candidate(box(120, 90, 50, 50))])).toEqual([])
    expect(insideOf(marquee, [candidate(box(260, 120, 50, 50))])).toEqual([])
    expect(insideOf(marquee, [candidate(box(120, 260, 50, 50))])).toEqual([])
    // The rectangle is inside the element.
    expect(insideOf(marquee, [candidate(box(0, 0, 500, 500))])).toEqual([])
  })

  test('a parent and its children inside: only the parent', () => {
    const candidates = [candidate(box(110, 110, 150, 150)), candidate(box(120, 120, 40, 40), 0), candidate(box(170, 120, 40, 40), 0)]
    expect(insideOf(marquee, candidates)).toEqual([0])
  })

  test('a child of a child of a parent that is inside is not selected, also when its own parent is not inside', () => {
    // The middle element goes out of the rectangle (an overflow), its child is inside again.
    const candidates = [candidate(box(110, 110, 150, 150)), candidate(box(120, 120, 400, 40), 0), candidate(box(130, 125, 20, 20), 1)]
    expect(insideOf(marquee, candidates)).toEqual([0])
  })

  test('the children inside with their parent outside: each child', () => {
    const candidates = [
      candidate(box(0, 0, 600, 600)),
      candidate(box(120, 120, 40, 40), 0),
      candidate(box(170, 120, 40, 40), 0),
      // A sibling that the rectangle cuts.
      candidate(box(280, 120, 40, 40), 0),
    ]
    expect(insideOf(marquee, candidates)).toEqual([1, 2])
  })

  test('an element that the crop of its frame cuts is no candidate, thus a rectangle around the crop selects the block', () => {
    // The crop of an option: the block with a margin. The root of the screen
    // is larger than the crop on each side, the block is whole in it.
    const crop = box(100, 100, 150, 150)
    const root = box(0, 0, 600, 600)
    const block = box(116, 116, 118, 118)
    const rects = new Map<object, Rect>()
    const rootNode: { parentNode?: unknown } = { parentNode: null }
    const blockNode: { parentNode?: unknown } = { parentNode: rootNode }
    rects.set(rootNode, root)
    rects.set(blockNode, block)
    const candidates = candidatesOf([{ node: rootNode }, { node: blockNode }], (node) => uncut(rects.get(node)!, crop))
    expect(candidates.map((entry) => entry.rect)).toEqual([block])
    // A rectangle around the whole crop.
    expect(insideOf(box(90, 90, 170, 170), candidates)).toEqual([0])
  })

  test('no candidate gives nothing', () => {
    expect(insideOf(marquee, [])).toEqual([])
  })
})

describe('candidatesOf', () => {
  // Plain objects in place of DOM nodes: a rectangle and the parent node.
  type Node = { name: string; rect: Rect | null; parentNode: Node | null }
  const node = (name: string, rect: Rect | null, parentNode: Node | null = null): Node => ({ name, rect, parentNode })
  const rectOf = (item: Node) => item.rect
  const entries = (...nodes: Node[]) => nodes.map((item) => ({ node: item }))

  test('each element with a size is a candidate, with its nearest parent', () => {
    const stack = node('stack', box(0, 0, 300, 100))
    const first = node('first', box(10, 10, 100, 40), stack)
    const second = node('second', box(120, 10, 100, 40), stack)
    expect(candidatesOf(entries(stack, first, second), rectOf)).toEqual([
      { rect: stack.rect, parent: null, entry: 0 },
      { rect: first.rect, parent: 0, entry: 1 },
      { rect: second.rect, parent: 0, entry: 2 },
    ])
  })

  test('a node that two elements share gives one candidate, its outer element', () => {
    // `sitesIn` gives the inner element first: the entries 1 and 2 are one node.
    const stack = node('stack', box(0, 0, 300, 100))
    const card = node('card', box(10, 10, 100, 40), stack)
    const label = node('label', box(20, 20, 50, 20), card)
    expect(candidatesOf(entries(stack, card, card, label), rectOf)).toEqual([
      { rect: stack.rect, parent: null, entry: 0 },
      { rect: card.rect, parent: 0, entry: 2 },
      { rect: label.rect, parent: 1, entry: 3 },
    ])
  })

  test('an element with no size is no candidate', () => {
    const stack = node('stack', box(0, 0, 300, 100))
    const hidden = node('hidden', box(10, 10, 0, 0), stack)
    const line = node('line', box(10, 10, 100, 0), stack)
    expect(candidatesOf(entries(stack, hidden, line), rectOf)).toEqual([{ rect: stack.rect, parent: null, entry: 0 }])
  })

  test('an element with no rectangle (hidden by the preview, out of the crop) is no candidate', () => {
    const stack = node('stack', box(0, 0, 300, 100))
    const gone = node('gone', null, stack)
    expect(candidatesOf(entries(stack, gone), rectOf)).toEqual([{ rect: stack.rect, parent: null, entry: 0 }])
  })

  test('the parent index goes through an element that is no candidate and a node with no element', () => {
    const stack = node('stack', box(0, 0, 300, 100))
    // An element with no size (its children show all the same).
    const contents = node('contents', box(0, 0, 0, 0), stack)
    // A node of the library with no element of the screen file: it is in no entry.
    const inner = node('inner', box(5, 5, 200, 60), contents)
    const chip = node('chip', box(10, 10, 60, 20), inner)
    const root = node('other', box(0, 200, 300, 100))
    expect(candidatesOf(entries(stack, contents, chip, root), rectOf)).toEqual([
      { rect: stack.rect, parent: null, entry: 0 },
      { rect: chip.rect, parent: 0, entry: 2 },
      { rect: root.rect, parent: null, entry: 3 },
    ])
  })

  test('no entry gives nothing', () => {
    expect(candidatesOf([], rectOf)).toEqual([])
  })

  test('with `insideOf`: a rectangle around a parent takes the parent, one around its children takes them', () => {
    const stack = node('stack', box(0, 0, 300, 100))
    const first = node('first', box(10, 10, 100, 40), stack)
    const second = node('second', box(120, 10, 100, 40), stack)
    const candidates = candidatesOf(entries(stack, first, second), rectOf)
    expect(insideOf(box(-10, -10, 400, 200), candidates)).toEqual([0])
    expect(insideOf(box(5, 5, 250, 50), candidates)).toEqual([1, 2])
  })
})

describe('marqueeAfter', () => {
  const press = (starts = true, pointer = 1): MarqueeEvent => ({ type: 'press', point: { x: 10, y: 10 }, pointer, starts })
  const move = (dx: number, dy = 0, pointer = 1, down = true): MarqueeEvent => ({
    type: 'move',
    point: { x: 10 + dx, y: 10 + dy },
    pointer,
    down,
  })
  const release = (pointer = 1): MarqueeEvent => ({ type: 'release', pointer })
  const run = (events: MarqueeEvent[], from: Marquee = idleMarquee) => {
    let state = from
    const results = events.map((event) => {
      const result = marqueeAfter(state, event)
      state = result.state
      return result
    })
    return { state, results }
  }

  test('a press that cannot start a rectangle stays idle', () => {
    expect(marqueeAfter(idleMarquee, press(false)).state).toBe(idleMarquee)
  })

  test('a move below the threshold stays pressed and shows no rectangle', () => {
    const { state } = run([press(), move(dragThreshold - 1)])
    expect(state).toEqual({ kind: 'pressed', start: { x: 10, y: 10 }, pointer: 1 })
    expect(shownMarquee(state)).toBeNull()
  })

  test('a move of the threshold or more starts the rectangle, in each direction', () => {
    const { state } = run([press(), move(dragThreshold)])
    expect(state).toEqual({ kind: 'dragging', start: { x: 10, y: 10 }, point: { x: 10 + dragThreshold, y: 10 }, pointer: 1 })
    expect(run([press(), move(0, -dragThreshold)]).state.kind).toBe('dragging')
    expect(run([press(), move(-3, -3)]).state.kind).toBe('dragging')
    expect(run([press(), move(2, 2)]).state.kind).toBe('pressed')
  })

  test('a rectangle that runs stays one below the threshold, and follows the pointer', () => {
    const { state } = run([press(), move(20, 20), move(1, 1)])
    expect(shownMarquee(state)).toEqual({ x: 10, y: 10, width: 1, height: 1 })
    const back = run([press(), move(20, 20), move(-30, -5)]).state
    expect(shownMarquee(back)).toEqual({ x: -20, y: 5, width: 30, height: 5 })
  })

  test('a move to the same point gives the same state', () => {
    const { state } = run([press(), move(20, 20)])
    expect(marqueeAfter(state, move(20, 20)).state).toBe(state)
  })

  test('a click with less movement: the release selects nothing and its click is not stopped', () => {
    const { results } = run([press(), move(1), release(), { type: 'click' }])
    expect(results[2]).toEqual({ state: idleMarquee, selected: null, stopClick: false })
    expect(results[3]).toEqual({ state: idleMarquee, selected: null, stopClick: false })
  })

  test('the release of a rectangle gives it, and the click after it is stopped one time', () => {
    const { results } = run([press(), move(40, 30), release(), { type: 'click' }, { type: 'click' }])
    expect(results[2]).toEqual({
      state: { kind: 'idle', guard: true },
      selected: { x: 10, y: 10, width: 40, height: 30 },
      stopClick: false,
    })
    expect(results[3]).toEqual({ state: idleMarquee, selected: null, stopClick: true })
    expect(results[4]!.stopClick).toBe(false)
  })

  test('a cancel of a press is idle with no guard, thus the next click is a pick', () => {
    const { results } = run([press(), move(1), { type: 'cancel' }, { type: 'click' }])
    expect(results[2]!.state).toBe(idleMarquee)
    expect(results[3]!.stopClick).toBe(false)
  })

  test('a cancel of a rectangle selects nothing, and the release and the click after it do nothing', () => {
    const { results } = run([press(), move(40, 30), { type: 'cancel' }, move(60, 30), release(), { type: 'click' }])
    expect(results[2]).toEqual({ state: { kind: 'idle', guard: true }, selected: null, stopClick: false })
    // The button is still down after Escape: the moves and the release change nothing.
    expect(results[3]!.state).toBe(results[2]!.state)
    expect(results[4]).toEqual({ state: { kind: 'idle', guard: true }, selected: null, stopClick: false })
    expect(results[5]!.stopClick).toBe(true)
  })

  test('a move with no button down ends a press and a rectangle as a cancel', () => {
    const pressed = run([press(), move(1), move(2, 0, 1, false), { type: 'click' }])
    expect(pressed.results[2]!.state).toBe(idleMarquee)
    expect(pressed.results[3]!.stopClick).toBe(false)
    const dragging = run([press(), move(40), move(50, 0, 1, false), release(), { type: 'click' }])
    expect(dragging.results[2]).toEqual({ state: { kind: 'idle', guard: true }, selected: null, stopClick: false })
    expect(dragging.results[3]!.selected).toBeNull()
    expect(dragging.results[4]!.stopClick).toBe(true)
  })

  test('a second pointer: its press, its moves and its release change nothing', () => {
    const pressed = marqueeAfter(idleMarquee, press()).state
    expect(marqueeAfter(pressed, press(true, 2)).state).toBe(pressed)
    expect(marqueeAfter(pressed, move(40, 40, 2)).state).toBe(pressed)
    expect(marqueeAfter(pressed, release(2)).state).toBe(pressed)

    const dragging = marqueeAfter(pressed, move(40, 30)).state
    expect(marqueeAfter(dragging, press(true, 2)).state).toBe(dragging)
    expect(marqueeAfter(dragging, move(90, 90, 2)).state).toBe(dragging)
    expect(marqueeAfter(dragging, move(90, 90, 2, false)).state).toBe(dragging)
    expect(marqueeAfter(dragging, release(2))).toEqual({ state: dragging, selected: null, stopClick: false })
    // The first pointer still ends its rectangle.
    expect(marqueeAfter(dragging, release()).selected).toEqual({ x: 10, y: 10, width: 40, height: 30 })
  })

  test('the guard ends with the next press, with one that starts a rectangle and with one that does not', () => {
    const guarded = run([press(), move(40), release()]).state
    expect(guarded).toEqual({ kind: 'idle', guard: true })
    expect(marqueeAfter(guarded, press(false)).state).toBe(idleMarquee)
    expect(run([press(false), { type: 'click' }], guarded).results[1]!.stopClick).toBe(false)
    expect(marqueeAfter(guarded, press()).state).toEqual({ kind: 'pressed', start: { x: 10, y: 10 }, pointer: 1 })
  })

  test('the guard ends with `settled`: a rectangle with no click stops no later pick', () => {
    const { results } = run([press(), move(40), release(), { type: 'settled' }, { type: 'click' }])
    expect(results[3]!.state).toBe(idleMarquee)
    expect(results[4]!.stopClick).toBe(false)
  })

  test('settled, click, release, move and cancel with nothing open change nothing', () => {
    for (const event of [{ type: 'settled' }, { type: 'click' }, { type: 'cancel' }, release(), move(40)] as MarqueeEvent[]) {
      expect(marqueeAfter(idleMarquee, event)).toEqual({ state: idleMarquee, selected: null, stopClick: false })
    }
  })
})

describe('uncut', () => {
  const crop = box(100, 100, 150, 150)

  test('a frame with no crop: the rectangle itself', () => {
    const rect = box(-20, 0, 4000, 10)
    expect(uncut(rect, null)).toBe(rect)
  })

  test('an element whole in the crop, its edges too', () => {
    expect(uncut(box(100, 100, 150, 150), crop)).toEqual(box(100, 100, 150, 150))
    expect(uncut(box(120, 130, 20, 20), crop)).toEqual(box(120, 130, 20, 20))
  })

  test('an element that the crop cuts on one side, and one that it does not show', () => {
    expect(uncut(box(120, 120, 400, 40), crop)).toBeNull()
    expect(uncut(box(90, 120, 40, 40), crop)).toBeNull()
    expect(uncut(box(120, 240, 40, 40), crop)).toBeNull()
    expect(uncut(box(400, 400, 40, 40), crop)).toBeNull()
  })

  test('an element out of the crop by the slack or less is in it', () => {
    expect(uncut(box(99.6, 100, 150.8, 150), crop, 0.75)).not.toBeNull()
    expect(uncut(box(99, 100, 150, 150), crop, 0.75)).toBeNull()
  })
})

describe('uncutNode', () => {
  const view = { x: 10, y: 20, scale: 2 }
  const node = (x: number, y: number, width: number, height: number) => ({ getBoundingClientRect: () => box(x, y, width, height) })

  test('a frame with no crop: the rectangle of the node in canvas coordinates', () => {
    expect(uncutNode(view, { x: 100, y: 50 }, node(5, 5, 4000, 10))).toEqual(box(220, 130, 8000, 20))
  })

  test('a frame with a crop: a node whole in the crop, and one that the crop cuts', () => {
    const frame = { x: 100, y: 50, crop: box(0, 100, 200, 80) }
    expect(uncutNode(view, frame, node(20, 110, 40, 40))).toEqual(box(250, 340, 80, 80))
    expect(uncutNode(view, frame, node(20, 90, 40, 40))).toBeNull()
    expect(uncutNode(view, frame, node(0, 0, 400, 400))).toBeNull()
  })

  test('the slack is one px of the frame document', () => {
    const frame = { x: 0, y: 0, crop: box(0, 100, 200, 80) }
    expect(uncutNode(view, frame, node(-0.8, 100, 40, 40))).not.toBeNull()
    expect(uncutNode(view, frame, node(-1.2, 100, 40, 40))).toBeNull()
  })
})
