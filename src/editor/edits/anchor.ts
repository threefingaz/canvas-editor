import { labelOf, type Target } from '../../requests/format.ts'
import { cached } from '../lists.ts'
import { locOf, sameTarget, type Place } from './model.ts'

// The place of an element in the code, before and after a change of its file.
// The target of an edit is a place (file, line, column), with the tag name that
// the code writes there and the text of the element (`label`). After an agent
// changes the file, the lines of the open edits can be wrong. Pure functions
// over the elements of two documents; the rule of when a place is known, and
// which documents can tell it, is in `preview/edit-check.ts`.
//
// - In one version of the code a place is one element: the element at the
//   target with the same tag name and the same label is the element of the edit
//   (`isAt`; an empty label needs only the tag). The sameness of the line says
//   nothing about a different version.
// - Over a change, an element moves with its neighbors (`movedPlace`), from a
//   list of elements that has it to a list of the same combination of the
//   controls after the change; with any doubt there is no place.
//   A look (tag and label) alone never decides where an element is: a removal
//   and a text change in one pass can give a look to a different element. Each
//   move is confirmed by the alignment of the tags and columns of the two
//   documents with no labels (`sureMatches`): the target, and the landmarks
//   next to it, must be at the place that every longest alignment gives them.
//   When the change only removed elements and changed text, style and
//   lines (no move, no added element), the true one-to-one map of the elements
//   that remain is one of the longest alignments, thus a place that all of them
//   agree on is the true one, and the edit never lands on a different element.
//   A move or an added element (a hand edit, a part that renders only now) can
//   make a different alignment the longest one; the checks of `shiftOf` remain,
//   and two cases are known: two elements with the same tag and the same label
//   (or none) that trade places with a landmark between them, and an element
//   that a hand edit replaces with one of the same tag and lines, look like no
//   change, and the edit stays at the place. A file with a repeated structure
//   (two cards with the same elements) can have more than one longest
//   alignment after a removal: the edits there have no place.
// - An edit of the request file comes with no list before. For it alone the
//   one place with its tag and its label is enough (`placeByLook`).

// A screen element of a frame document as the anchor reads it: its place in
// the code, the tag name written there, and its text as a label (`labelOf`),
// read with no preview applied. One entry for each copy of a place.
export type ScreenElement = { file: string; line: number; column: number; tag: string; label: string }

// A line and a column in a screen file.
export type LineColumn = { line: number; column: number }

// The screen element of a place in the code (`Site`) with the text of its
// node (`codeText`): the frames of the canvas and the page of the prototype
// read their elements with it.
export function screenElementOf(site: LineColumn & { file: string; tag: string }, text: string): ScreenElement {
  return { file: site.file, line: site.line, column: site.column, tag: site.tag, label: labelOf(text) }
}

// What the check reads of a target: its place, its tag name and its label.
type Look = Place & Pick<Target, 'tag' | 'label'>

const comparePlaces = (a: LineColumn, b: LineColumn) => a.line - b.line || a.column - b.column

// One element for each place in `file` with a label, by its tag and label;
// the copies of one place are one place. A look with more than one place
// gives null.
function uniqueLooks(elements: readonly ScreenElement[], file: string): Map<string, ScreenElement | null> {
  const result = new Map<string, ScreenElement | null>()
  for (const element of elements) {
    if (element.file !== file || element.label === '') continue
    const look = `${element.tag}\n${element.label}`
    const found = result.get(look)
    if (found === undefined) result.set(look, element)
    else if (found !== null && comparePlaces(found, element) !== 0) result.set(look, null)
  }
  return result
}

// A landmark: the place of an element in the document before, and the lines
// and columns that it moved in the new document.
type Landmark = LineColumn & { lines: number; columns: number }

// A result for two lists of elements and a file, computed one time while the
// lists are there: the check of the edits asks for it again at each change,
// for each edit in each frame.
type Compared<T> = (file: string, previous: readonly ScreenElement[], elements: readonly ScreenElement[]) => T

function comparedOnce<T>(compute: Compared<T>): Compared<T> {
  const cache = new WeakMap<readonly ScreenElement[], WeakMap<readonly ScreenElement[], Map<string, T>>>()
  return (file, previous, elements) => {
    let byElements = cache.get(previous)
    if (!byElements) cache.set(previous, (byElements = new WeakMap()))
    let byFile = byElements.get(elements)
    if (!byFile) byElements.set(elements, (byFile = new Map()))
    return cached(byFile, file, () => compute(file, previous, elements))
  }
}

