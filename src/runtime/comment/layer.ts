// The DOM of the comment layer: the outline of the element below the pointer
// with its name in the code, the box of a new comment at the selected elements
// (a click, a click with Shift, Ctrl or Cmd, a rectangle, a selected text as
// its quote), the numbered marks of the comments of the combination that the
// page shows, and the box of the comments of a mark (the thread). Plain DOM
// in a shadow root of its own (not the one of the panel: a moved panel must
// not move them), with no React: the page has the React of the app. The parts
// are placed with `position: fixed` from the rectangles of the nodes, and
// placed again at a scroll, a resize, a change of the document and a new
// size of the box or the thread. The layer writes nothing into the document
// of the app but its host. Its events stop at its host, as the ones of the
// panel (`panelEvents`): a press or a key in the box is no press outside of a
// menu of the app and no key of the app, and a focus in the box is no focus
// that a dialog of the app takes back.

import { shownMarquee } from '../../editor/selection/marquee.ts'
import type { Fetch } from '../../editor/requests/client.ts'
import { pinSize } from '../../editor/comments/pins.ts'
import { hitAt, pickAt, sitesIn, type Hit } from '../../editor/selection/pick.ts'
import type { RequestFile } from '../../requests/format.ts'
import type { ControlStore } from '../controls.ts'
import { element, frameTask, rectOf, setBox, sizeOf, viewSize, type Rect } from '../dom.ts'
import { dark, light } from '../palette.ts'
import { panelEvents } from '../panel-model.ts'
import type { Point, Size } from '../panel-place.ts'
import type { PrototypeScreen } from '../route.ts'
import {
  gestureAfter,
  idleGesture,
  labelPlace,
  layerEscape,
  onTextAt,
  picksInside,
  pressSelected,
  quotedSelection,
  selectionAfter,
  startsRectangle,
  textMark,
  type Gesture,
  type GestureAction,
  type TextMark,
} from './comment-model.ts'
import { createBox } from './layer-box.ts'
import { createMarks } from './layer-marks.ts'
import { createThread } from './layer-thread.ts'

// The tag of the host of the layer. A test of the build looks for it: a build
// has none of the layer.
export const layerTag = 'canvas-comment-layer'

export type LayerOptions = {
  screen: PrototypeScreen
  controls: ControlStore
  fetch: Fetch
  // The request file of the screen, when the panel read it already.
  file: RequestFile | null
  // A change was written: the file of the answer, which the layer has
  // already.
  written: (file: RequestFile) => void
}

// A press of the pointer on the page: `inLayer`, it is on a part of the tool;
// `adds`, a key that adds to the selection is down (`addsToSelection`).
// What a pass of the layer read of the outline: the rectangle of its element
// on the page, the size of its name and the size of the window.
type OutlineRecord = { rect: Rect; label: Size; view: Size }

export type Press = { point: Point; pointer: number; button: number; adds: boolean; inLayer: boolean }

export type Layer = {
  host: HTMLElement
  // The pointer is at a point of the window; null: it left the page.
  hover: (point: Point | null) => void
  // A press of a button; true when it can start a rectangle: the page then
  // selects no text.
  press: (press: Press) => boolean
  // The pointer moved; `down`: the main button is down.
  move: (point: Point, pointer: number, down: boolean) => void
  // A button went up; `add`: with Shift, Ctrl or Cmd. After a press that
  // selected a text of the page, the box opens with that text as its quote.
  release: (pointer: number, add: boolean) => void
  // A click of the page at a point; `add`: with Shift, Ctrl or Cmd.
  click: (point: Point, add: boolean) => void
  // The pointer is lost: a rectangle that runs ends with no selection.
  cancel: () => void
  // A new request file of the screen (the canvas, the agent, a write).
  setFile: (file: RequestFile) => void
  // Opens the comments of the mark of a comment (a row of the list of the
  // panel); a comment with no mark opens at the top of the window.
  reveal: (id: string) => void
  // Cancels a rectangle that runs, else puts back an open text of a comment,
  // else closes the open box; false when nothing was open.
  escape: () => boolean
  stop: () => void
}

