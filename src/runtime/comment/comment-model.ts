// The comment layer of the page of the prototype (pure): the comment that a
// person writes on an element of the page, the key of its draft, and the
// places of the parts of the layer. `layer.ts` draws them.
//
// The layer is in the dev server only: the panel loads it inside a literal
// `if (import.meta.env.DEV)`, thus a build has none of its modules. It may
// import the pure modules of the editor (the locate step, the pick, the target,
// the request format); a test holds that it reaches no `react`, no `virtual:`
// module and no store or sync of the editor (`tools/comment-imports.test.ts`).

import { quoteOf, type Edit, type Target } from '../../requests/format.ts'
import { pinPoint, pinSize, pinsOf } from '../../editor/comments/pins.ts'
import { isAt, screenElementOf, type ScreenElement } from '../../editor/edits/anchor.ts'
import { elementOf, fiberOf, hostNode, screenElement, siteOf } from '../../editor/locate/fiber.ts'
import { isPlaced, locOf, type Item } from '../../editor/edits/model.ts'
import { commentEdit, newEditId } from '../../editor/inspector/edit.ts'
import { groupChanges, type Member } from '../../editor/selection/group.ts'
import { pointIn } from '../../editor/selection/geometry.ts'
import { candidatesOf, idleMarquee, insideOf, marqueeAfter, marqueePicks, type Marquee } from '../../editor/selection/marquee.ts'
import { hasSize } from '../../editor/selection/move.ts'
import { clickSelection, pickElement, type FrameDocument, type Picked } from '../../editor/selection/pick.ts'
import { sameState } from '../../related/pins.ts'
import { counted } from '../../words.ts'
import type { Rect } from '../dom.ts'
import type { Point, Position, Size } from '../panel-place.ts'
import type { State } from '../state.ts'

// The points, sizes and rectangles of the layer are the ones of the runtime
// (`panel-place.ts`, `dom.ts`; the same shape as the ones of the canvas), in
// the coordinates of the window; a part of the layer is placed at a
// `Position`, as the panel is.

// The width of a comment of the page: the own width of the screen (`width` of
// the list of the dev server), never the width of the window: each size of a
// window would else add a frame to the canvas. Null for a list with no width
// (not of the dev server): the box then writes no comment and says why
// (`noWidthError`).
export function pageWidth(screen: { width?: number }): number | null {
  return screen.width ?? null
}

export const noWidthError = 'Not saved: the list of the screens has no width of this screen. The text stays here.'

export type PageComment = {
  target: Target
  width: number
  // The values of the controls of the screen that are not the defaults
  // (`declaredState`).
  state: State
  // A text that `commentText` gave.
  text: string
  // The selected text of the element that the comment is about (`quoteOf`).
  quote?: string
  id?: string
}

// The edit of a comment of the page: the same edit as a comment of the canvas
// (`commentEdit`), with the combination of the page and the quote. The default
// combination has no `controls`: the format refuses an empty one.
export function pageComment({ target, width, state, text, quote, id = newEditId() }: PageComment): Edit {
  const plain = commentEdit(target, width, text, id)
  const edit = quote === undefined ? plain : { ...plain, change: { kind: 'comment' as const, text, quote } }
  return Object.keys(state).length === 0 ? edit : { ...edit, controls: { ...state } }
}

// The key of the draft of a new comment: the screen and the places in the code
// (each copy of a place shares it, as on the canvas). A group has the key of
// its places in any sequence, thus the same elements, selected again, find
// their text; a group of two copies of one place is that place. A draft lives
// while the page does.
export function pageDraftKey(screen: string, locs: readonly string[]): string {
  return JSON.stringify([screen, ...[...new Set(locs)].sort()])
}

// The title of the box of a new comment: the name of its element in the code,
// or the count of the elements of a group.
export function boxTitle(names: readonly string[]): string {
  return names.length === 1 ? names[0] : counted(names.length, 'element')
}

// A place of a group as the box knows it: the place in the code and its
// target, read at the time of the comment.
export type CommentPlace = { loc: string; target: Target }

