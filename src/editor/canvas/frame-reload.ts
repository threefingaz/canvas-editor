import { framesChangedEvent } from '../../requests/api.ts'
import { outdateScreens } from '../preview/use-preview.ts'
import { screenControls, shownFrames } from './frame-stores.ts'

// The frames load again after a change of a file of the app: the editor then
// reads the new places of the elements from a new document. The runtime stops
// the hot update in a frame (`src/runtime/frame-page.ts`), and the editor
// server says which screens changed (null: each one).

// `shown`: the screen that the page in the frame names now, or null. With
// Preview on it can be a different one than the screen of the frame: a change
// of either loads the frame again.
export type ReloadFrame = { screenId: string; shown: () => string | null; reload: () => void }

const frames = new Set<ReloadFrame>()

// The result takes the frame out.
export function onFrameReload(frame: ReloadFrame): () => void {
  frames.add(frame)
  return () => void frames.delete(frame)
}

// `file`: the file that changed, as a target names it.
export function reloadFrames(ids: readonly string[] | null, file: string | null = null) {
  // Before the first frame loads: until then each frame shows the old code.
  outdateScreens(ids, file)
  screenControls.outdate(ids, shownFrames.get())
  const changed = (id: string | null) => id !== null && (ids === null || ids.includes(id))
  for (const frame of [...frames]) if (changed(frame.screenId) || changed(frame.shown())) frame.reload()
}

const hot = import.meta.hot
if (hot) {
  const onChanged = (data: { ids: string[] | null; file: string }) => reloadFrames(data.ids, data.file)
  hot.on(framesChangedEvent, onChanged)
  hot.dispose(() => hot.off(framesChangedEvent, onChanged))
}
