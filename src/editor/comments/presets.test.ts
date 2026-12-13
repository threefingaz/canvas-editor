import { describe, expect, test } from 'vitest'
import { commentLimit } from '../../requests/format.ts'
import { commentText } from '../inspector/edit.ts'
import {
  donePresets,
  elementPresets,
  groupPresets,
  linkPresets,
  opensList,
  screenPresets,
  sharedTexts,
  type Preset,
} from './presets.ts'

const keys = (presets: readonly Preset[]) => presets.map((preset) => preset.key)

const screens = [
  { id: 'onboarding/welcome', title: 'Welcome' },
  { id: 'onboarding/welcome-option-1', title: 'Welcome, option 1: two columns', optionOf: 'onboarding/welcome' },
  { id: 'onboarding/workspace', title: 'Workspace' },
  { id: 'onboarding/invites', title: 'Invites' },
  { id: 'settings/workspace', title: 'Workspace' },
]

const base = { id: 'onboarding/workspace', title: 'Workspace', width: 1440 }
const widths = [1440, 1024, 390]

// Each list that the bubble can show.
const lists: Preset[][] = [
  elementPresets('library', false),
  elementPresets('library', true),
  elementPresets('host', false),
  elementPresets('local', true),
  linkPresets(screens, 'onboarding/welcome'),
  screenPresets(base, widths),
  screenPresets({ ...base, optionOf: 'onboarding/welcome' }, widths),
  screenPresets({ ...base, path: '/workspace' }, widths),
]

describe('elementPresets', () => {
  test('an element of the library', () => {
    expect(keys(elementPresets('library', false))).toEqual([
      'duplicate',
      'stand-out-more',
      'stand-out-less',
      'shorten-text',
      'better-part',
      'choices',
      'use-tokens',
      'next-state',
      'error-state',
      'simplify',
    ])
  })

  test('an element that is not from the library has the rebuild first', () => {
    for (const origin of ['host', 'local'] as const) {
      const presets = elementPresets(origin, false)
      expect(presets[0].key).toBe('rebuild')
      expect(presets[0].text).toBe('Rebuild this element with parts of the library; keep its content.')
      expect(keys(presets)).not.toContain('better-part')
    }
    expect(keys(elementPresets('library', false))).not.toContain('rebuild')
  })

  test('an option has no next state', () => {
    expect(keys(elementPresets('library', true))).not.toContain('next-state')
    expect(keys(elementPresets('host', true))).not.toContain('next-state')
    expect(keys(elementPresets('host', false))).toContain('next-state')
  })

  test('the next state names the form of a state', () => {
    const next = elementPresets('library', false).find((preset) => preset.key === 'next-state')
    expect(next?.text).toContain('`useControl`')
  })
})

describe('linkPresets', () => {
  test('each other screen that is not an option', () => {
    expect(keys(linkPresets(screens, 'onboarding/welcome'))).toEqual([
      'link:onboarding/workspace',
      'link:onboarding/invites',
      'link:settings/workspace',
    ])
  })

  test('the text has the address of the screen', () => {
    const [first] = linkPresets(screens, 'onboarding/welcome')
    expect(first.text).toBe('Link this control to the screen `onboarding/workspace`: `href="#/onboarding/workspace"`.')
  })

  test('a screen of an app with its own router is at its address, not at a hash of its id', () => {
    const [{ text }] = linkPresets([{ id: 'clients/card', title: 'Card', path: '/clients/42' }], 'clients/list')
    expect(text).toContain('`/clients/42`')
    expect(text).not.toContain('#/')
  })

  test('two equal titles get their ids', () => {
    const labels = linkPresets(screens, 'onboarding/welcome').map((preset) => preset.label)
    expect(labels).toEqual([
      'Workspace (onboarding/workspace)',
      'Invites',
      'Workspace (settings/workspace)',
    ])
  })

  test('a title that only the screen itself or an option repeats stays plain', () => {
    const labels = linkPresets(screens, 'settings/workspace').map((preset) => preset.label)
    expect(labels).toEqual(['Welcome', 'Workspace', 'Invites'])
  })

  test('no screen to link to', () => {
    expect(linkPresets([screens[0], screens[1]], 'onboarding/welcome')).toEqual([])
  })
})

