// The id of a frame: a screen at one combination of the values of its controls
// and at one width. The main frame of a screen, its default combination at its
// own width, has the id of the screen; each other frame has the combination
// and the width after it: `onboarding/workspace?state=invites%3Aempty&w=390`.
// No id of a screen has a `?` (`src/related/names.ts`).
//
// The selection, the rectangles, the markers and the Issues list are by frame.
// The edits are by screen: the edits store takes the id of a frame too and
// finds its screen here.

import { searchOf, stateOf, type State } from '../../runtime/state.ts'

export type FrameParts = { screenId: string; state: State; width: number | null }

const widthParameter = 'w'

export function frameIdOf(screenId: string, state: State, width: number | null = null): string {
  const parameters = new URLSearchParams()
  if (width !== null) parameters.set(widthParameter, String(width))
  return `${screenId}${searchOf(state, parameters.toString())}`
}

export function screenIdOf(frameId: string): string {
  const at = frameId.indexOf('?')
  return at === -1 ? frameId : frameId.slice(0, at)
}

export function framePartsOf(frameId: string): FrameParts {
  const screenId = screenIdOf(frameId)
  const search = frameId.slice(screenId.length)
  const parameters = new URLSearchParams(search)
  const width = Number(parameters.get(widthParameter))
  return { screenId, state: stateOf(search), width: width > 0 ? width : null }
}