const landmarksOf = comparedOnce((file, previous, elements): readonly Landmark[] => {
  const now = uniqueLooks(elements, file)
  const result: Landmark[] = []
  for (const [look, before] of uniqueLooks(previous, file)) {
    const after = now.get(look)
    if (!before || !after) continue
    const lines = after.line - before.line
    result.push({ line: before.line, column: before.column, lines, columns: after.column - before.column })
  }
  return result.sort(comparePlaces)
})

// The element at the target: the same place, the same tag name, and the same
// label (an empty label of the target needs only the tag).
export const isAt = (element: ScreenElement, target: Look) =>
  sameTarget(element, target) && element.tag === target.tag && (target.label === '' || element.label === target.label)

// The elements of `file` after `from` and before `to` (no limit for an
// absent one), in the sequence of the code.
function between(elements: readonly ScreenElement[], file: string, from?: LineColumn, to?: LineColumn): ScreenElement[] {
  return elements
    .filter(
      (element) =>
        element.file === file &&
        (!from || comparePlaces(element, from) > 0) &&
        (!to || comparePlaces(element, to) < 0),
    )
    .sort(comparePlaces)
}

export const placeKey = (place: LineColumn) => `${place.line}:${place.column}`

// The places of `file` in the sequence of the code, each with its tag name;
// the copies of one place are one place.
function placesOf(elements: readonly ScreenElement[], file: string): (LineColumn & { tag: string })[] {
  const result = new Map<string, LineColumn & { tag: string }>()
  for (const element of elements) {
    if (element.file !== file) continue
    result.set(placeKey(element), { line: element.line, column: element.column, tag: element.tag })
  }
  return [...result.values()].sort(comparePlaces)
}

const samePlace = (a: LineColumn | undefined, b: LineColumn) => a !== undefined && comparePlaces(a, b) === 0

// The alignment of the places of `file` in `previous` with the places in
// `elements` by their tag name and column, with no labels and no lines: a
// longest sequence of pairs, in the sequence of the code on both sides. For
// each place of `previous` that every longest alignment pairs with the same
// place of `elements`, that place, by `placeKey`. A place that some longest
// alignment leaves out, or pairs with a different place, is not in the map.
const sureMatches = comparedOnce((file, previous, elements): ReadonlyMap<string, LineColumn> => {
  const a = placesOf(previous, file)
  const b = placesOf(elements, file)
  const n = a.length
  const m = b.length
  const width = m + 1
  const same = (i: number, j: number) => a[i].tag === b[j].tag && a[i].column === b[j].column
  // head[i * width + j]: the length of a longest alignment of a[0, i) with
  // b[0, j); tail[i * width + j]: of a[i, n) with b[j, m).
  const head = new Int32Array((n + 1) * width)
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      head[i * width + j] = same(i - 1, j - 1)
        ? head[(i - 1) * width + j - 1] + 1
        : Math.max(head[(i - 1) * width + j], head[i * width + j - 1])
    }
  }
  const tail = new Int32Array((n + 1) * width)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      tail[i * width + j] = same(i, j)
        ? tail[(i + 1) * width + j + 1] + 1
        : Math.max(tail[(i + 1) * width + j], tail[i * width + j + 1])
    }
  }
  const longest = head[n * width + m]
  const result = new Map<string, LineColumn>()
  for (let i = 0; i < n; i++) {
    // The longest alignment that leaves a[i] out, and the places of b that a
    // longest alignment pairs with a[i].
    let without = 0
    const pairs: number[] = []
    for (let j = 0; j <= m; j++) {
      without = Math.max(without, head[i * width + j] + tail[(i + 1) * width + j])
      if (j < m && same(i, j) && head[i * width + j] + 1 + tail[(i + 1) * width + j + 1] === longest) pairs.push(j)
    }
    if (without < longest && pairs.length === 1) {
      const found = b[pairs[0]]
      result.set(placeKey(a[i]), { line: found.line, column: found.column })
    }
  }
  return result
})

