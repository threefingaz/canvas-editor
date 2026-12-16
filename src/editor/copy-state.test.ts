import { describe, expect, test } from 'vitest'
import { copiedDelay, failedDelay, resultDelay, sentenceCopyLabels, writeClipboard } from './copy-state.ts'

describe('sentenceCopyLabels', () => {
  test('gives a label for each state, and the sentence on a failure', () => {
    expect(sentenceCopyLabels('Do the work.')).toEqual({
      idle: 'Copy the sentence for the agent',
      copied: 'Copied',
      failed: 'Cannot copy to the clipboard. Give the agent: Do the work.',
    })
  })
})

describe('writeClipboard', () => {
  test('a write gives copied, a refused write and no clipboard give failed', async () => {
    const written: string[] = []
    expect(await writeClipboard({ writeText: async (text) => void written.push(text) }, 'Do the work.')).toBe('copied')
    expect(written).toEqual(['Do the work.'])
    expect(await writeClipboard({ writeText: () => Promise.reject(new Error('denied')) }, 'Do the work.')).toBe('failed')
    expect(await writeClipboard(undefined, 'Do the work.')).toBe('failed')
  })

  test('a failure shows longer than a copy', () => {
    expect(resultDelay('copied')).toBe(copiedDelay)
    expect(resultDelay('failed')).toBe(failedDelay)
    expect(failedDelay).toBeGreaterThan(copiedDelay)
  })
})
