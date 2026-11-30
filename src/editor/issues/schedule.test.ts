import { describe, expect, test } from 'vitest'
import { createScheduler, messageLater, restartLimit, type Channel, type Reading, type Steps } from './schedule.ts'

// A clock whose time moves only by the steps, and whose next tasks run when
// the test says so.
function testClock() {
  let time = 0
  const tasks: (() => void)[] = []
  const runTask = () => {
    const task = tasks.shift()
    task?.()
    return task !== undefined
  }
  return {
    clock: { now: () => time, later: (slice: () => void) => void tasks.push(slice) },
    advance: (ms: number) => void (time += ms),
    tasks,
    // Runs the next task; false when there is none.
    runTask,
    // Runs the tasks until there is none.
    drain: () => {
      while (runTask());
    },
  }
}

type Log = string[]

// A reading of `count` steps of `ms` each, whose result is its key. Each step
// and each end goes into `log`. `holds` is asked before a slice goes on with
// it.
function testReading(
  key: string,
  count: number,
  options: {
    log: Log
    advance: (ms: number) => void
    ms?: number
    holds?: () => boolean
    live?: () => boolean
    throwAt?: number
    empty?: boolean
  },
): Reading<string> & { begins: number } {
  const reading = {
    begins: 0,
    begin: (): Steps<string> | null => {
      reading.begins += 1
      if (options.empty) return null
      let step = 0
      return {
        next: () => {
          if (step === count) {
            options.log.push(`${key} end`)
            return { done: true, value: key }
          }
          step += 1
          if (step === options.throwAt) throw new Error(`${key} broke`)
          options.log.push(`${key}${step}`)
          options.advance(options.ms ?? 4)
          return { done: false, value: undefined }
        },
        holds: options.holds ?? (() => true),
        live: options.live ?? (() => true),
      }
    },
    done: (result: string) => void options.log.push(`done ${result}`),
    failed: (error: unknown) => void options.log.push(`failed ${(error as Error).message}`),
  }
  return reading
}

