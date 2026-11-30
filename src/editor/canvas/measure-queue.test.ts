import { describe, expect, it } from 'vitest'
import { createFrameQueue } from './measure-queue.ts'

// A queue with animation frames that the test runs by hand, and a clock that
// each measure moves on by its cost.
function setup(budget = 8) {
  let now = 0
  let frames: (() => void)[] = []
  const log: string[] = []
  const request = createFrameQueue({ now: () => now, later: (run) => void frames.push(run) }, budget)
  const measure = (name: string, cost: number) => () => {
    log.push(name)
    now += cost
  }
  const frame = () => {
    const current = frames
    frames = []
    for (const run of current) run()
  }
  return { request, measure, frame, log, frames: () => frames.length }
}

describe('createFrameQueue', () => {
  it('runs nothing before the animation frame, and asks for one frame for many measures', () => {
    const { request, measure, frame, log, frames } = setup()
    request(measure('a', 1))
    request(measure('b', 1))
    expect(log).toEqual([])
    expect(frames()).toBe(1)
    frame()
    expect(log).toEqual(['a', 'b'])
    expect(frames()).toBe(0)
  })

  it('runs the measures of one animation frame only within the budget, the others in the next frames', () => {
    const { request, measure, frame, log, frames } = setup(8)
    request(measure('a', 15))
    request(measure('b', 5))
    request(measure('c', 5))
    request(measure('d', 5))
    frame()
    // A measure over the budget still runs: each frame runs one at least.
    expect(log).toEqual(['a'])
    expect(frames()).toBe(1)
    frame()
    // b took 5 ms, thus c runs too; after c the budget is spent.
    expect(log).toEqual(['a', 'b', 'c'])
    frame()
    expect(log).toEqual(['a', 'b', 'c', 'd'])
    expect(frames()).toBe(0)
  })

  it('keeps the sequence of the requests', () => {
    const { request, measure, frame, log } = setup(0)
    for (const name of ['a', 'b', 'c']) request(measure(name, 1))
    frame()
    frame()
    frame()
    expect(log).toEqual(['a', 'b', 'c'])
  })

  it('runs no measure that was canceled', () => {
    const { request, measure, frame, log, frames } = setup()
    const cancel = request(measure('a', 1))
    request(measure('b', 1))
    cancel()
    frame()
    expect(log).toEqual(['b'])
    expect(frames()).toBe(0)
  })

  it('lets a measure that a measure requests wait for the next animation frame', () => {
    const { request, measure, frame, log, frames } = setup()
    request(() => {
      log.push('a')
      request(measure('again', 1))
    })
    frame()
    expect(log).toEqual(['a'])
    expect(frames()).toBe(1)
    frame()
    expect(log).toEqual(['a', 'again'])
  })

  it('asks for a new frame for a request after the queue was empty', () => {
    const { request, measure, frame, log, frames } = setup()
    request(measure('a', 1))
    frame()
    expect(frames()).toBe(0)
    request(measure('b', 1))
    expect(frames()).toBe(1)
    frame()
    expect(log).toEqual(['a', 'b'])
  })

  it('runs the other measures in the next frame when a measure throws', () => {
    const { request, measure, frame, log } = setup()
    request(() => {
      throw new Error('gone')
    })
    request(measure('b', 1))
    expect(frame).toThrow('gone')
    frame()
    expect(log).toEqual(['b'])
  })

  it('runs no measure that an earlier measure of the same animation frame canceled', () => {
    const { request, measure, frame, log, frames } = setup()
    let cancelB = () => {}
    request(() => {
      log.push('a')
      cancelB()
    })
    cancelB = request(measure('b', 1))
    request(measure('c', 1))
    frame()
    expect(log).toEqual(['a', 'c'])
    expect(frames()).toBe(0)
  })
})
