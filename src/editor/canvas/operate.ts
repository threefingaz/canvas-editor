import { useSyncExternalStore } from 'react'
import { createValueStore } from '../value-store.ts'

// The Preview switch of the toolbar. Off (the default), a click in a frame
// selects an element. On, the pointer goes through the overlay of each frame:
// the app works there (a link, a field, a hover), and the editor hides the
// selection, the outline and the markers. The wheel over a frame is then of the
// frame; next to the frames it moves the canvas.
//
// In code the switch is `operate`: `src/editor/preview/` is the preview of the
// edits in a frame, a different thing.

export type OperateStore = {
  get: () => boolean
  toggle: () => void
  subscribe: (listener: () => void) => () => void
}

export function createOperateStore(): OperateStore {
  const { get, set, subscribe } = createValueStore(false)
  return { get, toggle: () => set(!get()), subscribe }
}

// The Preview switch of the editor.
export const operate = createOperateStore()

export function useOperate(): boolean {
  return useSyncExternalStore(operate.subscribe, operate.get, operate.get)
}
