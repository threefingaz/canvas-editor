import { useSyncExternalStore } from 'react'
import type { Issue } from '../../requests/format.ts'
import { own } from '../../own.ts'
import { framePartsOf, screenIdOf } from '../canvas/frame-id.ts'
import { groupBy } from '../lists.ts'

// The Issues list of each frame, by the id of the frame, as `useIssues` reads
// it from the frame documents. `screenIssues` gives them by screen. A frame has
// no key before its first reading. A new list with the same content as the
// current one changes nothing: the subscribers (the count on the frame, the
// Issues list, the save of the issues file) are called only for a real change.

export type IssueScreens = Readonly<Record<string, Issue[]>>

export type IssuesStore = {
  screens: () => IssueScreens
  // The issues of one frame; undefined before the first reading. The same
  // list until its content changes.
  get: (frameId: string) => Issue[] | undefined
  set: (frameId: string, issues: Issue[]) => void
  // Takes the issues of a frame out: it is gone, or a screen action gave its
  // screen a new id or deleted it.
  drop: (frameId: string) => void
  subscribe: (listener: () => void) => () => void
}

// The same issues in the same sequence. One function builds the issues of a
// frame (`issueSteps` in `collect.ts`), thus equal issues have their keys in the
// same sequence.
export function sameIssues(a: readonly Issue[], b: readonly Issue[]): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

export function createIssuesStore(): IssuesStore {
  let screens: IssueScreens = {}
  const listeners = new Set<() => void>()
  return {
    screens: () => screens,
    get: (frameId) => own(screens, frameId),
    set: (frameId, issues) => {
      const current = own(screens, frameId)
      if (current !== undefined && sameIssues(current, issues)) return
      screens = { ...screens, [frameId]: issues }
      for (const listener of listeners) listener()
    },
    drop: (frameId) => {
      if (!Object.hasOwn(screens, frameId)) return
      const next = { ...screens }
      delete next[frameId]
      screens = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The issues of the frames of one screen as one list: those of the main frame,
// then those of each other frame that no frame before it has, with the
// combination of that frame (`controls`).
export function mergedIssues(frames: readonly { id: string; issues: readonly Issue[] }[]): Issue[] {
  const seen = new Set<string>()
  const result: Issue[] = []
  for (const { id, issues } of frames) {
    const { state } = framePartsOf(id)
    const controls = Object.keys(state).length > 0 ? { controls: state } : {}
    const keys: string[] = []
    for (const issue of issues) {
      const key = JSON.stringify(issue)
      // Two equal issues of one frame are two.
      if (seen.has(key)) continue
      keys.push(key)
      result.push({ ...issue, ...controls })
    }
    for (const key of keys) seen.add(key)
  }
  return result
}

export type ScreenIssuesStore = Pick<IssuesStore, 'screens' | 'subscribe' | 'drop'>

// The issues store by screen, for the issues files and the Project tab. The
// frame of the view of one frame does not count: it shows one combination, and the
// canvas reads each of them, thus the file keeps what the canvas wrote.
export function createScreenIssues(store: ScreenIssuesStore): ScreenIssuesStore {
  let from: IssueScreens | null = null
  let merged: IssueScreens = {}
  const parts = new Map<string, { lists: readonly (readonly Issue[])[]; result: Issue[] }>()
  const read = (): IssueScreens => {
    const frames = store.screens()
    if (frames === from) return merged
    from = frames
    const shown = Object.entries(frames).flatMap(([id, issues]) => (framePartsOf(id).one ? [] : [{ id, issues }]))
    const byScreen = groupBy(shown, ({ id }) => screenIdOf(id))
    const entries: [string, Issue[]][] = []
    let changed = byScreen.size !== Object.keys(merged).length
    for (const [screenId, all] of byScreen) {
      // The main frame first: the order of the readings is not fixed.
      const list = all.sort((a, b) => Number(b.id === screenId) - Number(a.id === screenId))
      const lists = list.map((frame) => frame.issues)
      const last = parts.get(screenId)
      let result = last?.result
      if (!last || last.lists.length !== lists.length || last.lists.some((entry, index) => entry !== lists[index])) {
        const next = mergedIssues(list)
        result = last && sameIssues(last.result, next) ? last.result : next
        parts.set(screenId, { lists, result })
      }
      if (own(merged, screenId) !== result) changed = true
      entries.push([screenId, result!])
    }
    for (const id of parts.keys()) if (!byScreen.has(id)) parts.delete(id)
    if (changed) merged = Object.fromEntries(entries)
    return merged
  }
  return {
    screens: read,
    drop: (screenId) => {
      for (const id of Object.keys(store.screens())) if (screenIdOf(id) === screenId) store.drop(id)
    },
    subscribe: store.subscribe,
  }
}

// Takes out the issues of each frame that is not in `frameIds`, the frames that
// the canvas shows.
export function keepFrames(store: Pick<IssuesStore, 'screens' | 'drop'>, frameIds: ReadonlySet<string>) {
  for (const id of Object.keys(store.screens())) if (!frameIds.has(id)) store.drop(id)
}

// The issues of the editor, by frame and by screen.
export const issues = createIssuesStore()
export const screenIssues = createScreenIssues(issues)

export function useIssueScreens(): IssueScreens {
  return useSyncExternalStore(screenIssues.subscribe, screenIssues.screens, screenIssues.screens)
}

// The issues of one frame.
export function useScreenIssues(frameId: string): Issue[] | undefined {
  const get = () => issues.get(frameId)
  return useSyncExternalStore(issues.subscribe, get, get)
}
