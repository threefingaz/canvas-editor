import { useEffect, useLayoutEffect, useMemo } from 'react'
import { edits, useScreenEdits } from '../edits/store.ts'
import { frameWindowOf } from '../frame-window.ts'
import { useTokenFile } from '../tokens/editor-tokens.ts'
import { frameTokens } from '../tokens/frame-tokens.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { framePages, screenControls, useFramePage } from '../canvas/frame-stores.ts'
import { shownIn } from '../canvas/frame-place.ts'
import { applyPreview } from './apply.ts'
import { documentChanges, dropWalk, elementsStale, screenElementsOf, walkOf } from './document-walk.ts'
import { createEditCheck } from './edit-check.ts'
import { createPreviewListeners, type PreviewFrames } from './preview-listeners.ts'

// Keeps the preview of the edits of a screen in each of its frames: it applies
// the preview when the edits change and when the frame has a new document, and
// again after each change of the document (React renders again and can drop an
// attribute or a text, or put in new nodes).
//
// Before it applies the preview, it checks that each edit is still on its
// element (`edit-check.ts`): an agent can change the screen file, and the lines
// of the remaining edits can then be wrong. The elements of a frame document are
// read when the screen is rendered, before the first preview, and the result
// is kept until the document changes from a different source than the
// preview (a state update, a lazy part, a hot update): then they are read
// again. The check runs again at each change of the edits, thus a request
// file that changes after the frame reloaded is checked too. It needs the
// combination that the page shows (`useFramePage`), and waits for it.
//
// Comments have no preview. The check gets the whole list (a comment on an
// element moves and goes stale with its element; a comment on the screen is
// left out there), and each part of the preview reads the list through
// `liveItems`, which leaves out each comment.

const listeners = createPreviewListeners()

// Calls `listener` after each application of a preview of one of `frames`
// (one id or a list) that wrote something: a preview can move a node and not
// change its size, thus a rectangle on the canvas must be measured again. An
// id is the id of a frame (`frame-id.ts`), as the selection, the rectangles
// and the bubble name their frame: the preview of a frame wakes no listener
// of a different frame.
export function onPreviewApplied(frames: PreviewFrames, listener: () => void): () => void {
  return listeners.add(frames, listener)
}

// Calls `remeasure` in the next animation frame after an application of a
// preview of one of `frames`, after the frame has its new layout; one call
// for the applications of one animation frame. Only while `enabled`.
// `remeasure` must keep its identity (a dispatch of `useReducer`), and
// `frames` is compared by its ids: a list is made again at each render.
export function usePreviewRemeasure(remeasure: () => void, enabled: boolean, frames: PreviewFrames) {
  const sorted = typeof frames === 'string' ? frames : [...new Set(frames)].sort()
  // The key of the ids, for the dependencies only: the list of the first
  // render with these ids is kept. An id of a frame has no line break.
  const key = typeof sorted === 'string' ? sorted : sorted.join('\n')
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const ids = useMemo(() => sorted, [key])
  useEffect(() => {
    if (!enabled) return
    let pending = 0
    const stop = onPreviewApplied(ids, () => {
      if (pending !== 0) return
      pending = requestAnimationFrame(() => {
        pending = 0
        remeasure()
      })
    })
    return () => {
      stop()
      if (pending !== 0) cancelAnimationFrame(pending)
    }
  }, [remeasure, enabled, ids])
}

// The check reads the screen elements of each frame document from the one
// walk of the document (`document-walk.ts`), made when the screen is rendered
// and again after a change of its nodes or texts.
const frames = createEditCheck<Document>(edits, (screenId) => screenControls.get().get(screenId))

// The code of the screens changed (null: of each one), and their frames load
// again.
export const outdateScreens = frames.outdate

// `frameId`: the frame of the document. `width`: the width of the frame.
export function usePreview(frameId: string, width: number, document: Document | null) {
  const screenId = screenIdOf(frameId)
  const items = useScreenEdits(screenId)
  // New tokens can give a token edit a new value: the preview is applied again.
  const tokenFile = useTokenFile()
  // The check runs again when the page says that it shows a different
  // combination.
  const page = useFramePage(frameId)

  // A layout effect before the one of the preview: a new width mounts the
  // frame again in the check before the preview attaches its document and
  // checks the edits there.
  useLayoutEffect(
    () => {
      frames.mount(screenId, frameId, width)
      return () => frames.detach(screenId, frameId)
    },
    [screenId, frameId, width],
  )

  // A layout effect: the preview applies before the layout effect of the
  // measure (`MeasureRects`, a later sibling of `FramePreview`), thus the first
  // measure of a new list sees it, and no frame paints with no preview.
  useLayoutEffect(() => {
    const frameWindow = frameWindowOf(document)
    if (!document || !frameWindow) return
    const tokens = frameTokens(tokenFile.tokens ?? [], document)
    let warned = false

    const apply = () => {
      // The screen loads after the `load` event of the frame: a new document
      // is empty for a short time. The observer calls again when it renders.
      const there = shownIn(document, screenId)
      if (there === 'loading') return
      // With Preview on, a link can show a different screen in the frame. A
      // screen that failed shows its error: its elements are not gone.
      if (there === 'other') {
        frames.leave(screenId, frameId)
        return
      }
      // The store, not the value of the last render: an element that a new
      // combination brings is read with it.
      const shown = framePages.pageOf(frameId)
      if (!shown) return
      // Not ready: the frame still shows the code before a change, or the check
      // changed the edits. The effect then runs again with the new document or
      // the new list.
      if (!frames.check(screenId, frameId, screenElementsOf(document), shown) || edits.get(screenId) !== items) return
      const result = applyPreview(document, items, tokens, () => walkOf(document).places())
      // The records of the writes of the preview are dropped: they do not
      // start a new application. A second application would write nothing.
      observer.takeRecords()
      if (result.changed) listeners.notify(frameId)
      if (!warned) {
        warned = true
        for (const problem of result.problems) console.warn(`No preview for ${problem}`)
      }
    }

    // A change that the preview did not write (its records are taken below)
    // can add elements, change a text or give a kept node a new place (a new
    // class or variant): the elements are read again. A batch of the inline
    // styles and the marks of the preview only (an app that animates a style,
    // React that drops the mark of an edit) applies the preview again with the
    // walk that is there.
    const observer = new frameWindow.MutationObserver((records) => {
      if (elementsStale(records)) dropWalk(document)
      apply()
    })
    observer.observe(document, documentChanges)

    frames.attach(screenId, frameId, document)
    apply()
    return () => {
      // A change that the observer did not tell yet.
      if (elementsStale(observer.takeRecords())) dropWalk(document)
      observer.disconnect()
    }
    // `width` is not read here: a new one mounts the frame again in the check
    // (above), which then needs its document and a new reading.
  }, [screenId, frameId, width, document, items, tokenFile, page])
}
