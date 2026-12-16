import { screenElementOf, type ScreenElement } from '../edits/anchor.ts'
import type { Site } from '../locate/fiber.ts'
import { nodesOfEntries, sitesIn } from '../selection/pick.ts'
import { codeText } from './apply.ts'
import { editAttribute, isPreviewStyle, previewAttribute, type ChangeRecord } from './css.ts'

// One walk of each frame document (`sitesIn`), kept until a change that can
// give it new sites or texts, and shared by each reader of the document: the
// check of the edits and the selection (`screenElementsOf`), the preview
// (`applyPreview`) and the measure of the rectangles (`useMeasureRects`). The
// readers derive their form from it once, when they first ask for it. Each
// observer of a document drops it for a batch that `elementsStale` names; a
// batch of the inline styles only (an app that animates them) and the writes
// of the preview keep it.

// The attributes whose change keeps the walk: an inline style, and the marks
// of the preview.
const keptAttributes: ReadonlySet<string | null | undefined> = new Set(['style', editAttribute, previewAttribute])

// True when a batch of records can change the elements of a document: a node
// that comes or goes (`childList`), a new text (`characterData`, which
// `codeText` reads), or an attribute other than an inline style and the marks
// of the preview. React keeps a host node when the elements of a ternary have
// the same type at the same place, and then a new place in the code comes
// with new attributes (a class, a variant) and no new node; a change of the
// props of an element that changes no attribute is not seen. The text of the
// style element of the preview keeps it too.
export function elementsStale(records: Iterable<ChangeRecord>): boolean {
  for (const record of records) {
    if (record.type === 'attributes') {
      if (!keptAttributes.has(record.attributeName)) return true
    } else if (!isPreviewStyle(record.target)) return true
  }
  return false
}

// The options of each observer of a frame document that keeps the walk: each
// attribute, with no filter, because a batch of a class or a variant only is
// the one sign of a node that React kept for a different place, and an
// observer that never gets such a record cannot drop the walk. With Preview on
// the measure observes nothing, and the observer of the preview is the one
// that sees it.
export const documentChanges: MutationObserverInit = {
  childList: true,
  subtree: true,
  characterData: true,
  attributes: true,
}

// One entry of a walk: the first node of an element, its site and its index
// among the copies of its place (`Entry` of `pick.ts`).
export type WalkEntry = { node: Element; site: Site; index: number | null }

// The walk of one document and the forms derived from it, each made once.
export type Walk = {
  entries: readonly WalkEntry[]
  elements: () => ScreenElement[]
  places: () => Map<string, Element[]>
}

const walks = new WeakMap<object, Walk>()

const elementOfEntry = ({ node, site }: WalkEntry): ScreenElement => screenElementOf(site, codeText(node))

// The walk of a frame document, made with `walk` at its first reading and
// again after `dropWalk`. `elementOf` gives the screen element of an entry;
// the two are arguments for the tests.
export function walkOf(
  document: Document,
  walk: (document: Document) => readonly WalkEntry[] = sitesIn,
  elementOf: (entry: WalkEntry) => ScreenElement = elementOfEntry,
): Walk {
  let found = walks.get(document)
  if (!found) {
    const entries = walk(document)
    let elements: ScreenElement[] | null = null
    let places: Map<string, Element[]> | null = null
    found = {
      entries,
      elements: () => (elements ??= entries.map(elementOf)),
      places: () => (places ??= nodesOfEntries(entries)),
    }
    walks.set(document, found)
  }
  return found
}

// The document changed (`elementsStale`): the next reading walks it again.
export function dropWalk(document: Document): void {
  walks.delete(document)
}

// The screen elements of a frame document. The selection reads them too, to
// follow its element to a new place (`followPlace`).
export function screenElementsOf(document: Document): ScreenElement[] {
  return walkOf(document).elements()
}
