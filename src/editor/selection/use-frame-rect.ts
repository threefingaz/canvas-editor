import { useEffect, useMemo, useReducer } from 'react'
import type { Rect } from '../canvas/viewport.ts'
import { requestMeasure } from '../canvas/measure-queue.ts'
import { frameRectOf, frameWindowOf } from '../frame-window.ts'
import { onPreviewApplied } from '../preview/use-preview.ts'

// Calls `onChange` through the queue of the measures (`requestMeasure`) after
// a change of the nodes, the attributes or the texts of `document`, or a load
// of a font: the app can move a node and not change its size (the content
// above it grows, a list fills, an animation). One call for the changes of
// one animation frame. `onChange` must keep its identity.
export function useFrameChanges(document: Document | null | undefined, onChange: () => void) {
  useEffect(() => {
    const frameWindow = frameWindowOf(document)
    if (!document || !frameWindow) return
    let cancel: (() => void) | null = null
    const schedule = () => {
      cancel ??= requestMeasure(() => {
        cancel = null
        onChange()
      })
    }
    const observer = new frameWindow.MutationObserver(schedule)
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
    document.fonts?.addEventListener('loadingdone', schedule)
    return () => {
      observer.disconnect()
      document.fonts?.removeEventListener('loadingdone', schedule)
      cancel?.()
    }
  }, [document, onChange])
}

// The rectangle of `node` in its frame document (`frameRectOf`), kept for a
// pan: read again for a new node, a new `version` (a new layout), after a
// preview of the frame `frameId` and after a change of the frame document
// (`useFrameChanges`). Null while `enabled` is false.
export function useFrameRect(frameId: string, node: Element | null, version: unknown, enabled = true): Rect | null {
  const [tick, remeasure] = useReducer((count: number) => count + 1, 0)
  useEffect(() => onPreviewApplied(frameId, remeasure), [frameId])
  useFrameChanges(enabled ? node?.ownerDocument : null, remeasure)
  return useMemo(() => {
    // A new version or tick reads again.
    void version
    void tick
    return enabled ? frameRectOf(node) : null
  }, [enabled, node, version, tick])
}