describe('createScheduler', () => {
  test('runs the readings one after the other, in the sequence of their start', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 100)
    scheduler.start('a', testReading('a', 2, { log, advance }))
    scheduler.start('b', testReading('b', 2, { log, advance }))
    // Nothing runs before the first task.
    expect(log).toEqual([])
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a end', 'done a', 'b1', 'b2', 'b end', 'done b'])
    expect(runTask()).toBe(false)
  })

  test('a slice runs steps until its budget is used, and the next slice goes on', () => {
    const { clock, advance, runTask, tasks } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 5, { log, advance, ms: 4 }))
    runTask()
    // 4 + 4 ms, then 12 ms: the third step goes over the budget, and the
    // slice ends.
    expect(log).toEqual(['a1', 'a2', 'a3'])
    expect(tasks).toHaveLength(1)
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'a end', 'done a'])
    expect(tasks).toHaveLength(0)
  })

  test('a step longer than the budget is one slice', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 2, { log, advance, ms: 30 }))
    runTask()
    expect(log).toEqual(['a1'])
    runTask()
    expect(log).toEqual(['a1', 'a2'])
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a end', 'done a'])
  })

  test('a slow test of the steps or a slow beginning still runs one step in each slice', () => {
    const { clock, advance, runTask, tasks } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    // Each test of `holds` takes the whole budget, and so does the beginning.
    const reading = testReading('a', 3, {
      log,
      advance,
      ms: 1,
      holds: () => {
        advance(20)
        return true
      },
    })
    const begin = reading.begin
    reading.begin = () => {
      advance(20)
      return begin()
    }
    scheduler.start('a', reading)
    runTask()
    expect(log).toEqual(['a1'])
    runTask()
    expect(log).toEqual(['a1', 'a2'])
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3'])
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3', 'a end', 'done a'])
    expect(tasks).toHaveLength(0)
    expect(reading.begins).toBe(1)
  })

  test('the next reading begins in the same slice when the budget is left', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 1, { log, advance, ms: 4 }))
    scheduler.start('b', testReading('b', 3, { log, advance, ms: 4 }))
    runTask()
    expect(log).toEqual(['a1', 'a end', 'done a', 'b1', 'b2'])
    runTask()
    expect(log).toEqual(['a1', 'a end', 'done a', 'b1', 'b2', 'b3', 'b end', 'done b'])
  })

  test('a stop ends a reading that runs, with no result', () => {
    const { clock, advance, runTask, tasks } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 5, { log, advance }))
    runTask()
    scheduler.stop('a')
    // The planned slice finds nothing to do and plans no other one.
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3'])
    expect(tasks).toHaveLength(0)
  })

  test('a new start of a key begins its reading again, at the end of the sequence', () => {
    const { clock, advance, runTask, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    const first = testReading('a', 4, { log, advance })
    scheduler.start('a', first)
    scheduler.start('b', testReading('b', 1, { log, advance }))
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3'])
    const again = testReading('a', 2, { log, advance })
    scheduler.start('a', again)
    drain()
    expect(log).toEqual(['a1', 'a2', 'a3', 'b1', 'b end', 'done b', 'a1', 'a2', 'a end', 'done a'])
    // The first reading gave no result and was not begun again.
    expect(first.begins).toBe(1)
    expect(again.begins).toBe(1)
  })

  test('a reading whose sources changed between two slices begins again', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    let holds = true
    const reading = testReading('a', 4, { log, advance, holds: () => holds })
    scheduler.start('a', reading)
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3'])
    holds = false
    runTask()
    holds = true
    // The second slice began the steps again.
    expect(log).toEqual(['a1', 'a2', 'a3', 'a1', 'a2', 'a3'])
    expect(reading.begins).toBe(2)
    runTask()
    expect(log.slice(6)).toEqual(['a4', 'a end', 'done a'])
  })

  test('after the limit of starts again, a reading ends on what it has', () => {
    const { clock, advance, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    const reading = testReading('a', 4, { log, advance, holds: () => false })
    scheduler.start('a', reading)
    drain()
    expect(reading.begins).toBe(restartLimit + 1)
    expect(log.slice(-2)).toEqual(['a end', 'done a'])
  })

  test('a reading with nothing to read ends with no result', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('gone', testReading('gone', 2, { log, advance, empty: true }))
    scheduler.start('b', testReading('b', 1, { log, advance }))
    expect(runTask()).toBe(true)
    expect(log).toEqual(['b1', 'b end', 'done b'])
    expect(runTask()).toBe(false)
  })

  test('a reading whose document is gone at the next slice ends with no result, also after the limit of starts again', () => {
    const { clock, advance, runTask, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    let live = true
    const reading = testReading('a', 50, { log, advance, holds: () => false, live: () => live })
    scheduler.start('a', reading)
    scheduler.start('b', testReading('b', 1, { log, advance }))
    for (let task = 0; task <= restartLimit; task += 1) runTask()
    expect(reading.begins).toBe(restartLimit + 1)
    live = false
    drain()
    // The reading began no more and gave no result; the next one ran.
    expect(reading.begins).toBe(restartLimit + 1)
    expect(log.filter((line) => line.startsWith('done') || line.startsWith('failed'))).toEqual(['done b'])
  })

  test('an error of a step ends that reading, and the next one runs', () => {
    const { clock, advance, runTask } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 100)
    scheduler.start('a', testReading('a', 3, { log, advance, throwAt: 2 }))
    scheduler.start('b', testReading('b', 1, { log, advance }))
    runTask()
    expect(log).toEqual(['a1', 'failed a broke', 'b1', 'b end', 'done b'])
  })

  test('a reading started in the result of another one runs too', () => {
    const { clock, advance, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 100)
    const first = testReading('a', 1, { log, advance })
    const done = first.done
    first.done = (result) => {
      done(result)
      scheduler.start('c', testReading('c', 1, { log, advance }))
    }
    scheduler.start('a', first)
    drain()
    expect(log).toEqual(['a1', 'a end', 'done a', 'c1', 'c end', 'done c'])
  })

  test('an error of a beginning, of a test of the steps, or of a step ends that reading', () => {
    const { clock, advance, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    const beginning = testReading('a', 1, { log, advance })
    beginning.begin = () => {
      throw new Error('a broke')
    }
    const live = testReading('b', 5, {
      log,
      advance,
      live: () => {
        throw new Error('b broke')
      },
    })
    const holds = testReading('c', 5, {
      log,
      advance,
      holds: () => {
        throw new Error('c broke')
      },
    })
    scheduler.start('a', beginning)
    scheduler.start('b', live)
    scheduler.start('c', holds)
    drain()
    expect(log).toEqual(['failed a broke', 'b1', 'b2', 'b3', 'failed b broke', 'c1', 'c2', 'c3', 'failed c broke'])
  })

  test('an error of the result is not an error of the reading: it goes out of the slice, and the next reading runs', () => {
    const { clock, advance, runTask, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 100)
    const first = testReading('a', 1, { log, advance })
    first.done = () => {
      throw new Error('the store broke')
    }
    scheduler.start('a', first)
    scheduler.start('b', testReading('b', 1, { log, advance }))
    expect(() => runTask()).toThrow('the store broke')
    expect(log).toEqual(['a1', 'a end'])
    drain()
    expect(log).toEqual(['a1', 'a end', 'b1', 'b end', 'done b'])
  })

  test('a stop of a reading that waits and never began: it never begins', () => {
    const { clock, advance, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    const waiting = testReading('b', 1, { log, advance })
    scheduler.start('a', testReading('a', 1, { log, advance }))
    scheduler.start('b', waiting)
    scheduler.stop('b')
    drain()
    expect(waiting.begins).toBe(0)
    expect(log).toEqual(['a1', 'a end', 'done a'])
  })

  test('a held reading keeps its place: its next start comes before the readings that started after it', () => {
    const { clock, advance, runTask, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 4, { log, advance }))
    scheduler.start('b', testReading('b', 1, { log, advance }))
    scheduler.start('c', testReading('c', 1, { log, advance }))
    scheduler.start('d', testReading('d', 1, { log, advance }))
    // `a` runs; `c` is held while it waits.
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3'])
    scheduler.hold('c')
    // A second hold of a held key keeps the place.
    scheduler.hold('c')
    scheduler.start('e', testReading('e', 1, { log, advance }))
    scheduler.start('c', testReading('c', 1, { log, advance }))
    drain()
    expect(log.filter((line) => line.startsWith('done'))).toEqual(['done a', 'done b', 'done c', 'done d', 'done e'])
  })

  test('a held reading that ran starts again after the reading that runs then, not before it', () => {
    const { clock, advance, runTask, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 4, { log, advance }))
    scheduler.start('b', testReading('b', 4, { log, advance }))
    scheduler.start('c', testReading('c', 1, { log, advance }))
    runTask()
    // `a` read the old nodes: it is held, and `b` begins.
    scheduler.hold('a')
    runTask()
    expect(log).toEqual(['a1', 'a2', 'a3', 'b1', 'b2', 'b3'])
    scheduler.start('a', testReading('a', 1, { log, advance }))
    drain()
    expect(log.filter((line) => line.startsWith('done'))).toEqual(['done b', 'done a', 'done c'])
  })

  test('a stop forgets the place that a hold kept', () => {
    const { clock, advance, drain } = testClock()
    const log: Log = []
    const scheduler = createScheduler(clock, 10)
    scheduler.start('a', testReading('a', 1, { log, advance }))
    scheduler.start('b', testReading('b', 1, { log, advance }))
    scheduler.hold('a')
    scheduler.stop('a')
    scheduler.start('a', testReading('a', 1, { log, advance }))
    drain()
    expect(log.filter((line) => line.startsWith('done'))).toEqual(['done b', 'done a'])
  })
})

