// The stores that the parts of the canvas share about its frames: the frames
// that it shows, what the page of each one shows now, and the controls of each
// screen.

import { useSyncExternalStore } from 'react'
import { sameState } from '../../related/pins.ts'
import type { Control } from '../../runtime/controls.ts'
import type { State } from '../../runtime/state.ts'
import { createValueStore } from '../value-store.ts'
import { controlsAt, frameState, knownControls, type FrameEntry, type FramePage, type FramePages, type KnownControls, type ScreenControls } from './frame-controls.ts'
import { frameIdOf, screenIdOf } from './frame-id.ts'

// The frames that the canvas shows, in the sequence of the list. The pins of
// the comments read it: a comment is in the frame of its combination
// (`homeFrame`). The editor writes it (`App.tsx`).
export const shownFrames = createValueStore<readonly FrameEntry[]>([])

export function useShownFrames(): readonly FrameEntry[] {
  return useSyncExternalStore(shownFrames.subscribe, shownFrames.get, shownFrames.get)
}

// The controls of each screen, by the id of the screen: each frame, also the
// one of the view of one frame, reports the ones that its combination has
// (`watchControls`).
export type ControlsStore = {
  get: () => ScreenControls
  report: (screenId: string, state: State, controls: readonly Control[]) => void
  // The code of the screens changed (null: of each one), and their frames load
  // again. Each frame of `shown` reports again; what a frame said that is no
  // longer there goes, because nobody would correct it.
  outdate: (screenIds: readonly string[] | null, shown: readonly Pick<FrameEntry, 'screenId' | 'state'>[]) => void
  subscribe: (listener: () => void) => () => void
}

export function createControlsStore(): ControlsStore {
  const store = createValueStore<ScreenControls>(new Map())
  return {
    get: store.get,
    report: (screenId, state, controls) => {
      const known = store.get().get(screenId)
      const last = controlsAt(known, state)
      if (last && JSON.stringify(last) === JSON.stringify(controls)) return
      const others = known?.reports.filter((report) => !sameState(report.state, state)) ?? []
      store.set(new Map(store.get()).set(screenId, knownControls([...others, { state, controls }])))
    },
    outdate: (screenIds, shown) => {
      const keys = new Set(shown.map((frame) => frameIdOf(frame.screenId, frame.state)))
      const next = new Map(store.get())
      for (const id of screenIds ?? [...next.keys()]) {
        const reports = next.get(id)?.reports
        const kept = reports?.filter((report) => keys.has(frameIdOf(id, report.state)))
        if (!reports || !kept || kept.length === reports.length) continue
        if (kept.length === 0) next.delete(id)
        else next.set(id, knownControls(kept))
      }
      if ([...store.get()].some(([id, known]) => next.get(id) !== known)) store.set(next)
    },
    subscribe: store.subscribe,
  }
}

export const screenControls = createControlsStore()

export function useScreenControls(): ScreenControls {
  return useSyncExternalStore(screenControls.subscribe, screenControls.get, screenControls.get)
}

// The controls of one screen; undefined for no screen (null), and while no
// frame of it is read.
export function useKnownControls(screenId: string | null): KnownControls | undefined {
  const get = () => (screenId === null ? undefined : screenControls.get().get(screenId))
  return useSyncExternalStore(screenControls.subscribe, get, get)
}

// What the page of each frame shows now (`watchPage`), by the id of the screen
// and then of the frame. A frame whose page did not say it yet has no entry: a
// new document of a frame starts with none (`drop`).
export type FramePagesStore = {
  get: (screenId: string) => FramePages | undefined
  // The page of one frame; undefined while it is not known.
  pageOf: (frameId: string) => FramePage | undefined
  set: (frameId: string, page: FramePage) => void
  drop: (frameId: string) => void
  subscribe: (listener: () => void) => () => void
}

export function createFramePages(): FramePagesStore {
  const store = createValueStore<ReadonlyMap<string, FramePages>>(new Map())
  const change = (frameId: string, page: FramePage | null) => {
    const screenId = screenIdOf(frameId)
    const pages = new Map(store.get().get(screenId))
    if (page) pages.set(frameId, page)
    else pages.delete(frameId)
    store.set(new Map(store.get()).set(screenId, pages))
  }
  const pageOf = (frameId: string) => store.get().get(screenIdOf(frameId))?.get(frameId)
  return {
    get: (screenId) => store.get().get(screenId),
    pageOf,
    set: (frameId, page) => {
      if (JSON.stringify(pageOf(frameId)) !== JSON.stringify(page)) change(frameId, page)
    },
    drop: (frameId) => {
      if (pageOf(frameId)) change(frameId, null)
    },
    subscribe: store.subscribe,
  }
}

export const framePages = createFramePages()

// The pages of the frames of one screen.
export function useFramePages(screenId: string): FramePages | undefined {
  const get = () => framePages.get(screenId)
  return useSyncExternalStore(framePages.subscribe, get, get)
}

// The page of one frame; undefined while it is not known.
export function useFramePage(frameId: string): FramePage | undefined {
  const get = () => framePages.pageOf(frameId)
  return useSyncExternalStore(framePages.subscribe, get, get)
}

// The combination that a frame shows now, for an edit that the user makes in it.
export function shownStateOf(frameId: string): State {
  return frameState(frameId, framePages.pageOf(frameId), screenControls.get().get(screenIdOf(frameId)))
}
