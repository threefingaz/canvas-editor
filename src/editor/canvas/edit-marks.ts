import { atPlace, isLive, isPlaced, isReplied, locOf, type Item, type PlacedEdit, type PlacedItem } from '../edits/model.ts'
import type { Point, Rect } from './viewport.ts'

// The marks of the open edits of one screen on the canvas: one mark for each
// element with edits that have a preview (`isLive`: no comment, no `options`
// or `keep` item, no stale item, no item with a reply of the agent), or with
// items that the agent did not apply (`replyMarked`), with their counts. A
// mark with a reply has a color of its own: such an item has no preview, thus
// with no mark its element looks like one with an applied edit. A comment
// with a reply has the mark of its pin instead, and a stale item none (its
// element is not at its place). A mark is derived from the list and the
// rectangle of each target in the frame document; nothing new is saved.

export type EditMark = {
  // The place of the target (`locOf`).
  key: string
  // The count of the edits with a preview on that element.
  count: number
  // The count of the items on that element that the agent did not apply.
  replied: number
  // The rectangle of the element in canvas coordinates.
  rect: Rect
}

// An item on an element that the agent did not apply and that gets the mark
// of a reply: not a comment (its pin has the mark), and at its place.
export function replyMarked(item: Item): item is PlacedItem {
  return isReplied(item) && atPlace(item) && isPlaced(item.edit) && item.edit.change.kind !== 'comment'
}

// An item whose element gets a mark of this layer.
export function marked(item: Item): item is PlacedItem {
  return isLive(item) || replyMarked(item)
}

// The size of a mark on the canvas, in px on the screen at each zoom.
export const markSize = 8

// `rectOf` gives the rectangle of the element of an edit, or null when its
// node is not found or the preview hides it (a `remove` edit): that element
// gets no mark. It is called once for each place. The marks keep the order of
// the first edit of each place in the list.
export function editMarks(items: readonly Item[], rectOf: (edit: PlacedEdit) => Rect | null): EditMark[] {
  const places = new Map<string, { edit: PlacedEdit; count: number; replied: number }>()
  for (const item of items) {
    const live = isLive(item)
    if (!live && !replyMarked(item)) continue
    const edit = item.edit
    const key = locOf(edit.target)
    const entry = places.get(key) ?? { edit, count: 0, replied: 0 }
    if (live) entry.count++
    else entry.replied++
    places.set(key, entry)
  }
  const marks: EditMark[] = []
  for (const [key, { edit, count, replied }] of places) {
    const rect = rectOf(edit)
    if (rect) marks.push({ key, count, replied, rect })
  }
  return marks
}

// The top left corner of a mark of `size` px on the screen, with its middle at
// the bottom left corner of the element: away from the badge of a marker (top
// left), the pin (top right) and the bar (above the element, or below it
// with a gap).
export function markPoint(rect: Rect, size: number): Point {
  return { x: rect.x - size / 2, y: rect.y + rect.height - size / 2 }
}
