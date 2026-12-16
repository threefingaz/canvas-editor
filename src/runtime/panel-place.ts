// The place of the panel of the prototype on the window (pure): where a person
// dragged it, kept from the nearest corner, thus a smaller window and a new
// form of the panel keep it at that corner. `panel.ts` writes the result as
// `left` and `top`.

export type Size = { width: number; height: number }
export type Point = { x: number; y: number }
// The corner of the box in the window, as `left` and `top`.
export type Position = { left: number; top: number }

// The distance of the panel from the two edges of its corner: from the right
// edge when `right`, else from the left one; from the bottom when `bottom`,
// else from the top.
export type Place = { x: number; y: number; right: boolean; bottom: boolean }

// The form of the panel: one round button, or the bar.
export type PanelForm = 'open' | 'closed'

export type PanelState = { form: PanelForm; place: Place }

// The least distance of the panel from each edge of the window.
export const edgeMargin = 8

// At first: the bar at the bottom right corner.
export const firstState: PanelState = { form: 'open', place: { x: 16, y: 16, right: true, bottom: true } }

// A press that moves this far on the screen is a drag, else a click.
export const dragThreshold = 4

function clamp(value: number, least: number, most: number): number {
  // A panel wider than the window stays at its left or top edge.
  return Math.max(least, Math.min(value, most))
}

// The panel at a place: inside the window, `edgeMargin` from each edge.
export function positionOf(place: Place, panel: Size, view: Size): Position {
  const left = place.right ? view.width - panel.width - place.x : place.x
  const top = place.bottom ? view.height - panel.height - place.y : place.y
  return inside({ left, top }, panel, view)
}

export function inside({ left, top }: Position, panel: Size, view: Size): Position {
  return {
    left: Math.round(clamp(left, edgeMargin, view.width - panel.width - edgeMargin)),
    top: Math.round(clamp(top, edgeMargin, view.height - panel.height - edgeMargin)),
  }
}

// The distance of a popover of the panel from its button.
export const popoverGap = 6

// A popover of the panel next to its button (`button`, its rectangle in the
// window; `popover`, its whole size, as if nothing cut it): toward the middle
// of the window, thus it never opens off the edge that the panel is at, and
// it is on the side of the button with the more room. Below the button when
// the button is in the top half, else above it; from the left edge of the
// button when it is in the left half, else up to its right edge.
// `maxHeight`: the room on its side, thus a tall popover scrolls and never
// covers its button. Inside the window, `edgeMargin` from each edge; a
// popover wider than the window stays at its left edge.
export function popoverPlace(button: Point & Size, popover: Size, view: Size): Position & { maxHeight: number } {
  const below = button.y + button.height / 2 <= view.height / 2
  const room = below ? view.height - edgeMargin - (button.y + button.height + popoverGap) : button.y - popoverGap - edgeMargin
  const maxHeight = Math.max(0, Math.floor(room))
  const height = Math.min(popover.height, maxHeight)
  const top = below ? button.y + button.height + popoverGap : button.y - popoverGap - height
  const fromLeft = button.x + button.width / 2 <= view.width / 2
  const left = fromLeft ? button.x : button.x + button.width - popover.width
  return { ...inside({ left, top }, { width: popover.width, height }, view), maxHeight }
}

// The place of a position: from the corner nearest to the middle of the panel.
export function placeOf(position: Position, panel: Size, view: Size): Place {
  const { left, top } = inside(position, panel, view)
  const right = left + panel.width / 2 > view.width / 2
  const bottom = top + panel.height / 2 > view.height / 2
  return {
    x: Math.max(0, Math.round(right ? view.width - panel.width - left : left)),
    y: Math.max(0, Math.round(bottom ? view.height - panel.height - top : top)),
    right,
    bottom,
  }
}

// A press at `from` that is now at `to` drags the panel when it went
// `dragThreshold` or more.
export function dragStarts(from: Point, to: Point): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= dragThreshold
}

// The parts of the panel that keep their own press: a switcher, a link, a
// list of choices, and a part with `data-own-press` (the list of the
// comments, which scrolls, and each popover: the one of the states, and the
// one of a refused copy, whose sentence the person selects).
export const ownPress = 'button, a, select, [data-own-press]'

// The node that a press inside the panel drags with: the nearest part with
// `data-drag` (the grip, the round button, which keeps its click), else the
// panel itself, or null for a part that keeps its own press (`ownPress`) and
// for a press on no element.
export function dragHandle<T extends { closest(selector: string): T | null }>(target: T | null, panel: T): T | null {
  if (target === null) return null
  const handle = target.closest('[data-drag]')
  if (handle !== null) return handle
  return target.closest(ownPress) === null ? panel : null
}

// The width of a scroll bar that lies over the content (the default of
// macOS): the client area has its place too.
export const overlayScrollbar = 10

// A press at `offset` (from the corner of the padding box of a part that
// scrolls) is on its scroll bar: out of its client area, whose size has no
// scroll bar, or within `overlayScrollbar` of the edge of a scroll bar that
// lies over the content (the bottom edge of a part that scrolls sideways,
// the right edge of one that scrolls down).
export function onScrollbar(
  offset: Point,
  part: { clientWidth: number; clientHeight: number; scrollWidth: number; scrollHeight: number },
): boolean {
  if (offset.x >= part.clientWidth || offset.y >= part.clientHeight) return true
  if (part.scrollWidth > part.clientWidth && offset.y >= part.clientHeight - overlayScrollbar) return true
  return part.scrollHeight > part.clientHeight && offset.x >= part.clientWidth - overlayScrollbar
}

// What the end of a press on a part that drags does with the panel: `held`,
// a draw waited for the end of the press. After a drag, draw now (the click
// of its release does nothing). After a plain press, draw after its click
// (`later`): a new node now would take the pressed button away before its
// click, and a click on the round button would not open the panel. With no
// draw that waited, only place it again.
export function pressEnd(moved: boolean, held: boolean): 'draw' | 'later' | 'place' {
  if (!held) return 'place'
  return moved ? 'draw' : 'later'
}

// The position of a drag: the start of the panel moved with the pointer.
export function draggedTo(start: Position, from: Point, to: Point, panel: Size, view: Size): Position {
  return inside({ left: start.left + to.x - from.x, top: start.top + to.y - from.y }, panel, view)
}

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

// The kept state as `localStorage` has it; null for no text or a text that is
// not one.
export function parseState(text: string | null): PanelState | null {
  if (text === null) return null
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof data !== 'object' || data === null) return null
  const { form, place } = data as { form?: unknown; place?: unknown }
  if (form !== 'open' && form !== 'closed') return null
  if (typeof place !== 'object' || place === null) return null
  const { x, y, right, bottom } = place as Record<string, unknown>
  if (!finite(x) || !finite(y) || x < 0 || y < 0 || typeof right !== 'boolean' || typeof bottom !== 'boolean') return null
  return { form, place: { x, y, right, bottom } }
}
