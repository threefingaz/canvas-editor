import { useEffect, useState } from 'react'
import { frameWindowOf, type FrameWindow } from '../frame-window.ts'
import { watchPlace, type AppPlace } from './watch-controls.ts'

// Where the app in the document of a frame is now (`watchPlace`), or the last
// screen of the list where it was; null with no document, and before the first
// place. A new document of the frame keeps the last place until it has one.
// `read` keeps its identity.
export function useAppPlace(document: Document | null, read: (frameWindow: FrameWindow) => AppPlace | null): AppPlace | null {
  const [place, setPlace] = useState<AppPlace | null>(null)
  const none = document === null
  // A later document starts with no place of an earlier one.
  if (none && place !== null) setPlace(null)
  useEffect(() => (frameWindowOf(document) ? watchPlace(document!, read, setPlace) : undefined), [document, read])
  return none ? null : place
}