// The edits of a comment on the elements of the box: one comment for each
// place in the code, with the same text, as the panel of a group on the canvas
// makes them (`groupChanges`): two copies of one place are one comment. The
// page shows one screen, thus a place of an own component is one place too.
// `ids`: the ids of the comments of an earlier write of the same text (the
// box keeps them): a write that reached the disk with no answer then gives no
// second copy (`addComments`).
export function pageComments(
  places: readonly CommentPlace[],
  comment: Omit<PageComment, 'target' | 'id'> & { screen: string },
  ids: readonly string[] = [],
): Edit[] {
  const { screen, ...rest } = comment
  const members: Member[] = places.map(({ loc, target }) => ({ screenId: screen, screenFile: target.file, loc, width: rest.width, target }))
  const edits = groupChanges(members, (_, target, width) => pageComment({ ...rest, target, width })).map((change) => change.edit)
  return edits.map((edit, index) => (ids[index] === undefined ? edit : { ...edit, id: ids[index] }))
}

// A selected element of the page: its place in the code and the index of its
// copy (the same element of a pick and of a rectangle).
export type Chosen = { loc: string; index: number }

const sameChosen = (a: Chosen, b: Chosen) => a.loc === b.loc && a.index === b.index

// What the elements of the page are after a click or a rectangle; null for no
// change. A plain click selects its element, and with none there closes the
// box (an empty list); a click with Shift, Ctrl or Cmd adds its element or
// takes it out, and with none there changes nothing (`clickSelection`, the
// rule of the canvas). A rectangle selects the elements whole inside it; with
// a modifier at the release it adds them, and a rectangle with nothing then
// changes nothing.
export type SelectAction<T> = { kind: 'click'; add: boolean; picked: T | null } | { kind: 'rectangle'; add: boolean; picked: readonly T[] }

export function selectionAfter<T extends Chosen>(selected: readonly T[], action: SelectAction<T>): T[] | null {
  if (action.kind === 'click') {
    const click = clickSelection(action.add, action.picked)
    if (click === null) return null
    if (click.action === 'clear') return []
    if (click.action === 'select') return [click.picked]
    const there = selected.some((entry) => sameChosen(entry, click.picked))
    return there ? selected.filter((entry) => !sameChosen(entry, click.picked)) : [...selected, click.picked]
  }
  const fresh: T[] = []
  for (const picked of action.picked) {
    if (!fresh.some((entry) => sameChosen(entry, picked))) fresh.push(picked)
  }
  if (!action.add) return fresh
  const added = fresh.filter((picked) => !selected.some((entry) => sameChosen(entry, picked)))
  return added.length === 0 ? null : [...selected, ...added]
}

// A press of the main button can start a rectangle when it is not on a part
// of the tool and not on a text: a drag that starts on a text selects the
// text, as the browser does. With a key that adds to the selection (`adds`:
// Shift, Ctrl or Cmd, `addsToSelection`) it starts a rectangle also on a
// text, thus it selects no text: a click with such a key adds an element, and
// a small slip of the pointer must not make it a quote that replaces the
// selection (macOS also gives a press with Ctrl as a context menu).
export function startsRectangle(press: { button: number; inLayer: boolean; onText: boolean; adds: boolean }): boolean {
  return press.button === 0 && !press.inLayer && (!press.onText || press.adds)
}

// True when a click picks an element of the page: a click of the main
// button with a point (a click of a key has `detail` 0), not on a part of the
// tool, whose press was not on a part of the tool either. The browser gives
// the click of a press and a release on two elements to their common parent:
// thus a press on the panel or the layer that ends on the page (a selection of
// the sentence of a refused copy, a press on the list of the comments) is no
// click of the page.
export function clickPicks(click: { button: number; detail: number; inLayer: boolean }, pressInLayer: boolean): boolean {
  return click.button === 0 && click.detail > 0 && !click.inLayer && !pressInLayer
}

// True when the point is on a text: in one of the rectangles of the text node
// that the browser gives for the point (`caretPositionFromPoint` gives the
// nearest one, also far from the point).
export function onTextAt(point: Point, rects: readonly Rect[]): boolean {
  return rects.some((rect) => hasSize(rect) && pointIn(rect, point))
}

