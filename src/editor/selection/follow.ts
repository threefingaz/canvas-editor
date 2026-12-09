import type { Refind } from './pick.ts'
import { isGroup, selectionKey, type Selected, type SelectionStore } from './store.ts'

// What the selection does after the elements of one frame were looked for
// again (`refindAll`): a change of the frame document, or a new document
// after a change of the screen file.

// The event of the bubble for the one selected element: its panel follows it
// to a new place (`moved`), or stays open, detached from the old place
// (`gone`).
export type FollowEvent =
  | { type: 'moved'; screenId: string; from: string; to: string }
  | { type: 'gone'; screenId: string; loc: string }

export type FollowChange = {
  // Each element that changes, with the element that it is now, or null for
  // one that is gone: one change of the selection (`replaceAll`).
  changes: [Selected, Selected | null][]
  events: FollowEvent[]
}

// `selected` are the selected elements of one frame and `results` the result
// of `refind` for each, in the same sequence. `single`: the selection is one
// element, read before the change. The events of the bubble are for the one
// selected element only: with more than one, no panel of an element is open,
// thus an element that becomes the only one in this change sends no event.
export function followChange(selected: readonly Selected[], results: readonly Refind[], single: boolean): FollowChange {
  const changes: [Selected, Selected | null][] = []
  const events: FollowEvent[] = []
  selected.forEach((entry, index) => {
    const result = results[index]
    const { screenId, loc } = entry
    if (result?.action === 'select') {
      const to = result.picked.loc
      if (single && to !== loc) events.push({ type: 'moved', screenId, from: loc, to })
      changes.push([entry, { ...result.picked, screenId }])
    } else if (result?.action === 'clear') {
      // A panel of the place stays open, but detached from it: a sibling can
      // be at the old place now.
      if (single) events.push({ type: 'gone', screenId, loc })
      changes.push([entry, null])
    }
  })
  return { changes, events }
}

// The elements of a screen whose frame is gone (the screen is removed, or its
// file cannot be read): each leaves the selection, and a panel of the one
// selected element stays open, detached from it.
export function goneChange(selected: readonly Selected[], single: boolean): FollowChange {
  return followChange(
    selected,
    selected.map(() => ({ action: 'clear' })),
    single,
  )
}

// Writes a change of the selection that follows the frame, not the user: the
// events of the bubble first, then one change of the selection for all its
// elements, under `keepOpen` of the bubble store, thus it closes no panel of
// a place. `moveGroup` gets the elements of a group before and after the
// change when their keys differ (an element at a new place, an element that
// is gone) and the two are groups: the drafts of the panel of the group go
// with it, also while that panel is closed, as the drafts of one element do
// (`moved`). It runs right after the change, before a panel renders again.
export function applyFollow(
  { changes, events }: FollowChange,
  bubble: { send: (event: FollowEvent) => void; keepOpen: (change: () => void) => void },
  selection: Pick<SelectionStore, 'replaceAll' | 'list'>,
  moveGroup: (from: readonly string[], to: readonly string[]) => void,
) {
  for (const event of events) bubble.send(event)
  if (changes.length === 0) return
  const before = selection.list()
  bubble.keepOpen(() => selection.replaceAll(changes))
  const after = selection.list()
  if (after === before || !isGroup(before.length) || !isGroup(after.length)) return
  const from = before.map(selectionKey)
  const to = after.map(selectionKey)
  if (from.length !== to.length || from.some((key, index) => key !== to[index])) moveGroup(from, to)
}
