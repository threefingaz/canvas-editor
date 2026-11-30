// Runs the readings of the Issues lists in slices, thus no reading blocks
// the editor for a long task. One scheduler runs one reading at a time, in
// the sequence of their start: a reading ends before the next one begins,
// thus the list of a screen comes as soon as it can, and only one pass is
// kept. Each slice is one task: it runs the steps of the readings until its
// time budget is used, and gives the next slice to `later`.
//
// A reading that a slice goes on with is tested first: when its document is
// gone (`live`), it ends with no result; when what it read changed since its
// last slice (a stylesheet, a media query; `holds`), it starts again from the
// beginning. A change of the nodes of the frame is for the caller: it holds
// the reading and starts it again (`useIssues`).
//
// Pure: the clock and the next task are arguments, thus the tests run it with
// a clock of their own.

export type Clock = {
  now: () => number
  // Runs `slice` in a task of its own, later.
  later: (slice: () => void) => void
}

// A reading that runs: each `next` is one step, and the last one gives the
// result. `holds` is true while the steps can go on with what they read;
// `live` is true while their document is there.
export type Steps<T> = {
  next: () => IteratorResult<unknown, T>
  holds: () => boolean
  live: () => boolean
}

export type Reading<T> = {
  // The steps from the beginning; null when there is nothing to read (the
  // frame is gone): the reading then ends with no result.
  begin: () => Steps<T> | null
  // The result, when the reading ended. Only the last start of a key gives
  // one.
  done: (result: T) => void
  // An error of a step: the reading ends.
  failed: (error: unknown) => void
}

export type Scheduler = {
  // Starts the reading of `key` at the end of the sequence, or at the place
  // that `hold` kept for the key. A reading of the same key that did not end
  // is stopped: it gives no result.
  start: <T>(key: string, reading: Reading<T>) => void
  // Stops the reading of `key`, when it did not end, and keeps its place in
  // the sequence for the next `start` of the key: a screen whose nodes change
  // while its list is read or waits does not go to the end of the sequence
  // each time. It gives no result.
  hold: (key: string) => void
  // Stops the reading of `key`, when it did not end, and forgets its place.
  // It gives no result.
  stop: (key: string) => void
}

// The time of the steps of one slice, in ms. A step can take longer than the
// rest of the budget (the first element of a screen reads its parents too),
// thus a slice can go over it by one step. A slice that gives a reading its
// steps (`prepare`) runs at least one of them, also when the test of `holds`
// or the `begin` used the budget: each slice thus brings the reading forward.
export const sliceBudget = 10

// The count of the starts again of one reading for a change of what it read.
// After it, the reading ends on what it has: a document that changes all the
// time would else give no list. A change of the nodes starts a new reading.
export const restartLimit = 3

type Entry = {
  key: string
  reading: Reading<unknown>
  steps: Steps<unknown> | null
  restarts: number
  // The place in the sequence: the number of the start that the reading
  // keeps (see `hold`).
  place: number
}

export function createScheduler(clock: Clock, budget = sliceBudget): Scheduler {
  const queue: Entry[] = []
  const held = new Map<string, number>()
  let starts = 0
  let planned = false

  const plan = () => {
    if (planned || queue.length === 0) return
    planned = true
    clock.later(slice)
  }

  const remove = (entry: Entry) => {
    const position = queue.indexOf(entry)
    if (position >= 0) queue.splice(position, 1)
  }

  const find = (key: string) => queue.find((entry) => entry.key === key)

  // Puts the entry into the sequence by its place. A reading that runs (the
  // first, with steps) stays first: only one pass is kept.
  const insert = (entry: Entry) => {
    let position = queue.length > 0 && queue[0].steps ? 1 : 0
    while (position < queue.length && queue[position].place < entry.place) position += 1
    queue.splice(position, 0, entry)
  }

  // Gives the first entry its steps for this slice: from the beginning for
  // an entry that has none, and again from the beginning when what it read
  // changed. Only the first entry can have steps from an earlier slice: a
  // reading begins when it is first, and stays first until it ends. False
  // when the reading ended with no result (nothing to read, its document is
  // gone); it is then out of the sequence.
  const prepare = (entry: Entry): boolean => {
    if (entry.steps) {
      if (!entry.steps.live()) {
        remove(entry)
        return false
      }
      if (entry.restarts >= restartLimit || entry.steps.holds()) return true
      entry.restarts += 1
    }
    entry.steps = entry.reading.begin()
    if (entry.steps) return true
    remove(entry)
    return false
  }

  // A result or an error goes to its reading out of the steps: an error of
  // `done` or `failed` is not an error of the reading, and goes out of the
  // slice as an error of the task, after the next slice is planned.
  const slice = () => {
    planned = false
    const started = clock.now()
    try {
      while (queue.length > 0 && clock.now() - started < budget) {
        const entry = queue[0]
        let ended: { value: unknown } | null = null
        try {
          if (!prepare(entry)) continue
          const steps = entry.steps as Steps<unknown>
          // At least one step after `prepare`: a test of `holds` or a `begin`
          // that takes the whole budget would else run no step in each slice,
          // and the reading would never end.
          do {
            const step = steps.next()
            if (step.done) {
              ended = { value: step.value }
              break
            }
          } while (clock.now() - started < budget)
        } catch (error) {
          remove(entry)
          entry.reading.failed(error)
          continue
        }
        if (ended) {
          remove(entry)
          entry.reading.done(ended.value)
        }
      }
    } finally {
      plan()
    }
  }

  return {
    start: (key, reading) => {
      const old = find(key)
      if (old) remove(old)
      const place = held.get(key) ?? starts
      starts += 1
      held.delete(key)
      insert({ key, reading: reading as Reading<unknown>, steps: null, restarts: 0, place })
      plan()
    },
    hold: (key) => {
      const old = find(key)
      if (!old) return
      remove(old)
      held.set(key, old.place)
    },
    stop: (key) => {
      const old = find(key)
      if (old) remove(old)
      held.delete(key)
    },
  }
}

// What `messageLater` needs of a `MessageChannel`.
export type Channel = {
  port1: { onmessage: ((event: never) => void) | null }
  port2: { postMessage: (message: null) => void }
}

// The next task of the slices: a message to a channel of its own, made at
// the first call. A browser clamps a timer of 0 ms to 4 ms after five nested
// levels, and runs the timers of a hidden tab at most once a second, and once
// a minute after some minutes: the lists would then come minutes late while
// the user works in the window of the agent. A message is neither, and a
// slice is still one task of about `sliceBudget`, thus a visible tab has no
// long task. The slices run in the sequence of their calls.
export function messageLater(channelOf: () => Channel): Clock['later'] {
  let channel: Channel | null = null
  const waiting: (() => void)[] = []
  return (slice) => {
    if (!channel) {
      channel = channelOf()
      channel.port1.onmessage = () => waiting.shift()?.()
    }
    waiting.push(slice)
    channel.port2.postMessage(null)
  }
}