// The number of lines that the code around `target` moved from `previous` to
// `elements`, or null when that is not certain. The nearest landmark before the
// target and the nearest landmark after it (the start or the end of the file
// when there is none) moved by the same number of lines and kept their
// columns, and each of them is at the place that every longest alignment
// gives it (`sureMatches`): a landmark whose look went to a different element
// gives null, it is not skipped. The elements between them are the same
// sequence of tags, each at the same column and moved by that number of
// lines; no other place between them has the tag of the target; the element
// at the new place has the tag and the label of the target (an empty label
// needs only the tag); and every longest alignment gives the target that new
// place. An applied removal, a move or an added element between the landmarks
// changes the sequence or the lines. Two elements with the same tag between
// the landmarks can change places with no change of the sequence, thus one of
// them is enough to give null. The labels of the other elements between the
// landmarks can differ: an applied text edit changes them.
function shiftOf(target: Look, previous: readonly ScreenElement[], elements: readonly ScreenElement[]): number | null {
  const landmarks = landmarksOf(target.file, previous, elements)
  // A landmark at the target itself is not a neighbor.
  const before = landmarks.findLast((landmark) => comparePlaces(landmark, target) < 0)
  const after = landmarks.find((landmark) => comparePlaces(landmark, target) > 0)
  if (before?.columns || after?.columns) return null
  if (before && after && before.lines !== after.lines) return null
  const movedPlace = (landmark: Landmark) => ({ line: landmark.line + landmark.lines, column: landmark.column })
  const sure = sureMatches(target.file, previous, elements)
  const confirmed = (landmark?: Landmark) => !landmark || samePlace(sure.get(placeKey(landmark)), movedPlace(landmark))
  if (!confirmed(before) || !confirmed(after)) return null
  const old = between(previous, target.file, before, after)
  if (!old.some((element) => isAt(element, target))) return null
  if (old.some((element) => element.tag === target.tag && !sameTarget(element, target))) return null
  const now = between(elements, target.file, before && movedPlace(before), after && movedPlace(after))
  if (now.length !== old.length) return null
  const lines = before?.lines ?? after?.lines ?? now[0].line - old[0].line
  const same = old.every(
    (element, index) =>
      now[index].tag === element.tag && now[index].column === element.column && now[index].line - element.line === lines,
  )
  if (!same) return null
  // The element at the new place is the one of the target, and the alignment
  // gives the target that place.
  const moved = { ...target, line: target.line + lines }
  if (!now.some((element) => isAt(element, moved))) return null
  return samePlace(sure.get(placeKey(target)), moved) ? lines : null
}

// The place in `elements` of the target, a place of `previous`, after a change of
// its file (`shiftOf`). Null when it is not certain.
export function movedPlace(target: Look, previous: readonly ScreenElement[], elements: readonly ScreenElement[]): LineColumn | null {
  const lines = shiftOf(target, previous, elements)
  return lines === null ? null : { line: target.line + lines, column: target.column }
}

// The one place in `elements` with the tag and the label of the target; null
// with no label, and with none or more than one such place.
export function placeByLook(target: Look, elements: readonly ScreenElement[]): LineColumn | null {
  const found = target.label === '' ? null : uniqueLooks(elements, target.file).get(`${target.tag}\n${target.label}`)
  return found ? { line: found.line, column: found.column } : null
}

// The place in `elements` of the element at `loc` in `previous` (its copy
// `index`, for a place that a list renders more than one time), after a
// change of the screen file: where an edit of that element moves
// (`shiftOf`). Null when the element is not in `previous` or its new place is
// not certain. The selection follows its element with it, thus an open
// comment bubble and the draft of its place follow too.
export function placeAfter(
  loc: string,
  previous: readonly ScreenElement[],
  elements: readonly ScreenElement[],
  index = 0,
): string | null {
  const element = previous.filter((entry) => locOf(entry) === loc)[index]
  const place = element ? movedPlace(element, previous, elements) : null
  return element && place ? locOf({ ...element, ...place }) : null
}

// The place in `elements` of the selected element, the copy `index` of the
// place `loc` in `previous`, after a change of the screen file: the place that
// `placeAfter` gives. When that is not certain, the old place, but only when
// the change moved no element of the file (the same places with the same tags
// in the two documents) and the copy there has the tag of the selected one:
// with its label, or with a new label (the agent changed its text) when the
// old label is at no other place of the file now (two elements that traded
// their texts are not certain). Else null. Siblings often share a column,
// thus after the agent added or removed lines above, a different element can
// be at the old place: it is never taken.
export function followPlace(
  loc: string,
  index: number,
  previous: readonly ScreenElement[],
  elements: readonly ScreenElement[],
): string | null {
  const moved = placeAfter(loc, previous, elements, index)
  if (moved !== null) return moved
  const before = previous.filter((entry) => locOf(entry) === loc)[index]
  const now = elements.filter((entry) => locOf(entry) === loc)[index]
  if (!before || !now || now.tag !== before.tag) return null
  const old = placesOf(previous, before.file)
  const current = placesOf(elements, before.file)
  const unmoved =
    old.length === current.length &&
    old.every((place, at) => comparePlaces(place, current[at]) === 0 && place.tag === current[at].tag)
  if (!unmoved) return null
  if (before.label === '' || now.label === before.label) return loc
  const elsewhere = elements.some(
    (entry) =>
      entry.file === before.file && entry.tag === before.tag && entry.label === before.label && locOf(entry) !== loc,
  )
  return elsewhere ? null : loc
}
