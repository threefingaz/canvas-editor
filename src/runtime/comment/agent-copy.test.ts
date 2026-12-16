import { describe, expect, test } from 'vitest'
import { agentSentence, appSentence, guidePath } from '../../editor/requests/agent-sentence.ts'
import type { Fetch } from '../../editor/requests/client.ts'
import { requestsAddress } from '../../requests/api.ts'
import { copyAction, loadCounts } from './agent-copy.ts'

describe('copyAction', () => {
  test('the sentence is the fixed one of the canvas', () => {
    expect(appSentence).toBe(agentSentence(guidePath))
    expect(appSentence).toBe('Apply the canvas requests as canvas/AGENTS.md says.')
  })

  test('the texts of the canvas for each state of the copy; `said` is the text of the tooltip, `failed` the one of the popover', () => {
    expect(copyAction({ changes: 2, replied: 0 }, 'idle')).toMatchObject({ said: null, status: '', failed: null, off: false })
    expect(copyAction({ changes: 2, replied: 0 }, 'copied')).toMatchObject({
      said: 'Copied',
      status: 'The sentence is copied: paste it into the chat of the agent.',
      failed: null,
    })
    expect(copyAction({ changes: 2, replied: 0 }, 'failed')).toMatchObject({
      said: 'Not copied',
      status: `Cannot copy to the clipboard. Give the agent: ${appSentence}`,
      failed: { text: 'Cannot copy to the clipboard. Give the agent:', sentence: appSentence },
    })
  })
})

describe('loadCounts', () => {
  const answer = (status: number, body: string): Fetch => async () => new Response(body, { status })

  test('reads the counts of the dev server', async () => {
    const asked: string[] = []
    const fetch: Fetch = async (address) => {
      asked.push(address)
      return new Response('{"changes":4,"replied":1}', { status: 200 })
    }
    expect(await loadCounts(fetch)).toEqual({ changes: 4, replied: 1 })
    expect(asked).toEqual([requestsAddress])
  })

  test('an error, an answer that is not counts and a failed call give null', async () => {
    expect(await loadCounts(answer(403, 'not the same origin'))).toBeNull()
    expect(await loadCounts(answer(200, '{"changes":"4"}'))).toBeNull()
    expect(await loadCounts(answer(200, 'not json'))).toBeNull()
    expect(await loadCounts(() => Promise.reject(new Error('offline')))).toBeNull()
  })
})
