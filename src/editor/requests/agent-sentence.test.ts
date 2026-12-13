import { describe, expect, test } from 'vitest'
import { guideHome, guideName, workFolder } from '../../../tools/project.ts'
import { agentSentence, guidePath, olderAgentSentence, toolGuidePath } from './agent-sentence.ts'

describe('agentSentence', () => {
  test('names the guide of the project', () => {
    expect(agentSentence('AGENTS.md')).toBe('Apply the canvas requests as AGENTS.md says.')
    expect(agentSentence('canvas/AGENTS.md')).toBe('Apply the canvas requests as canvas/AGENTS.md says.')
  })

  test('names no folder of the requests: the guide does', () => {
    expect(agentSentence(guidePath)).not.toContain(`${workFolder}/`)
  })

  test('the guide of an app is the copy that the setup writes', () => {
    expect(guidePath).toBe(`${guideHome}/${guideName}`)
    expect(toolGuidePath).toBe(guideName)
  })

  test('the older sentence names the requests folder in the work folder', () => {
    expect(olderAgentSentence).toContain(` ${workFolder}/requests/ `)
  })
})
