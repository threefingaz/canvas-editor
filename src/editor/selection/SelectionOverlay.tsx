import { useCallback, useEffect, useMemo, useReducer, useSyncExternalStore } from 'react'
import type { FrameBox } from '../canvas/layout.ts'
import type { Rect, View } from '../canvas/viewport.ts'
import { bubble, moveGroupDrafts } from '../comments/bubble-store.ts'
import { followPlace } from '../edits/anchor.ts'
import { edits } from '../edits/store.ts'
import { frameRectOf, frameWindowOf } from '../frame-window.ts'
import { groupBy } from '../lists.ts'
import { hiddenIn } from '../preview/css.ts'
import { screenElementsOf } from '../preview/document-walk.ts'
import { onPreviewApplied, usePreviewRemeasure } from '../preview/use-preview.ts'
import { moveDrag } from './drag-store.ts'
import { applyFollow, followChange, goneChange, type FollowChange } from './follow.ts'
import { projectedRect } from './geometry.ts'
import { uncutNode } from './marquee.ts'
import { marquee } from './marquee-store.ts'
import { hover } from './hover-store.ts'
import { refindAll } from './pick.ts'
import { GroupBar, SelectionBar } from './SelectionBar.tsx'
import { isGroup, selection, selectionKey, useSelectionList, type Selected } from './store.ts'
import { useFrameChanges } from './use-frame-rect.ts'

// The layer above the frames that draws the outline of the element below the
// pointer, the frame of the selected element, and the bar of the selection
// (`SelectionBar.tsx`) with the name of the element and its actions. More
// than one selected element, also of more than one screen, each have a frame,
// and one bar of the group (`GroupBar`). One child for each screen with a
// selected element (`Follow`) keeps its elements with its frame. The layer
// does not get the pointer, only the bar does: the overlay of each frame gets
// it and the editor calls `hitAt` and `pickAt` (see `Frame.tsx` and
// `App.tsx`). It also draws the rectangle of a selection while the user drags
// one (`marquee-store.ts`; the canvas sends its events).
//
// The rectangles are measured in the coordinates of their frame document and
// kept (`frameRectOf`): again for a new list, a new document, a new layout
// (a frame height), a new size of a selected node or a load of a font (an
// observer here), and each application of the preview, which can move a node
// and not change its size. Each render projects them into canvas
// coordinates (`projectedRect`), thus a pan or a zoom reads no frame.
//
// A screen edit reloads its frame. The selection then finds each element at
// the place that the anchor pass gives it (`followPlace`: the same place when
// the change moved nothing, a new place when the agent changed lines above
// it), and an element that is gone or whose place is not certain leaves it
// (see `refind`). A comment bubble or options panel of the one selected
// element follows it to its new place with its draft and its focus; when the
// element is gone or its new place is not certain, it stays open with the
// draft and a warning, detached from the old place (the event `gone`): it
// never takes the element that is there now. An open bubble of a different
// place (the comments on the screen) stays open too: the change comes from
// the file, not from the user (`keepOpen` of the bubble store). An element
// leaves the selection when its screen is removed or its file cannot be
// read, and when the preview hides its node (a remove edit, also after a
// redo); the other elements of a group stay. Escape clears the selection
// (the one Escape listener of `App.tsx`). With the Preview switch on
// (`shown` false) the layer draws nothing.

type SelectionOverlayProps = {
  view: View
  frames: readonly FrameBox[]
  // The current document of each frame, by screen id.
  documents: ReadonlyMap<string, Document>
  shown: boolean
}

