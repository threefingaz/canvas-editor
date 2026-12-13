import { useSyncExternalStore } from 'react'
import { screenIdOf } from '../canvas/frame-id.ts'
import { sameSelection, selection, type SelectionStore } from '../selection/store.ts'
import {
  bubbleAfter,
  closedBubble,
  closesGroup,
  draftKey,
  draftScreen,
  groupDraftKey,
  groupPanelKinds,
  joinDrafts,
  optionsDraftKey,
  pinEvent,
  type Bubble,
  type BubbleEvent,
} from './bubble.ts'
import type { Pin } from './pins.ts'

// The store of the comment bubble (`bubble.ts`) and of the drafts of new
// comments and of the notes of the options panel. A draft is kept for its
// place (`draftKey`, `optionsDraftKey`) until it is added or emptied, thus a
// click on a different element closes the bubble and does not lose the
// text. The drafts are not saved in a file, and a change of a draft notifies
// no one: a box reads its draft when it opens. When the agent writes the
// screen file while the user types, the draft and the bubble of the selected
// element follow it to its new place (the event `moved`), and the change of
// the selection that follows the file closes no bubble (`keepOpen`): an
// element that is gone keeps its bubble open with the draft, detached from
// its old place (the event `gone`), and the bubble of the comments on the
// screen stays open while the user types in it. The panel of a group keeps
// its draft too, by the elements of the group (`groupDraftKey`): when its
// elements have new places after such a change, the drafts go to the key of
// the group as it is then (`moveGroupDrafts`), also while the panel is
// closed. The panel closes when fewer than two elements are left, also in
// such a change.

export type BubbleStore = {
  get: () => Bubble
  send: (event: BubbleEvent) => void
  subscribe: (listener: () => void) => () => void
  // The draft of a place; an empty text when it has none.
  draft: (key: string) => string
  // An empty text removes the draft.
  setDraft: (key: string, text: string) => void
  // Gives the draft of the key `from` to the key `to`, joined with the draft
  // there (`joinDrafts`); nothing with no draft at `from`, thus a second call
  // changes nothing.
  moveDraft: (from: string, to: string) => void
  // Removes each draft of a screen, after a screen action gave it a new id or
  // deleted it.
  dropDrafts: (screenId: string) => void
  // Runs `change`, a change of the selection that follows a change of the
  // screen file and not the user; the bubble or options panel that is open
  // stays open (the values of the selection during `change` close nothing).
  keepOpen: (change: () => void) => void
  // True while the text of a comment of the bubble is open for a change. That
  // text is not a draft: a panel that closes loses it, thus a click on the
  // empty canvas leaves the bubble and the selection alone meanwhile.
  changeOpen: () => boolean
  setChangeOpen: (open: boolean) => void
}

export function createBubbleStore(): BubbleStore {
  let current: Bubble = closedBubble
  const drafts = new Map<string, string>()
  const listeners = new Set<() => void>()
  // True while `keepOpen` runs its change.
  let holding = false
  let changing = false
  const moveDraft = (from: string, to: string) => {
    const text = drafts.get(from)
    if (text === undefined || from === to) return
    drafts.set(to, joinDrafts(drafts.get(to) ?? '', text))
    drafts.delete(from)
  }
  const send = (event: BubbleEvent) => {
    // A change that follows the file closes no panel, but for the panel of a
    // group that is no longer a group: its bar, the anchor, is gone.
    if (holding && event.type === 'selected' && !closesGroup(current, event)) return
    if (event.type === 'moved') {
      for (const keyOf of [draftKey, optionsDraftKey]) {
        const from = keyOf({ screenId: event.screenId, loc: event.from })
        const to = keyOf({ screenId: event.screenId, loc: event.to })
        moveDraft(from, to)
      }
    }
    const next = bubbleAfter(current, event)
    if (next === current) return
    current = next
    for (const listener of listeners) listener()
  }
  return {
    get: () => current,
    send,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    draft: (key) => drafts.get(key) ?? '',
    setDraft: (key, text) => {
      if (text === '') drafts.delete(key)
      else drafts.set(key, text)
    },
    moveDraft,
    dropDrafts: (screenId) => {
      for (const key of [...drafts.keys()]) {
        const frame = draftScreen(key)
        if (frame !== null && screenIdOf(frame) === screenId) drafts.delete(key)
      }
    },
    keepOpen: (change) => {
      const outer = holding
      holding = true
      try {
        change()
      } finally {
        holding = outer
      }
    },
    changeOpen: () => changing,
    setChangeOpen: (open) => {
      changing = open
    },
  }
}

// Sends each new value of the selection to the bubble: a different element,
// a different group or no element closes it (`bubbleAfter`); the same
// elements in the same sequence (`sameSelection`) keep it. The result stops
// it.
export function followSelection(store: BubbleStore, selected: Pick<SelectionStore, 'list' | 'subscribe'>): () => void {
  let last = selected.list()
  return selected.subscribe(() => {
    const next = selected.list()
    const same = sameSelection(last, next)
    last = next
    store.send({ type: 'selected', same, count: next.length })
  })
}

// The bubble of the editor, which follows the selection of the editor. A hot
// update of this module in the dev server stops the old listener.
export const bubble = createBubbleStore()
const stopFollow = followSelection(bubble, selection)
import.meta.hot?.dispose(stopFollow)

// Gives the drafts of the panel of a group (`groupDraftKey`) to the key of
// the group as it is after a change that follows the screen file: `from` and
// `to` are the keys of its elements before and after (`applyFollow`).
export function moveGroupDrafts(from: readonly string[], to: readonly string[], store: Pick<BubbleStore, 'moveDraft'> = bubble) {
  for (const kind of groupPanelKinds) store.moveDraft(groupDraftKey(kind, from), groupDraftKey(kind, to))
}

export function useBubble(): Bubble {
  return useSyncExternalStore(bubble.subscribe, bubble.get, bubble.get)
}

// Opens the bubble with the comments of a pin (`pinEvent`).
export function openPin(screenId: string, pin: Pick<Pin, 'key' | 'ids'>) {
  bubble.send(pinEvent(screenId, pin))
}
