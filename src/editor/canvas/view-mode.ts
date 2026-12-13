// The two views of the editor (pure): the canvas with all the frames, and one
// frame with the window for itself (the button Comment of the prototype). The
// address of the editor names the view, the screen and its combination
// (`editorPlaceOf`), thus a reload and the way back keep them.

import { samePin, type FramePin } from '../../related/pins.ts'
import { addressOf, editorAddress, editorPlaceOf, type EditorPlace } from '../../runtime/route.ts'
import type { State } from '../../runtime/state.ts'
import type { EditState } from '../edits/edit-states.ts'
import { framePartsOf, screenIdOf } from './frame-id.ts'
import { toolbarStrip, type Size, type View } from './viewport.ts'

// The strip at the top of the window in the view of one frame: the title row of
// the frame, with the pins of the comments on the screen and its actions, in
// px on the screen.
export const oneStrip = 32

// The place of an address of the editor. A screen that is not in the list
// gives the canvas.
export function placeOf(search: string, screens: readonly { id: string }[]): EditorPlace {
  const place = editorPlaceOf(search)
  return place.screen !== null && screens.some((screen) => screen.id === place.screen) ? place : { screen: null, state: {}, view: 'all' }
}

type SizedScreen = { id: string; width: number }

// The frames that the canvas shows only for now, by screen: the combination of
// the place of the address, the one of the view of one frame, and the ones of
// the open edits (`withEditStates`).
export type Visits = ReadonlyMap<string, readonly FramePin[]>

export const noVisits: Visits = new Map()

// The visits with one more combination of a screen, at `width` or else at the
// width of the screen; the same map when it is there already, or when the list
// does not have the screen.
export function withVisit(visits: Visits, screens: readonly SizedScreen[], screenId: string, state: State, width?: number): Visits {
  const screen = screens.find((entry) => entry.id === screenId)
  const there = visits.get(screenId) ?? []
  const visit = screen && { state, width: width ?? screen.width }
  if (!visit || there.some((other) => samePin(other, visit))) return visits
  return new Map(visits).set(screenId, [...there, visit])
}

// The visits with the ones of the open edits (`statesOfEdits`). Only a frame of
// the combination and the width of an edit can say where its element is, or
// that it is gone (`preview/edit-check.ts`): the canvas has that frame while the
// edit is open, also after a change of the width in the `meta` of the screen,
// or after the user took out the frame where the edit was made.
export function withEditStates(visits: Visits, screens: readonly SizedScreen[], editStates: readonly (readonly [string, readonly EditState[]])[]): Visits {
  let shown = visits
  for (const [screenId, states] of editStates) for (const { state, width } of states) shown = withVisit(shown, screens, screenId, state, width)
  return shown
}

// The frame that the Changes tab lists: the last one that the user clicked; a
// frame that is gone (its value left the code) gives the main frame of its
// screen, and a screen that is gone gives none.
export function listedFrame(listed: string | null, frames: readonly { id: string }[]): string | null {
  if (listed === null) return null
  const has = (id: string) => frames.some((frame) => frame.id === id)
  if (has(listed)) return listed
  const main = screenIdOf(listed)
  return has(main) ? main : null
}

// The view of one frame. `load` is a new number to load the same
// frame again. `listed`: whether the list had its screen (`inList`): true once it
// did, false when the screen then left it; none before.
export type OneView = { screen: string; state: State; load: number; listed?: boolean }

// The view after a new list of the screens, which has its screen or not
// (`there`); the same one with no change. A screen that leaves the list (an agent
// removed its file) ends its view: the canvas shows, and a later screen with the
// same id does not open the view again. A screen that the list never had is the
// new id of a rename whose list still comes. The answer of a rename can come
// after its list: `renamedOne` then opens the view again, thus it stays here.
export function inList(one: OneView, there: boolean): OneView {
  if (there) return one.listed === undefined ? { ...one, listed: true } : one
  return one.listed === true ? { ...one, listed: false } : one
}

// The view after a screen action that gave its screen the id `screen`; null for
// a screen that it deleted.
export function renamedOne(one: OneView, screen: string | null): OneView | null {
  if (screen === one.screen) return one
  return screen === null ? null : { screen, state: one.state, load: one.load }
}

// The view of one frame that the address of the editor names; null for the
// canvas.
export function firstOne(place: EditorPlace): OneView | null {
  return place.view === 'one' && place.screen !== null ? { screen: place.screen, state: place.state, load: 0 } : null
}

// From the canvas to one frame: the one of the selection, else the listed one,
// else the first one with no error. Null with no such frame.
export function oneFrom(
  selected: string | undefined,
  listed: string | null,
  frames: readonly { id: string; error?: string }[],
): OneView | null {
  const id = selected ?? listed ?? frames.find((frame) => frame.error === undefined)?.id
  if (id === undefined) return null
  const { screenId, state } = framePartsOf(id)
  return { screen: screenId, state, load: 0 }
}

// The view of one frame after the app in it went to a different place with
// Preview on: the last screen of the list where it was, in its combination, as a
// new load. `at` is null when it was at none.
export function oneAfterPreview(one: OneView, at: Omit<OneView, 'load'> | null): OneView {
  return { ...(at ?? one), load: one.load + 1 }
}

// The scale and the least height of the one frame, `width` px wide, in a
// window: it fills the window from the strip to the bottom. It keeps the width
// of its screen: in a window that is wider there is room at its sides, and in a
// narrower one it is smaller, thus all of its width shows. The app in it
// never renders at the width of the window, which changes with each resize.
export function oneSize(canvas: Size, width: number): { scale: number; height: number } {
  const scale = canvas.width > 0 ? Math.min(1, canvas.width / width) : 1
  return { scale, height: Math.max(1, Math.floor((canvas.height - oneStrip) / scale)) }
}

// The view with one frame of the size `frame`: in the middle, at the scale of
// `oneSize`, and moved only up and down, as far as the content goes (with room
// for the toolbar below a frame that is taller than the window).
export function oneView(view: View, canvas: Size, frame: Size): View {
  const { scale } = oneSize(canvas, frame.width)
  // Less than one px is the rounding of the height.
  const over = frame.height * scale - (canvas.height - oneStrip)
  const least = over >= 1 ? oneStrip - over - toolbarStrip : oneStrip
  return { x: Math.max(0, Math.round((canvas.width - frame.width * scale) / 2)), y: Math.min(oneStrip, Math.max(least, view.y)), scale }
}

// The address of the app at the place of the editor: the button Prototype.
export function prototypeAddress(
  place: Pick<EditorPlace, 'screen' | 'state'>,
  screens: readonly { id: string; path?: string }[],
  base: string,
): string {
  const screen = screens.find((entry) => entry.id === place.screen) ?? null
  return addressOf(screen, { base, state: screen ? place.state : {} })
}

// The address of the editor when it is different from the one in `location`.
export function changedAddress(place: EditorPlace, location: { pathname: string; search: string }): string | null {
  const address = editorAddress(place)
  return address === `${location.pathname}${location.search}` ? null : address
}