describe('messageLater', () => {
  // A plain object in place of a `MessageChannel`: each message waits until
  // the test delivers it.
  function testChannel() {
    const messages: null[] = []
    const channel: Channel & { made: number } = {
      made: 0,
      port1: { onmessage: null },
      port2: { postMessage: (message) => void messages.push(message) },
    }
    return {
      channelOf: () => {
        channel.made += 1
        return channel
      },
      channel,
      deliver: () => {
        messages.shift()
        ;(channel.port1.onmessage as unknown as (() => void) | null)?.()
      },
      messages,
    }
  }

  test('runs each slice in the task of one message, in the sequence of the calls', () => {
    const { channelOf, channel, deliver, messages } = testChannel()
    const later = messageLater(channelOf)
    // The channel is made at the first call.
    expect(channel.made).toBe(0)
    const ran: string[] = []
    later(() => ran.push('a'))
    later(() => ran.push('b'))
    expect(channel.made).toBe(1)
    expect(messages).toHaveLength(2)
    expect(ran).toEqual([])
    deliver()
    expect(ran).toEqual(['a'])
    deliver()
    expect(ran).toEqual(['a', 'b'])
    later(() => ran.push('c'))
    deliver()
    expect(ran).toEqual(['a', 'b', 'c'])
    expect(channel.made).toBe(1)
  })

  test('drives a scheduler to the end of its readings', () => {
    const { channelOf, deliver, messages } = testChannel()
    let time = 0
    const log: Log = []
    const scheduler = createScheduler({ now: () => time, later: messageLater(channelOf) }, 10)
    scheduler.start('a', testReading('a', 6, { log, advance: (ms) => void (time += ms) }))
    while (messages.length > 0) deliver()
    expect(log.slice(-2)).toEqual(['a end', 'done a'])
  })
})