const css = `
:host { all: initial; }
.layer { position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; font: 13px/1.4 system-ui, sans-serif; color: ${light.text}; }
.outline, .chosen { position: fixed; box-sizing: border-box; border: 1px solid #70b0fa; }
.chosen { border-width: 2px; }
.rectangle { position: fixed; box-sizing: border-box; border: 1px solid #0c8ce9; background: rgb(12 140 233 / 0.08); }
.mark {
  position: fixed; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 1px;
  min-width: ${pinSize}px; height: ${pinSize}px; padding: 0 4px; margin: 0; font: 600 10px/1 system-ui, sans-serif; font-variant-numeric: tabular-nums;
  color: #ffffff; background: #0c8ce9; border: 0; border-radius: 999px 999px 999px 0; box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
  cursor: pointer; pointer-events: auto;
}
.mark:hover { background: #0a7ad0; }
.mark[data-replied] { color: ${light.text}; background: ${dark.attention}; }
.mark[data-replied]:hover { background: #d9652e; }
.mark .more { font-weight: 400; opacity: 0.8; }
.thread { width: 320px; max-height: min(420px, calc(100vh - 16px)); }
.comments { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; overflow: auto; }
.comment { display: flex; align-items: flex-start; gap: 4px; }
.comment-body { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 4px; }
.quote { padding-left: 6px; font-size: 11px; color: ${light.muted}; border-left: 2px solid ${light.line}; overflow-wrap: anywhere; }
button.text {
  min-height: 0; padding: 4px 6px; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; background: transparent;
}
button.text:hover { background: ${light.button}; }
.reply { padding: 0 6px; font-size: 11px; color: ${light.attention}; overflow-wrap: anywhere; }
.comment .discard { flex: none; }
.name {
  position: fixed; padding: 0 4px; font-size: 11px; line-height: 16px; white-space: nowrap;
  color: #0a0a0a; background: #70b0fa; border-radius: 3px;
}
[hidden] { display: none !important; }
.box {
  position: fixed; width: 288px; box-sizing: border-box; padding: 10px; display: flex; flex-direction: column; gap: 8px;
  background: ${light.surface}; border: 1px solid ${light.line}; border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
  pointer-events: auto;
}
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.title { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
textarea {
  box-sizing: border-box; width: 100%; min-height: 72px; margin: 0; padding: 6px 8px; resize: vertical;
  font: inherit; color: inherit; background: ${light.surface}; border: 1px solid ${light.line}; border-radius: 8px;
}
.error { margin: 0; color: #b42318; }
.foot { display: flex; justify-content: flex-end; gap: 6px; }
button {
  box-sizing: border-box; min-height: 28px; margin: 0; padding: 4px 10px;
  font: inherit; color: inherit; background: ${light.button}; border: 1px solid transparent; border-radius: 8px; cursor: pointer;
}
button:hover { background: ${light.hover}; }
button.close { width: 24px; min-height: 24px; padding: 0; line-height: 1; }
button.discard {
  display: flex; align-items: center; justify-content: center; width: 24px; min-height: 24px; padding: 0;
  color: ${light.faint}; background: transparent;
}
.comment:hover button.discard, button.discard:focus-visible { color: ${light.text}; }
button.discard:hover { background: ${light.hover}; }
button.discard svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
button.add { color: ${light.onStrong}; background: ${light.strong}; }
button:disabled { opacity: 0.5; cursor: default; }
button:focus-visible, textarea:focus-visible { outline: 2px solid ${light.focus}; outline-offset: 1px; }
@media (prefers-color-scheme: dark) {
  .layer { color: ${dark.text}; }
  .box { background: ${dark.surface}; border-color: ${dark.line}; }
  textarea { background: #18181b; border-color: ${dark.line}; }
  .error { color: #ff8f80; }
  .quote { color: ${dark.muted}; border-color: ${dark.line}; }
  button.text { background: transparent; }
  button.text:hover { background: ${dark.button}; }
  .reply { color: ${dark.attention}; }
  button { background: ${dark.button}; }
  button:hover { background: ${dark.hover}; }
  button.add { color: ${dark.onStrong}; background: ${dark.strong}; }
  button.discard { color: ${dark.faint}; background: transparent; }
  .comment:hover button.discard, button.discard:focus-visible { color: ${dark.text}; }
  button.discard:hover { background: ${dark.hover}; }
  button:focus-visible, textarea:focus-visible { outline-color: ${dark.focus}; }
}
@media print { .layer { display: none; } }
`

// No node of the page is hidden from the pick: the page has no preview.
const noneHidden = () => false

// A change of the document of the app reads the places of the comments again
// at most once in this time, in ms: a page that changes all the time (a
// spinner, a clock) would else have a walk of the page in each animation
// frame. Between two readings the marks follow the nodes that they have.
const readDelay = 150

// The rectangles of the text node at a point, as the browser finds the
// caret there: none when the point is not near a text.
function textRectsAt(point: Point): Rect[] {
  const page = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  const node = page.caretPositionFromPoint
    ? (page.caretPositionFromPoint(point.x, point.y)?.offsetNode ?? null)
    : (page.caretRangeFromPoint?.(point.x, point.y)?.startContainer ?? null)
  if (node === null || node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim() === '') return []
  const range = document.createRange()
  range.selectNodeContents(node)
  return Array.from(range.getClientRects(), ({ x, y, width, height }) => ({ x, y, width, height }))
}

