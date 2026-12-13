import { describe, expect, test } from 'vitest'
import type { Target } from '../../requests/format.ts'
import type { Item } from '../edits/model.ts'
import {
  afterAdd,
  bubbleAfter,
  bubbleAt,
  bubbleName,
  bubblePlace,
  bubbleScreen,
  closedBubble,
  commentedLocs,
  closesGroup,
  commentsOf,
  draftKey,
  draftScreen,
  groupDraftKey,
  groupTexts,
  joinDrafts,
  liveTarget,
  newBoxOf,
  optionsDraftKey,
  pinEvent,
  type Bubble,
  type BubbleTarget,
  type OpenBubble,
} from './bubble.ts'
import { lostPin, screenPin } from './pins.ts'

const element: BubbleTarget = { screenId: 'onboarding/welcome', loc: 'screens/onboarding/welcome.tsx:12:7' }
const screen: BubbleTarget = { screenId: 'onboarding/welcome', loc: null }

const fresh: Bubble = { kind: 'new', target: element }
const pin: Bubble = { kind: 'pin', screenId: element.screenId, ids: ['e1', 'e2'], target: element }
const lost: Bubble = { kind: 'pin', screenId: element.screenId, ids: ['e3'], target: null }
const options: Bubble = { kind: 'options', target: element }
const screenOptions: Bubble = { kind: 'options', target: screen }
const open: readonly Bubble[] = [fresh, pin, lost, { kind: 'new', target: screen }, options, screenOptions]

describe('bubbleAfter', () => {
  test('open-new opens the bubble of a new comment on a place, also over a different bubble', () => {
    expect(bubbleAfter(closedBubble, { type: 'open-new', target: element })).toEqual(fresh)
    expect(bubbleAfter(pin, { type: 'open-new', target: screen })).toEqual({ kind: 'new', target: screen })
  })

  test('open-pin opens the comments of a pin by their ids, with the place of a new comment or none', () => {
    expect(bubbleAfter(closedBubble, { type: 'open-pin', screenId: element.screenId, ids: ['e1', 'e2'], target: element })).toEqual(pin)
    expect(bubbleAfter(fresh, { type: 'open-pin', screenId: element.screenId, ids: ['e3'], target: null })).toEqual(lost)
  })

  test('open-pin keeps its own copy of the ids', () => {
    const ids = ['e1']
    const next = bubbleAfter(closedBubble, { type: 'open-pin', screenId: element.screenId, ids, target: element })
    ids.push('e9')
    expect(next).toEqual({ kind: 'pin', screenId: element.screenId, ids: ['e1'], target: element })
  })

  test('close closes each bubble; a closed bubble stays the same value', () => {
    for (const state of open) expect(bubbleAfter(state, { type: 'close' })).toEqual(closedBubble)
    expect(bubbleAfter(closedBubble, { type: 'close' })).toBe(closedBubble)
  })

  test('a reload of the frame selects the same element again: the bubble stays open', () => {
    for (const state of open) expect(bubbleAfter(state, { type: 'selected', same: true, count: 1 })).toBe(state)
  })

  test('a different element, or no element, closes the bubble', () => {
    for (const state of open) expect(bubbleAfter(state, { type: 'selected', same: false, count: 1 })).toEqual(closedBubble)
    expect(bubbleAfter(closedBubble, { type: 'selected', same: false, count: 1 })).toBe(closedBubble)
  })

  test('the last comment of a pin goes (an undo, a discard, the request file): the bubble closes', () => {
    expect(bubbleAfter(pin, { type: 'comments', left: 0 })).toEqual(closedBubble)
    expect(bubbleAfter(lost, { type: 'comments', left: 0 })).toEqual(closedBubble)
  })

  test('the last comment of a pin goes while its box has a draft: the bubble of a new comment of its place, with the same key', () => {
    const next = bubbleAfter(pin, { type: 'comments', left: 0, draft: true })
    expect(next).toEqual({ kind: 'new', target: element, key: bubblePlace(pin as OpenBubble) })
    const detached = bubbleAfter({ ...(pin as OpenBubble), detached: true } as Bubble, { type: 'comments', left: 0, draft: true })
    expect(detached).toMatchObject({ kind: 'new', detached: true })
    expect(liveTarget(detached as OpenBubble)).toBeNull()
    // The pin of the lost comments has no box.
    expect(bubbleAfter(lost, { type: 'comments', left: 0, draft: true })).toEqual(closedBubble)
  })

  test('a pin with comments left stays open', () => {
    expect(bubbleAfter(pin, { type: 'comments', left: 1 })).toBe(pin)
  })

  test('the count of comments does not close the bubble of a new comment', () => {
    expect(bubbleAfter(fresh, { type: 'comments', left: 0 })).toBe(fresh)
    expect(bubbleAfter(closedBubble, { type: 'comments', left: 0 })).toBe(closedBubble)
  })

  test('close closes each open bubble (also for a removed screen), and a closed one stays', () => {
    for (const state of open) expect(bubbleAfter(state, { type: 'close' })).toEqual(closedBubble)
    expect(bubbleAfter(closedBubble, { type: 'close' })).toBe(closedBubble)
  })
})

