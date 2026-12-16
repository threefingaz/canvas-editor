import { describe, expect, test } from 'vitest'
import {
  canvasCropOf,
  canvasRectOf,
  pointIn,
  projectedRect,
  shownUnion,
  toEditorRect,
  toFramePoint,
  unionOf,
} from './geometry.ts'

// The frame shows at (100, 40) in the editor.
const frameRect = { x: 100, y: 40 }

describe('toFramePoint', () => {
  test('at scale 1 it is the offset from the frame', () => {
    expect(toFramePoint({ x: 150, y: 90 }, frameRect, 1)).toEqual({ x: 50, y: 50 })
  })

  test('at scale 0.5 a distance in the editor is twice as large in the frame', () => {
    expect(toFramePoint({ x: 150, y: 90 }, frameRect, 0.5)).toEqual({ x: 100, y: 100 })
  })

  test('at scale 2 a distance in the editor is half as large in the frame', () => {
    expect(toFramePoint({ x: 150, y: 90 }, frameRect, 2)).toEqual({ x: 25, y: 25 })
  })

  test('a point at the left and above the frame gives negative values', () => {
    expect(toFramePoint({ x: 90, y: 30 }, frameRect, 2)).toEqual({ x: -5, y: -5 })
  })
})

describe('toEditorRect', () => {
  const nodeRect = { x: 20, y: 10, width: 200, height: 48 }

  test('at scale 1 it moves the rectangle by the place of the frame', () => {
    expect(toEditorRect(nodeRect, frameRect, 1)).toEqual({ x: 120, y: 50, width: 200, height: 48 })
  })

  test('at scale 0.5 the rectangle is half as large', () => {
    expect(toEditorRect(nodeRect, frameRect, 0.5)).toEqual({ x: 110, y: 45, width: 100, height: 24 })
  })

  test('at scale 2 the rectangle is twice as large', () => {
    expect(toEditorRect(nodeRect, frameRect, 2)).toEqual({ x: 140, y: 60, width: 400, height: 96 })
  })

  test('is the inverse of toFramePoint for the corner', () => {
    for (const scale of [0.5, 1, 2]) {
      const rect = toEditorRect(nodeRect, frameRect, scale)
      expect(toFramePoint({ x: rect.x, y: rect.y }, frameRect, scale)).toEqual({ x: nodeRect.x, y: nodeRect.y })
    }
  })
})

describe('canvasRectOf', () => {
  const nodeRect = { x: 20, y: 10, width: 200, height: 48 }

  test('at scale 1 the frame box moves by the view', () => {
    expect(canvasRectOf({ x: 30, y: 40, scale: 1 }, { x: 100, y: 200 }, nodeRect)).toEqual({
      x: 150,
      y: 250,
      width: 200,
      height: 48,
    })
  })

  test('at scale 0.5 the box and the node are half as large', () => {
    expect(canvasRectOf({ x: 30, y: 40, scale: 0.5 }, { x: 100, y: 200 }, nodeRect)).toEqual({
      x: 30 + 50 + 10,
      y: 40 + 100 + 5,
      width: 100,
      height: 24,
    })
  })

  test('is toEditorRect at the place of the frame on the canvas', () => {
    const view = { x: -300, y: 12, scale: 2 }
    const box = { x: 80, y: 60 }
    expect(canvasRectOf(view, box, nodeRect)).toEqual(toEditorRect(nodeRect, { x: -140, y: 132 }, 2))
  })
})

describe('canvasCropOf', () => {
  const view = { x: 30, y: 40, scale: 0.5 }

  test('a whole frame has no crop', () => {
    expect(canvasCropOf(view, { x: 100, y: 200 })).toBeNull()
  })

  test('the crop of the frame document is placed from the corner of the box', () => {
    const box = { x: -376, y: 1084, crop: { x: 376, y: 276, width: 648, height: 248 } }
    // The crop starts at the world point (0, 1360).
    expect(canvasCropOf(view, box)).toEqual({ x: 30, y: 40 + 680, width: 324, height: 124 })
  })
})

