// The box of a new comment of the comment layer, at the selected elements: an
// outline of each of them, a title, the quote of a selected text, the field
// with the draft of the places, and Add, which writes one comment for each
// place in the code in one write.

import type { Fetch } from '../../editor/requests/client.ts'
import { submitKey } from '../../editor/focus.ts'
import { quoted } from '../../editor/edits/summary.ts'
import { commentText } from '../../editor/inspector/edit.ts'
import { elementOf, siteOf, type Site } from '../../editor/locate/fiber.ts'
import { unionOf } from '../../editor/selection/geometry.ts'
import { nodesByLoc, type Picked } from '../../editor/selection/pick.ts'
import { selectionTarget } from '../../editor/selection/target.ts'
import { commentLimit, type RequestFile, type Target } from '../../requests/format.ts'
import { declaredState, type ControlStore } from '../controls.ts'
import { element, rectOf, setBox, sizeOf, viewSize, type Rect } from '../dom.ts'
import type { Size } from '../panel-place.ts'
import type { PrototypeScreen } from '../route.ts'
import { afterSend, boxEntries, boxPlace, boxTitle, noWidthError, openedBox, pageComments, pageDraftKey, pageWidth, targetsNow } from './comment-model.ts'
import { addComments, changeRequest } from './requests-client.ts'

// The drafts of new comments by place (`pageDraftKey`), while the page lives:
// a second start of the mode finds them.
const drafts = new Map<string, string>()

// A selected element of the box: the element, its place in the code, and its
// target at the time of the selection (used when the app took its node out
// since); null until it is read.
type BoxEntry<T extends Target | null = Target> = { picked: Picked; site: Site; target: T }

// The box: its elements, in the sequence of the selection, the key of its
// draft, the selected text of its element that the comment is about, and the
// ids of the comments of a write of its text whose answer did not come
// (`pageComments`; none after a change of the text).
type Open = { entries: BoxEntry[]; key: string; quote?: string; ids: readonly string[] }

// What a pass of the layer read of the box: the rectangles of its elements on
// the page, its size and the size of the window.
export type BoxRecord = { rects: Rect[]; size: Size; view: Size }

export type CommentBox = {
  // The box itself, and the parent of the outlines of its elements.
  node: HTMLElement
  outlines: HTMLElement
  // Opens the box for the elements; with none that has a place in the code,
  // closes it. An element that the box has already keeps its entry. `quote`:
  // the selected text of the element; a click or a rectangle gives none.
  open: (elements: readonly Picked[], quote?: string) => void
  close: () => void
  // The outlines and the box at the elements, in each animation frame, in
  // three steps that the layer runs for each part in turn: its content (the
  // box shows or hides), the reads, and the places.
  content: () => void
  read: () => BoxRecord | null
  place: (record: BoxRecord | null) => void
  // The selected elements, in the sequence of the selection.
  selected: () => Picked[]
  isOpen: () => boolean
}

export type BoxOptions = {
  screen: PrototypeScreen
  controls: ControlStore
  fetch: Fetch
  // A comment was written: the file of the answer.
  saved: (file: RequestFile) => void
  // The box opens: the thread closes.
  opening: () => void
}

// The target of each selected element now (`targetsNow`).
function targetsOf<T extends Target | null>(entries: readonly BoxEntry<T>[]) {
  return targetsNow(entries, () => nodesByLoc(document), selectionTarget)
}

