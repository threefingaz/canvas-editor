import { useSyncExternalStore } from 'react'
import { screenIdOf } from '../canvas/frame-id.ts'

// The selected elements: one element, or more than one element, also of more
// than one screen (a click with Shift, Ctrl or Cmd adds an element or takes
// it out, `toggle`; a rectangle and "Select all the same" give a list, `set`).
// With more than one, the Design tab shows the values that the elements
// share, and a change goes to each of them.
//
// An element is the JSX element at a place of the screen file (`loc`). A
// `map` gives more than one element with one location, thus `index` is the
// position among the elements with that location, in document order. The
// three values find the element again after its frame reloads; `node` is the
// first DOM node of the element in the current frame document.

export type Selected = {
  screenId: string
  loc: string
  index: number
  // The tag name in the screen file, for the label: `Button`, `Card.Header`, `div`.
  name: string
  node: Element
}

// True for the count of the elements of a group: more than one. The bar and
// the panel of a group and the Design tab of a group are there for a group
// only.
export function isGroup(count: number): boolean {
  return count > 1
}

export function sameElement(a: Selected | null, b: Selected | null): boolean {
  if (a === null || b === null) return a === b
  return a.screenId === b.screenId && a.loc === b.loc && a.index === b.index
}

// Two selections with the same elements in the same sequence (`sameElement`):
// true for a selection whose elements have new nodes after a reload of their
// frames.
export function sameSelection(a: readonly Selected[], b: readonly Selected[]): boolean {
  return a.length === b.length && a.every((entry, index) => sameElement(entry, b[index]))
}

// The React key of the selected element: the same for the same element
// (`sameElement`), thus a part keyed with it starts again for a new element.
export function selectionKey(selected: Pick<Selected, 'screenId' | 'loc' | 'index'>): string {
  return `${selected.screenId}|${selected.loc}|${selected.index}`
}

export type SelectionStore = {
  // The one selected element: null with no selection and with more than one
  // element. The bar, the bubble, the move and the zoom are about one
  // element, and read this.
  get: () => Selected | null
  // Each selected element, in the sequence of the clicks. The same list until
  // the selection changes.
  list: () => readonly Selected[]
  // Selects one element. The same element with the same node, as the only
  // one, keeps the current value.
  select: (next: Selected) => void
  // Adds the element to the selection, or takes it out when it is there. The
  // elements of a selection can be of more than one screen.
  toggle: (next: Selected) => void
  // The elements of a rectangle or of "Select all the same": the new
  // selection, or with `add` the selection and after it each element of
  // `next` that it does not have. No element is in the selection twice. A
  // list that changes nothing keeps the current value.
  set: (next: readonly Selected[], add: boolean) => void
  // The elements of the selection that changed, each `old` with its `next`:
  // `old` is now `next` (its node or its place changed), or with null is
  // gone. The other elements stay. Each `old` is found in the selection as it
  // was before the change, thus an element that takes the place where a
  // second element of the list was (the agent added a line above two
  // siblings) is not the same as that second one, and the two stay. When two
  // elements are the same after the change, the first stays. A list that
  // changes nothing keeps the current value.
  replaceAll: (changes: readonly (readonly [Selected, Selected | null])[]) => void
  // Takes out each element of these screens: a screen action moved or deleted
  // them, and the new list of the screens is not there yet.
  dropScreens: (ids: ReadonlySet<string>) => void
  clear: () => void
  subscribe: (listener: () => void) => () => void
}

const none: readonly Selected[] = []

// The elements with no element twice; the first of two stays.
function unique(list: readonly Selected[]): Selected[] {
  const result: Selected[] = []
  for (const entry of list) {
    if (!result.some((other) => sameElement(other, entry))) result.push(entry)
  }
  return result
}

// The same elements in the same sequence, with the same nodes.
function sameNodes(a: readonly Selected[], b: readonly Selected[]): boolean {
  return sameSelection(a, b) && a.every((entry, index) => entry.node === b[index].node)
}

export function createSelectionStore(): SelectionStore {
  let current: readonly Selected[] = none
  const listeners = new Set<() => void>()
  const write = (next: readonly Selected[]) => {
    current = next.length === 0 ? none : next
    for (const listener of listeners) listener()
  }
  return {
    get: () => (current.length === 1 ? current[0] : null),
    list: () => current,
    select: (next) => {
      if (current.length === 1 && sameElement(current[0], next) && current[0].node === next.node) return
      write([next])
    },
    toggle: (next) => {
      if (current.some((entry) => sameElement(entry, next))) write(current.filter((entry) => !sameElement(entry, next)))
      else write([...current, next])
    },
    set: (next, add) => {
      const result = unique(add ? [...current, ...next] : next)
      if (sameNodes(current, result)) return
      write(result)
    },
    replaceAll: (changes) => {
      const result = unique(
        current.flatMap((entry) => {
          const change = changes.find(([old]) => sameElement(old, entry))
          if (change === undefined) return [entry]
          return change[1] === null ? [] : [change[1]]
        }),
      )
      if (sameNodes(current, result)) return
      write(result)
    },
    dropScreens: (ids) => {
      if (current.some((entry) => ids.has(screenIdOf(entry.screenId)))) write(current.filter((entry) => !ids.has(screenIdOf(entry.screenId))))
    },
    clear: () => {
      if (current.length > 0) write(none)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The selection of the editor.
export const selection = createSelectionStore()

// The one selected element (`get`).
export function useSelection(): Selected | null {
  return useSyncExternalStore(selection.subscribe, selection.get, selection.get)
}

// Each selected element (`list`).
export function useSelectionList(): readonly Selected[] {
  return useSyncExternalStore(selection.subscribe, selection.list, selection.list)
}