describe('screenPresets', () => {
  test('a phone width is named as the mobile width', () => {
    const labels = screenPresets(base, widths).filter((preset) => preset.key.startsWith('width-')).map((preset) => preset.label)
    expect(labels).toEqual(['Fit to 1024 px', 'Mobile width (390 px)'])
  })

  test('a base screen', () => {
    expect(keys(screenPresets(base, widths))).toEqual([
      'missing-states',
      'state-empty',
      'state-loading',
      'state-error',
      'next-screen',
      'width-1024',
      'width-390',
      'fix-deviations',
      'design-check',
      'simplify-screen',
      'link-flow',
    ])
  })

  test('the widths leave out the width of the screen', () => {
    const presets = screenPresets({ ...base, width: 390 }, widths)
    expect(keys(presets).filter((key) => key.startsWith('width-'))).toEqual(['width-1440', 'width-1024'])
    expect(presets.find((preset) => preset.key === 'width-1024')).toEqual({
      key: 'width-1024',
      label: 'Fit to 1024 px',
      text: 'Make this screen work at the width 1024 px too, in the same file.',
    })
  })

  test('an option has no states and no second width', () => {
    const rest = ['fix-deviations', 'design-check', 'simplify-screen', 'link-flow']
    expect(keys(screenPresets({ ...base, optionOf: 'onboarding/welcome' }, widths))).toEqual(rest)
  })

  test('a screen of an app with its own router has the same list, with no screen file and no check of it', () => {
    const presets = screenPresets({ ...base, path: '/workspace' }, widths)
    expect(keys(presets)).toEqual(keys(screenPresets(base, widths)))
    for (const { text } of presets) expect(text).not.toMatch(/canvas check|screen file|in the same file/)
  })

  test('the check names the screen', () => {
    const fix = screenPresets(base, widths).find((preset) => preset.key === 'fix-deviations')
    expect(fix?.text).toContain('`canvas check -- onboarding/workspace`')
  })
})

describe('each list', () => {
  test('has unique keys and labels', () => {
    for (const list of lists) {
      expect(new Set(keys(list)).size).toBe(list.length)
      expect(new Set(list.map((preset) => preset.label)).size).toBe(list.length)
    }
  })

  test('has texts that a comment takes as they are', () => {
    for (const preset of lists.flat()) {
      expect(preset.text.length).toBeLessThanOrEqual(commentLimit)
      expect(commentText(preset.text)).toBe(preset.text)
      expect(preset.label).not.toBe('')
    }
  })
})

describe('donePresets', () => {
  test('the presets whose text is a comment of the place', () => {
    const presets = elementPresets('library', false)
    const done = donePresets(presets, ['Make this a table', presets[0].text])
    expect([...done]).toEqual(['duplicate'])
  })

  test('none with no comments', () => {
    expect(donePresets(elementPresets('host', false), []).size).toBe(0)
  })
})

describe('groupPresets', () => {
  test('one list gives it as it is', () => {
    expect(keys(groupPresets([elementPresets('library', false)]))).toEqual(keys(elementPresets('library', false)))
  })

  test('the requests that each element has, in the sequence of the first list', () => {
    const shared = groupPresets([elementPresets('library', false), elementPresets('host', false)])
    expect(keys(shared)).toEqual(['duplicate', 'stand-out-more', 'stand-out-less', 'shorten-text', 'next-state', 'error-state', 'simplify'])
    const reversed = groupPresets([elementPresets('host', false), elementPresets('library', false)])
    expect(keys(reversed)).toEqual(keys(shared))
  })

  test('an element of an option takes the requests for a state from all', () => {
    const shared = groupPresets([elementPresets('library', false), elementPresets('library', true)])
    expect(keys(shared)).toEqual(keys(elementPresets('library', true)))
  })

  test('the screens that each screen of the group can link to', () => {
    const shared = groupPresets([linkPresets(screens, 'onboarding/welcome'), linkPresets(screens, 'onboarding/workspace')])
    expect(keys(shared)).toEqual(['link:onboarding/invites', 'link:settings/workspace'])
  })

  test('none with no list, and with an element that has no request', () => {
    expect(groupPresets([])).toEqual([])
    expect(groupPresets([elementPresets('library', false), []])).toEqual([])
  })
})

describe('sharedTexts', () => {
  test('the texts that each place has, each one time', () => {
    expect(sharedTexts([['a', 'b', 'a'], ['b', 'a'], ['a', 'c']])).toEqual(['a'])
    expect(sharedTexts([['a', 'b']])).toEqual(['a', 'b'])
  })

  test('none with no place, and with a place with no comment', () => {
    expect(sharedTexts([])).toEqual([])
    expect(sharedTexts([['a'], []])).toEqual([])
  })
})

describe('opensList', () => {
  test('Space, F4 and Alt with an arrow open the popup; an arrow alone and Enter do not', () => {
    expect(opensList(' ', false)).toBe(true)
    expect(opensList('F4', false)).toBe(true)
    expect(opensList('ArrowDown', true)).toBe(true)
    expect(opensList('ArrowDown', false)).toBe(false)
    expect(opensList('Enter', false)).toBe(false)
  })
})
