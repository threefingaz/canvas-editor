import { stateText, type State } from '../../runtime/state.ts'
import { showsEdit, type FramePage, type KnownControls } from '../canvas/frame-controls.ts'
import { isAt, movedPlace, placeByLook, placeKey, type LineColumn, type ScreenElement } from '../edits/anchor.ts'
import { isPlaced, locOf, type Item, type PlacedEdit } from '../edits/model.ts'

// Keeps each open edit of a screen on its element, over the frames of the
// screen and over the changes of its code. An element can show in one
// combination of the controls only, or at one width only, and the frames load
// again each in its own time. Four rules:
//
// 1. A frame counts with what its page shows (`FramePage`), never with its id,
//    and only while it is read: it has the code of now and the elements of its
//    screen. A frame that is mounted and not read says nothing, and nothing
//    says it in its place.
// 2. What is known of an edit is its `Proof`: in one version of its file the
//    edit was at its place, and these lists of elements had it there, each with
//    the combination and the width of its frame. In that version the place is
//    certain, whatever shows now.
// 3. In a later version the old place proves nothing. The edit moves only from
//    a list of its proof to a list of the same combination and width in the new
//    version (`movedPlace`): the place of an element in the code is the same in
//    each frame, thus each frame that had the element can tell where it went.
// 4. Only the frames of the edit itself (its combination at its width) can say
//    that its element is gone, when each of them is read. Until then an edit
//    with no certain place has the mark `waits`. The canvas has such a frame
//    for each open edit (`statesOfEdits`, `withEditStates`), thus no edit waits
//    for good; the view of one frame has only one, and the others wait there.
//
// The result is for the worst case first: an edit is never on a different
// element with no mark; then it is not marked stale when its element is there;
// and to wait is the mildest. The price of waiting: no preview, and the request
// file has the old place.
//
// An edit of the request file comes with no list. The editor takes the word of
// the file for the code that it has then: the element at the place, with its
// tag and label, is the one of the edit; else, in a frame of the edit, the one
// element with its look (`placeByLook`), because the code can have changed while
// the editor was closed. After a change of its file only the second one is
// left. A removal has no look, and neither has an element with no text: a
// different one that looks the same would be hidden or changed. A look that its
// own frame did not have is not looked for in a later version: an element that
// comes with it then is a new one.

// What is known of the place `loc` of an edit. `old`: its file changed since
// then. `lists`: the elements of the frames that had it there, by combination
// and width, the last list that had it (an element can leave the page for a
// time); empty while only the request file says the place.
// `missed`: in the code of now the frames of the edit do not have it. `lost`:
// they did not have it in an older one, and no list did; or it is not certain of
// which code the place is.
type Proof = {
  loc: string
  file: string
  old: boolean
  lists: Map<string, readonly ScreenElement[]>
  missed: boolean
  lost: boolean
}

// A place in the code of now that no list has yet.
const newProof = (loc: string, file: string): Proof => ({ loc, file, old: false, lists: new Map(), missed: false, lost: false })

// A frame of a screen that is mounted.
type Part<D> = {
  // The width at which the app renders in it.
  width: number
  // Null before its first document.
  document: D | null
  // What the document showed at its last reading: both are null before it, and
  // while the frame shows a different screen or an error.
  elements: readonly ScreenElement[] | null
  page: FramePage | null
  // The files that changed since the document loaded; null for a change of a
  // file that is not known.
  behind: ReadonlySet<string | null>
}

const touches = (files: ReadonlySet<string | null>, file: string) => files.has(null) || files.has(file)

// A frame as an edit sees it. `key`: its combination and its width. `own`: they
// are the ones of the edit. `elements`: null while the frame is not read.
type Seen = { key: string; own: boolean; elements: readonly ScreenElement[] | null }

const keyOf = (width: number, state: State) => `${width}\n${stateText(state)}`

const has = (elements: readonly ScreenElement[] | null, target: PlacedEdit['target']) => elements?.some((element) => isAt(element, target)) ?? false