describe('bubbleAfter with the options panel', () => {
  test('open-options opens the options panel of an element or of the screen', () => {
    expect(bubbleAfter(closedBubble, { type: 'open-options', target: element })).toEqual(options)
    expect(bubbleAfter(closedBubble, { type: 'open-options', target: screen })).toEqual(screenOptions)
  })

  test('only one is open: the options panel replaces the bubble, and the bubble replaces the panel', () => {
    for (const state of [fresh, pin, lost]) {
      expect(bubbleAfter(state, { type: 'open-options', target: element })).toEqual(options)
    }
    expect(bubbleAfter(options, { type: 'open-new', target: element })).toEqual(fresh)
    expect(bubbleAfter(options, { type: 'open-pin', screenId: element.screenId, ids: ['e1', 'e2'], target: element })).toEqual(pin)
    expect(bubbleAfter(screenOptions, { type: 'open-options', target: element })).toEqual(options)
  })

  test('close closes the options panel', () => {
    expect(bubbleAfter(options, { type: 'close' })).toEqual(closedBubble)
    expect(bubbleAfter(screenOptions, { type: 'close' })).toEqual(closedBubble)
  })

  test('a different selection closes the options panel; the same element after a reload keeps it', () => {
    expect(bubbleAfter(options, { type: 'selected', same: false, count: 1 })).toEqual(closedBubble)
    expect(bubbleAfter(options, { type: 'selected', same: true, count: 1 })).toBe(options)
  })

  test('a change of the comments does not close the options panel', () => {
    expect(bubbleAfter(options, { type: 'comments', left: 0 })).toBe(options)
  })
})

describe('bubbleScreen', () => {
  test('the screen of an open bubble, null for a closed one', () => {
    expect(bubbleScreen(closedBubble)).toBeNull()
    expect(bubbleScreen(fresh)).toBe('onboarding/welcome')
    expect(bubbleScreen(lost)).toBe('onboarding/welcome')
    expect(bubbleScreen(screenOptions)).toBe('onboarding/welcome')
  })
})

describe('draftKey', () => {
  test('the same place gives the same key', () => {
    expect(draftKey({ ...element })).toBe(draftKey(element))
  })

  test('the screen and each element of it have different keys', () => {
    const keys = new Set([
      draftKey(element),
      draftKey(screen),
      draftKey({ screenId: element.screenId, loc: 'screens/onboarding/welcome.tsx:14:7' }),
      draftKey({ screenId: 'onboarding/workspace', loc: null }),
    ])
    expect(keys.size).toBe(4)
  })

  test('no join of a screen id and a place gives the key of a different pair', () => {
    expect(draftKey({ screenId: 'a', loc: 'b|c' })).not.toBe(draftKey({ screenId: 'a|b', loc: 'c' }))
    expect(draftKey({ screenId: 'a', loc: 'null' })).not.toBe(draftKey({ screenId: 'a', loc: null }))
  })
})

// A comment item at a line of the screen file of `element`, or on the screen.
function comment(id: string, line: number | null, stale = false): Item {
  const target: Target | null =
    line === null
      ? null
      : { file: 'screens/onboarding/welcome.tsx', line, column: 7, tag: 'Card', origin: 'library', element: 'div', copies: 1, label: '' }
  return { edit: { id, target, width: 1440, change: { kind: 'comment', text: `Task ${id}` } }, ...(stale ? { stale } : {}) }
}

