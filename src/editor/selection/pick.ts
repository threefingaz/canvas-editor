import type { Point } from '../canvas/viewport.ts'
import { frameWindowOf } from '../frame-window.ts'
import { cached, groupBy } from '../lists.ts'
import type { Origin } from '../../requests/format.ts'
import { prototypeAttribute, readyAttribute, renderErrorAttribute } from '../../runtime/marks.ts'
import {
  elementOf,
  elementsAt,
  fiberOf,
  hostNode,
  isReactNode,
  sameComponent,
  screenElement,
  siteOf,
  type Fiber,
  type Site,
} from '../locate/fiber.ts'

// From a point of a frame document to the screen element there, and from a
// location and an index to the element again in a new frame document.
//
// The document is that of a frame, thus this module uses no `instanceof` with
// the classes of the editor window. It reads only the members in
// `FrameDocument`, thus the tests give plain objects.

export type FrameDocument = {
  documentElement: { hasAttribute: (name: string) => boolean }
  elementFromPoint: (x: number, y: number) => Element | null
  body: { getElementsByTagName: (name: string) => ArrayLike<Element> } | null
}

// A screen element: its first DOM node, its location (the location part,
// `file:line:column`) and its tag name in the screen file.
export type Hit = { node: Element; loc: string; name: string }

// A screen element with its position among the elements with its location.
export type Picked = Hit & { index: number }

// The element below the pointer, in a frame.
export type Hovered = Hit & { screenId: string }

function elementsOf(document: FrameDocument): Element[] {
  return document.body ? Array.from(document.body.getElementsByTagName('*')) : []
}

// The elements with the location `loc`, in document order of their first DOM
// node. `nodes` are the DOM nodes of the document in document order. An
// element that shares its first node with an inner element counts too.
function instances(nodes: Iterable<Element>, loc: string): Hit[] {
  const result: Hit[] = []
  for (const node of nodes) {
    const element = elementOf(node, loc)
    const site = element && siteOf(element)
    if (site) result.push({ node, loc, name: site.tag })
  }
  return result
}

function hitOf(element: Fiber | null): Hit | null {
  const node = element && hostNode(element)
  const site = element && siteOf(element)
  return node && site ? { node, loc: site.loc, name: site.tag } : null
}

function elementAt(document: FrameDocument, point: Point): Fiber | null {
  return screenElement(fiberOf(document.elementFromPoint(point.x, point.y)))
}

// A screen element (the outer record of its location, see `screenElement`)
// of the frame document, with its index. Null when it has no location,
// renders no node, or its node is not among the nodes of the document.
export function pickElement(document: FrameDocument, element: Fiber | null): Picked | null {
  const hit = hitOf(element)
  if (!hit) return null
  const index = instances(elementsOf(document), hit.loc).findIndex((instance) => instance.node === hit.node)
  return index === -1 ? null : { ...hit, index }
}

// True for a node that the preview hides (see `hiddenBy`).
export type Hidden = (node: Element) => boolean

// A node that the preview hides: the node or one of its parent nodes matches
// `selector`, the selector of the removed elements (`removedSelector`). With
// no selector nothing is hidden.
export function hiddenBy(selector: string | null): (node: { closest: (selector: string) => unknown }) => boolean {
  return (node) => selector !== null && node.closest(selector) !== null
}

// The screen element at a point of the frame document (frame coordinates),
// with no index: for the outline that follows the pointer. Null when the point
// has no node, the node is not in a screen element, or the preview hides the
// first node of the element (a node of a portal is outside the hidden node).
export function hitAt(document: FrameDocument, point: Point, hidden: Hidden): Hit | null {
  const hit = hitOf(elementAt(document, point))
  return hit && !hidden(hit.node) ? hit : null
}

// The screen element at a point of the frame document, with its index: for a
// click that selects it. Null as for `hitAt`.
export function pickAt(document: FrameDocument, point: Point, hidden: Hidden): Picked | null {
  const picked = pickElement(document, elementAt(document, point))
  return picked && !hidden(picked.node) ? picked : null
}

// What a click on a frame does with the selection. `add`: the click is with
// Shift, Ctrl or Cmd. `picked`: the element at the point, or null.
export type Click<T> = { action: 'select' | 'toggle'; picked: T } | { action: 'clear' } | null

// A plain click selects the element, or clears the selection with no element
// there. A click with a modifier adds the element to the selection or takes
// it out (`toggle`), and with no element there it does nothing (null): a
// selection of several elements is not lost by a click next to one.
export function clickSelection<T>(add: boolean, picked: T | null): Click<T> {
  if (picked !== null) return { action: add ? 'toggle' : 'select', picked }
  return add ? null : { action: 'clear' }
}

// The element with the same location and index in the document; null when it
// is gone. The name is read again: an edit can change the tag.
export function findAgain(document: FrameDocument, loc: string, index: number): Picked | null {
  const found = instances(elementsOf(document), loc)[index]
  return found ? { ...found, index } : null
}

