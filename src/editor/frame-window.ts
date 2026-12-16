// The window of a frame document. Editor code that reads a frame takes
// `getComputedStyle`, `ResizeObserver`, `MutationObserver` and `matchMedia`
// from this window, not from the editor window: a node of a frame belongs to
// the frame window.

import type { Rect } from './canvas/viewport.ts'

export type FrameWindow = Window & typeof globalThis

// The window of `document`; null for no document or a document with no window
// (a frame that is gone).
export function frameWindowOf(document: Pick<Document, 'defaultView'> | null | undefined): FrameWindow | null {
  return (document?.defaultView as FrameWindow | null | undefined) ?? null
}

// True when the node is in a frame document that still has its window. A
// node of a frame that reloaded stays connected to its old document, but that
// document has no window, thus no style of the node can be read.
export function inLiveFrame(node: { isConnected: boolean; ownerDocument: Pick<Document, 'defaultView'> | null }): boolean {
  return node.isConnected && frameWindowOf(node.ownerDocument) !== null
}

// The rectangle of a node in the coordinates of its frame document, as a
// plain record that a layer of the canvas keeps: a pan or a zoom only
// projects it (`projectedRect`), and reads no frame. Null for a node that is
// not in `frameDocument` (when it is given), or not in a live frame (a node
// of an older document of a frame that loaded again).
export function frameRectOf(
  node: { isConnected: boolean; ownerDocument: Pick<Document, 'defaultView'> | null; getBoundingClientRect: () => Rect } | null,
  frameDocument?: Document,
): Rect | null {
  if (!node || (frameDocument !== undefined && node.ownerDocument !== frameDocument)) return null
  if (!inLiveFrame(node)) return null
  const rect = node.getBoundingClientRect()
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}