describe('commentsOf', () => {
  const items: Item[] = [
    comment('e1', 12),
    comment('e2', null),
    comment('e3', 12, true),
    comment('e4', 14),
    { edit: { id: 'e5', target: comment('x', 12).edit.target, width: 1440, change: { kind: 'remove' } } },
  ]

  test('a new comment on an element lists the comments of its place that are not stale', () => {
    expect(commentsOf(fresh, items).map((item) => item.edit.id)).toEqual(['e1'])
    // The place of one that waits for its frame can be old.
    expect(commentsOf(fresh, [{ ...comment('e1', 12), waits: true }])).toEqual([])
  })

  test('a new comment on the screen lists the comments on the screen', () => {
    expect(commentsOf({ kind: 'new', target: screen }, items).map((item) => item.edit.id)).toEqual(['e2'])
  })

  test('a pin lists its comments that are still in the list, in the order of the list', () => {
    const partly: Bubble = { kind: 'pin', screenId: element.screenId, ids: ['e4', 'e9', 'e1'], target: element }
    expect(commentsOf(partly, items).map((item) => item.edit.id)).toEqual(['e1', 'e4'])
  })

  test('the lost pin lists its stale comments by id', () => {
    expect(commentsOf(lost, items).map((item) => item.edit.id)).toEqual(['e3'])
  })

  test('a comment whose text is open for a change stays in the list until the comment itself changes or goes', () => {
    const open = comment('e1', 12).edit
    const ids = (state: typeof fresh, item: Item) => commentsOf(state, [item], open).map(({ edit }) => edit.id)
    // A different frame was read first: the comment moved, or waits, or is stale.
    expect(ids(fresh, comment('e1', 18))).toEqual(['e1'])
    expect(ids(fresh, { ...comment('e1', 12), waits: true })).toEqual(['e1'])
    expect(ids(fresh, comment('e1', 12, true))).toEqual(['e1'])
    // Then the bubble follows its element, or leaves the old place.
    expect(ids(bubbleAfter(fresh, { type: 'moved', screenId: element.screenId, from: element.loc!, to: 'x.tsx:18:7' }) as typeof fresh, comment('e1', 12))).toEqual(['e1'])
    expect(ids(bubbleAfter(fresh, { type: 'gone', screenId: element.screenId, loc: element.loc! }) as typeof fresh, comment('e1', 18))).toEqual(['e1'])
    const changed = comment('e1', 18)
    expect(ids(fresh, { ...changed, edit: { ...changed.edit, change: { kind: 'comment', text: 'New' } } })).toEqual([])
    expect(ids(fresh, comment('e2', 18))).toEqual([])
  })

  test('a detached bubble of a new comment lists none: a different element can be at its old place', () => {
    expect(commentsOf({ ...fresh, detached: true } as Bubble & { kind: 'new' }, items)).toEqual([])
    const detachedPin = { ...pin, detached: true } as Bubble & { kind: 'pin' }
    expect(commentsOf(detachedPin, items).map((item) => item.edit.id)).toEqual(['e1', 'e2'])
  })
})

describe('bubbleName', () => {
  test('the lost comments, the screen, then the tag of the site, of the first comment, or "Element"', () => {
    expect(bubbleName(lost, 'Card', [])).toBe('Not found in the code')
    const waits: Item = { ...comment('e1', 12), waits: true }
    expect(bubbleName(lost, null, [waits])).toBe('Place not known yet')
    expect(bubbleName(lost, null, [waits, { ...comment('e2', 12), stale: true }])).toBe('Not found in the code')
    expect(bubbleName({ kind: 'new', target: screen }, 'Card', [])).toBe('Screen')
    expect(bubbleName(fresh, 'Stack', [comment('e1', 12)])).toBe('Stack')
    expect(bubbleName(pin, null, [comment('e1', 12)])).toBe('Card')
    expect(bubbleName(fresh, null, [])).toBe('Element')
  })
})