// What the pointer does on the page: the state of the rectangle of the canvas
// (`marqueeAfter`: the threshold, the guard of the click of a release), the
// pointer of a press that can select a text (`text`, null with none), and the
// action of an event, which the layer resolves with the page.
export type Gesture = { marquee: Marquee; text: number | null }

export const idleGesture: Gesture = { marquee: idleMarquee, text: null }

// The rectangle state after a release that gave the box an action: its click
// picks nothing.
const guarded: Marquee = { kind: 'idle', guard: true }

// `press`: a button went down on the page; `starts` of `startsRectangle`,
// `text`: the press can select a text (the main button, not on a part of the
// tool; absent: false). `move`: `down` says that the main button is still
// down. `release`: `add` says that Shift, Ctrl or Cmd is down, `quoted` that
// the page has a selected text with an element (`quotedSelection`; absent:
// false). `click`: a click of the main button on the page. `cancel`: Escape,
// a blur of the window, a lost pointer. `settled`: a timer of 0 ms after a
// release, thus a release that ends with no click does not stop a later
// click.
export type GestureEvent =
  | { type: 'press'; point: Point; pointer: number; starts: boolean; text?: boolean }
  | { type: 'move'; point: Point; pointer: number; down: boolean }
  | { type: 'release'; pointer: number; add: boolean; quoted?: boolean }
  | { type: 'click'; point: Point; add: boolean }
  | { type: 'cancel' }
  | { type: 'settled' }

// `text`: the release of a press that selected a text; the layer reads the
// quote and its element from the selection of the page.
export type GestureAction =
  | { kind: 'click'; point: Point; add: boolean }
  | { kind: 'rectangle'; area: Rect; add: boolean }
  | { kind: 'text' }

// The same state for an event that changes nothing.
function gestureOf(state: Gesture, marquee: Marquee, text: number | null): Gesture {
  return marquee === state.marquee && text === state.text ? state : { marquee, text }
}

export function gestureAfter(state: Gesture, event: GestureEvent): { state: Gesture; action: GestureAction | null } {
  switch (event.type) {
    case 'press': {
      // A second press during a press or a rectangle changes nothing.
      if (state.marquee.kind !== 'idle') return { state, action: null }
      const marquee = marqueeAfter(state.marquee, event).state
      return { state: gestureOf(state, marquee, event.text === true && !event.starts ? event.pointer : null), action: null }
    }
    case 'move': {
      const marquee = marqueeAfter(state.marquee, event).state
      // A move with no button down: the release of the text was out of the window.
      const text = state.text === event.pointer && !event.down ? null : state.text
      return { state: gestureOf(state, marquee, text), action: null }
    }
    case 'release': {
      const result = marqueeAfter(state.marquee, { type: 'release', pointer: event.pointer })
      if (result.selected !== null) {
        return { state: gestureOf(state, result.state, null), action: { kind: 'rectangle', area: result.selected, add: event.add } }
      }
      // A selected text opens the box with its quote; the click of the release
      // picks nothing, also when it lands on a different element.
      if (state.text === event.pointer && event.quoted === true) return { state: gestureOf(state, guarded, null), action: { kind: 'text' } }
      return { state: gestureOf(state, result.state, null), action: null }
    }
    case 'click': {
      // The click of the release of a rectangle or of a text picks nothing.
      const result = marqueeAfter(state.marquee, { type: 'click' })
      return { state: gestureOf(state, result.state, state.text), action: result.stopClick ? null : { kind: 'click', point: event.point, add: event.add } }
    }
    case 'cancel':
      return { state: gestureOf(state, marqueeAfter(state.marquee, event).state, null), action: null }
    case 'settled':
      return { state: gestureOf(state, marqueeAfter(state.marquee, event).state, state.text), action: null }
  }
}

// The ends of the selected text of the page, as `textMark` reads them: the
// fields of a selection of the page.
export type SelectionEnds = {
  isCollapsed: boolean
  rangeCount: number
  anchorNode: unknown
  anchorOffset: number
  focusNode: unknown
  focusOffset: number
}

