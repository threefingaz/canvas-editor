// The queue of the measures of the frames (`useMeasureRects`): each measure
// waits for an animation frame, as with `requestAnimationFrame`, but one
// animation frame runs measures only while they took less than `budget`
// milliseconds, and the others wait for the next one. A measure that walks
// a frame document for the first time costs 10 to 20 ms with a large
// stylesheet, and the frames of the canvas render at about the same time
// when the editor opens: with one animation frame for all of them, that was
// one task of about 100 ms. Each animation frame runs one measure at least,
// in the sequence of their requests, thus no measure waits for ever.

import type { Clock } from '../issues/schedule.ts'

// Runs `measure` in a later animation frame; the result cancels it.
export type RequestMeasure = (measure: () => void) => () => void

// `clock` has the shape of the clock of the scheduler of the Issues lists:
// `later` runs the next animation frame.
export function createFrameQueue(clock: Clock, budget: number): RequestMeasure {
  const waiting = new Set<{ measure: () => void }>()
  let requested = false
  // While a frame runs, `requested` stays true: a request during it waits
  // for the frame that the end of the run asks for.
  const run = () => {
    const start = clock.now()
    try {
      // A measure that a measure requests waits for the next animation frame.
      for (const entry of [...waiting]) {
        if (!waiting.delete(entry)) continue
        entry.measure()
        if (clock.now() - start >= budget) break
      }
    } finally {
      // A measure that throws leaves the others for the next frame.
      requested = waiting.size > 0
      if (requested) clock.later(run)
    }
  }
  return (measure) => {
    const entry = { measure }
    waiting.add(entry)
    if (!requested) {
      requested = true
      clock.later(run)
    }
    return () => {
      waiting.delete(entry)
    }
  }
}

// The time of the measures of one animation frame.
const measureBudget = 8

// The queue of the editor.
export const requestMeasure = createFrameQueue(
  { now: () => performance.now(), later: (run) => requestAnimationFrame(run) },
  measureBudget,
)
