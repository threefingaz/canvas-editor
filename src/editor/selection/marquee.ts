import { shownRect, type FrameBox } from '../canvas/layout.ts'
import { inside, meets, type Point, type Rect, type View } from '../canvas/viewport.ts'
import { canvasCropOf, canvasRectOf } from './geometry.ts'
import { hasSize } from './move.ts'
import { dragThreshold } from './move-drag.ts'

// The pure parts of the rectangle of a selection: the user drags a rectangle
// on the canvas, and each element that is whole inside it is selected. The
// rectangle and each rectangle of an element are in canvas coordinates, thus
// the threshold needs no zoom.

// The rectangle between the point of the press and the pointer, in each
// direction of the drag.
export function marqueeRect(start: Point, point: Point): Rect {
  return {
    x: Math.min(start.x, point.x),
    y: Math.min(start.y, point.y),
    width: Math.abs(point.x - start.x),
    height: Math.abs(point.y - start.y),
  }
}

// The frames that the rectangle crosses: those whose shown rectangle
// (`shownRect`: the crop of an option with a part, else the whole box) it
// meets, in the sequence of `boxes`. The rectangle is in canvas coordinates
// and the boxes in world coordinates. A touch of an edge only is no meeting.
// Only these frames are read for their candidates.
export function crossed<B extends Pick<FrameBox, 'x' | 'y' | 'width' | 'height' | 'crop'>>(
  marquee: Rect,
  boxes: readonly B[],
  view: View,
): B[] {
  return boxes.filter((box) => meets(canvasRectOf(view, { x: 0, y: 0 }, shownRect(box)), marquee))
}

// The rectangle of an element as a candidate of the rectangle, in a frame
// with the crop `crop` (the two in the same coordinates; null for a frame
// that shows whole): the rectangle itself, or null for an element that the
// crop cuts or does not show. The user sees only a part of such an element,
// thus a rectangle around that part is not around the element: a rectangle
// around the whole crop of an option selects its block, not the root of the
// screen, which the crop cuts on each side. The crop is in whole px of the
// frame document and the rectangle of an element is not, thus an element
// that is out of the crop by `slack` or less (one px of the frame document,
// the scale of the view) is in it.
export function uncut(rect: Rect, crop: Rect | null, slack = 0): Rect | null {
  return crop === null || inside(rect, crop, slack) ? rect : null
}

// `uncut` for a node of a frame, with the slack of one px of the frame
// document: the rectangle of the node in canvas coordinates, or null for a
// node that the crop of its frame cuts or does not show. `box` is the frame
// box of the layout. It reads the rectangle of the node also for a frame
// with no crop: a caller that only tests leaves such a frame out itself.
export function uncutNode(
  view: View,
  box: Point & { crop?: Rect },
  node: { getBoundingClientRect: () => Rect },
): Rect | null {
  return uncut(canvasRectOf(view, box, node.getBoundingClientRect()), canvasCropOf(view, box), view.scale)
}

// An element that the rectangle can select. `entry` is the index of its entry
// in the list that `candidatesOf` got, and `parent` the index (in the list of
// the candidates) of the nearest candidate above it, null with none.
export type Candidate = { rect: Rect; parent: number | null; entry: number }

// The candidates of a frame, from the entries of `sitesIn` (each screen
// element with its first node, in document order, inner first for the
// elements of one node): the outer element of each node, when it has a size.
// `rectOf` gives the rectangle of a node, or null for a node that is no
// candidate (hidden by the preview, cut by the crop of its frame, `uncut`). The
// parent is the candidate of the nearest node above the node that has one:
// a node with no element, with no size or with no rectangle is passed.
export function candidatesOf<N extends { parentNode?: unknown }>(
  entries: readonly { node: N }[],
  rectOf: (node: N) => Rect | null,
): Candidate[] {
  const result: Candidate[] = []
  const byNode = new Map<unknown, number>()
  entries.forEach(({ node }, entry) => {
    // The last entry of a node is its outer element.
    if (entries[entry + 1]?.node === node) return
    const rect = rectOf(node)
    if (!rect || !hasSize(rect)) return
    let parent: number | null = null
    for (let above = node.parentNode; above; above = (above as { parentNode?: unknown }).parentNode) {
      const index = byNode.get(above)
      if (index !== undefined) {
        parent = index
        break
      }
    }
    byNode.set(node, result.length)
    result.push({ rect, parent, entry })
  })
  return result
}

// The indexes of the candidates that the rectangle selects: each one that is
// whole inside it and has no candidate above it that is whole inside it. A
// candidate that the rectangle only touches or cuts is not selected.
export function insideOf(marquee: Rect, candidates: readonly Candidate[]): number[] {
  const whole = candidates.map((candidate) => inside(candidate.rect, marquee))
  const result: number[] = []
  candidates.forEach((candidate, index) => {
    if (!whole[index]) return
    for (let parent = candidate.parent; parent !== null; parent = candidates[parent]?.parent ?? null) {
      if (whole[parent]) return
    }
    result.push(index)
  })
  return result
}

