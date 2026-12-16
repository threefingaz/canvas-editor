import { useSyncExternalStore } from 'react'
import type { Edit } from '../../requests/format.ts'
import {
  canRedo,
  canUndo,
  dropRepeats,
  mapHistory,
  record,
  redo,
  startHistory,
  undo,
  type History,
} from './history.ts'
import { addEdit, discard, isPlaced, replaceComment, type Item } from './model.ts'
import { own } from '../../own.ts'
import { framePartsOf, screenIdOf } from '../canvas/frame-id.ts'
import { shownStateOf } from '../canvas/frame-stores.ts'
import type { State } from '../../runtime/state.ts'

// The edits of all screens, by screen id. A screen with no edits has no key.
//
// The canvas can show more than one frame of a screen: the edits are of the
// screen, thus each function takes the id of a frame too (`frame-id.ts`) and
// finds its screen. An edit that a frame gives gets the combination of that
// frame (`controls`).
export type Screens = Readonly<Record<string, Item[]>>

export type EditsStore = {
  screens: () => Screens
  // The items of one screen. The same list until the screen changes.
  get: (screenId: string) => Item[]
  canUndo: () => boolean
  canRedo: () => boolean
  // `replaces`: the ids of the edits that the new edit replaces (a sequence
  // edit replaces the sequence edit of a sibling); they go out in the same
  // history record. True when the list of the screen changed: false when the
  // edit gave the same list (an edit that merged into the same item).
  apply: (screenId: string, edit: Edit, replaces?: readonly string[]) => boolean
  // More than one edit in one history record, each as `apply` takes it, in
  // their sequence: one change of the user for more than one element (a
  // selection of several elements), thus one undo takes them all back. True
  // when a list changed.
  applyAll: (changes: readonly EditChange[]) => boolean
  discard: (screenId: string, id: string) => void
  // A new text for a comment (`replaceComment`); an empty text discards it.
  changeComment: (screenId: string, id: string, text: string) => void
  // Undo and redo work on the edits of all screens.
  undo: () => void
  redo: () => void
  // The edits of a request file that changed from outside. They replace the
  // edits of the screen in each version: the earlier versions of the screen
  // do not agree with the file. Undo and redo keep working for the other
  // screens; a step that changed only this screen goes away.
  replace: (screenId: string, edits: Edit[]) => void
  // `mark` and `retarget` make no history record. They change each version,
  // because they tell a fact about the current screen file.
  // `waits` false is the default: the item is decided (`edit-check.ts`).
  mark: (screenId: string, id: string, stale: boolean, waits?: boolean) => void
  retarget: (screenId: string, id: string, line: number, column: number) => void
  subscribe: (listener: () => void) => () => void
}

// One edit of `applyAll`.
export type EditChange = { screenId: string; edit: Edit; replaces?: readonly string[] }

const none: Item[] = []

// The edit with the combination of the frame where the user made it; as it is
// for the default combination.
function inState(edit: Edit, state: State): Edit {
  return Object.keys(state).length === 0 ? edit : { ...edit, controls: state }
}

// A computed key in the literal defines an own property, also for the id
// `__proto__`, where an assignment would set the prototype of the record.
function withScreen(screens: Screens, screenId: string, list: Item[]): Screens {
  if (list.length > 0) return { ...screens, [screenId]: list }
  const next = { ...screens }
  delete next[screenId]
  return next
}

// The same lists of edits for the same screens.
function sameScreens(a: Screens, b: Screens): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((key) => own(a, key) === own(b, key))
}

// Changes the item with the id. It gives the same list when the item is not
// there or the change gives the same item.
function updateItem(list: Item[], id: string, change: (item: Item) => Item): Item[] {
  let changed = false
  const next = list.map((item) => {
    if (item.edit.id !== id) return item
    const updated = change(item)
    if (updated !== item) changed = true
    return updated
  })
  return changed ? next : list
}

