// The step between the coordinates of the editor and of a frame document.
//
// A frame shows its document at the scale of the canvas, with the top left
// corner of the document at `frameRect` in the editor. A point of the editor
// is a point of the document at `(point - frameRect) / scale`, and a rectangle
// of the document shows at `frameRect + rect * scale`. The coordinates of the
// editor can be those of the window (a pointer event) or of the canvas (the
// selection layer); the two functions do not depend on which.

import { inCrop } from '../canvas/part.ts'
import { meets, toScreen, type Point, type Rect, type Size, type Strips, type View } from '../canvas/viewport.ts'

// `frameRect` is the place of a frame in the editor: only its top left corner
// is used, thus a point or a rectangle fits.
export function toFramePoint(client: Point, frameRect: Point, scale: number): Point {
  return { x: (client.x - frameRect.x) / scale, y: (client.y - frameRect.y) / scale }
}

export function toEditorRect(nodeRect: Rect, frameRect: Point, scale: number): Rect {
  return {
    x: frameRect.x + nodeRect.x * scale,
    y: frameRect.y + nodeRect.y * scale,
    width: nodeRect.width * scale,
    height: nodeRect.height * scale,
  }
}

// The rectangle of a node of a frame in canvas coordinates: `box` is the top
// left corner of the frame in world coordinates, and `nodeRect` the rectangle
// of the node in the frame document.
export function canvasRectOf(view: View, box: Point, nodeRect: Rect): Rect {
  return toEditorRect(nodeRect, toScreen(view, box), view.scale)
}

// The crop of a frame in canvas coordinates: `box` is the frame box of the
// layout, whose `crop` is in the coordinates of the frame document. Null for
// a frame that shows whole. A mark of the canvas is drawn only in it
// (`inCrop` in `canvas/part.ts`).
export function canvasCropOf(view: View, box: Point & { crop?: Rect }): Rect | null {
  return box.crop ? canvasRectOf(view, box, box.crop) : null
}

// A kept rectangle of a frame document (`frameRectOf`) in canvas
// coordinates at a view, cut to the crop of the frame (`inCrop`): null for
// no rectangle, and for one that the crop does not show.
export function projectedRect(view: View, box: Point & { crop?: Rect }, rect: Rect | null): Rect | null {
  return rect && inCrop(canvasRectOf(view, box, rect), canvasCropOf(view, box))
}

// True when `point` is in `rect`, its edges too.
export function pointIn(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height
}

// The rectangle around the rectangles that are known; null with none.
export function unionOf(rects: readonly (Rect | null)[]): Rect | null {
  const known = rects.filter((rect): rect is Rect => rect !== null)
  if (known.length === 0) return null
  const left = Math.min(...known.map((rect) => rect.x))
  const top = Math.min(...known.map((rect) => rect.y))
  const right = Math.max(...known.map((rect) => rect.x + rect.width))
  const bottom = Math.max(...known.map((rect) => rect.y + rect.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}

// The rectangle around the rectangles (in canvas coordinates) that the view
// shows: those that meet the free part of the canvas (the canvas less the
// strips; a touch of an edge only is no meeting). With none in the view, the
// rectangle around all that are known, thus a thing placed at it goes to the
// nearest edge of the canvas; null with none known. The bar of a group is
// placed at it: with elements in two frames far apart, the bar stays at the
// ones that the user sees.
export function shownUnion(rects: readonly (Rect | null)[], canvas: Size, strips: Strips): Rect | null {
  const free = { x: 0, y: strips.top, width: canvas.width, height: canvas.height - strips.bottom - strips.top }
  const shown = rects.filter((rect) => rect !== null && meets(rect, free))
  return unionOf(shown.length > 0 ? shown : rects)
}
