// The hold of the app while the comment mode is on: listeners of the window
// in the capture phase stop each event of the pointer, the mouse, the touch,
// the keys, the focus and the input before a handler of the app gets it
// (`stopImmediatePropagation`; a menu of a library opens at `pointerdown`).
// Only a click, a double click, a click of a different button, the context
// menu, a submit, the start of a drag and the input of a text also lose their
// default; thus the browser still selects text and scrolls (a drag on a text
// selects it, and the layer opens the box with that text as its quote). A
// press keeps its default, thus it can still give the focus to a field or a
// button of the app: its handlers of the focus do not run, and a text typed
// there does not change it. An event of the parts of the tool (the layer, the
// panel) is left alone: they take their own events. The press of a key of the
// comment mode (`keydown`) goes on to the panel, which listens first; its
// release and a held key that repeats stop, as each key of the app.
//
// A listener of the app on the window in the capture phase that the app added
// before the hold (at its start) runs before the hold, and it is not held: a
// known limit.

import { commentKey, keyOf, type KeyLike } from '../panel-model.ts'

// `pass`: the event goes on; `stop`: no handler of the app gets it; `block`:
// no handler gets it, and its default does not happen.
export type Hold = 'pass' | 'stop' | 'block'

const stopped: ReadonlySet<string> = new Set([
  'pointerdown', 'pointerup', 'pointermove', 'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointercancel',
  'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'focusin', 'focusout', 'input', 'change',
])

// The start of a drag loses its default too: a link or an image of the app
// would else follow the pointer; and the input of a text, which would else
// change a field of the app that has the focus.
const blocked: ReadonlySet<string> = new Set(['click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'dragstart', 'beforeinput'])

const keys: ReadonlySet<string> = new Set(['keydown', 'keyup', 'keypress'])

export const heldEvents: readonly string[] = [...stopped, ...blocked, ...keys]

// What the hold does with an event of `type`. `inLayer`: the path of the event
// has a part of the tool. `key`: the key of a key event.
export function holds(type: string, inLayer: boolean, key: KeyLike | null = null): Hold {
  if (inLayer) return 'pass'
  if (keys.has(type)) return type === 'keydown' && key !== null && commentKey(key) !== null ? 'pass' : 'stop'
  if (blocked.has(type)) return 'block'
  return stopped.has(type) ? 'stop' : 'pass'
}

// The events whose listener is passive: it never prevents their default (the
// hold only stops them), thus the browser scrolls at a touch with no wait for
// the listener. A press of the mouse is never passive: the layer prevents its
// default to start a rectangle.
const passive: ReadonlySet<string> = new Set(['touchstart', 'touchmove'])

// The options of the listener of the hold for an event of `type`: each in the
// capture phase, and passive only for `passive`.
export function holdOptions(type: string): AddEventListenerOptions {
  return passive.has(type) ? { capture: true, passive: true } : { capture: true }
}

export type HoldTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>

// Holds the app until the result is called. `own` says whether an event is of
// a part of the tool. `before` gets each event before the hold stops it, with
// the answer of `own`: the layer reads the pointer there.
export function holdApp(target: HoldTarget, own: (event: Event) => boolean, before: (event: Event, inLayer: boolean) => void): () => void {
  const listener = (event: Event) => {
    const inLayer = own(event)
    before(event, inLayer)
    const hold = holds(event.type, inLayer, keys.has(event.type) ? keyOf(event as KeyboardEvent) : null)
    if (hold === 'pass') return
    event.stopImmediatePropagation()
    if (hold === 'block') event.preventDefault()
  }
  for (const type of heldEvents) target.addEventListener(type, listener, holdOptions(type))
  return () => {
    for (const type of heldEvents) target.removeEventListener(type, listener, true)
  }
}