describe('newBoxOf', () => {
  test('the lost pin has no box', () => {
    expect(newBoxOf(null, null, true)).toBeNull()
  })

  test('the screen always takes a comment, also with an open keep', () => {
    expect(newBoxOf(screen, 'blocked', false)).toBe('box')
  })

  test('an element: the block of an open keep first, then a lost site, else the box', () => {
    expect(newBoxOf(element, 'blocked', false)).toBe('blocked')
    expect(newBoxOf(element, null, false)).toBe('no-site')
    expect(newBoxOf(element, null, true)).toBe('box')
  })

  test('an element that is not found while its place has a draft keeps the draft, also with an open keep', () => {
    expect(newBoxOf(element, null, false, true)).toBe('draft')
    expect(newBoxOf(element, 'blocked', false, true)).toBe('draft')
    expect(newBoxOf(element, null, true, true)).toBe('box')
    expect(newBoxOf(screen, null, false, true)).toBe('box')
    expect(newBoxOf(null, null, false, true)).toBeNull()
  })
})

describe('bubbleAfter with a moved element', () => {
  const moved = { type: 'moved', screenId: element.screenId, from: element.loc!, to: 'screens/onboarding/welcome.tsx:15:7' } as const
  const there: BubbleTarget = { screenId: element.screenId, loc: moved.to }

  test('the bubble, the pin and the options panel of the place follow the element', () => {
    expect(bubbleAfter(fresh, moved)).toMatchObject({ kind: 'new', target: there })
    expect(bubbleAfter(pin, moved)).toMatchObject({ ...pin, target: there })
    expect(bubbleAfter(options, moved)).toMatchObject({ kind: 'options', target: there })
  })

  test('each keeps its key, thus the panel stays mounted with its text and focus', () => {
    for (const state of [fresh, pin, options] as OpenBubble[]) {
      const next = bubbleAfter(state, moved) as OpenBubble
      expect(bubblePlace(next)).toBe(bubblePlace(state))
      const again = bubbleAfter(next, { ...moved, from: moved.to, to: 'screens/onboarding/welcome.tsx:18:7' })
      expect(bubblePlace(again as OpenBubble)).toBe(bubblePlace(state))
    }
  })

  test('an open event for the moved panel keeps its key; one for a different panel does not', () => {
    const movedPin = bubbleAfter(pin, moved) as OpenBubble
    const added = bubbleAfter(movedPin, { type: 'open-pin', screenId: element.screenId, ids: ['e1', 'e2', 'e7'], target: there })
    expect(bubblePlace(added as OpenBubble)).toBe(bubblePlace(pin))
    const other = bubbleAfter(movedPin, { type: 'open-new', target: there })
    expect(other).toEqual({ kind: 'new', target: there })
    const fromClosed = bubbleAfter(closedBubble, { type: 'open-pin', screenId: element.screenId, ids: ['e1'], target: there })
    expect(fromClosed).toEqual({ kind: 'pin', screenId: element.screenId, ids: ['e1'], target: there })
  })

  test('a different place, a different screen, the lost pin and a closed bubble stay', () => {
    for (const state of [closedBubble, lost, { kind: 'new', target: screen } as Bubble, screenOptions]) {
      expect(bubbleAfter(state, moved)).toBe(state)
    }
    expect(bubbleAfter(fresh, { ...moved, screenId: 'onboarding/workspace' })).toBe(fresh)
    expect(bubbleAfter(fresh, { ...moved, from: 'screens/onboarding/welcome.tsx:3:5' })).toBe(fresh)
  })
})

