import { describe, expect, test } from 'vitest'
import { frameIdOf } from '../canvas/frame-id.ts'
import { applyFollow, followChange } from '../selection/follow.ts'
import { createSelectionStore, type Selected } from '../selection/store.ts'
import { createBubbleStore, followSelection, moveGroupDrafts } from './bubble-store.ts'
import { draftKey, groupDraftKey, liveTarget, optionsDraftKey, type OpenBubble } from './bubble.ts'

const target = { screenId: 'onboarding/welcome', loc: null }

// The keys of the elements of a group, for the key of its draft.
const group = ['a', 'b']

describe('createBubbleStore', () => {
  test('an event that changes the state notifies; one that changes nothing does not', () => {
    const store = createBubbleStore()
    let calls = 0
    store.subscribe(() => calls++)
    store.send({ type: 'close' })
    expect(calls).toBe(0)
    store.send({ type: 'open-new', target })
    expect(store.get()).toEqual({ kind: 'new', target })
    expect(calls).toBe(1)
    store.send({ type: 'selected', same: true, count: 1 })
    expect(calls).toBe(1)
    store.send({ type: 'selected', same: false, count: 1 })
    expect(store.get()).toEqual({ kind: 'closed' })
    expect(calls).toBe(2)
  })

  test('a draft stays for its place until it is emptied, also while the bubble is closed', () => {
    const store = createBubbleStore()
    expect(store.draft('a')).toBe('')
    store.setDraft('a', 'Make this a table')
    store.send({ type: 'open-new', target })
    store.send({ type: 'close' })
    expect(store.draft('a')).toBe('Make this a table')
    expect(store.draft('b')).toBe('')
    store.setDraft('a', '')
    expect(store.draft('a')).toBe('')
  })

  test('the mark of a comment text open for a change is off at first and keeps what the bubble sets, notifying no one', () => {
    const store = createBubbleStore()
    let calls = 0
    store.subscribe(() => calls++)
    expect(store.changeOpen()).toBe(false)
    store.setChangeOpen(true)
    expect(store.changeOpen()).toBe(true)
    store.setChangeOpen(false)
    expect(store.changeOpen()).toBe(false)
    expect(calls).toBe(0)
  })
})

describe('moveDraft', () => {
  test('gives the draft to a new key, joined with the draft there, one time', () => {
    const store = createBubbleStore()
    store.setDraft('a', 'On each button')
    store.moveDraft('a', 'b')
    expect([store.draft('a'), store.draft('b')]).toEqual(['', 'On each button'])
    // A second call, and a key with no draft, change nothing.
    store.moveDraft('a', 'b')
    store.moveDraft('c', 'b')
    expect(store.draft('b')).toBe('On each button')
    store.setDraft('a', 'Denser')
    store.moveDraft('a', 'b')
    expect(store.draft('b')).toBe('On each button\n\nDenser')
    store.moveDraft('b', 'b')
    expect(store.draft('b')).toBe('On each button\n\nDenser')
  })
})

describe('moveGroupDrafts', () => {
  test('gives the comment and the note of a group to the key of its elements now, with no panel open', () => {
    const store = createBubbleStore()
    store.setDraft(groupDraftKey('comment', group), 'On each button')
    store.setDraft(groupDraftKey('options', group), 'Denser')
    moveGroupDrafts(group, ['a', 'c'], store)
    expect(store.draft(groupDraftKey('comment', group))).toBe('')
    expect(store.draft(groupDraftKey('comment', ['a', 'c']))).toBe('On each button')
    expect(store.draft(groupDraftKey('options', ['a', 'c']))).toBe('Denser')
  })
})

describe('dropDrafts', () => {
  test('removes each draft of one screen, and keeps the drafts of the others', () => {
    const store = createBubbleStore()
    const element = { screenId: 'onboarding/welcome', loc: 'screens/onboarding/welcome.tsx:12:7' }
    const other = { screenId: 'onboarding/welcome-mobile', loc: null }
    store.setDraft(draftKey(target), 'On the screen')
    store.setDraft(draftKey(element), 'On the button')
    store.setDraft(draftKey(other), 'Keep')
    const inState = { ...element, screenId: frameIdOf('onboarding/welcome', { list: 'empty' }) }
    store.setDraft(draftKey(inState), 'In a state')
    store.dropDrafts('onboarding/welcome')
    expect(store.draft(draftKey(inState))).toBe('')
    expect(store.draft(draftKey(target))).toBe('')
    expect(store.draft(draftKey(element))).toBe('')
    expect(store.draft(draftKey(other))).toBe('Keep')
  })

  test('keeps the drafts of a group, also for a screen with the id of their word', () => {
    const store = createBubbleStore()
    store.setDraft(groupDraftKey('comment', group), 'On each button')
    store.setDraft(groupDraftKey('options', group), 'Denser')
    store.setDraft(draftKey({ screenId: 'comment', loc: null }), 'On the screen')
    for (const id of ['comment', 'options', 'group']) store.dropDrafts(id)
    expect(store.draft(groupDraftKey('comment', group))).toBe('On each button')
    expect(store.draft(groupDraftKey('options', group))).toBe('Denser')
    expect(store.draft(draftKey({ screenId: 'comment', loc: null }))).toBe('')
  })
})

