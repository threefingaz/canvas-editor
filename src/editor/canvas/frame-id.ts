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

// `one`: the frame of the view of one frame (`view-mode.ts`); its width is the
// one of the screen, thus it is not in the id.
export type FrameParts = { screenId: string; state: State; width: number | null; one: boolean }

const widthParameter = 'w'
const viewParameter = 'view'

export function frameIdOf(screenId: string, state: State, { width = null, one = false }: { width?: number | null; one?: boolean } = {}): string {
  const parameters = new URLSearchParams()
  if (width !== null) parameters.set(widthParameter, String(width))
  if (one) parameters.set(viewParameter, 'one')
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
  return { screenId, state: stateOf(search), width: width > 0 ? width : null, one: parameters.get(viewParameter) === 'one' }
}

// The combination in words: 'invites: wrong email, theme: dark'; '' for the
// default one.
export function stateLabel(state: State): string {
  return Object.entries(state)
    .map(([name, value]) => `${name}: ${value}`)
    .join(', ')
}