describe('bubbleAfter with a gone element', () => {
  const gone = { type: 'gone', screenId: element.screenId, loc: element.loc! } as const

  test('the bubble, the pin and the options panel of the place stay open, detached, with their key and place', () => {
    for (const state of [fresh, pin, options] as OpenBubble[]) {
      const next = bubbleAfter(state, gone) as OpenBubble
      expect(next).toMatchObject({ ...state, detached: true })
      expect(bubblePlace(next)).toBe(bubblePlace(state))
      expect(liveTarget(state)).toEqual(element)
      expect(liveTarget(next)).toBeNull()
      expect(bubbleAfter(next, gone)).toBe(next)
    }
  })

  test('a different place, a different screen, the lost pin and a closed bubble stay', () => {
    for (const state of [closedBubble, lost, { kind: 'new', target: screen } as Bubble, screenOptions]) {
      expect(bubbleAfter(state, gone)).toBe(state)
    }
    expect(bubbleAfter(fresh, { ...gone, screenId: 'onboarding/workspace' })).toBe(fresh)
    expect(bubbleAfter(fresh, { ...gone, loc: 'screens/onboarding/welcome.tsx:14:7' })).toBe(fresh)
  })

  test('a detached panel does not follow a move, and an open event of the user attaches a fresh one', () => {
    const detached = bubbleAfter(pin, gone)
    const moved = { type: 'moved', screenId: element.screenId, from: element.loc!, to: 'screens/onboarding/welcome.tsx:15:7' } as const
    expect(bubbleAfter(detached, moved)).toBe(detached)
    expect(bubbleAfter(detached, { type: 'open-pin', screenId: element.screenId, ids: ['e1', 'e2'], target: element })).toEqual(pin)
    expect(bubbleAfter(detached, { type: 'open-new', target: element })).toEqual(fresh)
    expect(bubbleAfter(detached, { type: 'selected', same: false, count: 1 })).toEqual(closedBubble)
  })
})

describe('bubbleAt', () => {
  test('is true for an open bubble or options panel of the place', () => {
    expect(bubbleAt(fresh, element)).toBe(true)
    expect(bubbleAt(pin, element)).toBe(true)
    expect(bubbleAt(options, element)).toBe(true)
    expect(bubbleAt(fresh, screen)).toBe(false)
    expect(bubbleAt(lost, element)).toBe(false)
    expect(bubbleAt(closedBubble, element)).toBe(false)
  })
})

describe('joinDrafts', () => {
  test('keeps the two texts, or the one that is not empty', () => {
    expect(joinDrafts('', 'Make this a table')).toBe('Make this a table')
    expect(joinDrafts('Shorter', '')).toBe('Shorter')
    expect(joinDrafts('Shorter', 'Make this a table')).toBe('Shorter\n\nMake this a table')
  })
})

describe('pinEvent', () => {
  const id = element.screenId

  test('the pin of an element takes new comments on that element', () => {
    expect(pinEvent(id, { key: element.loc!, ids: ['e1'] })).toEqual({ type: 'open-pin', screenId: id, ids: ['e1'], target: element })
  })

  test('the pin of the screen takes new comments on the screen', () => {
    expect(pinEvent(id, { key: screenPin, ids: ['e2'] })).toEqual({ type: 'open-pin', screenId: id, ids: ['e2'], target: screen })
  })

  test('the pin of the lost comments takes no new comment', () => {
    expect(pinEvent(id, { key: lostPin, ids: ['e3'] })).toEqual({ type: 'open-pin', screenId: id, ids: ['e3'], target: null })
  })
})

describe('afterAdd', () => {
  test('the bubble of a pin opens again with the new comment', () => {
    expect(afterAdd(pin, 'e7')).toEqual({ type: 'open-pin', screenId: element.screenId, ids: ['e1', 'e2', 'e7'], target: element })
  })

  test('the bubble of a new comment needs no event', () => {
    expect(afterAdd(fresh, 'e7')).toBeNull()
  })
})

describe('bubblePlace', () => {
  test('a pin that gets one more comment keeps its key', () => {
    expect(bubblePlace({ ...pin, ids: ['e1', 'e2', 'e7'] })).toBe(bubblePlace(pin))
  })

  test('each kind and each place have their own key', () => {
    const keys = new Set(open.map((state) => bubblePlace(state as OpenBubble)))
    expect(keys.size).toBe(open.length)
  })
})

describe('draftScreen', () => {
  test('gives the screen of a key of draftKey', () => {
    expect(draftScreen(draftKey({ screenId: 'onboarding/welcome', loc: null }))).toBe('onboarding/welcome')
    expect(draftScreen(draftKey({ screenId: 'a', loc: 'screens/a.tsx:3:5' }))).toBe('a')
  })
})

