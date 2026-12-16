// The comment session of the panel of the prototype (pure), in the dev server
// only: the mode of Comment with its effects (`commentAfter`), the reads that
// run more than once (`latestRead`), and the list of the comments of the
// screen (`commentRows`, `controlChanges`). `panel-source.ts` runs it; the
// panel, which is in the build, has only the types that it draws.

import { quoted } from '../../editor/edits/summary.ts'
import { hasReply, type Edit } from '../../requests/format.ts'
import type { Control } from '../controls.ts'
import type { CommentMode, CommentRow } from '../panel-model.ts'
import { stateLabel, valueOf, type State } from '../state.ts'

// The comment session of the panel: its mode, and the screen of its session
// while it is on.
export type CommentSessionState = { mode: CommentMode; screen: string | null }

export const commentOff: CommentSessionState = { mode: 'off', screen: null }

// `toggle`: the button or Alt+C; `loaded`: the layer is there; `failed`: the
// layer did not load (the dev server restarts, the network failed); `leave`:
// Escape with nothing open in the layer; `address`: the page went to a new
// address. `screen`: the screen of the page now, null for a page that is no
// screen.
export type CommentEvent = { type: 'toggle' | 'loaded' | 'address'; screen: string | null } | { type: 'leave' | 'failed' }

// What the panel does after an event, in this order: `stop` the session,
// `load` the layer (the panel then gives `loaded`), `start` a session on the
// screen of the new state.
export type CommentEffect = 'stop' | 'load' | 'start'

// The comment session after an event. A toggle during the load cancels it,
// and a late `loaded` then changes nothing (also after a second toggle that
// loads again: the first `loaded` starts the one session). The session starts
// on the screen of the page at the load, not at the toggle. A load that
// failed ends the mode, thus the next toggle loads again. A new screen ends
// the session and loads a new one; a page that is no screen ends it.
export function commentAfter(state: CommentSessionState, event: CommentEvent): { state: CommentSessionState; effects: CommentEffect[] } {
  const none = { state, effects: [] }
  const off = { state: commentOff, effects: state.mode === 'on' ? (['stop'] as CommentEffect[]) : [] }
  switch (event.type) {
    case 'toggle':
      if (state.mode !== 'off') return off
      return event.screen === null ? none : { state: { mode: 'loading', screen: null }, effects: ['load'] }
    case 'leave':
      return state.mode === 'off' ? none : off
    case 'failed':
      return state.mode === 'loading' ? off : none
    case 'loaded':
      if (state.mode !== 'loading') return none
      return event.screen === null ? off : { state: { mode: 'on', screen: event.screen }, effects: ['start'] }
    case 'address':
      if (state.mode !== 'on' || event.screen === state.screen) return none
      return event.screen === null ? off : { state: { mode: 'loading', screen: null }, effects: ['stop', 'load'] }
  }
}

// The answers of a read that runs more than once: only the answer of the
// last read counts, thus an older answer that comes after a newer one (or
// after a write that gave the file) changes nothing.
export function latestRead(): { ask: () => number; holds: (asked: number) => boolean } {
  let last = 0
  return { ask: () => (last += 1), holds: (asked) => asked === last }
}

export const defaultCombination = 'Default state'

// The rows of the comments of a request file, in its order.
export function commentRows(edits: readonly Edit[]): CommentRow[] {
  return edits.flatMap((edit): CommentRow[] => {
    if (edit.change.kind !== 'comment') return []
    const state = edit.controls ?? {}
    const { text, quote } = edit.change
    // As the canvas names it (`stateLabel`).
    const combination = stateLabel(state) || defaultCombination
    const replied = hasReply(edit)
    return [
      {
        id: edit.id,
        text,
        quote: quote ?? null,
        state,
        combination,
        replied,
        title: `${quote === undefined ? '' : `${quoted(quote)} `}${text} (${combination}${replied ? ', the agent replied' : ''})`,
      },
    ]
  })
}

// The changes that take the controls to exactly a combination: each value of
// it (also of a control that mounts only in that combination), the default
// of each other control of the page (`set` with the default), and null for
// each other value of the state, which `unset` takes out (`to` has no
// default, thus a control that is not mounted now and keeps a value from an
// earlier combination has its default there). A value that holds already is
// no change.
export function controlChanges(controls: readonly Control[], state: State, to: State): [string, string | null][] {
  const changes: [string, string | null][] = []
  for (const [name, value] of Object.entries(to)) {
    const control = controls.find((entry) => entry.name === name)
    const now = control === undefined ? state[name] : valueOf(state, name, control.values)
    if (now !== value) changes.push([name, value])
  }
  for (const { name, values } of controls) {
    if (!Object.hasOwn(to, name) && valueOf(state, name, values) !== values[0]) changes.push([name, values[0]])
  }
  for (const name of Object.keys(state)) {
    if (!Object.hasOwn(to, name) && !controls.some((control) => control.name === name)) changes.push([name, null])
  }
  return changes
}