export function createBox({ screen, controls, fetch, saved, opening }: BoxOptions): CommentBox {
  const outlines = element('div', { class: 'chosen-list' })
  const title = element('span', { class: 'title' })
  const quoteNode = element('span', { class: 'quote', hidden: '' })
  const close = element('button', { type: 'button', class: 'close', title: 'Close (Esc)', 'aria-label': 'Close' }, ['×'])
  const field = element('textarea', { 'aria-label': 'Comment for the agent', placeholder: 'Make this a table', maxlength: String(commentLimit) })
  const error = element('p', { class: 'error', role: 'alert', hidden: '' })
  const add = element('button', { type: 'button', class: 'add', title: 'Add (Ctrl+Enter or Cmd+Enter)', disabled: '' }, ['Add'])
  const node = element('div', { class: 'box', role: 'dialog', 'aria-label': 'New comment', hidden: '' }, [
    element('div', { class: 'head' }, [title, close]),
    quoteNode,
    field,
    error,
    element('div', { class: 'foot' }, [add]),
  ])

  let open: Open | null = null
  let busy = false

  // Shows or hides the box; with it closed, its outlines go.
  const content = () => {
    node.hidden = open === null
    if (open === null) outlines.replaceChildren()
  }

  // The rectangles of the selected elements that are still on the page, the
  // size of the box and of the window; null with the box closed.
  const read = (): BoxRecord | null =>
    open === null
      ? null
      : { rects: open.entries.flatMap(({ picked }) => (picked.node.isConnected ? [rectOf(picked.node)] : [])), size: sizeOf(node), view: viewSize() }

  const place = (record: BoxRecord | null) => {
    if (record === null) return
    // An outline for each selected element that is still on the page.
    const { rects } = record
    while (outlines.children.length > rects.length) outlines.lastElementChild?.remove()
    while (outlines.children.length < rects.length) outlines.append(element('div', { class: 'chosen' }))
    rects.forEach((rect, index) => setBox(outlines.children[index] as HTMLElement, rect))
    // With no element on the page the box keeps its last place.
    const anchor = unionOf(rects)
    if (anchor === null) return
    const { left, top } = boxPlace(anchor, record.size, record.view)
    node.style.left = `${left}px`
    node.style.top = `${top}px`
  }

  // The three steps at once, for a change of the box itself (an open, a
  // close): the field takes the focus only when the box shows.
  const placeNow = () => {
    content()
    place(read())
  }

  const showError = (text: string | null) => {
    error.textContent = text ?? ''
    error.hidden = text === null
  }

  const checkText = () => {
    add.disabled = busy || commentText(field.value) === null
    // A text typed during the write would go with the draft that it ends.
    field.readOnly = busy
  }

  const closeBox = () => {
    open = null
    showError(null)
    placeNow()
  }

  const openBox = (elements: readonly Picked[], quote?: string) => {
    opening()
    const placed = boxEntries<Picked, BoxEntry<Target | null>>(open?.entries ?? [], elements, (picked) => {
      const record = elementOf(picked.node, picked.loc)
      const site = record && siteOf(record)
      return site ? { picked, site, target: null } : null
    })
    const targets = targetsOf(placed)
    const entries = placed.flatMap((entry, index): BoxEntry[] => {
      const target = targets[index]
      return target === null ? [] : [{ ...entry, target }]
    })
    if (entries.length === 0) {
      closeBox()
      return
    }
    const key = pageDraftKey(
      screen.id,
      entries.map(({ picked }) => picked.loc),
    )
    const { field: text, ids, same } = openedBox(open, key, quote, drafts.get(key))
    open = quote === undefined ? { entries, key, ids } : { entries, key, quote, ids }
    title.textContent = boxTitle(entries.map(({ picked }) => picked.name))
    quoteNode.textContent = quote === undefined ? '' : quoted(quote)
    quoteNode.hidden = quote === undefined
    if (text !== null) field.value = text
    if (!same) showError(null)
    checkText()
    placeNow()
    field.focus({ preventScroll: true })
  }

  const send = async () => {
    const text = commentText(field.value)
    if (open === null || text === null || busy) return
    const width = pageWidth(screen)
    if (width === null) {
      showError(noWidthError)
      return
    }
    const sending = open
    const targets = targetsOf(sending.entries)
    // One comment for each place in the code, in one write.
    const edits = pageComments(
      sending.entries.map(({ picked }, index) => ({ loc: picked.loc, target: targets[index] })),
      {
        screen: screen.id,
        width,
        state: declaredState(controls.state(), controls.controls()),
        text,
        quote: sending.quote,
      },
      sending.ids,
    )
    // A second Add of the same text after a write with no answer writes the
    // same comments, and the file gets no second copy.
    sending.ids = edits.map((edit) => edit.id)
    busy = true
    checkText()
    const result = await changeRequest(fetch, screen.id, addComments(edits))
    busy = false
    const after = afterSend(sending, open, result.status === 'saved')
    if (after.dropDraft) drafts.delete(sending.key)
    if (after.close) {
      field.value = ''
      closeBox()
    }
    if (result.status === 'saved') saved(result.file)
    else if (after.error) showError(`Not saved: ${result.error}. The text stays here.`)
    checkText()
  }

  field.addEventListener('input', () => {
    if (open !== null) {
      // A new text is a new comment.
      open.ids = []
      if (field.value === '') drafts.delete(open.key)
      else drafts.set(open.key, field.value)
    }
    checkText()
  })
  field.addEventListener('keydown', (event) => {
    if (submitKey(event) && !event.isComposing) {
      event.preventDefault()
      void send()
    }
  })
  add.addEventListener('click', () => void send())
  close.addEventListener('click', closeBox)

  return {
    node,
    outlines,
    open: openBox,
    close: closeBox,
    content,
    read,
    place,
    selected: () => open?.entries.map(({ picked }) => picked) ?? [],
    isOpen: () => open !== null,
  }
}