export type TextMark = { anchor: unknown; anchorOffset: number; focus: unknown; focusOffset: number }

// The ends of a selected text; null for none (no range, or a collapsed one).
export function textMark(selection: SelectionEnds | null): TextMark | null {
  if (selection === null || selection.isCollapsed || selection.rangeCount !== 1) return null
  const { anchorNode, anchorOffset, focusNode, focusOffset } = selection
  return { anchor: anchorNode, anchorOffset, focus: focusNode, focusOffset }
}

// True when the press selected the text that the page has at its release: a
// text with ends different from the ones at the press. A text that was
// selected before the press stays selected until the release of a plain click
// in it (the browser takes it away after the release), and it is no quote of
// that click; nor of a click with Ctrl on macOS, which takes away no text.
export function pressSelected(atPress: TextMark | null, atRelease: TextMark | null): boolean {
  if (atRelease === null) return false
  if (atPress === null) return true
  return (
    atPress.anchor !== atRelease.anchor ||
    atPress.anchorOffset !== atRelease.anchorOffset ||
    atPress.focus !== atRelease.focus ||
    atPress.focusOffset !== atRelease.focusOffset
  )
}

// The selection of the page, as `quotedSelection` reads it.
export type PageSelection = {
  isCollapsed: boolean
  rangeCount: number
  toString: () => string
  getRangeAt: (index: number) => { commonAncestorContainer: object }
}

// True when `node` is `outer` or inside it.
function within(node: object, outer: object): boolean {
  for (let current: unknown = node; current; current = (current as { parentNode?: unknown }).parentNode) {
    if (current === outer) return true
  }
  return false
}

// The screen element that has the whole of a selected text: the nearest
// screen element above the common node of the selection whose first node
// holds that node (an element that renders more than one node can hold only
// its first one), with the index of its copy. Null for a node with no screen
// element.
export function holderOf(document: FrameDocument, node: object): Picked | null {
  for (let element = screenElement(fiberOf(node)); element !== null; element = screenElement(element.return)) {
    const first = hostNode(element)
    if (first !== null && within(node, first)) return pickElement(document, element)
  }
  return null
}

// The quote of the selection of the page and the screen element that has the
// whole of it; null for no selection, a selection of white space only, or one
// with no screen element. The quote has one space for each run of white space
// and `quoteLimit` characters at most (`quoteOf`).
export function quotedSelection(document: FrameDocument, selection: PageSelection | null): { picked: Picked; quote: string } | null {
  if (selection === null || selection.isCollapsed || selection.rangeCount !== 1) return null
  const quote = quoteOf(selection.toString())
  if (quote === undefined) return null
  const picked = holderOf(document, selection.getRangeAt(0).commonAncestorContainer)
  return picked === null ? null : { picked, quote }
}

// The elements that a rectangle selects, with the rule of the canvas: each
// element whole inside it that has no element above it whole inside
// (`insideOf`), as a click picks it (`marqueePicks`). `entries` are the
// entries of `sitesIn` of the page, `rectOf` gives the rectangle of a node in
// the window, null for none.
export function picksInside<N extends { parentNode?: unknown }>(
  entries: readonly { node: N; site: { loc: string; tag: string }; index: number | null }[],
  rectOf: (node: N) => Rect | null,
  area: Rect,
): { node: N; loc: string; name: string; index: number }[] {
  const candidates = candidatesOf(entries, rectOf)
  return marqueePicks(entries, candidates, insideOf(area, candidates))
}

// The space between a part of the layer and the element, and between a part
// and the edge of the window.
export const layerGap = 8

// A value of one axis that keeps a part of `size` inside `room`, with the gap
// at the two ends; at the start when the part is larger.
function fit(value: number, size: number, room: number): number {
  return Math.max(layerGap, Math.min(value, room - size - layerGap))
}