describe('followSelection', () => {
  const at = (loc: string, node: object): Selected => ({
    screenId: 'onboarding/welcome',
    loc,
    index: 0,
    name: 'Card',
    node: node as Element,
  })

  test('a different element closes the bubble; the same element with a new node keeps it', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at('a', {}))
    store.send({ type: 'open-new', target })
    selected.select(at('a', {}))
    expect(store.get().kind).toBe('new')
    selected.select(at('b', {}))
    expect(store.get().kind).toBe('closed')
  })

  test('the same group with new nodes after a reload keeps the bubble', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([at('a', {}), at('b', {})], false)
    store.send({ type: 'open-new', target })
    selected.replaceAll([[at('a', {}), at('a', {})]])
    selected.replaceAll([[at('b', {}), at('b', {})]])
    expect(store.get().kind).toBe('new')
    selected.set([at('a', {}), at('b', {})], false)
    expect(store.get().kind).toBe('new')
  })

  test('a new element of a group, one that goes out, and a new sequence close the bubble', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([at('a', {}), at('b', {})], false)
    store.send({ type: 'open-new', target })
    selected.toggle(at('c', {}))
    expect(store.get().kind).toBe('closed')
    store.send({ type: 'open-new', target })
    selected.toggle(at('c', {}))
    expect(store.get().kind).toBe('closed')
    store.send({ type: 'open-new', target })
    selected.set([at('b', {}), at('a', {})], false)
    expect(store.get().kind).toBe('closed')
  })

  test('a second element next to the one element closes the bubble of that element', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at('a', {}))
    store.send({ type: 'open-new', target })
    selected.toggle({ ...at('b', {}), screenId: 'onboarding/welcome-mobile' })
    expect(store.get().kind).toBe('closed')
  })

  test('the event has the count of the selected elements', () => {
    const selected = createSelectionStore()
    const events: unknown[] = []
    const store = { ...createBubbleStore(), send: (event: unknown) => events.push(event) }
    followSelection(store, selected)
    selected.select(at('a', {}))
    selected.toggle(at('b', {}))
    selected.replaceAll([[at('b', {}), at('b', {})]])
    selected.clear()
    expect(events).toEqual([
      { type: 'selected', same: false, count: 1 },
      { type: 'selected', same: false, count: 2 },
      { type: 'selected', same: true, count: 2 },
      { type: 'selected', same: false, count: 0 },
    ])
  })

  test('no element closes the bubble, and the stop ends the follow', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    const stop = followSelection(store, selected)
    selected.select(at('a', {}))
    store.send({ type: 'open-new', target })
    selected.clear()
    expect(store.get().kind).toBe('closed')
    store.send({ type: 'open-new', target })
    stop()
    selected.select(at('b', {}))
    expect(store.get().kind).toBe('new')
  })
})

