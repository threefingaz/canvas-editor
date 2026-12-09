import type { Rect } from '../canvas/viewport.ts'
import { idleMarquee, marqueeAfter, shownMarquee, type Marquee, type MarqueeEvent } from './marquee.ts'

// The store of the rectangle of a selection (`marquee.ts`): the state and
// the rectangle that shows. The canvas sends the events, the selection
// overlay reads it with `useSyncExternalStore` to draw the rectangle and to
// hide the hover outline, and the one Escape listener of `App.tsx` reads
// `running` at the key, with no subscription.

// `rect` is the rectangle in canvas coordinates while one runs; null else.
export type MarqueeView = { marquee: Marquee; rect: Rect | null }

export type MarqueeStore = {
  get: () => MarqueeView
  // True with no press and no rectangle.
  idle: () => boolean
  // True for a press below the threshold: no rectangle yet.
  pressed: () => boolean
  // True while a rectangle runs (not for a press below the threshold).
  running: () => boolean
  // The id of the pointer of the press or of the rectangle; null with none.
  pointer: () => number | null
  // True after a rectangle until its click, the next press or `settled`.
  guarded: () => boolean
  // Applies the event, and gives back the rectangle to select with (at the
  // release) and whether the click is stopped.
  send: (event: MarqueeEvent) => { selected: Rect | null; stopClick: boolean }
  subscribe: (listener: () => void) => () => void
}

const idleView: MarqueeView = { marquee: idleMarquee, rect: null }

export function createMarqueeStore(): MarqueeStore {
  let current: MarqueeView = idleView
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    idle: () => current.marquee.kind === 'idle',
    pressed: () => current.marquee.kind === 'pressed',
    running: () => current.marquee.kind === 'dragging',
    pointer: () => (current.marquee.kind === 'idle' ? null : current.marquee.pointer),
    guarded: () => current.marquee.kind === 'idle' && current.marquee.guard,
    send: (event) => {
      const result = marqueeAfter(current.marquee, event)
      if (result.state !== current.marquee) {
        current = { marquee: result.state, rect: shownMarquee(result.state) }
        for (const listener of listeners) listener()
      }
      return { selected: result.selected, stopClick: result.stopClick }
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The rectangle of the editor.
export const marquee = createMarqueeStore()