describe('optionsDraftKey', () => {
  const element = { screenId: 'onboarding/welcome', loc: 'screens/onboarding/welcome.tsx:12:7' }

  test('is one key for a place, different from the key of its comment', () => {
    expect(optionsDraftKey({ ...element })).toBe(optionsDraftKey(element))
    expect(optionsDraftKey(element)).not.toBe(draftKey(element))
    expect(optionsDraftKey({ ...element, loc: null })).not.toBe(optionsDraftKey(element))
  })

  test('gives its screen to draftScreen', () => {
    expect(draftScreen(optionsDraftKey(element))).toBe('onboarding/welcome')
  })
})

describe('bubbleAfter with the panel of a group', () => {
  const group: Bubble = { kind: 'group', panel: 'comment' }

  test('the event opens it, also in the place of a panel of a place; the same event keeps the state', () => {
    expect(bubbleAfter(closedBubble, { type: 'open-group', panel: 'comment' })).toEqual(group)
    expect(bubbleAfter(fresh, { type: 'open-group', panel: 'comment' })).toEqual(group)
    expect(bubbleAfter(group, { type: 'open-group', panel: 'comment' })).toBe(group)
    expect(bubbleAfter(group, { type: 'open-group', panel: 'options' })).toEqual({ kind: 'group', panel: 'options' })
  })

  test('an open event of a place replaces it, with no key of its own', () => {
    expect(bubbleAfter(group, { type: 'open-new', target: element })).toEqual({ kind: 'new', target: element })
    expect(bubbleAfter(group, { type: 'open-options', target: screen })).toEqual({ kind: 'options', target: screen })
    expect(bubbleAfter(group, pinEvent(element.screenId, { key: element.loc!, ids: ['e1'] }))).toMatchObject({ kind: 'pin' })
  })

  test('the same group keeps it; a different selection and the close event close it', () => {
    expect(bubbleAfter(group, { type: 'selected', same: true, count: 2 })).toBe(group)
    expect(bubbleAfter(group, { type: 'selected', same: false, count: 3 })).toBe(closedBubble)
    expect(bubbleAfter(group, { type: 'close' })).toBe(closedBubble)
  })

  test('fewer than two elements close it, also when the event says that the selection is the same', () => {
    expect(bubbleAfter(group, { type: 'selected', same: true, count: 1 })).toBe(closedBubble)
    expect(bubbleAfter(group, { type: 'selected', same: false, count: 0 })).toBe(closedBubble)
    // A panel of a place stays with one element that is the same.
    expect(bubbleAfter(fresh, { type: 'selected', same: true, count: 1 })).toBe(fresh)
  })

  test('closesGroup: only the panel of a group, and only for a selection that is no group', () => {
    expect(closesGroup(group, { type: 'selected', same: true, count: 1 })).toBe(true)
    expect(closesGroup(group, { type: 'selected', same: false, count: 2 })).toBe(false)
    expect(closesGroup(fresh, { type: 'selected', same: true, count: 1 })).toBe(false)
    expect(closesGroup(closedBubble, { type: 'selected', same: false, count: 0 })).toBe(false)
  })

  test('a moved and a gone element, and the count of the comments of a pin, change nothing', () => {
    expect(bubbleAfter(group, { type: 'moved', screenId: element.screenId, from: element.loc!, to: 'screens/a.tsx:1:1' })).toBe(group)
    expect(bubbleAfter(group, { type: 'gone', screenId: element.screenId, loc: element.loc! })).toBe(group)
    expect(bubbleAfter(group, { type: 'comments', left: 0 })).toBe(group)
  })

  test('it has no screen and is at no place', () => {
    expect(bubbleScreen(group)).toBeNull()
    expect(bubbleAt(group, element)).toBe(false)
    expect(bubbleAt(group, screen)).toBe(false)
  })
})

// The keys of the elements of a group, for the key of its draft.
const group = ['a', 'b']

