import { describe, expect, test } from 'vitest'
import { frameRectOf, frameWindowOf, inLiveFrame, type FrameWindow } from './frame-window.ts'

describe('inLiveFrame', () => {
  const view = {} as FrameWindow

  test('is true for a connected node in a document with a window', () => {
    expect(inLiveFrame({ isConnected: true, ownerDocument: { defaultView: view } })).toBe(true)
  })

  test('is false for a node of a frame that reloaded: connected, but its document has no window', () => {
    expect(inLiveFrame({ isConnected: true, ownerDocument: { defaultView: null } })).toBe(false)
  })

  test('is false for a node that is no longer connected', () => {
    expect(inLiveFrame({ isConnected: false, ownerDocument: { defaultView: view } })).toBe(false)
    expect(inLiveFrame({ isConnected: false, ownerDocument: null })).toBe(false)
  })
})

describe('frameWindowOf', () => {
  test('gives the window of the document', () => {
    const view = {} as FrameWindow
    expect(frameWindowOf({ defaultView: view })).toBe(view)
  })

  test('gives null for no document or a document with no window', () => {
    expect(frameWindowOf(null)).toBeNull()
    expect(frameWindowOf(undefined)).toBeNull()
    expect(frameWindowOf({ defaultView: null })).toBeNull()
  })
})

describe('frameRectOf', () => {
  // A plain object in place of a node of a frame document; `reads` counts the
  // reads of its rectangle.
  function node(document: { defaultView: object | null }, connected = true) {
    const counted = {
      reads: 0,
      isConnected: connected,
      ownerDocument: document as unknown as Document,
      getBoundingClientRect: () => {
        counted.reads += 1
        return { x: 20, y: 10, width: 200, height: 48, top: 10, left: 20, right: 220, bottom: 58 }
      },
    }
    return counted
  }

  test('gives the rectangle in the frame document as a plain record', () => {
    const document = { defaultView: {} } as unknown as Document
    expect(frameRectOf(node(document), document)).toEqual({ x: 20, y: 10, width: 200, height: 48 })
  })

  test('a node of an older document of the frame (no window) gives null and reads nothing', () => {
    const old = node({ defaultView: null })
    expect(frameRectOf(old)).toBeNull()
    expect(old.reads).toBe(0)
  })

  test('a node of a different document than the current one of its frame gives null', () => {
    const current = { defaultView: {} } as unknown as Document
    const other = node({ defaultView: {} })
    expect(frameRectOf(other, current)).toBeNull()
    expect(other.reads).toBe(0)
  })

  test('a node that is not connected gives null, and no node gives null', () => {
    expect(frameRectOf(node({ defaultView: {} }, false))).toBeNull()
    expect(frameRectOf(null)).toBeNull()
  })
})
