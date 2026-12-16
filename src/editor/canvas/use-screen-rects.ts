import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import type { Issue } from '../../requests/format.ts'
import type { Item, PlacedEdit } from '../edits/model.ts'
import { useScreenEdits } from '../edits/store.ts'
import { frameWindowOf, inLiveFrame } from '../frame-window.ts'
import { screenLinkSelector } from '../issues/collect.ts'
import { hiddenIn } from '../preview/css.ts'
import { documentChanges, dropWalk, elementsStale, walkOf } from '../preview/document-walk.ts'
import { onPreviewApplied } from '../preview/use-preview.ts'
import { screenRendered } from '../selection/pick.ts'
import { linkRects, linkRectsOf } from './link-rects.ts'
import { screenMarkers } from './marker-rects.ts'
import { markerLabels, markerRects } from './markers.ts'
import { requestMeasure } from './measure-queue.ts'
import { partRectOf, partRects, wholeShown } from './part.ts'
import { currentRects, measured, rectsOf, rectsResult, screenRects, targetNodes } from './screen-rects.ts'
import type { Rect } from './viewport.ts'

// The hooks of the shared rectangles of a screen (`screen-rects.ts`).

// Measures the targets of the edits of one screen in its frame document and
// writes them to the store; one part of each frame calls it (`Frame.tsx`).
// With a screen that has no comment on an element, no edit with a preview
// and no item with a reply of the agent (`measured`), or while it is off
// (`enabled` false: the Preview switch is on), no target is measured and the
// store has no entry.
//
// The rectangles are measured again after each change of the list, after
// each application of the preview, after a new size of a target or of the
// frame (a screen of `100vh` moves its nodes with no new size of a target),
// after a change of the nodes, the attributes or the text of the frame
// document (the screen renders after the load of the frame, a hot update
// renders it again, a sibling gets wider), and after a font or an image
// loads. At most once for each animation frame, through the queue of the
// measures (`measure-queue.ts`): the frames that render together are measured
// in a few animation frames, not in one long task. A new view does not measure
// again: each mark places the rectangles in its own coordinates, thus a pan
// or a zoom with many frames walks no frame document. The document is walked
// only after a change of the list or of the nodes.
//
// The first measure of a list (when the frame mounts, and after each change
// of the edits of the screen) runs before the paint, in the layout effect,
// not through the queue: a new list never paints the marks of the old one,
// and the marks do not go away for an animation frame. Only the measures
// after a change of the frame wait in the queue.
//
// The same measure reads the links of the screen for the arrows of the
// canvas (`link-rects.ts`): the rectangle of the first visible link element
// to each screen of `links`, the ids that the screen file links to. A screen
// with links is observed also with no edit and with the Preview switch on,
// because the arrows show then too; the targets of the edits are measured
// only while `enabled`. A screen with no link, no target and no part is not
// observed.
//
// The same measure reads the part of an option (`part.ts`): the union of the
// rectangles of the nodes of `part`, the location of the block, for the crop
// of the frame. It is read with the Preview switch on too, because the crop
// stays then. Before the first render of the screen, and when the block is
// not found in a rendered screen, the store has no entry, and the frame shows
// whole.
//
// The same measure reads the markers of the screen (`markers.ts`): each copy
// of each place of `issues` that has a marker, with the Issues list of the
// screen while the markers show, else null (`marker-rects.ts`). One walk of
// the document gives the nodes of the targets, of the part and of the
// markers.
export function useMeasureRects(
  screenId: string,
  document: Document | null,
  enabled: boolean,
  links: readonly string[],
  part: string | null,
  issues: readonly Issue[] | null,
) {
  const items = useScreenEdits(screenId)
  const targets = enabled && items.some(measured)
  const linked = links.length > 0
  const parted = part !== null
  const labels = useMemo(() => (issues ? markerLabels(issues) : null), [issues])
  const marking = issues !== null && labels !== null && labels.size > 0
  const watched = document !== null && (targets || linked || parted || marking)

  useLayoutEffect(() => {
    const frameWindow = frameWindowOf(document)
    if (!watched || !document || !frameWindow) {
      screenRects.delete(screenId)
      linkRects.delete(screenId)
      screenMarkers.delete(screenId)
      if (!parted) partRects.delete(screenId)
      return
    }
    if (!targets) screenRects.delete(screenId)
    if (!linked) linkRects.delete(screenId)
    if (!parted) partRects.delete(screenId)
    if (!marking) screenMarkers.delete(screenId)
    const hidden = hiddenIn(items)
    const linkNodes = () => (linked ? Array.from(document.querySelectorAll(screenLinkSelector)) : [])
    // The nodes of each place, in one walk of the document for the targets,
    // the part and the markers, the walk that the preview made when it is
    // there (`walkOf`); none while the screen is not rendered.
    const placesOf = () => (screenRendered(document) ? walkOf(document).places() : null)
    // The nodes of the part: each copy of its place.
    const partNodes = (places: ReadonlyMap<string, Element[]> | null) => (parted ? (places?.get(part) ?? []) : [])
    // The nodes of the markers: each copy of each place with a marker.
    const markerNodes = (places: ReadonlyMap<string, Element[]> | null) => {
      const result = new Map<string, Element[]>()
      if (!marking || !places) return result
      for (const loc of labels.keys()) {
        const found = places.get(loc)
        if (found) result.set(loc, found)
      }
      return result
    }
    let nodes: ReturnType<typeof targetNodes> = null
    let anchors: Element[] = []
    let block: Element[] = []
    let marked = new Map<string, Element[]>()
    const walk = () => {
      const places = targets || parted || marking ? placesOf() : null
      nodes = targets ? targetNodes(document, items, measured, places ?? undefined) : null
      anchors = linkNodes()
      block = partNodes(places)
      marked = markerNodes(places)
    }
    walk()
    const measure = () => {
      if (targets) screenRects.set(screenId, { document, items, rects: nodes && rectsOf(nodes, hidden) })
      if (marking) {
        const markers = markerRects(
          issues,
          (loc) => marked.get(loc) ?? [],
          (node) => (inLiveFrame(node) ? node.getBoundingClientRect() : null),
          hidden,
        )
        screenMarkers.set(screenId, { document, issues, markers })
      }
      if (linked) linkRects.set(screenId, linkRectsOf(anchors, links, hidden))
      if (parted) {
        // A frame that loads again keeps the rectangle of its last measure
        // until the screen is rendered, thus its crop does not open and
        // close at each change of the file.
        const rect = partRectOf(block, hidden)
        if (rect) partRects.set(screenId, rect)
        else if (screenRendered(document)) partRects.delete(screenId)
      }
    }

    const resize = new frameWindow.ResizeObserver(() => schedule(false))
    // The nodes of the targets change when the screen renders: observe them
    // again after each change of the nodes.
    const observe = () => {
      resize.disconnect()
      resize.observe(document.documentElement)
      for (const node of nodes?.values() ?? []) resize.observe(node)
      for (const node of anchors) resize.observe(node)
      for (const node of block) resize.observe(node)
      for (const copies of marked.values()) for (const node of copies) resize.observe(node)
    }

    let cancel: (() => void) | null = null
    let walkAgain = false
    const schedule = (again: boolean) => {
      walkAgain ||= again
      if (cancel !== null) return
      cancel = requestMeasure(() => {
        cancel = null
        // A frame that started to load again has a document with no window:
        // its nodes have no size until the new document comes (`onLoad`).
        if (!frameWindowOf(document)) return
        if (walkAgain) {
          walkAgain = false
          walk()
          observe()
        }
        measure()
      })
    }
    const mutations = new frameWindow.MutationObserver((records) => {
      // The preview drops the walk too, but its observer can be made again
      // after this one: each reader drops it for itself.
      const stale = elementsStale(records)
      if (stale) dropWalk(document)
      schedule(stale)
    })
    mutations.observe(document, documentChanges)
    // A preview can move or hide a node.
    const stopPreview = onPreviewApplied(screenId, () => schedule(false))
    // A font or an image that loads later moves the nodes after it.
    const loaded = () => schedule(false)
    document.addEventListener('load', loaded, true)
    document.fonts?.addEventListener('loadingdone', loaded)

    observe()
    measure()
    return () => {
      resize.disconnect()
      mutations.disconnect()
      stopPreview()
      document.removeEventListener('load', loaded, true)
      document.fonts?.removeEventListener('loadingdone', loaded)
      cancel?.()
    }
  }, [screenId, watched, targets, linked, parted, marking, document, items, links, part, issues, labels])

  // A frame that goes out of the canvas takes its entries with it, and the
  // choice of its whole screen: a later screen with the same id (a new option
  // after a `keep`) starts cropped.
  useLayoutEffect(
    () => () => {
      screenRects.delete(screenId)
      linkRects.delete(screenId)
      screenMarkers.delete(screenId)
      partRects.delete(screenId)
      wholeShown.delete(screenId)
    },
    [screenId],
  )
}

