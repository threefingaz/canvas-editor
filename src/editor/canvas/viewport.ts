import { clamp } from '../clamp.ts'

// The view of the canvas: where the world is and how large it shows.
// A world point `w` shows at the canvas point `w * scale + (x, y)`. All the
// functions here are pure; the canvas component reads the events and calls them.

export type View = { x: number; y: number; scale: number }
// The point and rectangle types of the editor, also for the selection.
export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Rect = { x: number; y: number; width: number; height: number }

// True for two equal rectangles, and for two missing ones (null or
// undefined).
export function sameRect(a: Rect | null | undefined, b: Rect | null | undefined): boolean {
  if (!a || !b) return (a ?? null) === (b ?? null)
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

// True when `rect` is whole inside `outer`, its edges too. `slack`: how far
// out of `outer` an edge of `rect` can be.
export function inside(rect: Rect, outer: Rect, slack = 0): boolean {
  return (
    rect.x >= outer.x - slack &&
    rect.y >= outer.y - slack &&
    rect.x + rect.width <= outer.x + outer.width + slack &&
    rect.y + rect.height <= outer.y + outer.height + slack
  )
}

// True when two rectangles meet: they share an area. A touch of an edge only
// is no meeting.
export function meets(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

export const minScale = 0.05
export const maxScale = 4

// The zoom values of the toolbar buttons.
export const zoomSteps = [minScale, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, maxScale]

// The free space around the content when the canvas centers it.
const centerPadding = 64

// The largest wheel delta that one zoom event uses. A mouse wheel with Ctrl
// gives large steps; a trackpad pinch gives small ones.
const maxZoomDelta = 50
const zoomSpeed = 0.01

// The pixels of one line of a wheel event in lines (`deltaMode` 1).
const wheelLinePx = 16

export function clampScale(scale: number): number {
  return clamp(scale, minScale, maxScale)
}

export function toWorld(view: View, point: Point): Point {
  return { x: (point.x - view.x) / view.scale, y: (point.y - view.y) / view.scale }
}

export function toScreen(view: View, point: Point): Point {
  return { x: point.x * view.scale + view.x, y: point.y * view.scale + view.y }
}

export function pan(view: View, dx: number, dy: number): View {
  return { x: view.x + dx, y: view.y + dy, scale: view.scale }
}

// Change the scale by `factor`; the world point below `point` stays in its place.
export function zoomAt(view: View, factor: number, point: Point): View {
  return scaleAt(view, view.scale * factor, point)
}

function scaleAt(view: View, scale: number, point: Point): View {
  const next = clampScale(scale)
  if (next === view.scale) return view
  const world = toWorld(view, point)
  return { x: point.x - world.x * next, y: point.y - world.y * next, scale: next }
}

// The next zoom step in (1) or out (-1), at `point` (the middle of the canvas
// for the toolbar buttons).
export function zoomStep(view: View, direction: 1 | -1, point: Point): View {
  const epsilon = 1e-6
  const next =
    direction > 0
      ? zoomSteps.find((step) => step > view.scale + epsilon)
      : zoomSteps.findLast((step) => step < view.scale - epsilon)
  return next === undefined ? view : scaleAt(view, next, point)
}

// The strips at the top and the bottom of the canvas that content must not
// take, in px on the screen: the title row above a frame, which keeps its
// size at each zoom, and the toolbar at the bottom.
export type Strips = { top: number; bottom: number }

export const noStrips: Strips = { top: 0, bottom: 0 }

// The strip of the toolbar at the bottom of the canvas with its distance from
// the edge, in px on the screen.
export const toolbarStrip = 64

// The strips of the canvas that the overlays cover, in px on the screen: the
// place of the notice at the top and the toolbar at the bottom. The bar of the
// selection and a floating panel stay out of them, and an element whose
// middle is in one of them is not in the view.
export const overlayStrips: Strips = { top: 48, bottom: toolbarStrip }

// The middle height of the free part of the canvas (the canvas less the
// strips); with no free height the strips are left out: the middle of the
// canvas.
function freeMiddleY(size: Size, strips: Strips): number {
  const free = size.height - strips.top - strips.bottom
  return free > 0 ? strips.top + free / 2 : size.height / 2
}

// A view with the content in the middle of the free part of the canvas: the
// canvas less the strips. Content that is larger than that part is made
// smaller to fit; small content shows at 100%.
export function centerOn(bounds: Rect, size: Size, strips: Strips, padding = centerPadding): View {
  const freeHeight = size.height - strips.top - strips.bottom
  const space = { width: size.width - padding * 2, height: freeHeight - padding * 2 }
  let scale = 1
  if (bounds.width > 0 && bounds.height > 0 && space.width > 0 && space.height > 0) {
    scale = clampScale(Math.min(1, space.width / bounds.width, space.height / bounds.height))
  }
  return {
    x: size.width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: freeMiddleY(size, strips) - (bounds.y + bounds.height / 2) * scale,
    scale,
  }
}

// True when the middle of `rect` (in canvas coordinates) is in the free part
// of the canvas (the canvas less the strips), at least `margin` px from each
// of its edges. Only the middle counts, thus an element that is larger than
// the canvas is in the view when its middle shows.
export function inView(rect: Rect, size: Size, margin: number, strips: Strips): boolean {
  const middle = middleOf(rect)
  return (
    middle.x >= margin &&
    middle.x <= size.width - margin &&
    middle.y >= strips.top + margin &&
    middle.y <= size.height - strips.bottom - margin
  )
}

// The point that a zoom of the toolbar or of a key keeps in its place: the
// middle of the selection (in canvas coordinates) when it is in the view,
// thus the selection stays in the view; else the middle of the canvas.
// `selection` is the rectangle of the one selected element: null with none
// and with more than one.
export function zoomAnchor(size: Size, selection: Rect | null): Point {
  if (selection !== null && inView(selection, size, 0, noStrips)) return middleOf(selection)
  return { x: size.width / 2, y: size.height / 2 }
}

// The view moved so that the middle of `rect` (in canvas coordinates) is in
// the middle of the free part of the canvas (the canvas less the strips); the
// scale stays. With no free height, the middle of the canvas.
export function centerRect(view: View, rect: Rect, size: Size, strips: Strips): View {
  const middle = middleOf(rect)
  return pan(view, size.width / 2 - middle.x, freeMiddleY(size, strips) - middle.y)
}

// The view that shows `rect` (in canvas coordinates): the same view when its
// middle is in the free part of the canvas, at least `margin` px from each of
// its edges (`inView`), else the view moved so that its middle is in the
// middle of the free part (`centerRect`). The scale stays.
export function revealView(view: View, rect: Rect, size: Size, margin: number, strips: Strips): View {
  return inView(rect, size, margin, strips) ? view : centerRect(view, rect, size, strips)
}

// The rectangle of the title row of a frame (`box`, in world coordinates) in
// canvas coordinates: above the top left corner of the frame, `height` px
// high at each zoom, as wide as the frame on the screen and at most
// `maxWidth` px: the part of the row with the title and its first parts.
export function titleRowRect(view: View, box: Rect, height: number, maxWidth: number): Rect {
  const corner = toScreen(view, box)
  return { x: corner.x, y: corner.y - height, width: Math.min(box.width * view.scale, maxWidth), height }
}

function middleOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
}

// The view after the canvas changed its size from `before` to `after`: the
// world point in the middle of the canvas stays in the middle, and the scale
// stays. The caller passes two sizes that are not empty: an empty size (the
// first size, or a canvas with no room) has no middle.
export function resized(view: View, before: Size, after: Size): View {
  const dx = (after.width - before.width) / 2
  const dy = (after.height - before.height) / 2
  if (dx === 0 && dy === 0) return view
  return pan(view, dx, dy)
}

// A wheel delta in pixels. `mode` is `WheelEvent.deltaMode`: 0 pixels, 1 lines,
// 2 pages of `pageSize` pixels.
export function wheelDelta(delta: number, mode: number, pageSize: number): number {
  if (mode === 1) return delta * wheelLinePx
  if (mode === 2) return delta * pageSize
  return delta
}

// The zoom factor of one wheel event with Ctrl or Cmd. A browser sends a
// trackpad pinch as such an event too.
export function wheelZoomFactor(deltaY: number): number {
  const delta = clamp(deltaY, -maxZoomDelta, maxZoomDelta)
  return Math.exp(-delta * zoomSpeed)
}

// The scroll values of a box that can scroll (`Element`).
export type ScrollBox = {
  scrollTop: number
  scrollLeft: number
  scrollHeight: number
  scrollWidth: number
  clientHeight: number
  clientWidth: number
}

// True when the box can still scroll in the direction of a wheel delta: a
// list in the comment bubble takes the wheel, and the canvas does not move.
// At its end the box cannot scroll further, and the canvas takes the wheel.
// One px of rounding counts as the end.
export function canScroll(box: ScrollBox, dx: number, dy: number): boolean {
  const down = box.scrollTop + box.clientHeight < box.scrollHeight - 1
  const right = box.scrollLeft + box.clientWidth < box.scrollWidth - 1
  return (dy > 0 && down) || (dy < 0 && box.scrollTop > 0) || (dx > 0 && right) || (dx < 0 && box.scrollLeft > 0)
}

// The last press of a pointer on the canvas, for the click that follows it:
// the press was on the background, it started a pan or came during one, its
// rectangle of a selection passed the threshold (`marqueed`, also for a
// rectangle that was canceled), and its release was on the background too.
export type CanvasPress = { background: boolean; panned: boolean; marqueed: boolean; released: boolean }

// A press of a pointer: whether it starts a pan (the middle button, or the
// main button with Space held, when no pan runs), whether it can start the
// rectangle of a selection, and its record. A rectangle starts with the main
// button and no pan, on the background or on the overlay of a frame
// (`onFrame`), with Preview off (`operating`), when the drag of the selected
// element did not take the press (`moveTook`).
export function pressOf(input: {
  button: number
  spaceDown: boolean
  panning: boolean
  onBackground: boolean
  onFrame: boolean
  operating: boolean
  moveTook: boolean
}): {
  startsPan: boolean
  startsMarquee: boolean
  press: CanvasPress
} {
  const pans = input.button === 1 || (input.spaceDown && input.button === 0)
  const panned = pans || input.panning
  const onCanvas = input.onBackground || input.onFrame
  return {
    startsPan: pans && !input.panning,
    startsMarquee: input.button === 0 && !panned && onCanvas && !input.operating && !input.moveTook,
    press: { background: input.onBackground, panned, marqueed: false, released: false },
  }
}

// The press after its rectangle passed the threshold.
export function marqueedPress(press: CanvasPress | null): CanvasPress | null {
  return press && { ...press, marqueed: true }
}

// The press after the release of its pointer.
export function releaseOf(press: CanvasPress | null, onBackground: boolean): CanvasPress | null {
  return press && { ...press, released: onBackground }
}

// True for a click on the background: the main button, a press and a release
// on the background with no pan and no rectangle of a selection (a rectangle
// from the background that ends on the background would else clear the
// selection that its release just made), and no listener that handled the
// click before (its default is prevented). The browser sends the click of a
// press and a release on two different elements to their common parent, the
// root of the canvas, thus the press and the release must be on the
// background too.
export function backgroundClick(input: {
  button: number
  onBackground: boolean
  press: CanvasPress | null
  defaultPrevented: boolean
}): boolean {
  const { press } = input
  if (input.button !== 0 || input.defaultPrevented || !input.onBackground || press === null) return false
  return press.background && press.released && !press.panned && !press.marqueed
}
