// The comment mode of the page of the prototype: the layer (`layer.ts`) and
// the hold of the app (`block.ts`). The panel loads this module at the first
// use of Comment, inside a literal `if (import.meta.env.DEV)`: a build has
// none of it.

import { addsToSelection, controlClick, pendingAfter, type ClickStep } from '../../editor/focus.ts'
import type { RequestFile } from '../../requests/format.ts'
import type { Point } from '../panel-place.ts'
import { holdApp } from './block.ts'
import { clickPicks } from './comment-model.ts'
import { createLayer, type LayerOptions } from './layer.ts'

export type CommentOptions = LayerOptions & {
  // The host of the panel: its events are its own, as the ones of the layer.
  panel: Node | null
}

export type CommentSession = {
  // The id of the screen of the session.
  screen: string
  // A new request file of the screen.
  setFile: (file: RequestFile) => void
  // Opens the comments of the mark of a comment.
  reveal: (id: string) => void
  // Closes the box of the layer; false when nothing was open.
  escape: () => boolean
  stop: () => void
}

const pointOf = (event: Event): Point => ({ x: (event as MouseEvent).clientX, y: (event as MouseEvent).clientY })

export function startComment(options: CommentOptions): CommentSession {
  const layer = createLayer(options)
  const hosts: Node[] = options.panel === null ? [layer.host] : [layer.host, options.panel]
  const own = (event: Event) => event.composedPath().some((node) => hosts.includes(node as Node))
  // A field of the app that has the focus loses it: the hold keeps its text
  // (`holds`), and a key there would go nowhere. The focus on the panel (its
  // button Comment) stays.
  const active = document.activeElement
  if (active instanceof HTMLElement && !hosts.some((host) => host === active || host.contains(active))) active.blur()
  // A press that can start a rectangle selects no text: its `mousedown` loses
  // its default.
  let rectangle = false
  // The last press was on a part of the tool (`clickPicks`).
  let pressInLayer = false
  // A click with Ctrl on macOS: a context menu and no click (`pendingAfter`).
  let pending: Point | null = null
  const click = (step: ClickStep) => {
    const next = pendingAfter(pending, step)
    pending = next.pending
    if (next.click !== null) layer.click(next.click, true)
  }
  // A blur of the window ends the press: its release can come to a different
  // window.
  const blurred = () => click({ type: 'cancel' })
  window.addEventListener('blur', blurred)
  const stopHold = holdApp(window, own, (event, inLayer) => {
    const mouse = event as PointerEvent
    switch (event.type) {
      case 'pointerdown':
        click({ type: 'press' })
        pressInLayer = inLayer
        if (mouse.isPrimary) {
          rectangle = layer.press({
            point: pointOf(event),
            pointer: mouse.pointerId,
            button: mouse.button,
            adds: addsToSelection(mouse),
            inLayer,
          })
        }
        break
      case 'mousedown':
        if (rectangle && !inLayer) event.preventDefault()
        rectangle = false
        break
      case 'pointermove':
        layer.hover(inLayer ? null : pointOf(event))
        // A rectangle goes on over the parts of the layer.
        layer.move(pointOf(event), mouse.pointerId, (mouse.buttons & 1) === 1)
        break
      case 'pointerup':
        layer.release(mouse.pointerId, addsToSelection(mouse))
        click({ type: mouse.button === 0 ? 'release' : 'cancel' })
        break
      case 'contextmenu':
        click({ type: 'menu', point: pointOf(event), control: !inLayer && controlClick(mouse) })
        break
      case 'pointercancel':
        layer.cancel()
        click({ type: 'cancel' })
        break
      case 'mouseout':
        // The pointer left the window.
        if (mouse.relatedTarget === null) layer.hover(null)
        break
      case 'click':
        // A click of a key (`detail` 0) has no point.
        if (clickPicks({ button: mouse.button, detail: mouse.detail, inLayer }, pressInLayer)) layer.click(pointOf(event), addsToSelection(mouse))
        break
    }
  })
  return {
    screen: options.screen.id,
    setFile: layer.setFile,
    reveal: layer.reveal,
    // Escape also ends a press with Ctrl: its release picks nothing.
    escape: () => {
      click({ type: 'cancel' })
      return layer.escape()
    },
    stop: () => {
      window.removeEventListener('blur', blurred)
      stopHold()
      layer.stop()
    },
  }
}