// The marks that a layer of the canvas derives from the edits of one screen
// and the shared rectangles of its targets (`rectsResult`): the pins of the
// comments (`useScreenPins`) and the marks of the open edits (`EditMarks`).
// `derive` gets the list and `rectOf`, and is called at each render of the
// caller; `place` gives the rectangle of a node of the document in the
// coordinates of the caller. The element of an edit is the first copy of its
// place. `watches` is a function of the module of the caller, thus it is the
// same at each render: with a screen that has no item that it takes, the
// result is `empty`.
//
// `source` is the current document of the frame, or 'error' for a screen
// file that cannot be read: its frame has no document, and `rectOf` gives
// null for each edit. A list whose watched items have no element to measure
// (only comments on the whole screen) gets the same: the measure writes no
// entry for it. The result is null while the marks are not known: no
// document yet, a measure of an older list or document, or a screen that is
// not rendered yet.
export type ScreenRectsOptions<T> = {
  source: Document | 'error' | null
  enabled: boolean
  watches: (item: Item) => boolean
  place: (nodeRect: Rect) => Rect
  derive: (items: readonly Item[], rectOf: (edit: PlacedEdit) => Rect | null) => T
  empty: T
}

export function useScreenRects<T>(
  screenId: string,
  { source, enabled, watches, place, derive, empty }: ScreenRectsOptions<T>,
): T | null {
  const items = useScreenEdits(screenId)
  const get = () => screenRects.get(screenId)
  const entry = useSyncExternalStore(screenRects.subscribe, get, get)
  const document = source === 'error' ? null : source
  return rectsResult(
    { enabled, items, watches, error: source === 'error', measured: currentRects(entry, document, items) },
    place,
    derive,
    empty,
  )
}
