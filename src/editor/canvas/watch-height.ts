import { frameWindowOf, type FrameWindow } from '../frame-window.ts'
import { hidingParts, measureHeight, partsSelector } from './layout.ts'

// The least height of a frame. `fixed`: the frame keeps it and scrolls by
// itself.
export type LeastHeight = { leastHeight: number; fixed: boolean }

export type HeightWatch = {
  // Measures the document now.
  measure: () => void
  stop: () => void
}

// Keeps the height of an iframe with the content of its document: a measure in
// the next animation frame after each change of the document that can change it.
// `least` gives the least height at the time of a measure. The caller makes the
// first measure.
//
// The measure writes only the iframe in the editor document, never the frame
// document, thus it starts no mutation record. A result that is equal to the
// last one is not reported, and the root keeps its size, thus the size observer
// does not start a new measure either: the measure sets the iframe to the least
// height, to the probe and to trial heights in one task, and only the last
// height is there at the next paint.
export function watchHeight(
  iframe: HTMLIFrameElement,
  document: Document,
  // The window of the document: its observers, because the nodes are there.
  view: FrameWindow,
  least: () => LeastHeight,
  report: (height: number) => void,
): HeightWatch {
  let last: number | null = null
  let pending = 0
  // The parts that scroll inside a root as tall as the viewport; the body can
  // be that part itself (`partsSelector`). The measure calls this only for a
  // document that does not scroll by itself.
  const parts = () =>
    hidingParts(
      document.querySelectorAll<HTMLElement>(partsSelector(view.getComputedStyle(document.documentElement).overflowY)),
      (element) => view.getComputedStyle(element),
    )
  const measure = () => {
    pending = 0
    // The iframe loads a new document (it gets its own watch), or this one
    // lost its window.
    if (iframe.contentDocument !== document || !frameWindowOf(document)) return
    const { leastHeight, fixed } = least()
    if (fixed) iframe.style.height = `${leastHeight}px`
    const height = fixed ? leastHeight : measureHeight(iframe, parts, leastHeight)
    if (height === null || height === last) return
    last = height
    report(height)
  }
  // At most one measure for each animation frame.
  const schedule = () => {
    if (pending === 0) pending = requestAnimationFrame(measure)
  }
  // The size observer alone is not sufficient: when the content of a `100vh`
  // screen gets smaller, the root keeps the height of the iframe.
  const resize = new view.ResizeObserver(schedule)
  resize.observe(document.documentElement)
  const mutations = new view.MutationObserver(schedule)
  mutations.observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
  // An image or a font that loads later makes a part that scrolls inside a root
  // as tall as the viewport taller, and the root keeps its height.
  document.addEventListener('load', schedule, true)
  document.fonts?.addEventListener('loadingdone', schedule)
  return {
    measure,
    stop: () => {
      resize.disconnect()
      mutations.disconnect()
      document.removeEventListener('load', schedule, true)
      document.fonts?.removeEventListener('loadingdone', schedule)
      if (pending !== 0) cancelAnimationFrame(pending)
      pending = 0
    },
  }
}
