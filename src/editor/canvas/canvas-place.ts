// The place of the canvas (pure): the address of the editor names the screen
// and its combination (`editorPlaceOf`), thus a reload and the way back keep
// them, and the canvas shows the frames of now.

import { samePin, type FramePin } from '../../related/pins.ts'
import { addressOf, editorAddress, editorPlaceOf, type EditorPlace } from '../../runtime/route.ts'
import type { State } from '../../runtime/state.ts'
import type { EditState } from '../edits/edit-states.ts'
import { screenIdOf } from './frame-id.ts'

// The place of an address of the editor. A screen that is not in the list
// gives the canvas with no screen.
export function placeOf(search: string, screens: readonly { id: string }[]): EditorPlace {
  const place = editorPlaceOf(search)
  return place.screen !== null && screens.some((screen) => screen.id === place.screen) ? place : { screen: null, state: {} }
}

type SizedScreen = { id: string; width: number }

// The frames that the canvas shows only for now, by screen: the combination of
// the place of the address, and the ones of the open edits (`withEditStates`).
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
