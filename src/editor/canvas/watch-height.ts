import { frameWindowOf, type FrameWindow } from '../frame-window.ts'
import { editAttribute } from '../preview/css.ts'
import { isPreviewStyle, type ChangeRecord } from '../preview/css.ts'
import { hidingParts, measureHeight, partsSelector, scrollCandidates } from './layout.ts'
import { requestMeasure, type RequestMeasure } from './measure-queue.ts'

export type HeightWatch = {
  // Measures the document now.
  measure: () => void
  stop: () => void
}

// Whether a batch of changes of a frame document can change which elements a
// person can scroll (`scrollCandidates`): a node that came or went, or a new
// attribute (no filter: a library switches the overflow through `data-state`,
// `aria-expanded`, `hidden`, `open`, a class or a style). A new text changes
// no overflow. The writes of the preview of the editor (its style element and
// the attribute of its marks) count neither: the preview sets no overflow.
export function candidatesStale(records: Iterable<ChangeRecord>): boolean {
  for (const record of records) {
    if (record.type === 'childList' && !isPreviewStyle(record.target)) return true
    if (record.type === 'attributes' && record.attributeName !== editAttribute) return true
  }
  return false
}

// True for the target of a `load` event that brings styles: a `link` or a
// `style` element (an `@import` in it).
export function loadsStyles(target: unknown): boolean {
  const name = (target as { tagName?: unknown } | null)?.tagName
  return name === 'LINK' || name === 'STYLE'
}

// Keeps the height of an iframe with the content of its document: a measure
// through the queue of the measures (`requestMeasure`, an argument for the
// tests) after each change of the document that can change it. `leastHeight`
// is the least height of the frame. The caller makes the first measure.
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
  leastHeight: number,
  report: (height: number) => void,
  queue: RequestMeasure = requestMeasure,
): HeightWatch {
  let last: number | null = null
  let cancel: (() => void) | null = null
  // The elements that a person can scroll, kept until a change can make a
  // different set (`candidatesStale`): each measure then reads the size of
  // these only, not the computed style of each element.
  let candidates: HTMLElement[] | null = null
  // The parts that scroll inside a root as tall as the viewport; the body can
  // be that part itself (`partsSelector`). The measure calls this only for a
  // document that does not scroll by itself.
  const parts = () => {
    candidates ??= scrollCandidates(
      document.querySelectorAll<HTMLElement>(partsSelector(view.getComputedStyle(document.documentElement).overflowY)),
      (element) => view.getComputedStyle(element),
    )
    return hidingParts(candidates)
  }
  const measure = () => {
    cancel = null
    // The iframe loads a new document (it gets its own watch), or this one
    // lost its window.
    if (iframe.contentDocument !== document || !frameWindowOf(document)) return
    const height = measureHeight(iframe, parts, leastHeight)
    if (height === null || height === last) return
    last = height
    report(height)
  }
  // At most one waiting measure.
  const schedule = () => {
    cancel ??= queue(measure)
  }
  // The size observer alone is not sufficient: when the content of a `100vh`
  // screen gets smaller, the root keeps the height of the iframe.
  const resize = new view.ResizeObserver(schedule)
  resize.observe(document.documentElement)
  const mutations = new view.MutationObserver((records: MutationRecord[]) => {
    if (candidatesStale(records)) candidates = null
    schedule()
  })
  mutations.observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
  // An image or a font that loads later makes a part that scrolls inside a root
  // as tall as the viewport taller, and the root keeps its height. A
  // stylesheet that loads after its element came can set an overflow with no
  // record: the parts are looked for again.
  const loaded = (event: Event) => {
    if (loadsStyles(event.target)) candidates = null
    schedule()
  }
  document.addEventListener('load', loaded, true)
  document.fonts?.addEventListener('loadingdone', schedule)
  return {
    measure,
    stop: () => {
      resize.disconnect()
      mutations.disconnect()
      document.removeEventListener('load', loaded, true)
      document.fonts?.removeEventListener('loadingdone', schedule)
      cancel?.()
      cancel = null
    },
  }
}
