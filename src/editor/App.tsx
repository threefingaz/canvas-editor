import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flowErrors, library, project, screens } from 'virtual:canvas-screens'
import { declaredState } from '../runtime/controls.ts'
import type { State } from '../runtime/state.ts'
import type { AppliedAction } from '../requests/api.ts'
import { optionTotals } from '../related/groups.ts'
import { linkPairs } from '../related/links.ts'
import { Canvas } from './canvas/Canvas.tsx'
import { EditMarks } from './canvas/EditMarks.tsx'
import { readLinksShown, writeLinksShown } from './canvas/flow.ts'
import { FlowLayer } from './canvas/FlowLayer.tsx'
import { Frame, type KeepBase } from './canvas/Frame.tsx'
import { controlsAt, framesOfScreens, oneFrame, type FrameEntry } from './canvas/frame-controls.ts'
import { frameIdOf, framePartsOf, screenIdOf } from './canvas/frame-id.ts'
import { elsewhereOf, leftHome } from './canvas/frame-place.ts'
import { shownFrames, shownStateOf, useScreenControls } from './canvas/frame-stores.ts'
import { defaultFrameHeight, keepKeys, layoutFrames, shownRect, type FrameBox } from './canvas/layout.ts'
import { readMarkersShown, writeMarkersShown } from './canvas/markers.ts'
import { Markers } from './canvas/Markers.tsx'
import { NoLibrary, NoTokens } from './canvas/NoLibrary.tsx'
import { operate, useOperate } from './canvas/operate.ts'
import { croppedParts, inCrop, partRects, wholeShown } from './canvas/part.ts'
import { titleRowHeight } from './canvas/title.ts'
import { Toolbar } from './canvas/Toolbar.tsx'
import { useAppPlace } from './canvas/use-app-place.ts'
import { appPlace } from './canvas/watch-controls.ts'
import {
  changedAddress,
  firstOne,
  inList,
  listedFrame,
  noVisits,
  oneAfterPreview,
  oneFrom,
  oneSize,
  oneView,
  placeOf,
  prototypeAddress,
  renamedOne,
  withEditStates,
  withVisit,
  type OneView,
  type Visits,
} from './canvas/view-mode.ts'
import {
  centerOn,
  overlayStrips,
  resized,
  revealView,
  titleRowRect,
  toolbarStrip,
  zoomAnchor,
  zoomAt,
  zoomStep,
  type Point,
  type Rect,
  type Size,
  type Strips,
  type View,
} from './canvas/viewport.ts'
import { bubbleScreen } from './comments/bubble.ts'
import { bubble } from './comments/bubble-store.ts'
import { CommentBubble } from './comments/CommentBubble.tsx'
import { Pins } from './comments/Pins.tsx'
import { useEditStates } from './edits/edit-states.ts'
import { edits } from './edits/store.ts'
import { escapeAction, historyKey, typingInActive, viewKey } from './focus.ts'
import { frameWindowOf, inLiveFrame, type FrameWindow } from './frame-window.ts'
import { minEditorWidth, narrowQuery, useStableCallback, useWindowKeys } from './hooks.ts'
import { Inspector } from './inspector/Inspector.tsx'
import { clearsSelection, tabAfter, type Tab, type TabEvent } from './inspector/tabs.ts'
import { issues, keepFrames } from './issues/store.ts'
import { useMediaQuery } from './media-query.ts'
import { hiddenIn } from './preview/css.ts'
import { RequestSync } from './requests/RequestSync.tsx'
import { ScreenDialogs } from './screens/ScreenMenu.tsx'
import { frameAfter, idAfter, keysAfter, viewAfter } from './screens/screen-actions.ts'
import { moveDrag } from './selection/drag-store.ts'
import { canvasCropOf, canvasRectOf } from './selection/geometry.ts'
import { hover } from './selection/hover-store.ts'
import { candidatesOf, crossed, insideOf, marqueePicks, uncutNode } from './selection/marquee.ts'
import { marquee } from './selection/marquee-store.ts'
import { clickSelection, hitAt, pickAt, sitesIn } from './selection/pick.ts'
import { SelectionOverlay } from './selection/SelectionOverlay.tsx'
import { selection, type Selected } from './selection/store.ts'
import { useEditorTheme } from './theme.ts'
import { useTokenFile } from './tokens/editor-tokens.ts'
import { Alert, AlertDescription, AlertTitle, PanelSurface } from './ui'