// The place of the box of a new comment at its element: below it, else above
// it, else at its right, else at its left, aligned with its start; else over
// the element. Always inside the window as far as it fits.
export function boxPlace(anchor: Rect, box: Size, view: Size): Position {
  const below = anchor.y + anchor.height + layerGap
  if (below + box.height + layerGap <= view.height) return { left: fit(anchor.x, box.width, view.width), top: fit(below, box.height, view.height) }
  const above = anchor.y - layerGap - box.height
  if (above >= layerGap) return { left: fit(anchor.x, box.width, view.width), top: fit(above, box.height, view.height) }
  const right = anchor.x + anchor.width + layerGap
  if (right + box.width + layerGap <= view.width) return { left: fit(right, box.width, view.width), top: fit(anchor.y, box.height, view.height) }
  const left = anchor.x - layerGap - box.width
  if (left >= layerGap) return { left: fit(left, box.width, view.width), top: fit(anchor.y, box.height, view.height) }
  return { left: fit(anchor.x, box.width, view.width), top: fit(anchor.y, box.height, view.height) }
}

// The place of the thread of a mark, at the mark (`mark`, the rectangle of its
// node: a mark of two digits or of several comments is wider than a pin):
// below it, else above it, aligned with its right edge, thus the thread goes
// to the left, over the element of the mark, and not out of the window. With
// no room below or above, over the mark. Always inside the window as far as
// it fits.
export function threadPlace(mark: Rect, box: Size, view: Size): Position {
  const left = fit(mark.x + mark.width - box.width, box.width, view.width)
  const below = mark.y + mark.height + layerGap
  if (below + box.height + layerGap <= view.height) return { left, top: fit(below, box.height, view.height) }
  const above = mark.y - layerGap - box.height
  if (above >= layerGap) return { left, top: fit(above, box.height, view.height) }
  return { left, top: fit(mark.y, box.height, view.height) }
}

// The place of a thread: at its mark (`mark`, the rectangle of the mark,
// `markRectOf` and `threadPlace`), else, with no mark (a comment on the
// screen, or one whose element is not on the page), at the top of the window,
// in the middle (`freeAnchor`).
export function threadAt(mark: Rect | null, box: Size, view: Size): Position {
  return mark === null ? boxPlace(freeAnchor(box, view), box, view) : threadPlace(mark, box, view)
}

// The place of the name of an outlined element: above its top left corner, or
// inside it at the top when there is no room above. Its left edge stays in the
// window.
export function labelPlace(anchor: Rect, label: Size, view: Size): Position {
  const top = anchor.y - label.height >= 0 ? anchor.y - label.height : Math.max(anchor.y, 0)
  return { left: Math.max(0, Math.min(anchor.x, view.width - label.width)), top }
}

// The comments of a request file that the page shows: the ones of the
// combination of its controls (`declaredState`), as items of the canvas with
// no mark (the page has no check of the edits). A comment of a different
// combination is in the list of the panel only.
export function shownComments(edits: readonly Edit[], state: State): Item[] {
  return edits.filter((edit) => edit.change.kind === 'comment' && sameState(edit.controls ?? {}, state)).map((edit) => ({ edit }))
}

// The element of the page at the place of a target: the first copy of the
// place as the anchor of the canvas reads it (its place, its tag in the code,
// its text as a label), and its rectangle in the window, null with no size.
export type PageElement = { element: ScreenElement; rect: Rect | null }

// A numbered mark of the page at the top right corner of an element: `key`
// is its place (`locOf`), `ids` its comments in the order of the file, and
// `title` its tooltip and accessible name.
export type PageMark = { key: string; number: number; ids: string[]; replied: boolean; rect: Rect; title: string }