export function SelectionOverlay({ view, frames, documents, shown }: SelectionOverlayProps) {
  // Each selected element: one, or more than one, of each screen. The bar of
  // one element (`SelectionBar`) is there for one element only; more than one
  // have the bar of the group (`GroupBar`).
  const list = useSelectionList()
  const selected = list.length === 1 ? list[0] : null
  const groups = useMemo(() => [...groupBy(list, (entry) => entry.screenId)], [list])
  // No outline of the element below the pointer while the selected element
  // drags (`MoveDrag`): the line of the drop shows the place.
  const dragging = useSyncExternalStore(moveDrag.subscribe, moveDrag.dragging)
  // A rectangle of a selection shows: no hover outline either. The rectangle
  // itself is a child of its own (`MarqueeRect`), thus a move of the pointer
  // during it does not render the frames of the selection again.
  const drawing = useSyncExternalStore(marquee.subscribe, () => marquee.get().rect !== null)
  const [tick, remeasure] = useReducer((count: number) => count + 1, 0)

  const boxes = useMemo(() => new Map(frames.map((box) => [box.screen.id, box])), [frames])

  // A preview of a screen of the selection can move a node: measure again,
  // while the layer shows.
  usePreviewRemeasure(
    remeasure,
    shown,
    groups.map(([screenId]) => screenId),
  )

  // The rectangle of a node of a frame in the coordinates of its document;
  // null when the node is not in the current document of its frame, and
  // while the layer is hidden. A new function (a new layout, a new document,
  // a measure again, the layer that shows again) reads again.
  const measure = useCallback(
    (screenId: string, node: Element): Rect | null => {
      // The tick of `remeasure`: a new function measures again.
      void tick
      return shown && boxes.has(screenId) ? frameRectOf(node, documents.get(screenId)) : null
    },
    [boxes, documents, tick, shown],
  )
  // The kept rectangle of each selected element.
  const frameRects = useMemo(() => list.map((entry) => measure(entry.screenId, entry.node)), [list, measure])

  // A kept rectangle in canvas coordinates. In a frame with a crop it is the
  // part of the node that the crop shows (`inCrop`): the outline of an
  // element that is larger than the crop ends at the crop, and an element
  // that the crop does not show has no outline.
  const project = (screenId: string, rect: Rect | null): Rect | null => {
    const box = boxes.get(screenId)
    return box ? projectedRect(view, box, rect) : null
  }

  // True for a node that its frame shows whole (`uncutNode`), as a candidate
  // of the rectangle of a selection: a frame with no crop is not read.
  const shownWhole = (screenId: string, node: Element): boolean => {
    const box = boxes.get(screenId)
    return !box?.crop || uncutNode(view, box, node) !== null
  }

  // The effects of the selected elements of each screen run also with the
  // layer hidden.
  const follows = groups.map(([screenId, entries]) => {
    const screen = boxes.get(screenId)?.screen
    return (
      <Follow
        key={screenId}
        screenId={screenId}
        selected={entries}
        screenGone={screen === undefined || screen.error !== undefined}
        frameDocument={documents.get(screenId)}
        onResize={remeasure}
      />
    )
  })
  if (!shown) return <>{follows}</>

  const rects = list.map((entry, index) => project(entry.screenId, frameRects[index] ?? null))
  const selectedRect = selected && rects[0]

  return (
    <div className="pointer-events-none absolute inset-0 overflow-clip" data-selection-layer="">
      {follows}
      {!dragging && !drawing && <HoverOutline selected={list} measure={measure} project={project} />}
      {list.map(
        (entry, index) =>
          rects[index] && (
            <div
              key={selectionKey(entry)}
              className="absolute border-2 border-[color:var(--link)]"
              data-selection-frame=""
              style={placement(rects[index])}
            />
          ),
      )}
      {selected && (
        <SelectionBar
          key={selectionKey(selected)}
          selected={selected}
          rect={selectedRect}
          view={view}
          box={boxes.get(selected.screenId) ?? null}
          documents={documents}
          whole={shownWhole}
        />
      )}
      {isGroup(list.length) && <GroupBar selected={list} rects={rects} />}
      <MarqueeRect />
    </div>
  )
}

// The outline of the element below the pointer (`hover`), not of a selected
// one. A child of its own reads the store, thus a new element below the
// pointer renders only the outline again.
// The rectangle of the node is kept as the ones of the selection: a new
// node below the pointer or a new `measure` reads it, a pan only projects it.
function HoverOutline({
  selected,
  measure,
  project,
}: {
  selected: readonly Selected[]
  measure: (screenId: string, node: Element) => Rect | null
  project: (screenId: string, rect: Rect | null) => Rect | null
}) {
  const hovered = useSyncExternalStore(hover.subscribe, hover.get)
  const shown = hovered && !selected.some((entry) => entry.node === hovered.node) ? hovered : null
  const frameRect = useMemo(() => (shown ? measure(shown.screenId, shown.node) : null), [shown, measure])
  const rect = shown && project(shown.screenId, frameRect)
  if (!rect) return null
  return <div className="absolute border border-[color:var(--link)]" data-hover-outline="" style={placement(rect)} />
}

