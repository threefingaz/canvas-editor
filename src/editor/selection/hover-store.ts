import type { Hovered } from './pick.ts'

// The element below the pointer, for its outline (`SelectionOverlay`). A
// store of its own, not a state of `App.tsx`: the pointer moves over many
// elements, and a state there rendered each frame and the panel again at
// each new element (before 2026-12-10). Only the outline reads it.

export type HoverStore = {
  get: () => Hovered | null
  set: (next: Hovered | null) => void
  subscribe: (listener: () => void) => () => void
}

export function createHoverStore(): HoverStore {
  let current: Hovered | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => current,
    // The same element (screen, node and name) keeps the value: no render.
    set: (next) => {
      if (next === current) return
      if (next && current && next.screenId === current.screenId && next.node === current.node && next.name === current.name) return
      current = next
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The element below the pointer in the editor.
export const hover = createHoverStore()