// The place of an edit in the code of now; `gone` when its element is not
// there, `waits` when no frame can tell.
function decide({ target, change }: PlacedEdit, proof: Proof, frames: readonly Seen[]): LineColumn | 'gone' | 'waits' {
  const own = frames.filter((frame) => frame.own)
  const read = own.length > 0 && own.every((frame) => frame.elements !== null)
  if (!proof.old) {
    if (frames.some(({ elements }) => has(elements, target))) return target
    if (proof.lists.size > 0) return read ? 'gone' : target
  } else {
    const places = new Map<string, LineColumn>()
    for (const { key, elements } of frames) {
      const before = proof.lists.get(key)
      const place = before && elements && movedPlace(target, before, elements)
      if (place) places.set(placeKey(place), place)
    }
    if (places.size === 1) return [...places.values()][0]
  }
  if (!read) return proof.missed ? 'gone' : 'waits'
  // The look is only for an edit that no list ever had: a list that had the
  // element and cannot tell where it went is a reason to doubt, and an element
  // of a different state can look the same.
  if (proof.lists.size > 0 || proof.lost || change.kind === 'remove') return 'gone'
  return placeByLook(target, own.flatMap(({ elements }) => elements ?? [])) ?? 'gone'
}

// The part of the edits store that the check reads and writes.
export type CheckedStore = {
  screens: () => Readonly<Record<string, unknown>>
  get: (screenId: string) => Item[]
  mark: (screenId: string, id: string, stale: boolean, waits?: boolean) => void
  retarget: (screenId: string, id: string, line: number, column: number) => void
  subscribe: (listener: () => void) => void
}

export type EditCheck<D> = {
  // The canvas has a frame of the screen; it has no document yet. `width`: the
  // one at which the app renders in it.
  mount: (screenId: string, frameId: string, width: number) => void
  // The frame has this document. The same one again changes nothing.
  attach: (screenId: string, frameId: string, document: D) => void
  // The frame is gone. What it proved stays.
  detach: (screenId: string, frameId: string) => void
  // The frame does not show its screen: with Preview on, a link went to a
  // different one, or the screen failed.
  leave: (screenId: string, frameId: string) => void
  // The frame shows `elements` as `page`: each edit of the screen gets its place
  // and its marks. True when the edits can have a preview in this frame now: it
  // has the code of now, and the check changed no edit.
  check: (screenId: string, frameId: string, elements: readonly ScreenElement[], page: FramePage) => boolean
  // The code of the screens changed in `file` (null when it is not known), and
  // their frames load again. `screenIds` is null for each screen.
  outdate: (screenIds: readonly string[] | null, file?: string | null) => void
}

