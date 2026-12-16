import { describe, expect, test } from 'vitest'
import { changesText, copyButtonTexts, copyLabel, copySaid, copyStatus, copyText, repliedHint } from './copy-texts.ts'

const sentence = 'Apply the requests.'

describe('the texts of the button', () => {
  test('the short text of each state', () => {
    expect(copyText('idle')).toBe('Copy for the agent')
    expect(copyText('copied')).toBe('Copied: paste it in the chat of the agent')
    expect(copyText('failed')).toBe('Not copied')
  })

  test('the full text; a failure gives the sentence', () => {
    expect(copyLabel('idle', sentence)).toBe('Copy the sentence for the agent, then paste it into the chat of the agent')
    expect(copyLabel('copied', sentence)).toBe('The sentence is copied: paste it into the chat of the agent.')
    expect(copyLabel('failed', sentence)).toBe(`Cannot copy to the clipboard. Give the agent: ${sentence}`)
  })

  test('only a result is announced', () => {
    expect(copyStatus('idle', sentence)).toBe('')
    expect(copyStatus('copied', sentence)).toBe(copyLabel('copied', sentence))
    expect(copyStatus('failed', sentence)).toBe(copyLabel('failed', sentence))
  })
})

describe('changesText', () => {
  test('the count of the changes, with the ones that were not applied', () => {
    expect(changesText(0, 0)).toBe('0 changes')
    expect(changesText(1, 0)).toBe('1 change')
    expect(changesText(3, 1)).toBe('3 changes, 1 not applied')
    expect(changesText(1, 1)).toBe('1 change, 1 not applied')
  })

  test('the hint names one or more changes', () => {
    expect(repliedHint(1)).toMatch(/^One change was not applied: the agent replied\./)
    expect(repliedHint(2)).toMatch(/^2 changes were not applied/)
  })
})

describe('copyButtonTexts: the tooltip and the label of the button, on the canvas and on the panel', () => {
  test('before the counts are known, the texts of the copy only', () => {
    expect(copyButtonTexts(null, 'idle', sentence)).toEqual({ title: copyLabel('idle', sentence), label: `Copy for the agent. ${copyLabel('idle', sentence)}` })
  })

  test('the counts, and the hint of the items with a reply after the text of the copy', () => {
    expect(copyButtonTexts({ changes: 3, replied: 1 }, 'idle', sentence)).toEqual({
      title: `${changesText(3, 1)}. ${copyLabel('idle', sentence)} ${repliedHint(1)}`,
      label: `Copy for the agent, ${changesText(3, 1)}. ${copyLabel('idle', sentence)}`,
    })
    expect(copyButtonTexts({ changes: 2, replied: 0 }, 'failed', sentence).title).toBe(`${changesText(2, 0)}. ${copyLabel('failed', sentence)}`)
  })

  test('with no change the tooltip says that there is nothing to apply', () => {
    expect(copyButtonTexts({ changes: 0, replied: 0 }, 'idle', sentence).title).toBe('Copy for the agent: no changes to apply')
  })
})

test('copySaid: what the button says after a copy, and nothing before one', () => {
  expect(copySaid('idle')).toBeNull()
  expect(copySaid('copied')).toBe('Copied')
  expect(copySaid('failed')).toBe('Not copied')
})