export function createLayer({ screen, controls, fetch, file: initialFile, written }: LayerOptions): Layer {
  const host = document.createElement(layerTag)
  const root = host.attachShadow({ mode: 'open' })
  for (const type of panelEvents) host.addEventListener(type, (event) => event.stopPropagation())

  // The request file of the screen: a write of the layer gives the file of
  // its answer at once, to the layer and to the panel.
  let file: RequestFile | null = initialFile
  // The layer stopped: a write whose answer comes later, and a file that the
  // panel reads later, change nothing of it.
  let stopped = false
  const setFile = (next: RequestFile) => {
    if (stopped) return
    file = next
    planRead()
  }
  const saved = (next: RequestFile) => {
    setFile(next)
    written(next)
  }

  // The parts of the layer, placed again in one animation frame at most:
  // the outline, the marks, the box of a new comment and the thread. Each
  // part writes its content first, then each part reads its rectangles and
  // sizes, then each part writes its place: thus the pass forces one layout
  // of the page, not one for each part. A mark that got a new size places
  // the thread at it again in the next pass.
  const placing = frameTask(() => {
    outlineContent()
    box.content()
    thread.content()
    const outlineRecord = readOutline()
    const marksRecord = marks.read()
    const boxRecord = box.read()
    const threadRecord = thread.read()
    placeOutlineAt(outlineRecord)
    const resized = marks.place(marksRecord)
    box.place(boxRecord)
    const again = thread.place(marksRecord, threadRecord)
    // One more pass: the thread follows the marks of this pass, or is placed
    // at a mark with a new size.
    if (again || (resized && thread.isOpen())) plan()
  })
  const plan = placing.plan
  const planRead = () => {
    marks.stale()
    plan()
  }

  const marks = createMarks({ controls, file: () => file, open: (next) => thread.open(next, false) })
  const thread = createThread({ screen, fetch, file: () => file, saved, marks, plan, opening: () => box.close() })
  const box = createBox({ screen, controls, fetch, saved, opening: () => thread.close() })
  const outline = element('div', { class: 'outline', hidden: '' })
  const outlineName = element('span', { class: 'name', hidden: '' })
  const rectangle = element('div', { class: 'rectangle', hidden: '' })
  root.append(
    element('style', {}, [css]),
    element('div', { class: 'layer' }, [outline, outlineName, box.outlines, rectangle, marks.node, box.node, thread.node]),
  )

  let hovered: Hit | null = null
  // The press, the move and the release of the pointer (`gestureAfter`).
  let gesture: Gesture = idleGesture
  let settle: ReturnType<typeof setTimeout> | null = null
  // The selected text of the page at the last press (`pressSelected`).
  let pressText: TextMark | null = null

  // The outline of the element below the pointer, in the three steps of a
  // pass: its content (the name), the reads, and the place. A rectangle that
  // runs shows no outline of an element: `outlineShown` gives the element
  // whose outline shows, or null.
  const outlineShown = () =>
    hovered !== null && hovered.node.isConnected && gesture.marquee.kind !== 'dragging' ? hovered : null
  const outlineContent = () => {
    const shown = outlineShown()
    outline.hidden = shown === null
    outlineName.hidden = shown === null
    if (shown !== null && outlineName.textContent !== shown.name) outlineName.textContent = shown.name
  }
  const readOutline = (): OutlineRecord | null => {
    const shown = outlineShown()
    return shown === null ? null : { rect: rectOf(shown.node), label: sizeOf(outlineName), view: viewSize() }
  }
  const placeOutlineAt = (record: OutlineRecord | null) => {
    if (record === null) return
    setBox(outline, record.rect)
    const { left, top } = labelPlace(record.rect, record.label, record.view)
    outlineName.style.left = `${left}px`
    outlineName.style.top = `${top}px`
  }
  // The three steps at once, for the hover task of its own.
  const placeOutlineNow = () => {
    outlineContent()
    placeOutlineAt(readOutline())
  }

  const placeRectangle = () => {
    const area = shownMarquee(gesture.marquee)
    rectangle.hidden = area === null
    if (area !== null) setBox(rectangle, area)
  }

  // A change of the document: the parts follow their nodes at once, and the
  // places are read again after `readDelay`.
  let readTimer: ReturnType<typeof setTimeout> | null = null
  const documentChanged = () => {
    plan()
    if (readTimer !== null) return
    readTimer = setTimeout(() => {
      readTimer = null
      planRead()
    }, readDelay)
  }

  // The point of the last move, read in the next animation frame.
  let pointer: Point | null = null
  const hovering = frameTask(() => {
    hovered = pointer === null ? null : hitAt(document, pointer, noneHidden)
    placeOutlineNow()
  })
  const hover = (point: Point | null) => {
    pointer = point
    hovering.plan()
  }

  // A click or a rectangle: the new elements of the box.
  const select = (action: Exclude<GestureAction, { kind: 'text' }>) => {
    const selected = box.selected()
    const next =
      action.kind === 'click'
        ? selectionAfter(selected, { kind: 'click', add: action.add, picked: pickAt(document, action.point, noneHidden) })
        : selectionAfter(selected, { kind: 'rectangle', add: action.add, picked: picksInside(sitesIn(document), rectOf, action.area) })
    if (next === null) return
    if (next.length > 0) {
      box.open(next)
      return
    }
    box.close()
    thread.close()
  }

  // A step of the press, the move and the release of the pointer; a click or
  // a rectangle selects, and the action goes to the caller. The rectangle and
  // the outline show the new state.
  const step = (event: Parameters<typeof gestureAfter>[1]): GestureAction | null => {
    const before = gesture
    const result = gestureAfter(gesture, event)
    gesture = result.state
    if (gesture !== before) {
      placeRectangle()
      if (before.marquee.kind === 'dragging' || gesture.marquee.kind === 'dragging') placeOutlineNow()
    }
    if (result.action !== null && result.action.kind !== 'text') select(result.action)
    return result.action
  }
  const cancel = () => {
    step({ type: 'cancel' })
  }

  window.addEventListener('scroll', plan, true)
  window.addEventListener('resize', plan)
  window.addEventListener('blur', cancel)
  // A change of the document of the app can move the elements: a new state,
  // a text that wraps, a part that opens. The parts of the layer are in its
  // shadow root: drawing them is no change of the document.
  const changes = new MutationObserver(documentChanged)
  changes.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true })
  // The box and the thread are placed again when their own size changes: an
  // open text of a comment, an error line or a field that the user makes
  // taller would else go past the edge of the window. The change is in the
  // shadow root, which the observer of the document does not see.
  const sizes = new ResizeObserver(plan)
  sizes.observe(box.node)
  sizes.observe(thread.node)
  // A new combination shows different comments.
  const stopControls = controls.subscribe(planRead)
  document.body.append(host)
  plan()

  return {
    host,
    hover,
    press: ({ point, pointer, button, adds, inLayer }) => {
      const starts = startsRectangle({ button, inLayer, adds, onText: onTextAt(point, textRectsAt(point)) })
      // Before the default of the press, which can take the text away.
      pressText = textMark(document.getSelection())
      step({ type: 'press', point, pointer, starts, text: button === 0 && !inLayer })
      return gesture.marquee.kind === 'pressed'
    },
    move: (point, pointer, down) => {
      step({ type: 'move', point, pointer, down })
    },
    release: (pointer, add) => {
      const ended = gesture.marquee.kind === 'dragging'
      // The selection of the page is read only after a press that can select
      // a text, and only when that press selected it: the browser set it at
      // the press and the moves, as it does. A text that was selected before
      // the press is no quote (`pressSelected`).
      const now = document.getSelection()
      const selection = gesture.text === pointer && pressSelected(pressText, textMark(now)) ? quotedSelection(document, now) : null
      const action = step({ type: 'release', pointer, add, quoted: selection !== null })
      // The quote is about one element: it replaces the elements of the box.
      if (action?.kind === 'text' && selection !== null) box.open([selection.picked], selection.quote)
      // A rectangle or a text that ends with no click does not stop a later
      // click.
      if (!ended && action?.kind !== 'text') return
      if (settle !== null) clearTimeout(settle)
      settle = setTimeout(() => {
        settle = null
        step({ type: 'settled' })
      }, 0)
    },
    click: (point, add) => {
      step({ type: 'click', point, add })
    },
    cancel,
    setFile,
    reveal: (id) => thread.open({ key: null, ids: [id] }, true),
    escape: () => {
      const action = layerEscape({ rectangle: gesture.marquee.kind === 'dragging', text: thread.editing(), thread: thread.isOpen(), box: box.isOpen() })
      if (action === 'rectangle') cancel()
      else if (action === 'text') thread.stopEditing()
      else if (action === 'thread') thread.close()
      else if (action === 'box') box.close()
      return action !== null
    },
    stop: () => {
      stopped = true
      stopControls()
      window.removeEventListener('scroll', plan, true)
      window.removeEventListener('resize', plan)
      window.removeEventListener('blur', cancel)
      if (settle !== null) clearTimeout(settle)
      if (readTimer !== null) clearTimeout(readTimer)
      changes.disconnect()
      sizes.disconnect()
      placing.stop()
      hovering.stop()
      host.remove()
    },
  }
}
