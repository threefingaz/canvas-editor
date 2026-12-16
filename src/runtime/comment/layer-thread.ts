// The thread of the comment layer: the box of the comments of a mark, or of
// one comment that the list of the panel opened. Each comment has its quote,
// its text (a click opens it for a change), the reply of the agent, and a
// discard. A change is written at once; the file of the answer is the file of
// the layer (`saved`).

import type { Fetch } from '../../editor/requests/client.ts'
import { submitKey } from '../../editor/focus.ts'
import { sameComment } from '../../editor/edits/model.ts'
import { quoteText, replyText } from '../../editor/edits/summary.ts'
import { commentText } from '../../editor/inspector/edit.ts'
import { commentLimit, type Edit, type RequestFile } from '../../requests/format.ts'
import { element, iconOf, sizeOf, viewSize } from '../dom.ts'
import type { Size } from '../panel-place.ts'
import type { PrototypeScreen } from '../route.ts'
import { threadAt, threadNow, threadTitle, type PageMark, type Thread } from './comment-model.ts'
import { markRect, type Marks, type MarksRecord } from './layer-marks.ts'
import { changeComment, changeRequest, discardComment, type Change } from './requests-client.ts'

export type ThreadBox = {
  node: HTMLElement
  // Opens the comments of a thread; `reveal`: the element of its first
  // comment goes into the window once its mark is found.
  open: (thread: Thread, reveal: boolean) => void
  close: () => void
  // Follows the marks and the file, in three steps that the layer runs for
  // each part in turn: the content (with the marks of the last pass), the
  // reads, and the place (with the marks of this pass). The place writes no
  // content: it is true when the layer must run one more pass (the marks of
  // this pass would change the thread, or its element scrolls into the
  // window).
  content: () => void
  read: () => ThreadRecord | null
  place: (marks: MarksRecord, record: ThreadRecord | null) => boolean
  isOpen: () => boolean
  // A text of a comment is open for a change.
  editing: () => boolean
  // Puts back the open text of a comment; the thread stays.
  stopEditing: () => void
}

// What a pass of the layer read of the thread: its size and the size of the
// window.
export type ThreadRecord = { size: Size; view: Size }

export type ThreadOptions = {
  screen: PrototypeScreen
  fetch: Fetch
  file: () => RequestFile | null
  // A change was written: the file of the answer.
  saved: (file: RequestFile) => void
  marks: Marks
  // The parts of the layer are placed again in the next animation frame.
  plan: () => void
  // The thread opens: the box of a new comment closes.
  opening: () => void
}

// The path of the trash icon of a discard, on a box of 24 by 24: the lid with
// its handle, and the can with two lines. A trash can, apart from the "×" of
// Close, because a discard deletes the comment.
const trashPath = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'