// The first DOM node of each element with the location `loc` (each copy that
// the place draws), in document order. Empty when the place draws nothing.
export function nodesAt(document: FrameDocument, loc: string): Element[] {
  return instances(elementsOf(document), loc).map((instance) => instance.node)
}

// A screen element of a frame document: its first DOM node, its site, the
// type of its record (`Fiber.type`), and `index`, its position among the
// elements with its location (the copies of its place), in document order, as
// `instances` counts them and a click gives it. Null for an element that
// repeats the location of an inner element of its node: it is no copy of its
// own.
export type Entry = { node: Element; site: Site; type: unknown; index: number | null }

// Each screen element of the frame document: one entry for each copy of a
// place, in document order of the nodes, inner first for the elements of one
// node. One walk of the document gives the index of each copy.
export function sitesIn(document: FrameDocument): Entry[] {
  const result: Entry[] = []
  const counts = new Map<string, number>()
  for (const node of elementsOf(document)) {
    const seen = new Set<string>()
    for (const element of elementsAt(node)) {
      const site = siteOf(element)
      if (!site) continue
      let index: number | null = null
      if (!seen.has(site.loc)) {
        seen.add(site.loc)
        index = counts.get(site.loc) ?? 0
        counts.set(site.loc, index + 1)
      }
      result.push({ node, site, type: element.type, index })
    }
  }
  return result
}

// Each copy of each place of the document, by location, in the sequence of
// their indexes: `findAgain` for all places at once, in one walk of the
// document.
export function picksByLoc(document: FrameDocument): Map<string, Picked[]> {
  const picks = sitesIn(document).flatMap(({ node, site, index }): Picked[] =>
    index === null ? [] : [{ node, loc: site.loc, name: site.tag, index }],
  )
  return groupBy(picks, (picked) => picked.loc)
}

// The first DOM node of each copy of each place of the document, by location,
// in one walk of the document: `nodesAt` for all places at once.
export function nodesByLoc(document: FrameDocument): Map<string, Element[]> {
  return nodesOfEntries(sitesIn(document))
}

// `nodesByLoc` from the entries of a walk that is there (`sitesIn`): the node
// of each copy of each place, by location, in the sequence of their indexes.
export function nodesOfEntries<N>(entries: readonly { node: N; site: { loc: string }; index: number | null }[]): Map<string, N[]> {
  const result = new Map<string, N[]>()
  for (const { node, site, index } of entries) {
    if (index === null) continue
    const found = result.get(site.loc)
    if (found) found.push(node)
    else result.set(site.loc, [node])
  }
  return result
}

// `nodesByLoc` of each document, read one time for each: for a list of
// elements of more than one frame.
export function locReader(): (document: Document) => Map<string, Element[]> {
  const places = new Map<Document, Map<string, Element[]>>()
  return (document) => cached(places, document, () => nodesByLoc(document))
}

// What "Select all the same" looks for: the tag name of an element in the
// code, its origin, and the type of its record (`Fiber.type`).
export type Like = { tag: string; origin: Origin; type: unknown }

// The `Like` of a screen element (its outer record); null when it has no
// place in the code.
export function likeOf(element: Fiber | null): Like | null {
  const site = element && siteOf(element)
  return site ? { tag: site.tag, origin: site.origin, type: element.type } : null
}

// Each screen element of the document that is the same as `like`, with its
// index, in document order: the same tag name in the code (`Button`,
// `Card.Header`, `div`) and the same origin, and for a `local` element the
// same component (`sameComponent`): an own component `Button` is not the
// `Button` of the library, and two components with one name from two files
// are two (but for two whose functions have the same text, which the editor
// cannot tell apart). An element that the preview hides is left out, and
// still counts for the index of the copies after it. One walk of the
// document gives the indexes (`sitesIn`), not one walk for each match.
// `like` can be of a different frame document.
export function samePicks(document: FrameDocument, like: Like, hidden: Hidden): Picked[] {
  const result: Picked[] = []
  for (const { node, site, type, index } of sitesIn(document)) {
    if (index === null || site.tag !== like.tag || site.origin !== like.origin) continue
    if (site.origin === 'local' && !sameComponent(type, like.type)) continue
    if (!hidden(node)) result.push({ node, loc: site.loc, name: site.tag, index })
  }
  return result
}

// True when the frame shows its screen. The app renders after the `load` event
// of the frame, and its shell before the module of the screen is there:
// `<Prototype />` says when the screen is on the page, or its error
// (`src/runtime/marks.ts`). An app with its own router has no such mark: there
// the first node that React made says it, in each place of the page where the
// app mounts, and `refind` waits for an element of the file that it looks for.
export function screenRendered(document: FrameDocument): boolean {
  const root = document.documentElement
  if (root.hasAttribute(prototypeAttribute)) return root.hasAttribute(readyAttribute) || root.hasAttribute(renderErrorAttribute)
  if (root.hasAttribute(renderErrorAttribute)) return true
  // The walk ends at the root of the app, after the few nodes of the HTML file.
  const nodes = document.body?.getElementsByTagName('*') ?? []
  for (let at = 0; at < nodes.length; at++) if (isReactNode(nodes[at])) return true
  return false
}

