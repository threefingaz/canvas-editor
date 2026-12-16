// The numbered marks of the comment layer: one button at the top right corner
// of each element with comments of the combination that the page shows
// (`pageMarks`). A click on a mark opens its comments (`open`).

import { targetNodes } from '../../editor/canvas/screen-rects.ts'
import { pinSize } from '../../editor/comments/pins.ts'
import { isPlaced, locOf } from '../../editor/edits/model.ts'
import { codeText } from '../../editor/preview/apply.ts'
import type { RequestFile } from '../../requests/format.ts'
import { declaredState, type ControlStore } from '../controls.ts'
import { element, rectOf, sizeOf, type Rect } from '../dom.ts'
import type { Size } from '../panel-place.ts'
import { markPlace, markRectOf, pageElementOf, pageMarks, shownComments, type PageMark, type Thread } from './comment-model.ts'

// What a pass of the layer read of the marks: the marks, and the size of the
// node of each mark that is drawn already (a new mark has the size of a pin).
export type MarksRecord = { marks: readonly PageMark[]; sizes: ReadonlyMap<string, Size> }

export type Marks = {
  // The parent of the marks.
  node: HTMLElement
  // Reads the marks (the places of the comments only when they are stale,
  // `stale`) and the sizes of their nodes; writes nothing.
  read: () => MarksRecord
  // Draws the marks of a record at their elements; true when a mark got a
  // new node or a new text, thus a new size: the thread of a mark is placed
  // again in the next pass.
  place: (record: MarksRecord) => boolean
  // The places of the comments, and the texts of their elements, are read
  // again at the next `read`: after a change of the document, of the
  // controls or of the file. A scroll reads them not: the walk reads each
  // element of the page.
  stale: () => void
  // The marks of the last `read`.
  list: () => readonly PageMark[]
  // The first copy of the place of a mark on the page.
  nodeOf: (key: string) => Element | undefined
}

// The rectangle of the mark of a key in a record (`markRectOf`), null when
// the record has no such mark.
export function markRect(record: MarksRecord, key: string): Rect | null {
  const mark = record.marks.find((entry) => entry.key === key)
  return mark === undefined ? null : markRectOf(mark.rect, record.sizes.get(key) ?? { width: pinSize, height: pinSize })
}

export type MarksOptions = {
  controls: ControlStore
  // The request file of the screen now.
  file: () => RequestFile | null
  open: (thread: Thread) => void
}

export function createMarks({ controls, file, open }: MarksOptions): Marks {
  const node = element('div', { class: 'marks' })
  // The first copy of the place of each comment that the page shows.
  let nodes: Map<string, Element> | null = null
  let stale = true
  let marks: PageMark[] = []
  const markNodes = new Map<string, HTMLButtonElement>()
  // The text of the element of each place (`codeText`), until `stale`: it
  // reads the text of each node below the element.
  const texts = new Map<Element, string>()
  const textOf = (target: Element) => {
    let text = texts.get(target)
    if (text === undefined) {
      text = codeText(target)
      texts.set(target, text)
    }
    return text
  }

  const read = (): MarksRecord => {
    const current = file()
    const items = current === null ? [] : shownComments(current.edits, declaredState(controls.state(), controls.controls()))
    if (stale) {
      nodes = items.some((item) => isPlaced(item.edit)) ? targetNodes(document, items, (item) => isPlaced(item.edit)) : null
      texts.clear()
      stale = false
    }
    marks = pageMarks(items, (target) => {
      const loc = locOf(target)
      return pageElementOf(nodes?.get(loc), loc, textOf, rectOf)
    })
    const sizes = new Map<string, Size>()
    for (const mark of marks) {
      const markNode = markNodes.get(mark.key)
      if (markNode !== undefined) sizes.set(mark.key, sizeOf(markNode))
    }
    return { marks, sizes }
  }

  const place = ({ marks: shown }: MarksRecord): boolean => {
    let resized = false
    const keys = new Set(shown.map((mark) => mark.key))
    for (const [key, markNode] of markNodes) {
      if (keys.has(key)) continue
      markNode.remove()
      markNodes.delete(key)
    }
    for (const mark of shown) {
      let markNode = markNodes.get(mark.key)
      if (markNode === undefined) {
        const key = mark.key
        markNode = element('button', { type: 'button', class: 'mark' })
        markNode.addEventListener('click', () => {
          const now = marks.find((entry) => entry.key === key)
          if (now !== undefined) open({ key, ids: now.ids })
        })
        markNodes.set(key, markNode)
        node.append(markNode)
        resized = true
      }
      // The number, and the count of the comments when there is more than one.
      const more = mark.ids.length > 1 ? `·${mark.ids.length}` : null
      if (markNode.textContent !== `${mark.number}${more ?? ''}`) {
        markNode.replaceChildren(String(mark.number), ...(more === null ? [] : [element('span', { class: 'more' }, [more])]))
        resized = true
      }
      markNode.title = mark.title
      markNode.setAttribute('aria-label', mark.title)
      markNode.toggleAttribute('data-replied', mark.replied)
      markNode.setAttribute('data-mark', String(mark.number))
      const { left, top } = markPlace(mark.rect)
      markNode.style.left = `${left}px`
      markNode.style.top = `${top}px`
    }
    return resized
  }

  return {
    node,
    read,
    place,
    stale: () => {
      stale = true
    },
    list: () => marks,
    nodeOf: (key) => nodes?.get(key),
  }
}