describe('an element that the agent moved or took out of the screen file', () => {
  const screenId = 'onboarding/welcome'
  const from = 'screens/onboarding/welcome.tsx:12:7'
  const to = 'screens/onboarding/welcome.tsx:15:7'
  const at = (loc: string): Selected => ({ screenId, loc, index: 0, name: 'Card', node: {} as Element })

  test('the draft of the place moves to the new place and joins a draft there', () => {
    const store = createBubbleStore()
    store.setDraft(draftKey({ screenId, loc: from }), 'Make this a table')
    store.send({ type: 'moved', screenId, from, to })
    expect(store.draft(draftKey({ screenId, loc: from }))).toBe('')
    expect(store.draft(draftKey({ screenId, loc: to }))).toBe('Make this a table')
    store.setDraft(draftKey({ screenId, loc: from }), 'Shorter')
    store.send({ type: 'moved', screenId, from, to })
    expect(store.draft(draftKey({ screenId, loc: to }))).toBe('Make this a table\n\nShorter')
  })

  test('the note of the options panel of the place moves too, apart from its comment', () => {
    const store = createBubbleStore()
    store.setDraft(optionsDraftKey({ screenId, loc: from }), 'Denser rows')
    store.setDraft(draftKey({ screenId, loc: from }), 'Make this a table')
    store.send({ type: 'moved', screenId, from, to })
    expect(store.draft(optionsDraftKey({ screenId, loc: from }))).toBe('')
    expect(store.draft(optionsDraftKey({ screenId, loc: to }))).toBe('Denser rows')
    expect(store.draft(draftKey({ screenId, loc: to }))).toBe('Make this a table')
  })

  test('a move of the selection keeps the bubble open at the new place', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at(from))
    store.send({ type: 'open-new', target: { screenId, loc: from } })
    store.send({ type: 'moved', screenId, from, to })
    store.keepOpen(() => selected.select(at(to)))
    expect(store.get()).toMatchObject({ kind: 'new', target: { screenId, loc: to } })
  })

  test('a selection that clears because its element is gone keeps the bubble of its place open', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at(from))
    store.setDraft(draftKey({ screenId, loc: from }), 'Make this a table')
    store.send({ type: 'open-new', target: { screenId, loc: from } })
    store.keepOpen(() => selected.clear())
    expect(selected.get()).toBeNull()
    expect(store.get()).toEqual({ kind: 'new', target: { screenId, loc: from } })
    expect(store.draft(draftKey({ screenId, loc: from }))).toBe('Make this a table')
  })

  test('a gone element detaches the bubble of its place, which keeps the draft under its old place', () => {
    // Button A at 14:7 is selected with a typed draft; the agent removes it,
    // and Button B lands at 14:7. The selection clears (followPlace is not
    // certain); the bubble stays open, but no longer finds an element there.
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at(from))
    store.setDraft(draftKey({ screenId, loc: from }), 'Make this a table')
    store.send({ type: 'open-new', target: { screenId, loc: from } })
    store.send({ type: 'gone', screenId, loc: from })
    store.keepOpen(() => selected.clear())
    expect(store.get()).toMatchObject({ kind: 'new', target: { screenId, loc: from }, detached: true })
    expect(liveTarget(store.get() as OpenBubble)).toBeNull()
    expect(store.draft(draftKey({ screenId, loc: from }))).toBe('Make this a table')
  })

  test('the bubble of the comments on the screen stays open while the selection follows its element', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at(from))
    const onScreen = { kind: 'pin', screenId, ids: ['e2'], target: { screenId, loc: null } } as const
    store.send({ type: 'open-pin', screenId, ids: ['e2'], target: { screenId, loc: null } })
    store.send({ type: 'moved', screenId, from, to })
    store.keepOpen(() => selected.select(at(to)))
    expect(selected.get()?.loc).toBe(to)
    expect(store.get()).toEqual(onScreen)
    store.keepOpen(() => selected.clear())
    expect(store.get()).toEqual(onScreen)
  })

  test('only the change inside keepOpen closes nothing: a later selection of the user closes the bubble', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.select(at(from))
    store.send({ type: 'open-new', target: { screenId, loc: null } })
    store.keepOpen(() => selected.select(at(to)))
    selected.select(at('screens/onboarding/welcome.tsx:3:5'))
    expect(store.get().kind).toBe('closed')
  })
})

describe('the panel of a group', () => {
  const screenId = 'onboarding/welcome'
  const at = (loc: string): Selected => ({ screenId, loc, index: 0, name: 'Button', node: {} as Element })
  const first = at('screens/onboarding/welcome.tsx:12:7')
  const second = at('screens/onboarding/welcome.tsx:15:7')

  // What `Follow` of the overlay does for an element that the agent took out
  // of the screen file (`followChange`, `applyFollow`): `gone` only for the
  // one selected element, read before the change, and the change under
  // `keepOpen`.
  const takeOut = (store: ReturnType<typeof createBubbleStore>, selected: ReturnType<typeof createSelectionStore>, entry: Selected) => {
    applyFollow(followChange([entry], [{ action: 'clear' }], selected.get() !== null), store, selected, (from, to) => moveGroupDrafts(from, to, store))
  }

  test('a group of two with its panel open, one element goes under keepOpen: the panel closes, the draft stays', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([first, second], false)
    store.send({ type: 'open-group', panel: 'comment' })
    store.setDraft(groupDraftKey('comment', group), 'Shorter labels')
    const events: string[] = []
    const send = store.send
    store.send = (event) => {
      events.push(event.type)
      send(event)
    }
    takeOut(store, selected, second)
    expect(selected.get()).toEqual(first)
    expect(store.get()).toEqual({ kind: 'closed' })
    expect(store.draft(groupDraftKey('comment', group))).toBe('Shorter labels')
    // No `moved` and no `gone` went out: the element that is left has no
    // panel of a place that would open detached.
    expect(events).toEqual(['selected'])
  })

  test('a group of three that loses one under keepOpen keeps its panel', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([first, second, at('screens/onboarding/welcome.tsx:18:7')], false)
    store.send({ type: 'open-group', panel: 'comment' })
    takeOut(store, selected, second)
    expect(selected.list()).toHaveLength(2)
    expect(store.get()).toEqual({ kind: 'group', panel: 'comment' })
  })

  test('a reload of the frames keeps it; a change of the user closes it, and the draft stays', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([first, second], false)
    store.send({ type: 'open-group', panel: 'comment' })
    store.setDraft(groupDraftKey('comment', group), 'Shorter labels')
    store.keepOpen(() => selected.replaceAll([[first, { ...first, node: {} as Element }]]))
    expect(store.get().kind).toBe('group')
    selected.toggle(second)
    expect(store.get().kind).toBe('closed')
    expect(store.draft(groupDraftKey('comment', group))).toBe('Shorter labels')
  })

  test('a panel of a place still stays open under keepOpen with one element left', () => {
    const selected = createSelectionStore()
    const store = createBubbleStore()
    followSelection(store, selected)
    selected.set([first, second], false)
    store.send({ type: 'open-new', target: { screenId, loc: null } })
    takeOut(store, selected, second)
    expect(store.get().kind).toBe('new')
  })
})