// True when only the content of the page says that the screen is there.
const ownRouter = (document: FrameDocument) => !document.documentElement.hasAttribute(prototypeAttribute)

const fileOfLoc = (loc: string) => loc.replace(/:\d+:\d+$/, '')

// The selected element as `refind` reads it.
export type Found = { node: { ownerDocument: unknown; isConnected: boolean }; loc: string; index: number }

export type Refind =
  // The node is still in the current document of its frame.
  | { action: 'keep' }
  // The frame has a new document, but the screen is not rendered yet.
  | { action: 'wait' }
  | { action: 'select'; picked: Picked }
  // The element is gone: it leaves the selection.
  | { action: 'clear' }

// What a selected element does when the document of its frame changes, or
// when the frame document changes inside: a reload of the frame gives a new
// document, and a hot update of the library can render the screen again with
// new nodes. `placeOf` gives the place of the element in the new document:
// the same place for a new render of the same document; after a change of the
// screen file, the place that the anchor pass gives it (`followPlace`), or
// null when it is not certain. The old place is never tried on its own: after
// the agent changed lines above the element, a sibling can be there. The
// element is selected at its place (`picked.loc`), or it leaves the selection
// (the other elements of a group stay). `find` gives the element at a place
// and an index of the document: `refindAll`, the one caller, reads the places
// of the document in one walk for all its elements.
export function refind(
  selected: Found,
  document: FrameDocument,
  placeOf: (loc: string) => string | null,
  find: (loc: string, index: number) => Picked | null,
  hasFile: (file: string) => boolean,
): Refind {
  if (selected.node.ownerDocument === document && selected.node.isConnected) return { action: 'keep' }
  if (!screenRendered(document)) return { action: 'wait' }
  const place = placeOf(selected.loc)
  if (!hasFile(fileOfLoc(selected.loc))) return { action: 'wait' }
  const picked = place === null ? null : find(place, selected.index)
  return picked ? { action: 'select', picked } : { action: 'clear' }
}

// `refind` for each selected element of one frame, in their sequence, with
// one walk of the document for all (`picksByLoc`), and none while each node
// is still in the document. `placeOf` gives the place of an element (`loc`,
// `index`) in the new document.
export function refindAll<S extends Found>(
  selected: readonly S[],
  document: FrameDocument,
  placeOf: (entry: S) => string | null = (entry) => entry.loc,
): Refind[] {
  let picks: Map<string, Picked[]> | null = null
  const find = (loc: string, index: number) => {
    picks ??= picksByLoc(document)
    return picks.get(loc)?.[index] ?? null
  }
  const hasFile = (file: string) => {
    if (!ownRouter(document)) return true
    picks ??= picksByLoc(document)
    return [...picks.keys()].some((loc) => fileOfLoc(loc) === file)
  }
  return selected.map((entry) => refind(entry, document, () => placeOf(entry), find, hasFile))
}

// The place of an element among the element children of its parent node.
export type Siblings = {
  position: number
  count: number
  // The layout of the parent node: the `order` of a preview works only in a
  // flex or grid container.
  container: 'flex' | 'grid' | null
  // True when a sequence edit is possible: the place draws one copy, the
  // element is the outer element of its node, and each element child of the
  // parent node is the first node of a different screen element with the
  // same parent in the code. Then a position among the child nodes is a
  // position among the sibling elements in the code. A list from a `map` is
  // one place in the code, thus its items cannot move.
  movable: boolean
}

function containerOf(display: string): Siblings['container'] {
  if (display.includes('flex')) return 'flex'
  if (display.includes('grid')) return 'grid'
  return null
}

// The computed `display` of an element of a frame, from the frame window.
function computedDisplay(element: Element): string {
  return frameWindowOf(element.ownerDocument)?.getComputedStyle(element).display ?? ''
}

// The location of the outer screen element whose first node is `node`, and
// the location of its parent element in the code. Null when the node is not
// the first node of a screen element, or the element has no parent element.
function outerOf(node: Element): { loc: string; parent: string } | null {
  const outer = elementsAt(node).at(-1)
  const loc = outer && siteOf(outer)?.loc
  const parentElement = outer && screenElement(outer.return)
  const parent = parentElement && siteOf(parentElement)?.loc
  return loc && parent ? { loc, parent } : null
}

// The place of the element with the location `loc` and the first node `node`
// among the element children of its parent node. `copies` is the count of
// copies that the place draws. Null for a node with no parent element.
export function siblingsOf(
  node: Element,
  loc: string,
  copies: number,
  displayOf: (element: Element) => string = computedDisplay,
): Siblings | null {
  const parent = node.parentElement
  if (!parent) return null
  const children = Array.from(parent.children)
  const position = children.indexOf(node)
  if (position === -1) return null
  const outers = children.map(outerOf)
  const own = outers[position]
  const movable =
    copies === 1 &&
    children.length > 1 &&
    own?.loc === loc &&
    outers.every((outer) => outer !== null && outer.parent === own.parent) &&
    new Set(outers.map((outer) => outer?.loc)).size === children.length
  return { position, count: children.length, container: containerOf(displayOf(parent)), movable }
}
