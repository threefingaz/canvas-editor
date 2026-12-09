import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { addsToSelection } from '../focus.ts'
import { moveDrag } from '../selection/drag-store.ts'
import { marquee } from '../selection/marquee-store.ts'
import { CanvasDotPattern } from '../ui'
import { operate } from './operate.ts'
import {
  backgroundClick,
  marqueedPress,
  canScroll,
  pan,
  pressOf,
  releaseOf,
  wheelDelta,
  wheelZoomFactor,
  zoomAt,
  type CanvasPress,
  type Point,
  type Rect,
  type Size,
  type View,
} from './viewport.ts'

// The canvas fills its parent. The world layer has the content (the frames)
// and moves with a CSS transform. The wheel moves the canvas; Ctrl or Cmd with
// the wheel, or a trackpad pinch, changes the zoom at the pointer; Space and
// drag, or a drag with the middle button, moves the canvas; Space in a field
// that takes text, and on a control that has the focus from the keyboard (a
// button, a link), is left to it.
// A wheel with no Ctrl or Cmd inside an element with `data-canvas-scroll`
// (the list and the text areas of the comment bubble, the note of the options
// panel) scrolls that element while it can scroll in that direction.
// A click with the main button on the background calls `onBackgroundClick`.
// The background is the root itself: the dot pattern takes no pointer, and
// the world layer has no size (each frame is placed with `absolute`). A frame,
// a mark of the overlay, the toolbar and the cover layer of a pan are not the
// background. The press and the release must be on the background too, and a
// press with the middle button, with Space held, or during a pan gives no
// such click (`pressOf`, `backgroundClick`).
// A press with the main button on the background or on the overlay of a
// frame, and a move of the threshold or more, is the rectangle of a selection
// (`marquee.ts`, `marquee-store.ts`): the root then captures the pointer, and
// the release calls `onMarquee` with the rectangle in canvas coordinates. No
// rectangle starts with Space held, with Preview on, or when the drag of the
// selected element took the press (`moveDrag`: its native listeners on the
// overlay of the frame run before the handlers of React on the root). A lost
// pointer capture, a blur of the window and Escape (`App.tsx`) cancel it, and
// the wheel does not move the view while one runs. The click of its release
// picks nothing and clears nothing: the root stops it in its capture phase
// while the guard of the rectangle is set.

type CanvasProps = {
  view: View
  onViewChange: (update: (view: View) => View) => void
  onResize?: (size: Size) => void
  // Content in world coordinates.
  children?: ReactNode
  // Content above the canvas that does not move, for example the toolbar.
  overlay?: ReactNode
  onBackgroundClick: () => void
  // The release of the rectangle of a selection: the rectangle in canvas
  // coordinates, and whether Shift, Ctrl or Cmd was down (the elements are
  // then added to the selection).
  onMarquee: (rect: Rect, add: boolean) => void
}

type Drag = { pointerId: number; x: number; y: number }

