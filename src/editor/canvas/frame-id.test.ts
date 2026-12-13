import { describe, expect, test } from 'vitest'
import { frameIdOf, framePartsOf, screenIdOf, stateLabel } from './frame-id.ts'

describe('the id of a frame', () => {
  test('the main frame has the id of its screen', () => {
    expect(frameIdOf('onboarding/workspace', {})).toBe('onboarding/workspace')
    expect(framePartsOf('onboarding/workspace')).toEqual({ screenId: 'onboarding/workspace', state: {}, width: null, one: false })
  })

  test('keeps the combination, the width and the view in the two directions', () => {
    const state = { invites: 'wrong email', 'a:b;c': '50 % & ?' }
    for (const options of [{}, { width: 390 }, { one: true }]) {
      const id = frameIdOf('onboarding/workspace', state, options)
      expect(screenIdOf(id)).toBe('onboarding/workspace')
      expect(framePartsOf(id)).toEqual({ screenId: 'onboarding/workspace', state, width: null, one: false, ...options })
    }
  })

  test('one combination has one id, in each sequence of the names', () => {
    expect(frameIdOf('a', { x: '1', y: '2' })).toBe(frameIdOf('a', { y: '2', x: '1' }))
    expect(frameIdOf('a', { x: '1' })).not.toBe(frameIdOf('a', { x: '2' }))
    expect(frameIdOf('a', {}, { width: 390 })).not.toBe('a')
  })
})

test('the label of a combination', () => {
  expect(stateLabel({})).toBe('')
  expect(stateLabel({ invites: 'wrong email', theme: 'dark' })).toBe('invites: wrong email, theme: dark')
})