// The elements that the rectangle selects in one frame, as a click picks
// them: `entries` are the entries of `sitesIn` with the index of each copy,
// `candidates` those of `candidatesOf`, and `inside` the indexes of
// `insideOf`. The outer element of a node can repeat the location of an inner
// element of that node, and then has no index of its own: its index is that
// of the inner element with its location, the copy that a click on the node
// gives too (the entries of one node are next to each other, inner first).
export function marqueePicks<N>(
  entries: readonly { node: N; site: { loc: string; tag: string }; index: number | null }[],
  candidates: readonly Candidate[],
  inside: readonly number[],
): { node: N; loc: string; name: string; index: number }[] {
  return inside.flatMap((candidate) => {
    const at = candidates[candidate]?.entry ?? -1
    const entry = entries[at]
    if (!entry) return []
    let index = entry.index
    for (let inner = at - 1; index === null && entries[inner]?.node === entry.node; inner -= 1) {
      if (entries[inner].site.loc === entry.site.loc) index = entries[inner].index
    }
    return index === null ? [] : [{ node: entry.node, loc: entry.site.loc, name: entry.site.tag, index }]
  })
}

// The state of the rectangle. `pointer` is the id of the pointer of the
// press: the events of a second pointer change nothing. `guard` is true after
// a rectangle until the click that follows it, the next press, or `settled`:
// that click picks nothing and clears nothing.
export type Marquee =
  | { kind: 'idle'; guard: boolean }
  | { kind: 'pressed'; start: Point; pointer: number }
  | { kind: 'dragging'; start: Point; point: Point; pointer: number }

// `press`: a button went down on the canvas. `starts` is true when the press
// can start a rectangle (the main button, no Space, Preview off, on the empty
// canvas or on a frame, and the drag of a move did not take it). `move`: the
// pointer moved; `down` says that the main button is still down, and a move
// with no button down ends a press or a rectangle as a cancel (the release
// did not come). `cancel`: Escape, a lost pointer capture, a blur of the
// window. `settled`: a timer of 0 ms after a release, thus a rectangle that
// ends with no click does not stop a later pick.
export type MarqueeEvent =
  | { type: 'press'; point: Point; pointer: number; starts: boolean }
  | { type: 'move'; point: Point; pointer: number; down: boolean }
  | { type: 'release'; pointer: number }
  | { type: 'cancel' }
  | { type: 'click' }
  | { type: 'settled' }

// `selected` is the rectangle to select with, at the release of a rectangle.
export type MarqueeResult = { state: Marquee; selected: Rect | null; stopClick: boolean }

export const idleMarquee: Marquee = { kind: 'idle', guard: false }

const guarded: Marquee = { kind: 'idle', guard: true }

// The rectangle that shows: only while one runs.
export function shownMarquee(state: Marquee): Rect | null {
  return state.kind === 'dragging' ? marqueeRect(state.start, state.point) : null
}

// The next state, the rectangle to select with at the release, and whether a
// click is stopped. An event that changes nothing gives the same state.
export function marqueeAfter(state: Marquee, event: MarqueeEvent): MarqueeResult {
  const same: MarqueeResult = { state, selected: null, stopClick: false }
  switch (event.type) {
    case 'press': {
      // A second press during a press or a rectangle changes nothing.
      if (state.kind !== 'idle') return same
      if (event.starts) return { ...same, state: { kind: 'pressed', start: event.point, pointer: event.pointer } }
      return state.guard ? { ...same, state: idleMarquee } : same
    }
    case 'move': {
      if (state.kind === 'idle' || event.pointer !== state.pointer) return same
      if (!event.down) return marqueeAfter(state, { type: 'cancel' })
      if (state.kind === 'pressed') {
        const distance = Math.hypot(event.point.x - state.start.x, event.point.y - state.start.y)
        if (distance < dragThreshold) return same
      }
      if (state.kind === 'dragging' && state.point.x === event.point.x && state.point.y === event.point.y) return same
      return { ...same, state: { kind: 'dragging', start: state.start, point: event.point, pointer: state.pointer } }
    }
    case 'release': {
      if (state.kind === 'idle' || event.pointer !== state.pointer) return same
      // A press with less movement than the threshold stays a click.
      if (state.kind === 'pressed') return { ...same, state: idleMarquee }
      return { state: guarded, selected: marqueeRect(state.start, state.point), stopClick: false }
    }
    case 'cancel': {
      // A canceled rectangle also stops the click of its release: the pointer
      // moved, and a pick there would surprise the user.
      if (state.kind === 'pressed') return { ...same, state: idleMarquee }
      if (state.kind === 'dragging') return { ...same, state: guarded }
      return same
    }
    case 'click': {
      if (state.kind === 'idle' && state.guard) return { state: idleMarquee, selected: null, stopClick: true }
      return same
    }
    case 'settled': {
      if (state.kind === 'idle' && state.guard) return { ...same, state: idleMarquee }
      return same
    }
  }
}