export function createEditCheck<D extends object>(store: CheckedStore, knownOf: (screenId: string) => KnownControls | undefined): EditCheck<D> {
  // The proofs are by the id of the edit: the one of its place, and the one that
  // it moved from in the same code, for a request file that still has the old
  // place. They stay when the edit goes: an undo can bring it back.
  const screens = new Map<string, { parts: Map<string, Part<D>>; proofs: Map<string, Proof[]> }>()
  // `behind` of each document: a frame with a new width is mounted again with
  // the document that it has, which can still show the code before a change.
  const behindOf = new WeakMap<D, Part<D>['behind']>()
  const screenOf = (id: string) => {
    let screen = screens.get(id)
    if (!screen) screens.set(id, (screen = { parts: new Map(), proofs: new Map() }))
    return screen
  }

  const seenBy = (screenId: string, edit: PlacedEdit) => {
    const known = knownOf(screenId)
    return [...screenOf(screenId).parts].map(([id, { width, page, elements, behind }]) => ({
      key: page ? keyOf(width, page.state) : '',
      own: width === edit.width && showsEdit(edit, id, page ?? undefined, known),
      elements,
      behind,
    }))
  }

  // The proof of an edit, made when it has none. Such an edit is new: it came
  // from the request file, or the user made it now, in a frame that can still
  // show the code before a change. Each edit gets its proof when it comes into
  // the store (below), thus it is of the code of that time, also when no frame
  // is read yet or the user discards the edit and an undo brings it back later.
  const ensureProof = (screenId: string, edit: PlacedEdit): Proof => {
    const { proofs } = screenOf(screenId)
    const { target } = edit
    const loc = locOf(target)
    const last = proofs.get(edit.id)?.find((proof) => proof.loc === loc)
    if (last) return last
    const proof = newProof(loc, target.file)
    const made = seenBy(screenId, edit).filter((frame) => frame.own && has(frame.elements, target))
    proof.old = made.some((frame) => touches(frame.behind, target.file))
    // Two frames with the same combination (the person went to it in one page)
    // and a different code: nothing says which one the place is of.
    if (proof.old && new Set(made.map(({ elements }) => JSON.stringify(elements))).size > 1) proof.lost = true
    else for (const { key, elements } of made) proof.lists.set(key, elements!)
    proofs.set(edit.id, [proof])
    return proof
  }

  const checkEdit = (screenId: string, edit: PlacedEdit) => {
    const { proofs } = screenOf(screenId)
    const { id, target } = edit
    const proof = ensureProof(screenId, edit)
    const frames = seenBy(screenId, edit).map((frame) => (frame.behind.size > 0 ? { ...frame, elements: null } : frame))
    const result = decide(edit, proof, frames)
    if (result === 'gone' || result === 'waits') {
      if (result === 'gone') proof.missed = true
      store.mark(screenId, id, result === 'gone', result === 'waits')
      return
    }
    const { line, column } = result
    const now = { ...target, line, column }
    const loc = locOf(now)
    const same = !proof.old && loc === proof.loc
    const found = same ? proof : newProof(loc, target.file)
    found.missed = false
    for (const { key, elements } of frames) if (elements && has(elements, now)) found.lists.set(key, elements)
    if (!same) proofs.set(id, loc === proof.loc ? [found] : [found, proof])
    // The new place first: a mark is cleared on the moved item.
    store.retarget(screenId, id, line, column)
    store.mark(screenId, id, false)
  }

  const placed = (screenId: string) => store.get(screenId).flatMap(({ edit }) => (isPlaced(edit) ? [edit] : []))

  store.subscribe(() => {
    for (const id of Object.keys(store.screens())) for (const edit of placed(id)) ensureProof(id, edit)
  })

  return {
    mount: (screenId, frameId, width) => {
      screenOf(screenId).parts.set(frameId, { width, document: null, elements: null, page: null, behind: new Set() })
    },
    attach: (screenId, frameId, document) => {
      const { parts } = screenOf(screenId)
      const last = parts.get(frameId)
      if (!last || last.document === document) return
      parts.set(frameId, { ...last, document, elements: null, page: null, behind: behindOf.get(document) ?? new Set() })
    },
    detach: (screenId, frameId) => {
      screens.get(screenId)?.parts.delete(frameId)
    },
    leave: (screenId, frameId) => {
      const part = screens.get(screenId)?.parts.get(frameId)
      if (part) Object.assign(part, { elements: null, page: null })
    },
    check: (screenId, frameId, elements, page) => {
      const part = screens.get(screenId)?.parts.get(frameId)
      if (!part) return false
      // A page with no element of the code says nothing about the edits.
      Object.assign(part, elements.length > 0 ? { elements, page } : { elements: null, page: null })
      const items = store.get(screenId)
      if (part.behind.size > 0) return false
      for (const edit of placed(screenId)) checkEdit(screenId, edit)
      return store.get(screenId) === items
    },
    outdate: (screenIds, file = null) => {
      for (const id of screenIds ?? [...screens.keys()]) {
        const { parts, proofs } = screenOf(id)
        for (const part of parts.values()) {
          if (part.document === null) continue
          part.behind = new Set([...part.behind, file])
          behindOf.set(part.document, part.behind)
        }
        for (const [editId, [proof]] of proofs) {
          // The one that it moved from goes.
          proofs.set(editId, [proof])
          if (file !== null && file !== proof.file) continue
          proof.old = true
          proof.lost ||= proof.missed && proof.lists.size === 0
          proof.missed = false
        }
      }
    },
  }
}