export function Canvas({
  view,
  onViewChange,
  onResize,
  children,
  overlay,
  onBackgroundClick,
  onMarquee,
}: CanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [spaceDown, setSpaceDown] = useState(false)
  const [dragging, setDragging] = useState(false)
  // The last pointer position of a drag. A ref, because more than one move
  // can come before the next render.
  const drag = useRef<Drag | null>(null)
  const press = useRef<CanvasPress | null>(null)
  // The pointer that the root captured for the rectangle of a selection.
  const marqueePointer = useRef<number | null>(null)
  // The timer that ends the guard of the click of a rectangle.
  const settle = useRef(0)

  // The listeners are attached once; they call the latest callbacks.
  const callbacks = useRef({ onViewChange, onResize })
  useLayoutEffect(() => {
    callbacks.current = { onViewChange, onResize }
  })

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(() => {
      const next = { width: root.clientWidth, height: root.clientHeight }
      setSize(next)
      callbacks.current.onResize?.(next)
    })
    observer.observe(root)
    return () => observer.disconnect()
  }, [])

  // React attaches wheel listeners as passive, and a passive listener cannot
  // stop the zoom of the page. Thus a native listener.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const onWheel = (event: WheelEvent) => {
      const zoom = event.ctrlKey || event.metaKey
      if (!zoom && scrollsInside(event.target, root, event.deltaX, event.deltaY)) return
      event.preventDefault()
      // The rectangle of a selection is in canvas coordinates from its
      // press: the view stays while one runs.
      if (marquee.running()) return
      const dx = wheelDelta(event.deltaX, event.deltaMode, root.clientWidth)
      const dy = wheelDelta(event.deltaY, event.deltaMode, root.clientHeight)
      if (zoom) {
        const rect = root.getBoundingClientRect()
        const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
        callbacks.current.onViewChange((current) => zoomAt(current, wheelZoomFactor(dy), point))
      } else {
        callbacks.current.onViewChange((current) => pan(current, -dx, -dy))
      }
    }
    root.addEventListener('wheel', onWheel, { passive: false })
    return () => root.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Space with a modifier is a shortcut of the system or of a control.
      if (event.code !== 'Space' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
      // A dialog of the screen actions is modal: its Space is its own.
      if (takesSpace(event.target) || document.querySelector('[data-screen-dialog]') !== null) return
      event.preventDefault()
      setSpaceDown(true)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceDown(false)
    }
    const onBlur = () => setSpaceDown(false)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  // After a release the guard of the click goes away with a timer of 0 ms,
  // thus a rectangle that ends with no click stops no later pick.
  const settleLater = () => {
    if (!marquee.guarded()) return
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => marquee.send({ type: 'settled' }), 0)
  }

  // The rectangle of a selection ends with no release on the canvas: a blur
  // of the window, and a release out of the canvas before the threshold (the
  // root has no capture yet; the handler of the root runs first, thus a
  // release on the canvas is not seen here). Only the pointer of the press
  // ends it: the release of a second pointer changes nothing. The capture of
  // a rectangle goes with its end, thus a rectangle that Escape canceled
  // takes the events of no other part until the release; that release can be
  // out of the canvas too, thus each release of the window lets the guard of
  // the click go (`settleLater`).
  useEffect(() => {
    const cancel = () => marquee.send({ type: 'cancel' })
    const onRelease = (event: globalThis.PointerEvent) => {
      if (marquee.pressed() && marquee.pointer() === event.pointerId) cancel()
      settleLater()
    }
    const unsubscribe = marquee.subscribe(() => {
      const root = rootRef.current
      const pointer = marqueePointer.current
      if (marquee.running() || pointer === null) return
      marqueePointer.current = null
      if (root?.hasPointerCapture(pointer)) root.releasePointerCapture(pointer)
    })
    window.addEventListener('blur', cancel)
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    return () => {
      unsubscribe()
      window.removeEventListener('blur', cancel)
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
      window.clearTimeout(settle.current)
      cancel()
      marquee.send({ type: 'settled' })
    }
  }, [])

  // A point of an event in canvas coordinates.
  const canvasPoint = (event: PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const onBackground = event.target === event.currentTarget
    const next = pressOf({
      button: event.button,
      spaceDown,
      panning: drag.current !== null,
      onBackground,
      onFrame: !onBackground && event.target instanceof Element && event.target.matches('[data-frame-overlay]'),
      operating: operate.get(),
      moveTook: moveDrag.engaged(),
    })
    // A second pointer during a press or a rectangle keeps their record.
    if (marquee.idle()) {
      press.current = next.press
      window.clearTimeout(settle.current)
    }
    marquee.send({ type: 'press', point: canvasPoint(event), pointer: event.pointerId, starts: next.startsMarquee })
    // A second pointer during a pan changes nothing: the pan keeps its anchor.
    if (!next.startsPan) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
    setDragging(true)
  }

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!marquee.idle()) {
      const was = marquee.running()
      marquee.send({
        type: 'move',
        point: canvasPoint(event),
        pointer: event.pointerId,
        down: (event.buttons & 1) !== 0,
      })
      // At the threshold the root takes the pointer, and the click of the
      // release is no click on the background.
      if (!was && marquee.running()) {
        press.current = marqueedPress(press.current)
        marqueePointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
      }
    }
    const last = drag.current
    if (!last || event.pointerId !== last.pointerId) return
    const dx = event.clientX - last.x
    const dy = event.clientY - last.y
    drag.current = { ...last, x: event.clientX, y: event.clientY }
    onViewChange((current) => pan(current, dx, dy))
  }

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    setDragging(false)
  }

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    press.current = releaseOf(press.current, event.target === event.currentTarget)
    endDrag(event)
    const { selected } = marquee.send({ type: 'release', pointer: event.pointerId })
    if (selected) onMarquee(selected, addsToSelection(event))
    settleLater()
  }

  const onPointerCancel = (event: PointerEvent<HTMLDivElement>) => {
    press.current = null
    endDrag(event)
    endMarquee(event)
  }

  // The pointer of the rectangle is gone (a canceled pointer, a lost
  // capture): the rectangle ends with no selection. After a release the
  // rectangle no longer runs, and this does nothing.
  const endMarquee = (event: PointerEvent<HTMLDivElement>) => {
    if (marquee.pointer() !== event.pointerId) return
    marquee.send({ type: 'cancel' })
    settleLater()
  }

  const onLostPointerCapture = (event: PointerEvent<HTMLDivElement>) => {
    endDrag(event)
    endMarquee(event)
  }

  // The click of the release of a rectangle, also of a canceled one: no
  // frame gets it (no pick), and it is no click on the background.
  // A click with no pointer (a button of the overlay pressed with the
  // keyboard, `detail` 0) is not that click: a guard that a rectangle left
  // with no release on the canvas (a blur of the window) does not stop it.
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (event.detail === 0 || !marquee.send({ type: 'click' }).stopClick) return
    press.current = null
    event.stopPropagation()
    event.preventDefault()
  }

  // A press gives one click at most: a later click with no press of its own
  // (a click from the keyboard or from a script) finds none.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const last = press.current
    press.current = null
    const click = {
      button: event.button,
      onBackground: event.target === event.currentTarget,
      press: last,
      defaultPrevented: event.defaultPrevented,
    }
    if (backgroundClick(click)) onBackgroundClick()
  }

  const cursor = dragging ? 'cursor-grabbing' : spaceDown ? 'cursor-grab' : ''

  // `overflow: clip`, not `hidden`: a box with `hidden` is still a scroll
  // container, and a focus on a button outside the view (the title row of a
  // frame, reached with Tab) scrolls it. The view then moves with no change
  // of `view`. The layers in `overlay` clip in the same way.
  return (
    <div
      ref={rootRef}
      className={`relative size-full touch-none overflow-clip bg-[color:var(--background)] select-none ${cursor}`}
      data-canvas=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onLostPointerCapture}
      onClickCapture={onClickCapture}
      onClick={onClick}
    >
      {/* The pattern is anchored to the middle of the canvas, thus the offset of the world origin from there. */}
      <CanvasDotPattern
        offset={{ x: view.x - size.width / 2, y: view.y - size.height / 2 }}
        scale={view.scale}
      />
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
      >
        {children}
      </div>
      {/* While the canvas moves, a layer above the content keeps the pointer from the content. */}
      {(spaceDown || dragging) && <div className="absolute inset-0" />}
      {overlay}
    </div>
  )
}

// True when an element with `data-canvas-scroll` between the target of a
// wheel event and the root of the canvas can scroll in its direction.
function scrollsInside(target: EventTarget | null, root: Element, dx: number, dy: number): boolean {
  let box = target instanceof Element ? target.closest('[data-canvas-scroll]') : null
  while (box && root.contains(box) && box !== root) {
    if (canScroll(box, dx, dy)) return true
    box = box.parentElement?.closest('[data-canvas-scroll]') ?? null
  }
  return false
}

// The controls that Space presses.
const spaceControls =
  'button, a[href], summary, [role="button"], [role="checkbox"], [role="switch"], [role="tab"], [role="radio"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="combobox"], [role="slider"]'

// True for a target that uses Space itself: a field that takes text, and a
// control that Space presses when it has the focus from the keyboard (it
// shows its focus ring, `:focus-visible`). A control that has the focus from
// a click (a button of the toolbar) leaves Space to the canvas, thus Space
// and drag still move it.
function takesSpace(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.closest('input, textarea, select') !== null) return true
  return target.matches(':focus-visible') && target.closest(spaceControls) !== null
}