// `stateOf` gives the combination of a frame.
export function createEditsStore(stateOf: (frameId: string) => State = (frameId) => framePartsOf(frameId).state): EditsStore {
  let history: History<Screens> = startHistory({})
  const listeners = new Set<() => void>()
  const get = (frameId: string) => own(history.present, screenIdOf(frameId)) ?? none

  const set = (next: History<Screens>) => {
    if (next === history) return
    history = next
    for (const listener of listeners) listener()
  }

  // A new version from a change of the list of one screen; true when the
  // list changed.
  const change = (frameId: string, next: (list: Item[]) => Item[]): boolean => {
    const screenId = screenIdOf(frameId)
    const list = get(screenId)
    const changed = next(list)
    if (changed === list) return false
    set(record(history, withScreen(history.present, screenId, changed)))
    return true
  }

  // A change of one item in each version, with no record.
  const changeEverywhere = (frameId: string, id: string, item: (item: Item) => Item) => {
    const screenId = screenIdOf(frameId)
    const present = history.present
    const next = mapHistory(history, (screens) => {
      const list = own(screens, screenId)
      if (list === undefined) return screens
      const changed = updateItem(list, id, item)
      return changed === list ? screens : withScreen(screens, screenId, changed)
    })
    // Only a change of the present version is a change for the subscribers.
    if (next.present === present) history = next
    else set(next)
  }

  const applyAll = (changes: readonly EditChange[]): boolean => {
    let next = history.present
    for (const { screenId: frameId, edit, replaces = [] } of changes) {
      const screenId = screenIdOf(frameId)
      const list = own(next, screenId) ?? none
      const changed = addEdit(replaces.reduce(discard, list), inState(edit, stateOf(frameId)))
      if (changed !== list) next = withScreen(next, screenId, changed)
    }
    if (next === history.present) return false
    set(record(history, next))
    return true
  }

  return {
    screens: () => history.present,
    get,
    canUndo: () => canUndo(history),
    canRedo: () => canRedo(history),
    apply: (screenId, edit, replaces) => applyAll([{ screenId, edit, replaces }]),
    applyAll,
    discard: (screenId, id) => {
      change(screenId, (list) => discard(list, id))
    },
    changeComment: (screenId, id, text) => {
      change(screenId, (list) => replaceComment(list, id, text))
    },
    undo: () => set(undo(history)),
    redo: () => set(redo(history)),
    replace: (frameId, edits) => {
      const screenId = screenIdOf(frameId)
      const list = edits.map((edit) => ({ edit }))
      set(dropRepeats(mapHistory(history, (screens) => withScreen(screens, screenId, list)), sameScreens))
    },
    mark: (screenId, id, stale, waits = false) =>
      changeEverywhere(screenId, id, (item) => {
        if ((item.stale === true) === stale && (item.waits === true) === waits) return item
        return { edit: item.edit, ...(stale && { stale }), ...(waits && { waits }) }
      }),
    retarget: (screenId, id, line, column) =>
      changeEverywhere(screenId, id, (item) => {
        const { edit } = item
        if (!isPlaced(edit) || (edit.target.line === line && edit.target.column === column)) return item
        return { ...item, edit: { ...edit, target: { ...edit.target, line, column } } }
      }),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The edits of the editor. An edit takes the combination that the page of its
// frame shows (`shownStateOf`): a control that the screen does not have there
// is left out.
export const edits = createEditsStore(shownStateOf)

export function useEditScreens(): Screens {
  return useSyncExternalStore(edits.subscribe, edits.screens, edits.screens)
}

// The edits of the screen with the id; null (no screen) gives the empty list,
// which never changes.
export function useScreenEdits(screenId: string | null): Item[] {
  const get = () => (screenId === null ? none : edits.get(screenId))
  return useSyncExternalStore(edits.subscribe, get, get)
}

export function useCanUndo(): boolean {
  return useSyncExternalStore(edits.subscribe, edits.canUndo, edits.canUndo)
}

export function useCanRedo(): boolean {
  return useSyncExternalStore(edits.subscribe, edits.canRedo, edits.canRedo)
}
