import { useSyncExternalStore } from 'react'
import { canvasCropOf, canvasRectOf } from '../selection/geometry.ts'
import { FrameLayer } from './FrameLayer.tsx'
import type { FrameBox } from './layout.ts'
import { screenMarkers } from './marker-rects.ts'
import { inCrop } from './part.ts'
import type { View } from './viewport.ts'

// The layer above the frames, below the selection layer, that marks each copy
// of each element that is not from the library (the `not-library` issues of
// each screen) with an outline and a badge with its tag name, and each library
// element with a value that the screen file sets and that has no token, with
// a badge that names the value (`gap 16px`). It does not get the pointer.
//
// The measure of each frame reads the rectangles in the frame document
// (`useMeasureRects`, `screenMarkers`): after a new list of issues, a new size
// of a marked node or of the frame document, a change of the nodes, a font or
// an image that loads later, and each application of the preview, which can
// move a node and not change its size. One child for each frame reads the
// entry of its screen, thus a new measure renders only the markers of its
// screen again, and a new view (a pan, a zoom) only places the rectangles in
// the coordinates of the canvas: it reads no frame document.

// Below this zoom a marker is only its outline: a badge keeps its size on the
// screen, and at the zoom that shows a whole project it would cover the
// titles of the frames.
const labelScale = 0.15

type MarkersProps = {
  view: View
  frames: readonly FrameBox[]
  // The current document of each frame, by screen id.
  documents: ReadonlyMap<string, Document>
  shown: boolean
}

export function Markers({ view, frames, documents, shown }: MarkersProps) {
  return (
    <FrameLayer frames={frames} documents={documents} shown={shown} layer="marker-layer">
      {(box, document) => <FrameMarkers view={view} box={box} document={document} />}
    </FrameLayer>
  )
}

function FrameMarkers({ view, box, document }: { view: View; box: FrameBox; document: Document | null }) {
  const get = () => screenMarkers.get(box.screen.id)
  const entry = useSyncExternalStore(screenMarkers.subscribe, get, get)
  // A measure of an older document (the frame loaded again) draws nothing.
  if (!entry || document === null || entry.document !== document) return null
  // A frame with a crop: only the markers of the part that shows, each one
  // up to the edge of the crop.
  const crop = canvasCropOf(view, box)
  return (
    <>
      {entry.markers.map((marker) => {
        const rect = inCrop(canvasRectOf(view, box, marker.rect), crop)
        if (!rect) return null
        return (
          <div
            key={marker.key}
            className="absolute border border-dashed border-[color:var(--attention)]"
            data-marker={marker.kind}
            data-marker-screen={box.screen.id}
            style={{ left: rect.x, top: rect.y, width: rect.width, height: rect.height }}
          >
            {view.scale >= labelScale && (
              <span
                className="absolute bottom-full -left-px rounded-t-sm bg-[color:var(--attention)] px-1 text-[10px] leading-3.5 whitespace-nowrap text-[color:var(--attention-foreground)]"
                data-marker-label=""
              >
                {marker.tag}
              </span>
            )}
          </div>
        )
      })}
    </>
  )
}
