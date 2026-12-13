import { describe, expect, test, vi } from 'vitest'
import { onFrameReload, reloadFrames } from './frame-reload.ts'

// The check of the edits reads a module that only the dev server has.
vi.mock('../preview/use-preview.ts', () => ({ outdateScreens: () => {} }))

describe('reloadFrames', () => {
  const log: string[] = []
  const frame = (name: string, screenId: string, shown: string | null = screenId) =>
    onFrameReload({ screenId, shown: () => shown, reload: () => void log.push(name) })
  const reloaded = (ids: readonly string[] | null) => {
    log.length = 0
    reloadFrames(ids)
    return [...log]
  }

  test('loads each frame of a changed screen, also one that a link took there, and each one time', () => {
    const stops = [frame('one', 'a/one'), frame('one-empty', 'a/one', null), frame('two', 'a/two'), frame('strayed', 'a/two', 'a/one')]
    expect(reloaded(['a/one'])).toEqual(['one', 'one-empty', 'strayed'])
    expect(reloaded(['a/two'])).toEqual(['two', 'strayed'])
    expect(reloaded([])).toEqual([])
    expect(reloaded(null)).toEqual(['one', 'one-empty', 'two', 'strayed'])
    stops[0]()
    expect(reloaded(['a/one'])).toEqual(['one-empty', 'strayed'])
    for (const stop of stops) stop()
    expect(reloaded(null)).toEqual([])
  })
})