// The editor: the canvas with the frames of the screens, the markers of the
// elements that are not from the library, the pins of the comments, the
// arrows of the links between the screens and the names of the flows
// (`FlowLayer.tsx`), the selection with its bar, the bubble of the comments,
// and the toolbar, and the inspector in a column at the right. With the Preview
// switch on (`operate.ts`), the app works in its frames in place of a
// selection, and the inspector is closed: the canvas has the full width, and a
// new size keeps the middle of the view.
//
// A frame is a screen at a combination of its controls and a width
// (`frame-controls.ts`): the frames of a screen say which controls it has,
// and the canvas shows one frame for each other value. The selection, the
// documents and the rectangles are by the id of the frame, the edits by the
// screen. The editor has two views (`view-mode.ts`): the canvas, and one frame
// with the window for itself, where the button Comment of the prototype leads,
// with the switchers of its controls in the toolbar and no inspector. The
// address of the editor keeps the place. The list of screens comes from the
// virtual module; a new screen file updates it with no reload of the editor.
// With no library, the canvas shows a message with the sentence for the agent;
// with a library whose tokens are not set up (the level `connected`), a message
// with the sentence of that step. The editor imports nothing of the app.
// The title of an option frame has the button "Keep this option": it adds a
// `keep` item to the edits of the base, and the kept frame has a mark while
// the item is open. An option of one element shows cropped to its block
// (`canvas/part.ts`): the measure of its frame gives the rectangle of the
// block, and the layout places the frame by its crop.

// An error of the token file, at the top of the canvas: it shows with the
// Preview switch on and off, while the inspector is closed too. A child of
// its own, thus a new token file does not render the editor again. It takes
// the pointer, as each notice at the top does: a click on it is not a click
// on the empty canvas.
function TokenFileError() {
  const { error } = useTokenFile()
  if (error === null) return null
  return (
    <PanelSurface className="pointer-events-auto max-w-md rounded-lg shadow-lg" data-token-file-error="">
      <Alert variant="destructive">
        <AlertTitle>The tokens are not loaded</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    </PanelSurface>
  )
}

// The place that the address of the editor names when it opens. A screen that
// the list does not have gives the canvas.
const firstPlace = placeOf(window.location.search, screens)

const noSize: Size = { width: 0, height: 0 }
const startView: View = { x: 0, y: 0, scale: 1 }

// The edits store on the window for a check from the console, in the dev
// server only.
if (import.meta.env.DEV) Object.assign(window, { __canvasEdits: edits })

// True while a dialog of the screen actions is open: it is modal, thus the
// keys of the history and of the view do nothing behind it.
function screenDialogOpen(): boolean {
  return document.querySelector('[data-screen-dialog]') !== null
}

// Ctrl or Cmd with Z undoes the last edit, and Shift with them redoes it, on
// the edits of all screens. The keys do nothing when a field that takes text
// has the focus (the field undoes its own typing) or a dialog is open.
function useHistoryKeys() {
  useWindowKeys((event) => {
    const action = historyKey(event)
    if (action === null || event.defaultPrevented) return
    if (typingInActive() || screenDialogOpen()) return
    event.preventDefault()
    if (action === 'undo') edits.undo()
    else edits.redo()
  })
}

// A value that goes back to null a time after it is set: the mark of the
// frame that the view moved to. A new value starts the time again.
//
// The time is an effect of the value: a refresh of this module in the dev
// server runs each effect again, and the value then still goes back to null.
// Each flash is a new object, thus the same value flashed again starts a new
// time.
function useFlash<T>(duration: number): [T | null, (value: T) => void] {
  const [flashed, setFlashed] = useState<{ value: T } | null>(null)
  useEffect(() => {
    if (flashed === null) return
    const timer = window.setTimeout(() => setFlashed(null), duration)
    return () => window.clearTimeout(timer)
  }, [flashed, duration])
  const flash = useCallback((value: T) => setFlashed({ value }), [])
  return [flashed?.value ?? null, flash]
}

// How long a frame that the view moved to keeps its mark, in ms.
const markDuration = 1500

// The free space around all frames after a fit of all of them, in px on the
// screen: the name of each flow is at the left of its row, and the arrows of
// the links are above it.
const fitAllPadding = 120

// The strips of the canvas that a fit leaves free, in px on the screen: the
// title row above a frame (it keeps its size at each zoom) and the toolbar at
// the bottom with its distance from the edge.
const fitStrips: Strips = { top: titleRowHeight, bottom: toolbarStrip }
// The least distance of the middle of an element from the edges of the free
// part of the canvas (the canvas less the notice and the toolbar) for a click
// on a row of a list: closer, the view moves to the element.
const revealMargin = 48
// The largest width of the part of the title row of a frame that a panel of
// the screen needs in the view, in px on the screen; its height is the strip
// of the title row (`fitStrips.top`).
const titleRowWidth = 320

const noParts: ReadonlyMap<string, Rect> = new Map()

// Where the app in a frame is, in the list of now.
const placeOfApp = (frameWindow: FrameWindow) => appPlace(frameWindow, screens, project.base)

