import type { Issue } from '../../requests/format.ts'
import type { Marker } from './markers.ts'

// The markers of each screen (`markers.ts`) with their rectangles in the
// coordinates of the frame document, measured by the one measure of the
// screen (`useMeasureRects`) and placed in the coordinates of the canvas by
// the layer of the markers at each new view. Before 2026-12-10 the layer read
// the rectangles of each frame at each render, thus each step of a pan or a
// zoom walked each frame document.

// One measure of the markers of a screen: the document and the Issues list
// that it read, and the markers.
export type MarkerRects = {
  document: Document
  issues: readonly Issue[]
  markers: readonly Marker[]
}

// Two measures that draw the same markers: the same document, the same
// list, and the same badge and rectangle for each marker, in the same order.
export function sameMarkerRects(a: MarkerRects | undefined, b: MarkerRects): boolean {
  if (!a || a.document !== b.document || a.issues !== b.issues || a.markers.length !== b.markers.length) return false
  return a.markers.every((old, index) => {
    const next = b.markers[index]
    return (
      old.key === next.key &&
      old.tag === next.tag &&
      old.kind === next.kind &&
      old.rect.x === next.rect.x &&
      old.rect.y === next.rect.y &&
      old.rect.width === next.rect.width &&
      old.rect.height === next.rect.height
    )
  })
}

export type MarkerRectsStore = {
  get: (screenId: string) => MarkerRects | undefined
  // A measure that is equal to the kept one changes nothing.
  set: (screenId: string, entry: MarkerRects) => void
  delete: (screenId: string) => void
  subscribe: (listener: () => void) => () => void
}

export function createMarkerRectsStore(): MarkerRectsStore {
  const entries = new Map<string, MarkerRects>()
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of listeners) listener()
  }
  return {
    get: (screenId) => entries.get(screenId),
    set: (screenId, entry) => {
      if (sameMarkerRects(entries.get(screenId), entry)) return
      entries.set(screenId, entry)
      notify()
    },
    delete: (screenId) => {
      if (entries.delete(screenId)) notify()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

// The markers of the editor.
export const screenMarkers = createMarkerRectsStore()