// The marks of the comments that the page shows, numbered in the order of the
// code, as the pins of the canvas (`pinsOf`). A comment gets a mark only when
// the first copy of its place is on the page, has a size, and still agrees
// with its own target (`isAt`: the tag and the label): after a change of the
// file a different element can be at the old place, and the page has no check
// of the edits. The rule is for each comment, before the comments of a place
// are joined: a comment that does not agree is in the list only, and neither
// hides the mark of a comment that agrees nor joins it. `elementAt` gives the
// element of the place of a target, null when the page draws none; it is
// called once for each place.
export function pageMarks(items: readonly Item[], elementAt: (target: Target) => PageElement | null): PageMark[] {
  const elements = new Map<string, PageElement | null>()
  const elementOfPlace = (on: Target): PageElement | null => {
    const loc = locOf(on)
    if (!elements.has(loc)) elements.set(loc, elementAt(on))
    return elements.get(loc) ?? null
  }
  const checked = items.map((item): Item => {
    if (!isPlaced(item.edit)) return item
    const found = elementOfPlace(item.edit.target)
    return found !== null && found.rect !== null && isAt(found.element, item.edit.target) ? item : { ...item, waits: true }
  })
  const pins = pinsOf(checked, (edit) => elementOfPlace(edit.target)?.rect ?? null)
  return pins.flatMap(({ key, number, ids, replied, rect }) =>
    rect === null ? [] : [{ key, number, ids, replied, rect, title: `Mark ${number}: ${counted(ids.length, 'comment')}${replied ? ', the agent replied' : ''}. Click to open.` }],
  )
}

// The element of the first copy of a place on the page (`node`, a node of the
// map of `targetNodes`), as the anchor of the canvas reads it: its place in
// the code and its text (`text`, `codeText`), with its rectangle in the
// window (`rect`). Null when the node is gone or has no place in the code.
export function pageElementOf<N extends { isConnected: boolean }>(
  node: N | undefined,
  loc: string,
  text: (node: N) => string,
  rect: (node: N) => Rect,
): PageElement | null {
  if (node === undefined || !node.isConnected) return null
  const record = elementOf(node, loc)
  const site = record && siteOf(record)
  if (!site) return null
  const box = rect(node)
  return { element: screenElementOf(site, text(node)), rect: box.width === 0 && box.height === 0 ? null : box }
}

// The top left corner of a mark: its middle at the top right corner of the
// element (`pinPoint`); a mark has the size of a pin of the canvas.
export function markPlace(rect: Rect): Position {
  const { x, y } = pinPoint(rect, pinSize)
  return { left: x, top: y }
}

// The rectangle of a mark in the window, from the rectangle of its element
// (`markPlace`) and the size of the mark (`size`; a mark of several comments
// is wider than a pin): the thread of the mark is placed at it
// (`threadPlace`), with no read of the node of the mark, which the same pass
// places.
export function markRectOf(rect: Rect, size: Size): Rect {
  const { left, top } = markPlace(rect)
  return { x: left, y: top, width: size.width, height: size.height }
}

// The open comments of a mark (`key`), or of one comment that the list of the
// panel opened (`key` null until a mark has it).
export type Thread = { key: string | null; ids: string[] }

// The thread after new marks or a new file: a mark of its place gives its
// comments now; a thread with no mark keeps the comments that are still in
// the file, and takes the mark that has its first comment. `anchor` is the
// rectangle of the element of its mark (for the scroll into view; the
// thread itself is placed at the mark, `markRectOf` and `threadPlace`), null
// for a thread with none (a comment on the screen, or one whose element is
// not on the page). Null when none of its comments is left.
export function threadNow(
  thread: Thread,
  marks: readonly PageMark[],
  edits: readonly Edit[],
): { thread: Thread; anchor: Rect | null } | null {
  const mark =
    thread.key === null ? marks.find((entry) => entry.ids.includes(thread.ids[0])) : marks.find((entry) => entry.key === thread.key)
  if (mark !== undefined) return { thread: { key: mark.key, ids: mark.ids }, anchor: mark.rect }
  const ids = thread.ids.filter((id) => edits.some((edit) => edit.id === id && edit.change.kind === 'comment'))
  return ids.length === 0 ? null : { thread: { key: thread.key, ids }, anchor: null }
}

// The title of a thread: the element of its mark, else where its comments are.
export function threadTitle(comments: readonly Edit[], anchored: boolean): string {
  const target = comments[0]?.target ?? null
  if (anchored && target !== null) return `Comments on ${target.tag}`
  if (target === null) return 'Comments on the screen'
  return 'Comments whose element is not on the page'
}

