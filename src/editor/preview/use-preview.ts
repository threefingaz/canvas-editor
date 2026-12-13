import { useEffect } from 'react'
import { labelOf } from '../../requests/format.ts'
import type { ScreenElement } from '../edits/anchor.ts'
import { edits, useScreenEdits } from '../edits/store.ts'
import { frameWindowOf } from '../frame-window.ts'
import { sitesIn } from '../selection/pick.ts'
import { useTokenFile } from '../tokens/editor-tokens.ts'
import { frameTokens } from '../tokens/frame-tokens.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { framePages, screenControls, useFramePage } from '../canvas/frame-stores.ts'
import { shownIn } from '../canvas/frame-place.ts'
import { applyPreview, codeText, previewAttribute } from './apply.ts'
import { editAttribute } from './css.ts'
import { createEditCheck } from './edit-check.ts'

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

const listeners = new Set<() => void>()

// Calls `listener` after each application of a preview that wrote something:
// a preview can move a node and not change its size, thus a rectangle on the
// canvas must be measured again.
export function onPreviewApplied(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Calls `remeasure` in the next animation frame after an application of a
// preview, after the frame has its new layout; one call for the applications
// of one animation frame. Only while `enabled`. `remeasure` must keep its
// identity (a dispatch of `useReducer`).
export function usePreviewRemeasure(remeasure: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let pending = 0
    const stop = onPreviewApplied(() => {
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
  }, [remeasure, enabled])
}

// The screen elements of each frame document, read when the screen is
// rendered and again after a change of the document. The selection reads
// them too, to follow its element to a new place (`followPlace`).
const elementsByDocument = new WeakMap<Document, ScreenElement[]>()

export function screenElementsOf(document: Document): ScreenElement[] {
  let elements = elementsByDocument.get(document)
  if (!elements) {
    elements = sitesIn(document).map(({ node, site }) => ({
      file: site.file,
      line: site.line,
      column: site.column,
      tag: site.tag,
      label: labelOf(codeText(node)),
    }))
    elementsByDocument.set(document, elements)
  }
  return elements
}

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

  useEffect(
    () => {
      frames.mount(screenId, frameId, width)
      return () => frames.detach(screenId, frameId)
    },
    [screenId, frameId, width],
  )

  useEffect(() => {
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
      const result = applyPreview(document, items, tokens)
      // The records of the writes of the preview are dropped: they do not
      // start a new application. A second application would write nothing.
      observer.takeRecords()
      if (result.changed) for (const listener of listeners) listener()
      if (!warned) {
        warned = true
        for (const problem of result.problems) console.warn(`No preview for ${problem}`)
      }
    }

    // A change that the preview did not write (its records are taken below)
    // can add elements or change a text: the elements are read again.
    const observer = new frameWindow.MutationObserver(() => {
      elementsByDocument.delete(document)
      apply()
    })
    observer.observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['style', editAttribute, previewAttribute],
    })

    frames.attach(screenId, frameId, document)
    apply()
    return () => {
      // A change that the observer did not tell yet.
      if (observer.takeRecords().length > 0) elementsByDocument.delete(document)
      observer.disconnect()
    }
    // `width` is not read here: a new one mounts the frame again in the check
    // (above), which then needs its document and a new reading.
  }, [screenId, frameId, width, document, items, tokenFile, page])
}
