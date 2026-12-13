// A pinned frame of a screen: a combination of the values of its controls and
// a width, which the user keeps on the canvas. The pins are in `flow.json` of
// the flow (`tools/flow.ts`).

import { stateText, type State } from '../runtime/state.ts'
import { isRecord } from '../tokens/format.ts'

export type FramePin = { state: State; width: number }

// True for an object whose values are texts.
export function isFrameState(value: unknown): value is State {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string')
}

// The same combination, in each sequence of the names.
export function sameState(a: State, b: State): boolean {
  return stateText(a) === stateText(b)
}

export function samePin(a: FramePin, b: FramePin): boolean {
  return a.width === b.width && sameState(a.state, b.state)
}
