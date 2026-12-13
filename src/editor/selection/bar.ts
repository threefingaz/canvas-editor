import type { Point, Rect, Size, Strips } from '../canvas/viewport.ts'
import { clamp } from '../clamp.ts'
import { arrowsOf, type Arrow, type Flow } from './move.ts'

// The bar of the selection: its place on the canvas and its actions. The bar
// is above the selected element, or below it when there is no room above, and
// it stays in the free part of the canvas: the canvas less the strips at the
// top (the notice) and at the bottom (the toolbar), and `gap` from the left
// and the right edge.

// The top left corner of the bar in canvas coordinates. `selection` is the
// rectangle of the selected element in canvas coordinates. The bar starts at
// the left edge of the selection, `gap` above it; with no room above, `gap`
// below it; with room on neither side (a selection that is as high as the
// free part or higher), inside the selection at its top. The result is kept
// in the free part, thus a selection out of the view gives a bar at the
// nearest edge. A canvas that is smaller than the bar gives the top left
// corner of the free part.
export function barPlace(selection: Rect, bar: Size, canvas: Size, gap: number, strips: Strips): Point {
  const x = clamp(selection.x, gap, canvas.width - gap - bar.width)
  const lowest = canvas.height - strips.bottom - bar.height
  const above = selection.y - gap - bar.height
  const below = selection.y + selection.height + gap
  const y = above >= strips.top ? above : below <= lowest ? below : selection.y
  return { x, y: clamp(y, strips.top, lowest) }
}

export type BarAction = 'comment' | 'options' | 'remove'

// The reason why an element with no place in the code takes no edit.
export const noSite = 'The element has no place in the code.'

// True when the selected element is inside an own component of the project:
// its place in the code (`siteFile`) is not in the file of the screen. False
// for an element with no place and for a screen that is not in the list.
export function inOwnComponent(siteFile: string | null, screenFile: string | null): boolean {
  return siteFile !== null && screenFile !== null && siteFile !== screenFile
}

// The actions of the bar, and the reason why they are off, or null when they
// work: each action of the bar is on or off for the same reason, the arrows
// of the move too. `options`: the screen can have options (`takesOptions`);
// an element of a different one has no "Ask for options". `block`: the reason why the screen
// takes no edit with a target (an open `keep`, see `editBlock`). `site`: the
// element has a place in the code; with none, it takes no edit. Which arrow
// of the move is on is `arrowNext` of `move.ts`, with `off`.
// `inComponent`: the element is inside an own component of the project: an
// option is a copy of the screen file, and that element is not in it, thus
// it has no "Ask for options" (the component on the screen has it).
export function barActions(state: { options: boolean; block: string | null; site: boolean; inComponent: boolean }): {
  actions: BarAction[]
  off: string | null
} {
  return {
    actions: !state.options || state.inComponent ? ['comment', 'remove'] : ['comment', 'options', 'remove'],
    off: state.site ? state.block : noSite,
  }
}

// The reason why a group has no "Ask for options".
export const noGroupOptions = {
  option: 'One of the elements is on an option screen, and an option has no options.',
  route: 'The screens of an app with its own router have no options.',
  inComponent: 'One of the elements is inside an own component, which has no options.',
}

// The actions of the bar of a group (more than one selected element). The
// bar always has the three, thus it keeps its width while the group changes.
export const groupBar: readonly BarAction[] = ['comment', 'options', 'remove']

// For each action of the bar of a group, the reason why it is off, or null
// when it works. `block`: the reason why the group takes no edit
// (`groupBlock`: a screen with an open `keep`, an element with no place in
// the code); it turns each action off. `option`: one of the elements is on an
// option screen; `route`: one is on a screen of an app with its own router;
// `inComponent`: one is inside an own component of the
// project. Such an element has no "Ask for options" (`barActions`), and a
// request for a part of the group would not be what the user sees selected,
// thus the action is off for all and says why.
export function groupOff(state: { block: string | null; option: boolean; route: boolean; inComponent: boolean }): Record<BarAction, string | null> {
  const options = state.option ? noGroupOptions.option : state.route ? noGroupOptions.route : state.inComponent ? noGroupOptions.inComponent : null
  return { comment: state.block, options: state.block ?? options, remove: state.block }
}

const arrowLabels: Record<Arrow, string> = {
  left: 'Move left (←)',
  right: 'Move right (→)',
  up: 'Move up (↑)',
  down: 'Move down (↓)',
}

// The two arrow buttons of the move, the one at the left (or at the top)
// first, each with its arrow and its label (`arrowsOf`). They name the
// direction on the screen: in a reversed flow the button at the left still
// moves the element to the left, and `stepOf` gives the step in the code.
export type MoveSide = { arrow: Arrow; label: string }

export function moveSides(flow: Flow): [MoveSide, MoveSide] {
  const [first, second] = arrowsOf(flow.axis)
  return [
    { arrow: first, label: arrowLabels[first] },
    { arrow: second, label: arrowLabels[second] },
  ]
}