// The anchor of a thread with no mark, for `boxPlace`: the box is at the top
// of the window, in the middle.
export function freeAnchor(box: Size, view: Size): Rect {
  return { x: (view.width - box.width) / 2, y: 0, width: 0, height: 0 }
}

// The entries of the box for the selected elements: an element that the box
// has already keeps its entry (with the target of the time of its selection),
// a new one gets the entry of `fresh`, and one with no place in the code
// (`fresh` gives null) is left out.
export function boxEntries<P, E extends { picked: P }>(before: readonly E[], elements: readonly P[], fresh: (picked: P) => E | null): E[] {
  return elements.flatMap((picked) => {
    const kept = before.find((entry) => entry.picked === picked)
    if (kept !== undefined) return [kept]
    const entry = fresh(picked)
    return entry === null ? [] : [entry]
  })
}

// The box after a new selection at `key` with `quote` (absent: none). The
// same places keep the text of the field (`field` null); with the same quote
// they also keep the ids of an earlier write of it and its error (`same`).
// A different quote is a different comment: no ids, and the error of the
// earlier write goes. New places show their draft and have no ids.
export function openedBox(
  before: { key: string; quote?: string; ids: readonly string[] } | null,
  key: string,
  quote: string | undefined,
  draft: string | undefined,
): { field: string | null; ids: readonly string[]; same: boolean } {
  if (before?.key !== key) return { field: draft ?? '', ids: [], same: false }
  return before.quote === quote ? { field: null, ids: before.ids, same: true } : { field: null, ids: [], same: false }
}

// The target of each selected element now, as on the canvas: the count of the
// copies and the text can change since its selection. `copies` gives the
// nodes of each place, read in one walk of the page and only when an element
// is still there; `targetOf` is the target of a node on the page. A node that
// the app took out keeps the target of its selection (`target`; null for an
// element that has none yet).
export function targetsNow<P extends { node: { isConnected: boolean }; loc: string }, S, T extends Target | null>(
  chosen: readonly { picked: P; site: S; target: T }[],
  copies: () => ReadonlyMap<string, readonly unknown[]>,
  targetOf: (picked: P, site: S, copies: number) => Target,
): (Target | T)[] {
  const byLoc = chosen.some(({ picked }) => picked.node.isConnected) ? copies() : null
  return chosen.map(({ picked, site, target }) =>
    picked.node.isConnected && byLoc !== null ? targetOf(picked, site, byLoc.get(picked.loc)?.length ?? 0) : target,
  )
}

// A box as the end of a write reads it: its places (`key`) and its quote
// (absent: none).
export type BoxComment = { key: string; quote?: string }

// What the box does after the write of its comment; `sent` is the box that
// wrote it, `now` the box now (a different selection during the write has its
// own box and text). The box is the same only with the same places and the
// same quote: a different quote is a different comment (`openedBox`). Saved:
// the box closes when it is still the one that wrote, and the draft of the
// places goes, but not while their box with a different quote is open, whose
// field has the text. Not saved: the text stays, and only the box that wrote
// says why.
export function afterSend(sent: BoxComment, now: BoxComment | null, saved: boolean): { dropDraft: boolean; close: boolean; error: boolean } {
  const places = now !== null && now.key === sent.key
  const same = places && now.quote === sent.quote
  return saved ? { dropDraft: same || !places, close: same, error: false } : { dropDraft: false, close: false, error: same }
}

// What Escape does in the layer, in this order: it cancels a rectangle that
// runs, puts back an open text of a comment (its thread stays), closes the
// thread, closes the box of a new comment. Null when nothing is open: the
// panel then ends the comment mode. The canvas has the same rule
// (`escapeAction` of `src/editor/focus.ts`).
export type LayerEscape = 'rectangle' | 'text' | 'thread' | 'box'

export function layerEscape(open: { rectangle: boolean; text: boolean; thread: boolean; box: boolean }): LayerEscape | null {
  if (open.rectangle) return 'rectangle'
  if (open.text) return 'text'
  if (open.thread) return 'thread'
  return open.box ? 'box' : null
}