// The heights with the least one for a frame.
function withLeast(heights: ReadonlyMap<string, number>, id: string, least: number): ReadonlyMap<string, number> {
  return new Map([[id, Math.max(heights.get(id) ?? 0, least)]])
}

// The box of a frame in a layout.
const boxIn = (boxes: readonly FrameBox<FrameEntry>[], id: string | null) => boxes.find((box) => box.screen.id === id)

export default function App() {
  const { theme, toggle } = useEditorTheme()
  const narrow = useMediaQuery(narrowQuery)
  // The view of the canvas, and how far the one frame is scrolled.
  const [canvasView, setCanvasView] = useState(startView)
  const [oneScroll, setOneScroll] = useState(startView)
  const size = useRef<Size | null>(null)
  const [canvasSize, setCanvasSize] = useState<Size>(noSize)
  // The view of one frame, or null for the canvas.
  const [one, setOne] = useState<OneView | null>(() => firstOne(firstPlace))
  const [visits, setVisits] = useState<Visits>(() =>
    firstPlace.screen === null ? noVisits : withVisit(noVisits, screens, firstPlace.screen, firstPlace.state),
  )
  // The last size of the canvas that is not empty: a new size keeps the
  // middle of the view against it, also after a time with no room.
  const shownSize = useRef<Size | null>(null)
  // True after the user moved the view or selected something: until then the
  // canvas keeps the frames in the middle, also while they get their heights
  // and the frames of the controls come.
  const touched = useRef(false)
  // The frame that the canvas shows when it is back from the view of one frame.
  const showLater = useRef<string | null>(null)
  // The measured height of each frame, by frame id.
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map())
  // The current document of each frame, for the selection. A reload of a
  // frame gives a new document.
  const [documents, setDocuments] = useState<ReadonlyMap<string, Document>>(() => new Map())
  // The frame of the last click on a frame, on its title or on a pin: the
  // Changes tab of the inspector shows it. The open tab of the inspector
  // follows the clicks on the canvas (`tabAfter`).
  const [listed, setListed] = useState<string | null>(() =>
    firstPlace.screen === null ? null : frameIdOf(firstPlace.screen, firstPlace.state),
  )
  const [tab, setTab] = useState<Tab>('design')
  // The markers of the elements that are not from the library show or hide.
  const [markers, setMarkers] = useState(() => readMarkersShown())
  // The arrows of the links between the screens show or hide.
  const [links, setLinks] = useState(() => readLinksShown())
  const operating = useOperate()
  const [marked, mark] = useFlash<string>(markDuration)
  useHistoryKeys()
  // The rectangle of the block of each option with a part, from the measure
  // of its frame, and the screens that show whole all the same: the layout
  // crops the others.
  const parts = useSyncExternalStore(partRects.subscribe, partRects.get)
  const whole = useSyncExternalStore(wholeShown.subscribe, wholeShown.get)
  const controls = useScreenControls()
  const editStates = useEditStates()
  const oneScreen = one === null ? undefined : screens.find((screen) => screen.id === one.screen)
  const oneListed = one && inList(one, oneScreen !== undefined)
  if (oneListed !== one) setOne(oneListed)
  const oneEntry = useMemo(() => (one && oneScreen && one.listed !== false ? oneFrame(oneScreen, one.state) : null), [one, oneScreen])
  const oneLeast = oneEntry ? oneSize(canvasSize, oneEntry.width).height : 0
  // A hot update of the virtual module renders the editor again with the new
  // list, and computes each memo again.
  const canvasFrames = useMemo(
    () => framesOfScreens(screens, controls, withEditStates(visits, screens, editStates)),
    [controls, visits, editStates],
  )
  // The controls of the one frame in its combination; while it loads, each one
  // that a frame of the screen had.
  const oneKnown = oneEntry ? controls.get(oneEntry.screenId) : undefined
  const oneControls = oneEntry ? (controlsAt(oneKnown, oneEntry.state) ?? oneKnown?.controls) : undefined
  const frames: readonly FrameEntry[] = useMemo(() => (oneEntry ? [oneEntry] : canvasFrames), [oneEntry, canvasFrames])
  const layout = useMemo(
    () => layoutFrames(frames, oneEntry ? withLeast(heights, oneEntry.id, oneLeast) : heights, oneEntry ? noParts : croppedParts(parts, whole)),
    [frames, heights, parts, whole, oneEntry, oneLeast],
  )
  const oneBox: Size = oneEntry ? layout.frames[0] : noSize
  const view = oneEntry ? oneView(oneScroll, canvasSize, oneBox) : canvasView
  // A change of the view: in the view of one frame it only scrolls the frame.
  const setView = (change: View | ((current: View) => View)) => {
    const next = (current: View) => (typeof change === 'function' ? change(current) : change)
    touched.current = true
    if (oneEntry) setOneScroll((current) => oneView(next(oneView(current, canvasSize, oneBox)), canvasSize, oneBox))
    else setCanvasView(next)
  }
  // The ids of the list, for the links. One array for each list, thus the
  // Issues list of a frame is read again only when the list changes.
  const screenIds = useMemo(() => screens.map((screen) => screen.id), [])
  // The count of the options of each frame, and each screen by its id: read
  // once for the list, not once for each frame.
  const totals = useMemo(() => optionTotals(screens), [])
  const byId = useMemo(() => new Map(screens.map((screen) => [screen.id, screen])), [])
  // The links between the screens, for the arrows of the canvas.
  const pairs = useMemo(() => linkPairs(screens), [])
  // The error of each `flow.json` that is not valid, by flow, for the name
  // of its row.
  const flowFileErrors = useMemo(() => new Map(flowErrors.map((item) => [item.flow, `${item.file}: ${item.error}`])), [])
  const bounds = layout.bounds
  // The listed frame when it is still there: the Changes tab shows it, and the
  // frame has a ring.
  const listedId = useMemo(() => listedFrame(listed, frames), [listed, frames])
  // The frames that have a document: the screens with no error. The maps by
  // frame id drop the entries of removed frames at their next change, and
  // the documents of other frames are not used.
  const live = useMemo(() => new Set(frames.filter((frame) => !frame.error).map((frame) => frame.id)), [frames])
  // The document of a screen that is removed or has an error goes out of the
  // state, thus a screen that comes back shows no old document before its
  // frame loads, and the map stays the same object at each render.
  const [prunedFor, setPrunedFor] = useState(live)
  if (prunedFor !== live) {
    setPrunedFor(live)
    setDocuments((current) => keepKeys(current, live))
    // A screen with an error has the height of an error frame, not its last
    // measured height.
    setHeights((current) => keepKeys(current, live))
  }
  const frameDocuments = useMemo(() => keepKeys(documents, live), [documents, live])
  useLayoutEffect(() => {
    shownFrames.set(frames)
    keepFrames(issues, live)
  }, [frames, live])

  // What the one frame shows: with Preview on the app in it can go to a
  // different screen or combination, and the title row, the button Prototype,
  // the button Canvas and the address of the editor go with it. The frame keeps
  // its entry until Preview goes off (`toggleOperate`), because a new one loads
  // the app again.
  const appAt = useAppPlace(operating && oneEntry ? (frameDocuments.get(oneEntry.id) ?? null) : null, placeOfApp)
  const oneShown = useMemo(() => {
    const screen = appAt && screens.find((entry) => entry.id === appAt.screen)
    return screen ? oneFrame(screen, appAt.state) : oneEntry
  }, [appAt, oneEntry])

  // The place of the editor, in its address: a reload and the way back of the
  // browser keep it, and the button Prototype leads to it.
  const listedParts = listedId === null ? null : framePartsOf(listedId)
  const place = oneShown
    ? { screen: oneShown.screenId, state: oneShown.state, view: 'one' as const }
    : { screen: listedParts?.screenId ?? null, state: listedParts?.state ?? {}, view: 'all' as const }
  useEffect(() => {
    const address = changedAddress(place, window.location)
    if (address !== null) window.history.replaceState(window.history.state, '', address)
  })

  const onHeight = (id: string, height: number) => {
    setHeights((current) => (current.get(id) === height ? current : keepKeys(new Map(current).set(id, height), live)))
  }

  const onFrameLoad = (id: string, document: Document) => {
    setDocuments((current) => keepKeys(new Map(current).set(id, document), live))
  }

  // A node that a remove edit of the screen hides cannot be picked.
  const hiddenOf = (id: string) => hiddenIn(edits.get(id))

  // The outline needs no index; the state stays when the element is the same.
  // With the Preview switch on there is no outline: the pointer is in the app.
  // A frame with no element under the point (the pointer left it)
  // clears only its own outline: the leave of a frame can come after the
  // hover of the next one.
  const onHover = (id: string, point: Point | null) => {
    if (operating) return
    const document = frameDocuments.get(id)
    const hit = point && document ? hitAt(document, point, hiddenOf(id)) : null
    // The element below the pointer is a store of its own (`hover`): a new
    // element renders only its outline, not the editor.
    if (hit === null) {
      if (hover.get()?.screenId === id) hover.set(null)
    } else {
      hover.set({ ...hit, screenId: id })
    }
  }

  // The frame of a screen in the layout.
  const boxOf = (id: string) => boxIn(layout.frames, id)

  // Fits the frame of the screen with its title row: a double click on the
  // title, and Shift with 2. True when the view moved. A frame with a crop
  // fits by the part of it that shows.
  const fitFrame = (id: string): boolean => {
    const box = boxOf(id)
    if (!box || !size.current) return false
    setView(centerOn(shownRect(box), size.current, fitStrips))
    return true
  }

  // Moves the view to the frame of the screen and marks it: a click on a
  // `keep` item in the Changes list shows its option.
  const showScreen = (id: string) => {
    if (fitFrame(id)) mark(id)
  }

  const fitAll = () => {
    if (size.current) setView(centerOn(bounds, size.current, fitStrips, fitAllPadding))
  }

  // The rectangle of the node of the one selected element in the frame
  // document and the place of its frame, read at the moment of a zoom; null
  // with no selection, with more than one selected element, or when the node
  // is not in the current document of its frame. The editor does not
  // subscribe to the selection: it reads the store.
  const selectedPlace = (): { box: FrameBox; nodeRect: Rect } | null => {
    const selected = selection.get()
    if (!selected || !inLiveFrame(selected.node)) return null
    if (selected.node.ownerDocument !== frameDocuments.get(selected.screenId)) return null
    const box = boxOf(selected.screenId)
    return box ? { box, nodeRect: selected.node.getBoundingClientRect() } : null
  }
  // The rectangle of the selection on the canvas in a view: the part in the
  // crop of a frame of an option with a part, as the selection frame shows
  // it; null when the crop does not show it.
  const selectedRect = (view: View, place: { box: FrameBox; nodeRect: Rect }): Rect | null =>
    inCrop(canvasRectOf(view, place.box, place.nodeRect), canvasCropOf(view, place.box))

  // A zoom of the toolbar or of a key keeps the one selected element in its
  // place when it is in the view, else the middle of the canvas, also with
  // more than one selected element (`zoomAnchor`).
  const zoomBy = (zoom: (current: View, anchor: Point) => View) => {
    if (oneEntry) return
    const place = selectedPlace()
    const canvas = size.current ?? noSize
    setView((current) => zoom(current, zoomAnchor(canvas, place ? selectedRect(current, place) : null)))
  }
  // Moves the view to the selected element when its middle is not in the
  // free part of the canvas, at least `revealMargin` px from each edge; the
  // scale stays. A click on a row of a list in the inspector selected it.
  const reveal = () => {
    const place = selectedPlace()
    const canvas = size.current
    if (!place || !canvas) return
    setView((current) => {
      const rect = selectedRect(current, place)
      return rect ? revealView(current, rect, canvas, revealMargin, overlayStrips) : current
    })
  }

  // Moves the view to the title row of the frame of a screen when it is not
  // in the view, as `reveal` does: a panel of the screen (a bubble, the
  // options panel) opens from the Changes tab next to that row.
  const showTitle = (id: string) => {
    const box = boxOf(id)
    const canvas = size.current
    if (!box || !canvas) return
    setView((current) =>
      revealView(current, titleRowRect(current, shownRect(box), fitStrips.top, titleRowWidth), canvas, revealMargin, overlayStrips),
    )
  }

  const zoomIn = () => zoomBy((current, anchor) => zoomStep(current, 1, anchor))
  const zoomOut = () => zoomBy((current, anchor) => zoomStep(current, -1, anchor))
  const zoomReset = () => zoomBy((current, anchor) => zoomAt(current, 1 / current.scale, anchor))

  // A click on the empty canvas only clears the selection; the listed screen
  // and the tab stay. A panel closes only as at each change of the selection
  // (`followSelection`), with its draft kept by its place, thus a detached
  // panel, which has no selection, stays open with its text. While the text
  // of a comment is open for a change, which is not a draft, it does nothing:
  // Save, Cancel or Escape ends the change first.
  const onBackgroundClick = () => {
    if (!bubble.changeOpen()) selection.clear()
  }

  // The screens of the selected elements, read at the moment of a click.
  const selectedScreens = () => selection.list().map((entry) => entry.screenId)

  // A click with Shift, Ctrl or Cmd (`add`) adds the element to the
  // selection or takes it out, and such a click on no element changes
  // nothing, also not the listed screen and the tab (`clickSelection`).
  const onPick = (id: string, point: Point, add: boolean) => {
    if (operating) return
    touched.current = true
    const document = frameDocuments.get(id)
    const picked = document ? pickAt(document, point, hiddenOf(id)) : null
    const click = clickSelection(add, picked)
    if (click === null) return
    setListed(id)
    setTab(tabAfter('pick'))
    if (click.action === 'clear') selection.clear()
    else selection[click.action]({ ...click.picked, screenId: id })
  }

  // The release of the rectangle of a selection (`marquee.ts`), in canvas
  // coordinates: each element that is whole inside it, and has no element
  // above it that is whole inside it, is selected, in each frame that the
  // rectangle crosses. Only these frames are read, at the release. An
  // element that the preview hides, or that the crop of its frame cuts or
  // does not show (`uncutNode`), is not selected. With a modifier (`add`) the
  // elements are added to the selection; else they are the new selection,
  // and a rectangle with no element clears it, as a click on no element.
  const onMarquee = (rect: Rect, add: boolean) => {
    const found: Selected[] = []
    for (const box of crossed(rect, layout.frames, view)) {
      const id = box.screen.id
      const document = frameDocuments.get(id)
      if (!document) continue
      const hidden = hiddenOf(id)
      const entries = sitesIn(document)
      const candidates = candidatesOf(entries, (node) => (hidden(node) ? null : uncutNode(view, box, node)))
      found.push(...marqueePicks(entries, candidates, insideOf(rect, candidates)).map((picked) => ({ ...picked, screenId: id })))
    }
    if (found.length === 0) {
      if (!add) onBackgroundClick()
      return
    }
    setListed(found[0].screenId)
    setTab(tabAfter('pick'))
    selection.set(found, add)
  }

  // A click on the title of a frame, on its count of issues, on its mark of
  // the asked options or on a pin of its title row shows the Changes tab of
  // its screen, and clears the selection, except for a pin of the title row
  // with a selected element in its screen (`clearsSelection`).
  const onTitle = (id: string, event: Exclude<TabEvent, 'pick'>) => {
    setListed(id)
    setTab(tabAfter(event))
    if (clearsSelection(event, selectedScreens(), id)) selection.clear()
  }

  // A click on a row of the Project tab: the Changes tab lists the screen, as
  // after a click on its title, and the view fits its frame, which is marked
  // for a short time.
  const openScreen = (id: string) => {
    onTitle(id, 'title')
    showScreen(id)
  }

  // After a screen action of the menu of a frame: the Changes tab follows the
  // new id of its screen and keeps the frame, or lists none after a delete; the selected elements
  // and the bubble of a screen whose id changed go, because its frame is a
  // new one (`viewAfter`). The elements of the other screens stay selected.
  const onScreenAction = (plan: AppliedAction) => {
    const open = bubbleScreen(bubble.get())
    const after = viewAfter(plan.screens, { selected: selectedScreens().map(screenIdOf), bubble: open === null ? null : screenIdOf(open) })
    setListed((current) => (current === null ? null : frameAfter(plan.screens, current)))
    if (after.dropSelection.length > 0) selection.dropScreens(new Set(after.dropSelection))
    if (after.closeBubble) bubble.send({ type: 'close' })
    // The view of one frame follows its screen, and a deleted one gives the
    // canvas: a later screen with the old id must not open it again.
    setOne((current) => current && renamedOne(current, idAfter(plan.screens, current.screen)))
    setVisits((current) => keysAfter(plan.screens, current))
  }

  const onResize = useCallback(
    (next: Size) => {
      size.current = next
      if (next.width <= 0 || next.height <= 0) return
      const before = shownSize.current
      shownSize.current = next
      setCanvasSize(next)
      // A new size keeps the middle of the view.
      if (before) setCanvasView((current) => resized(current, before, next))
    },
    [],
  )
  // The frames stay in the middle until the user moves the view: the ones of
  // the place of the address, else all of them.
  const canvasShown = oneEntry === null
  useLayoutEffect(() => {
    if (touched.current || !canvasShown || canvasSize.width <= 0 || canvasSize.height <= 0) return
    const target = boxIn(layout.frames, firstPlace.screen === null ? null : listedId)
    setCanvasView(target ? centerOn(shownRect(target), canvasSize, fitStrips) : centerOn(bounds, canvasSize, fitStrips, fitAllPadding))
  }, [layout, bounds, canvasSize, canvasShown, listedId])

  const toggleMarkers = () => {
    setMarkers(!markers)
    writeMarkersShown(!markers)
  }

  const toggleLinks = () => {
    setLinks(!links)
    writeLinksShown(!links)
  }

  // The selection, the outline and the bubble go away when the Preview switch
  // turns on.
  const toggleOperate = () => {
    operate.toggle()
    clearMarks()
    // The app can be at a different screen or state now: the view of one frame
    // goes with it. The frames of the canvas go back to theirs (`Frame.tsx`).
    if (!operating || !one || !oneEntry) return
    const frameDocument = frameDocuments.get(oneEntry.id)
    if (!frameDocument) return
    // No window: the frame has a page of a different origin now, or it loads.
    // There, and at a page that is no screen, the last screen of the app holds.
    const frameWindow = frameWindowOf(frameDocument)
    if (frameWindow && !leftHome(frameDocument)) return
    setOne(oneAfterPreview(one, (frameWindow && placeOfApp(frameWindow)) ?? appAt))
  }

  // The selection, the outline and the bubble of the frames that go away.
  const clearMarks = () => {
    selection.clear()
    bubble.send({ type: 'close' })
    hover.set(null)
  }

  // From the one frame to the canvas, at the frame of the combination that it
  // shows. Preview stays as it is: the switch is of the two views.
  const showCanvas = () => {
    if (!oneEntry || !oneShown) return
    clearMarks()
    const { screenId } = oneShown
    const state = oneShown === oneEntry ? shownStateOf(oneEntry.id) : oneShown.state
    setVisits((current) => withVisit(current, screens, screenId, state))
    setListed(frameIdOf(screenId, state))
    setTab(tabAfter('title'))
    setOne(null)
    showLater.current = frameIdOf(screenId, state)
  }
  useLayoutEffect(() => {
    const id = showLater.current
    if (id === null || !canvasShown || canvasSize.width <= 0) return
    showLater.current = null
    const box = boxIn(layout.frames, id)
    if (!box) return
    touched.current = true
    setCanvasView(centerOn(shownRect(box), canvasSize, fitStrips))
  }, [layout, canvasShown, canvasSize])

  // From the canvas to the view of one frame: the frame of the selection or the
  // listed one; with none, the first screen.
  const showOne = () => {
    const next = oneFrom(selection.list()[0]?.screenId, listedId, frames)
    if (next === null) return
    clearMarks()
    setOneScroll(startView)
    setOne(next)
  }

  // A switcher of the toolbar in the view of one frame.
  const setOneState = (state: State) => {
    if (!one) return
    clearMarks()
    setOne({ ...one, state: oneControls ? declaredState(state, oneControls) : state })
  }

  // The one Escape of the editor (`escapeAction`): it cancels the rectangle
  // of a selection (`marquee`, read at the key), else a drag of the selected
  // element (`moveDrag`, read at the key), else closes the comment bubble,
  // the options panel or the panel of a group and keeps the selection, else
  // turns the Preview switch off, else clears the selection. A field that
  // uses Escape for its own work prevents the default; an Escape of a
  // composition and one behind a dialog of the screen actions do nothing. The
  // keys of the view (`viewKey`) do nothing while a field that takes text has
  // the focus. The keys of the bar of the selection (C, Delete) are its own
  // (`SelectionBar.tsx`).
  useWindowKeys((event) => {
    if (event.defaultPrevented) return
    if (event.key === 'Escape') {
      // An Escape that ends the composition of a text, or one behind an open
      // dialog of the screen actions, is theirs.
      if (event.isComposing || screenDialogOpen()) return
      const action = escapeAction({
        marquee: marquee.running(),
        dragging: moveDrag.dragging(),
        floating: bubble.get().kind !== 'closed',
        operating,
        selected: selection.list().length > 0,
      })
      if (action === null) return
      event.preventDefault()
      if (action === 'cancel-marquee') marquee.send({ type: 'cancel' })
      else if (action === 'cancel-drag') moveDrag.send({ type: 'cancel' })
      else if (action === 'close-floating') bubble.send({ type: 'close' })
      else if (action === 'operate-off') toggleOperate()
      else if (action === 'clear-selection') selection.clear()
      return
    }
    const key = viewKey(event)
    if (key === null || typingInActive() || screenDialogOpen()) return
    if (oneEntry) return
    if (key === 'fit-all') fitAll()
    else if (key === 'actual') zoomReset()
    else {
      const id = selection.list()[0]?.screenId ?? listedId
      if (id === null) return
      fitFrame(id)
    }
    event.preventDefault()
  })

  // The handlers and the values that the memoized parts get (`Frame`,
  // `Toolbar`, `Inspector`) keep their identity across renders: a new view
  // (a pan, a zoom) renders the layers that place marks in it, not each frame
  // and the panel. A zoom still renders the frames: their title rows keep
  // their size on the screen (`scale`).
  const elsewhereAt = useStableCallback((address: string) => elsewhereOf(screens, address, project.base))
  const frameHeight = useStableCallback(onHeight)
  const frameLoad = useStableCallback(onFrameLoad)
  const frameHover = useStableCallback(onHover)
  const framePick = useStableCallback(onPick)
  const frameTitle = useStableCallback(onTitle)
  const frameFit = useStableCallback(fitFrame)
  // The base of each option, for the button "Keep this option" of its frame;
  // null for a screen that is not an option. The frame reads the edits of
  // the base itself.
  const keepBases = useMemo(
    () =>
      new Map(
        screens.map((screen): [string, KeepBase | null] => {
          const base = screen.optionOf === undefined ? undefined : byId.get(screen.optionOf)
          return [screen.id, base ? { id: base.id, width: base.width } : null]
        }),
      ),
    [byId],
  )
  const toolbar = {
    onToggleOperate: useStableCallback(toggleOperate),
    onZoomOut: useStableCallback(zoomOut),
    onZoomIn: useStableCallback(zoomIn),
    onZoomReset: useStableCallback(zoomReset),
    onFitAll: useStableCallback(fitAll),
    onToggleMarkers: useStableCallback(toggleMarkers),
    onToggleLinks: useStableCallback(toggleLinks),
    onShowCanvas: useStableCallback(showCanvas),
    onShowOne: useStableCallback(showOne),
    onState: useStableCallback(setOneState),
  }
  const setAnyView = useStableCallback(setView)
  const panel = {
    onShowScreen: useStableCallback(showScreen),
    onOpenScreen: useStableCallback(openScreen),
    onShowTitle: useStableCallback(showTitle),
    onReveal: useStableCallback(reveal),
  }

  return (
    <main className="relative flex h-full">
      <div className="relative h-full min-w-0 flex-1">
        <Canvas
          view={view}
          onViewChange={setAnyView}
          onResize={onResize}
          onBackgroundClick={onBackgroundClick}
          onMarquee={onMarquee}
          overlay={
            <>
              <FlowLayer
                view={view}
                frames={layout.frames}
                pairs={pairs}
                arrows={links && canvasShown}
                listed={operating || listedId === null ? null : screenIdOf(listedId)}
                flowErrors={flowFileErrors}
              />
              <Markers view={view} frames={layout.frames} documents={frameDocuments} shown={markers && !operating} />
              <EditMarks view={view} frames={layout.frames} documents={frameDocuments} shown={markers && !operating} />
              <Pins
                view={view}
                frames={layout.frames}
                documents={frameDocuments}
                shown={!operating}
                onList={setListed}
              />
              <SelectionOverlay
                view={view}
                frames={layout.frames}
                documents={frameDocuments}
                shown={!operating}
              />
              <CommentBubble view={view} frames={layout.frames} documents={frameDocuments} shown={!operating} />
              <div className="pointer-events-none absolute inset-x-4 top-4 flex flex-col items-center gap-2" role="status">
                {library !== null && <TokenFileError />}
                {canvasShown && library === null && <NoLibrary />}
                {canvasShown && library?.level === 'connected' && <NoTokens />}
              </div>
              <Toolbar
                operate={operating}
                onToggleOperate={toolbar.onToggleOperate}
                scale={view.scale}
                onZoomOut={toolbar.onZoomOut}
                onZoomIn={toolbar.onZoomIn}
                onZoomReset={toolbar.onZoomReset}
                onFitAll={toolbar.onFitAll}
                markers={markers}
                onToggleMarkers={toolbar.onToggleMarkers}
                links={links}
                onToggleLinks={toolbar.onToggleLinks}
                theme={theme}
                onToggleTheme={toggle}
                one={oneEntry !== null}
                onShowCanvas={toolbar.onShowCanvas}
                onShowOne={toolbar.onShowOne}
                prototype={prototypeAddress(place, screens, project.base)}
                controls={oneControls}
                state={oneEntry?.state}
                onState={toolbar.onState}
              />
            </>
          }
        >
          {layout.frames.map((box) => (
            <Frame
              key={oneEntry ? `${box.screen.id} ${one?.load}` : box.screen.id}
              box={box}
              shown={oneShown ?? box.screen}
              base={project.base}
              leastHeight={oneEntry ? oneLeast : defaultFrameHeight}
              fixed={oneEntry !== null && operating}
              screenIds={screenIds}
              elsewhereAt={elsewhereAt}
              scale={view.scale}
              onHeight={frameHeight}
              onLoad={frameLoad}
              onHover={frameHover}
              onPick={framePick}
              onTitle={frameTitle}
              onTitleFit={frameFit}
              marked={marked === box.screen.id}
              listed={canvasShown && !operating && listedId === box.screen.id}
              optionCount={box.screen.kind === 'main' ? (totals.get(box.screen.screenId) ?? 0) : 0}
              keepBase={box.screen.kind === 'main' ? (keepBases.get(box.screen.screenId) ?? null) : null}
              operating={operating}
              markers={markers && !operating}
            />
          ))}
        </Canvas>
      </div>
      {!operating && canvasShown && (
        <Inspector
          screenId={listedId}
          documents={frameDocuments}
          tab={tab}
          onTab={setTab}
          onShowScreen={panel.onShowScreen}
          onOpenScreen={panel.onOpenScreen}
          onShowTitle={panel.onShowTitle}
          onReveal={panel.onReveal}
        />
      )}
      <ScreenDialogs onApplied={onScreenAction} />
      {/* The edits of each screen are saved in its request file and loaded
          from it (`RequestSync`: a child, thus a refresh of this module keeps
          the syncs). */}
      <RequestSync list={screens} />
      {narrow && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[color:var(--background)] p-6 text-center text-sm">
          The editor needs a window that is {minEditorWidth}px wide or more.
        </div>
      )}
    </main>
  )
}