describe('projectedRect', () => {
  const kept = { x: 20, y: 10, width: 200, height: 48 }
  const box = { x: 100, y: 200 }

  test('a pan moves the kept rectangle by the view, with its size', () => {
    const before = projectedRect({ x: 0, y: 0, scale: 1 }, box, kept)
    const after = projectedRect({ x: -35, y: 12, scale: 1 }, box, kept)
    expect(before).toEqual({ x: 120, y: 210, width: 200, height: 48 })
    expect(after).toEqual({ x: 85, y: 222, width: 200, height: 48 })
  })

  test('a zoom scales the kept rectangle as canvasRectOf does', () => {
    const view = { x: 30, y: 40, scale: 0.5 }
    expect(projectedRect(view, box, kept)).toEqual(canvasRectOf(view, box, kept))
  })

  test('a crop cuts the rectangle, and hides one out of it', () => {
    const view = { x: 0, y: 0, scale: 1 }
    const cropped = { ...box, crop: { x: 0, y: 0, width: 120, height: 30 } }
    expect(projectedRect(view, cropped, kept)).toEqual({ x: 120, y: 210, width: 100, height: 20 })
    expect(projectedRect(view, cropped, { x: 300, y: 300, width: 10, height: 10 })).toBeNull()
  })

  test('no kept rectangle gives null', () => {
    expect(projectedRect({ x: 0, y: 0, scale: 1 }, box, null)).toBeNull()
  })
})

describe('pointIn', () => {
  const rect = { x: 10, y: 20, width: 30, height: 40 }

  test('a point inside and on the edges is in the rectangle', () => {
    expect(pointIn(rect, { x: 20, y: 30 })).toBe(true)
    expect(pointIn(rect, { x: 10, y: 20 })).toBe(true)
    expect(pointIn(rect, { x: 40, y: 60 })).toBe(true)
  })

  test('a point outside is not', () => {
    expect(pointIn(rect, { x: 9, y: 30 })).toBe(false)
    expect(pointIn(rect, { x: 20, y: 61 })).toBe(false)
  })
})

describe('unionOf', () => {
  const first = { x: 10, y: 20, width: 100, height: 40 }
  const second = { x: 200, y: 5, width: 50, height: 300 }

  test('one rectangle is itself', () => {
    expect(unionOf([first])).toEqual(first)
  })

  test('the rectangle around two', () => {
    expect(unionOf([first, second])).toEqual({ x: 10, y: 5, width: 240, height: 300 })
  })

  test('some rectangles null: the rectangle around the known ones', () => {
    expect(unionOf([null, first, null, second])).toEqual({ x: 10, y: 5, width: 240, height: 300 })
    expect(unionOf([null, second])).toEqual(second)
  })

  test('all null, and no rectangle, give null', () => {
    expect(unionOf([null, null])).toBeNull()
    expect(unionOf([])).toBeNull()
  })
})

describe('shownUnion', () => {
  const canvas = { width: 1000, height: 800 }
  const strips = { top: 48, bottom: 64 }
  const inside = { x: 100, y: 100, width: 100, height: 40 }
  const alsoInside = { x: 600, y: 500, width: 100, height: 40 }
  const right = { x: 1500, y: 100, width: 100, height: 40 }
  const above = { x: 100, y: -300, width: 100, height: 40 }

  test('each rectangle in the view: the rectangle around all', () => {
    expect(shownUnion([inside, alsoInside], canvas, strips)).toEqual({ x: 100, y: 100, width: 600, height: 440 })
  })

  test('a rectangle out of the view is left out', () => {
    expect(shownUnion([right, inside, above], canvas, strips)).toEqual(inside)
  })

  test('a rectangle that is partly in the view counts whole', () => {
    const partly = { x: 950, y: 700, width: 200, height: 100 }
    expect(shownUnion([inside, partly], canvas, strips)).toEqual({ x: 100, y: 100, width: 1050, height: 700 })
  })

  test('a rectangle below a strip only, and one that only touches an edge, are out of the view', () => {
    const underNotice = { x: 100, y: 10, width: 100, height: 38 }
    const underToolbar = { x: 100, y: 736, width: 100, height: 40 }
    const touches = { x: 1000, y: 100, width: 100, height: 40 }
    expect(shownUnion([underNotice, underToolbar, touches, inside], canvas, strips)).toEqual(inside)
  })

  test('no rectangle in the view: the rectangle around all that are known', () => {
    expect(shownUnion([right, null, above], canvas, strips)).toEqual({ x: 100, y: -300, width: 1500, height: 440 })
  })

  test('some rectangles null, and all null', () => {
    expect(shownUnion([null, inside, null], canvas, strips)).toEqual(inside)
    expect(shownUnion([null, null], canvas, strips)).toBeNull()
    expect(shownUnion([], canvas, strips)).toBeNull()
  })
})