describe('groupDraftKey', () => {
  test('one key for each panel of a group', () => {
    expect(groupDraftKey('comment', group)).toBe(groupDraftKey('comment', group))
    expect(groupDraftKey('comment', group)).not.toBe(groupDraftKey('options', group))
  })

  test('the same elements in each sequence have one key, and a different group a different one', () => {
    expect(groupDraftKey('comment', ['b', 'a'])).toBe(groupDraftKey('comment', ['a', 'b']))
    expect(groupDraftKey('comment', ['a', 'b', 'c'])).not.toBe(groupDraftKey('comment', group))
    expect(groupDraftKey('comment', ['a', 'c'])).not.toBe(groupDraftKey('comment', group))
  })

  test('a group of one element with the id of a screen is still the key of no screen', () => {
    expect(draftScreen(groupDraftKey('comment', ['onboarding/welcome']))).toBeNull()
    expect(draftScreen(groupDraftKey('comment', []))).toBeNull()
  })

  test('is the key of no screen, also not of a screen with the id of its word', () => {
    for (const panel of ['comment', 'options'] as const) {
      expect(draftScreen(groupDraftKey(panel, group))).toBeNull()
      for (const screenId of ['group', panel]) {
        expect(groupDraftKey(panel, group)).not.toBe(draftKey({ screenId, loc: null }))
        expect(groupDraftKey(panel, group)).not.toBe(optionsDraftKey({ screenId, loc: null }))
        expect(draftScreen(draftKey({ screenId, loc: null }))).toBe(screenId)
      }
    }
  })
})

describe('the draft key of the note of the options of a group', () => {
  const note = groupDraftKey('options', group)

  test('is one key, not the key of the comment of the group', () => {
    expect(groupDraftKey('options', group)).toBe(note)
    expect(note).not.toBe(groupDraftKey('comment', group))
  })

  test('is not the key of the note or the comment of a place, also of a screen with the id options', () => {
    for (const screenId of ['options', 'group']) {
      for (const loc of [null, 'options', 'screens/options.tsx:3:5']) {
        expect(note).not.toBe(optionsDraftKey({ screenId, loc }))
        expect(note).not.toBe(draftKey({ screenId, loc }))
      }
    }
    expect(draftScreen(note)).toBeNull()
    expect(draftScreen(optionsDraftKey({ screenId: 'options', loc: null }))).toBe('options')
  })
})

describe('groupTexts', () => {
  const at = (line: number) => `screens/onboarding/welcome.tsx:${line}:7`
  const say = (item: Item, text: string): Item => ({ ...item, edit: { ...item.edit, change: { kind: 'comment', text } } })

  test('the texts that each place has as a comment, from the lists of each screen', () => {
    const first = [say(comment('e1', 12), 'Duplicate'), say(comment('e2', 12), 'Shorter'), say(comment('e3', 14), 'Duplicate')]
    const second = [say(comment('e4', 16), 'Duplicate'), say(comment('e5', 16), 'Shorter')]
    expect(groupTexts([first, second], [at(12), at(14), at(16)])).toEqual(['Duplicate'])
    expect(groupTexts([first, second], [at(12), at(16)])).toEqual(['Duplicate', 'Shorter'])
  })

  test('a stale comment, a comment on the screen and an edit of a different kind do not count', () => {
    const items = [
      say(comment('e1', 12), 'Duplicate'),
      say(comment('e2', 14, true), 'Duplicate'),
      say(comment('e3', null), 'Duplicate'),
      { edit: { id: 'e4', target: comment('x', 14).edit.target, width: 1440, change: { kind: 'remove' } } } satisfies Item,
    ]
    expect(groupTexts([items], [at(12), at(14)])).toEqual([])
    expect(groupTexts([items], [at(12)])).toEqual(['Duplicate'])
  })

  test('a place of an own component has its comment in one screen of the group', () => {
    const first = [say(comment('e1', 12), 'Duplicate')]
    expect(groupTexts([first, []], [at(12), at(12)])).toEqual(['Duplicate'])
  })

  test('none with no place', () => {
    expect(groupTexts([[say(comment('e1', 12), 'Duplicate')]], [])).toEqual([])
  })

  test('commentedLocs: the places that have a comment with the text', () => {
    const first = [say(comment('e1', 12), 'Duplicate'), say(comment('e2', 14), 'Shorter'), say(comment('e3', 18, true), 'Duplicate')]
    const second = [say(comment('e4', 16), 'Duplicate'), say(comment('e5', null), 'Duplicate')]
    expect([...commentedLocs([first, second], 'Duplicate')]).toEqual([at(12), at(16)])
    expect([...commentedLocs([first, second], 'Longer')]).toEqual([])
  })
})