export function createThread({ screen, fetch, file, saved, marks, plan, opening }: ThreadOptions): ThreadBox {
  const head = element('span', { class: 'title' })
  const close = element('button', { type: 'button', class: 'close', title: 'Close (Esc)', 'aria-label': 'Close the comments' }, ['×'])
  const list = element('ul', { class: 'comments' })
  const error = element('p', { class: 'error', role: 'alert', hidden: '' })
  const node = element('div', { class: 'box thread', role: 'dialog', 'aria-label': 'Comments', hidden: '' }, [
    element('div', { class: 'head' }, [head, close]),
    list,
    error,
  ])

  // The open comments, the comment whose text is open for a change (`base`:
  // the comment as it was when its text opened, `text`: the text in the
  // field), and the comment that the list of the panel opened, whose element
  // goes into the window once its mark is found.
  let thread: Thread | null = null
  let editing: { id: string; text: string; base: Edit } | null = null
  let revealing: string | null = null
  let busy = false
  // The count of the threads that opened and closed: a write says that it
  // failed only in the thread that wrote it.
  let opened = 0
  // The field of the open text with its buttons: the same nodes across the
  // draws of the thread, thus a new file keeps the caret and the undo of the
  // field.
  let editView: { id: string; area: HTMLTextAreaElement; save: HTMLButtonElement; cancel: HTMLButtonElement; nodes: Node[] } | null = null
  // What the thread shows, as a text: it is drawn again only after a change.
  let drawn = ''
  // The thread of the content of this pass (`follow`), and the marks that it
  // followed (`marksKey`); the place reads them and follows nothing.
  let followed: ReturnType<typeof follow> = null
  let followedMarks = ''

  // The comments of the thread, in the order of the file.
  const comments = (): Edit[] => {
    const current = file()
    if (thread === null || current === null) return []
    const ids = thread.ids
    return current.edits.filter((edit) => ids.includes(edit.id) && edit.change.kind === 'comment')
  }

  const showError = (text: string | null) => {
    error.textContent = text ?? ''
    error.hidden = text === null
  }

  // Save is off with no text and during a write, and the field takes no text
  // during a write: the text that the write ends would else be lost.
  const checkEdit = () => {
    if (editView === null) return
    editView.save.disabled = busy || commentText(editView.area.value) === null
    editView.cancel.disabled = busy
    editView.area.readOnly = busy
  }

  // Writes a change of a comment.
  const write = async (change: Change, done: () => void) => {
    if (busy) return
    busy = true
    checkEdit()
    showError(null)
    const writing = opened
    const result = await changeRequest(fetch, screen.id, change)
    busy = false
    checkEdit()
    if (result.status === 'saved') {
      done()
      saved(result.file)
    } else if (opened === writing) showError(`Not saved: ${result.error}`)
  }

  const endEdit = (id: string) => () => {
    if (editing?.id === id) editing = null
  }

  const saveEdit = (id: string, input: string) => {
    const text = commentText(input)
    if (text === null) return
    void write(changeComment(id, text), endEdit(id))
  }

  // The field of the open text of a comment, with Save and Cancel; made once
  // for each open text.
  const editNodes = (id: string, text: string): Node[] => {
    if (editView?.id === id) return editView.nodes
    const area = element('textarea', { 'aria-label': 'Change the comment', maxlength: String(commentLimit), 'data-change': id })
    area.value = text
    area.addEventListener('input', () => {
      if (editing?.id === id) editing.text = area.value
      checkEdit()
    })
    area.addEventListener('keydown', (event) => {
      if (submitKey(event) && !event.isComposing) {
        event.preventDefault()
        saveEdit(id, area.value)
      }
    })
    const save = element('button', { type: 'button', class: 'add', title: 'Save (Ctrl+Enter or Cmd+Enter)' }, ['Save'])
    save.addEventListener('click', () => saveEdit(id, area.value))
    const cancel = element('button', { type: 'button', title: 'Cancel (Esc)' }, ['Cancel'])
    cancel.addEventListener('click', stopEditing)
    editView = { id, area, save, cancel, nodes: [area, element('div', { class: 'foot' }, [cancel, save])] }
    checkEdit()
    return editView.nodes
  }

  const commentItem = (edit: Edit): HTMLElement => {
    const change = edit.change.kind === 'comment' ? edit.change : null
    const parts: Node[] = []
    const quote = quoteText(edit)
    if (quote !== null) parts.push(element('span', { class: 'quote' }, [quote]))
    if (editing?.id === edit.id) parts.push(...editNodes(edit.id, editing.text))
    else {
      const text = element('button', { type: 'button', class: 'text', title: 'Click to change the text', 'data-text': edit.id }, [change?.text ?? ''])
      text.addEventListener('click', () => {
        if (busy) return
        editing = { id: edit.id, text: change?.text ?? '', base: edit }
        showError(null)
        draw()
      })
      parts.push(text)
    }
    if (edit.reply !== undefined) parts.push(element('span', { class: 'reply', 'data-reply': edit.reply.status }, [`${replyText[edit.reply.status]}: ${edit.reply.text}`]))
    const discard = element('button', { type: 'button', class: 'discard', title: 'Discard the comment', 'aria-label': 'Discard the comment' }, [iconOf(trashPath)])
    discard.addEventListener('click', () => void write(discardComment(edit.id), endEdit(edit.id)))
    return element('li', { class: 'comment', 'data-comment': edit.id }, [element('div', { class: 'comment-body' }, parts), discard])
  }

  // What the thread would show now, as a text (`drawn`).
  const shownNow = () => {
    const shown = comments()
    const anchored = thread?.key !== null && marks.list().some((mark) => mark.key === thread?.key)
    return { shown, anchored, text: JSON.stringify([shown, anchored, editing?.id ?? null]) }
  }

  const draw = () => {
    const { shown, anchored, text } = shownNow()
    if (text === drawn) return
    drawn = text
    head.textContent = threadTitle(shown, anchored)
    if (editView !== null && editView.id !== editing?.id) editView = null
    // A field that stays keeps its focus and its selection.
    const kept = editView?.area ?? null
    const focused = kept !== null && (kept.getRootNode() as Document | ShadowRoot).activeElement === kept
    const range = kept === null ? null : ([kept.selectionStart, kept.selectionEnd] as const)
    list.replaceChildren(...shown.map(commentItem))
    const area = editView?.area ?? null
    if (area === null) return
    if (area !== kept) {
      area.focus({ preventScroll: true })
      area.setSelectionRange(area.value.length, area.value.length)
    } else if (focused && range !== null) {
      area.focus({ preventScroll: true })
      area.setSelectionRange(range[0], range[1])
    }
  }

  // Puts back the open text; not during its write, whose failure keeps it.
  const stopEditing = () => {
    if (busy) return
    editing = null
    showError(null)
    draw()
  }

  const closeThread = () => {
    opened += 1
    thread = null
    editing = null
    editView = null
    revealing = null
    drawn = ''
    showError(null)
    node.hidden = true
  }

  // The thread after the marks (`threadNow`): it closes when none of its
  // comments is left. The open text closes when its comment left the thread,
  // or when its text or its reply changed in the file (the canvas, the
  // agent): Save would else write over them (`sameComment`, as the bubble of
  // the canvas).
  const follow = (list: readonly PageMark[]) => {
    if (thread === null) return null
    const now = threadNow(thread, list, file()?.edits ?? [])
    if (now === null) {
      closeThread()
      return null
    }
    thread = now.thread
    if (editing !== null) {
      const id = editing.id
      const current = file()?.edits.find((edit) => edit.id === id)
      if (!now.thread.ids.includes(id) || current === undefined || !sameComment(editing.base, current)) editing = null
    }
    return now
  }

  // The marks as the thread follows them: their keys and their comments.
  const marksKey = (list: readonly PageMark[]) => JSON.stringify(list.map((mark) => [mark.key, mark.ids]))

  // The content of the thread, with the marks of the last pass, before the
  // reads: its size is then the one of its new content.
  const content = () => {
    const list = marks.list()
    followed = follow(list)
    followedMarks = marksKey(list)
    if (followed === null) {
      node.hidden = true
      return
    }
    draw()
    node.hidden = false
  }

  const read = (): ThreadRecord | null => (thread === null ? null : { size: sizeOf(node), view: viewSize() })

  const place = (shown: MarksRecord, record: ThreadRecord | null): boolean => {
    const now = followed
    if (record === null || now === null) return false
    // The marks of this pass can change the thread (a mark that came or
    // went): the place writes no content after the reads, thus the next pass
    // follows them and draws it; its new size places it again there.
    const again = marksKey(shown.marks) !== followedMarks
    const key = now.thread.key
    const anchor = key === null ? null : (shown.marks.find((mark) => mark.key === key)?.rect ?? null)
    if (anchor !== null && key !== null && revealing !== null && now.thread.ids.includes(revealing)) {
      revealing = null
      const target = marks.nodeOf(key)
      const { x, y, height, width } = anchor
      if (target !== undefined && (y + height < 0 || y > record.view.height || x + width < 0 || x > record.view.width)) {
        target.scrollIntoView({ block: 'center', inline: 'nearest' })
        // The next animation frame places the box at the element: an element
        // in a part that does not scroll gives no scroll event. Until then it
        // does not show, thus it does not show at an old place.
        node.hidden = true
        return true
      }
    }
    // A thread of a mark opens at the mark (its place and size in the record
    // of the marks, `markRect`: the marks are placed in the same pass); one
    // with none at the top of the window.
    const mark = anchor === null || key === null ? null : markRect(shown, key)
    const { left, top } = threadAt(mark, record.size, record.view)
    node.style.left = `${left}px`
    node.style.top = `${top}px`
    return again
  }

  close.addEventListener('click', closeThread)

  return {
    node,
    open: (next, reveal) => {
      opening()
      opened += 1
      thread = next
      editing = null
      editView = null
      revealing = reveal ? (next.ids[0] ?? null) : null
      drawn = ''
      showError(null)
      plan()
    },
    close: closeThread,
    content,
    read,
    place,
    isOpen: () => thread !== null,
    editing: () => editing !== null,
    stopEditing,
  }
}