// The rectangle of a selection while one runs, in canvas coordinates. The
// border is 1 px on the screen at each zoom: the layer does not scale.
function MarqueeRect() {
  const drawn = useSyncExternalStore(marquee.subscribe, () => marquee.get().rect)
  if (!drawn) return null
  return (
    <div
      className="absolute border border-[color:var(--link)] bg-[color:color-mix(in_srgb,var(--link)_10%,transparent)]"
      data-marquee=""
      style={placement(drawn)}
    />
  )
}

type FollowProps = {
  // The screen of the elements.
  screenId: string
  // The selected elements of the screen, one at least: the same list while
  // the selection is the same.
  selected: readonly Selected[]
  // The screen of the elements is not in the layout, or its file cannot be
  // read.
  screenGone: boolean
  // The current document of the frame of the elements.
  frameDocument: Document | undefined
  // A node has a new size.
  onResize: () => void
}

const follow = (change: FollowChange) => applyFollow(change, bubble, selection, moveGroupDrafts)

// Keeps the selected elements of one screen with its frame; it renders
// nothing. The elements that are found again take the place of the old ones
// in the selection, and the ones that are gone leave it, in one change for
// all of them (`replaceAll`): two elements whose places changed are not
// taken for each other, and the elements of the other screens stay. The
// elements are looked for in one walk of the document (`refindAll`). The
// events of the bubble are for the one selected element only
// (`followChange`): each effect reads "the one element" (`selection.get()`)
// before it changes the store.
function Follow({ screenId, selected, screenGone, frameDocument, onResize }: FollowProps) {
  // The screen of the elements is removed, or its file cannot be read: its
  // frame has no document, thus the elements leave the selection. A panel of
  // the one selected element stays open, detached from it, as for an element
  // that is gone; a panel of a removed screen closes with its frame
  // (`CommentBubble`).
  useEffect(() => {
    if (screenGone) follow(goneChange(selected, selection.get() !== null))
  }, [screenGone, selected])

  // After a reload of the frame, find the elements again in the new document.
  // The observer also catches a new render inside the same document (a hot
  // update of the library) that takes a selected node out.
  useEffect(() => {
    // A document of a frame that loads again (no window): the new document
    // comes with the load.
    if (!frameDocument || !frameWindowOf(frameDocument)) return
    // The place of an element in the frame document: the same place in the
    // same document (a new render), else its place after a change of the
    // screen file, from the elements of the document before to those of the
    // new one.
    const placeOf = (entry: Selected) => {
      const before = entry.node.ownerDocument
      if (before === frameDocument) return entry.loc
      return followPlace(entry.loc, entry.index, screenElementsOf(before), screenElementsOf(frameDocument))
    }
    const apply = () => follow(followChange(selected, refindAll(selected, frameDocument, placeOf), selection.get() !== null))
    apply()
    const frameWindow = frameWindowOf(frameDocument)
    if (!frameWindow) return
    const observer = new frameWindow.MutationObserver(apply)
    observer.observe(frameDocument, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [selected, frameDocument])

  // The preview hides a selected node or one of its parents: a remove edit
  // of the screen. Checked at each new selection (a frame that loads again
  // finds the elements again) and after each application of the preview. The
  // hidden elements leave the selection in one change.
  useEffect(() => {
    const check = () => {
      const hidden = hiddenIn(edits.get(screenId))
      const gone = selected.filter((entry) => hidden(entry.node))
      if (gone.length > 0) selection.replaceAll(gone.map((entry) => [entry, null]))
    }
    check()
    return onPreviewApplied(screenId, check)
  }, [screenId, selected])

  // The app can move a node with no new size of it (the content above it
  // grows, a list fills, an animation): measure again after a change of the
  // frame document.
  useFrameChanges(frameDocument, onResize)

  // A new size of a selected node, with no new frame height.
  useEffect(() => {
    // The document of the first element: a node of an older document of the
    // frame has no size to watch.
    const watched = selected[0]?.node.ownerDocument
    const frameWindow = frameWindowOf(watched)
    if (!frameWindow) return
    const observer = new frameWindow.ResizeObserver(() => onResize())
    for (const entry of selected) {
      if (entry.node.ownerDocument === watched) observer.observe(entry.node)
    }
    return () => observer.disconnect()
  }, [selected, onResize])

  return null
}

function placement(rect: Rect) {
  return { left: rect.x, top: rect.y, width: rect.width, height: rect.height }
}
