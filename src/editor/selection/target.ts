import type { Target } from '../../requests/format.ts'
import { frameEntryOf } from '../canvas/frame-controls.ts'
import { inLiveFrame } from '../frame-window.ts'
import { targetOf } from '../inspector/edit.ts'
import { elementOf, siteOf, type Site } from '../locate/fiber.ts'
import { codeText } from '../preview/apply.ts'
import type { Member } from './group.ts'
import { locReader, nodesAt } from './pick.ts'
import type { Selected } from './store.ts'

// The target of an edit of the selected element, read from the frame at the
// time of the edit: the count of copies and the text can change. The tag of
// the first DOM node is the `element`, and the label is the text as the code
// renders it: a text edit of the preview does not change the label, thus the
// edit is found again after a reload. The caller gives the width of the frame
// to the edit; this module imports no screen list. `copies`: the count of
// the copies of the place, when the caller has it (a group counts the copies
// of all its places in one walk of each document).
export function selectionTarget(
  selected: Pick<Selected, 'node' | 'loc'>,
  site: Site,
  copies: number = nodesAt(selected.node.ownerDocument, selected.loc).length,
): Target {
  return targetOf(site, selected.node.tagName.toLowerCase(), Math.max(copies, 1), codeText(selected.node))
}

// The place in the code of each element of a selection, in their sequence;
// null for an element with none.
export function selectionSites(selected: readonly Pick<Selected, 'node' | 'loc'>[]): (Site | null)[] {
  return selected.map((entry) => {
    const element = elementOf(entry.node, entry.loc)
    return element && siteOf(element)
  })
}

// The members of a group for its edits (`groupChanges`), in the sequence of
// the selection: the index of a member is the index of its element. The
// targets are read from the frames at the time of the edit. Null when the
// group is not whole, thus it takes no edit: an element with no place in the
// code (`sites`, of `selectionSites`), one that is not in a live frame, or a
// screen that left the list (`screens`).
export function groupMembers(
  selected: readonly Selected[],
  sites: readonly (Site | null)[],
  screens: readonly { id: string; file: string; width: number }[],
): Member[] | null {
  const placed = selected.flatMap((entry, index) => {
    const site = sites[index]
    const screen = frameEntryOf(screens, entry.screenId)
    return site && screen && inLiveFrame(entry.node) ? [{ selected: entry, site, screen }] : []
  })
  if (placed.length !== selected.length) return null
  // The copies of the places are counted in one walk of each document
  // (`locReader`), not in one walk for each element (50 elements of a large
  // screen cost about 40 ms so, measured).
  const byLoc = locReader()
  return placed.map(({ selected: entry, site, screen }) => ({
    screenId: screen.id,
    screenFile: screen.file,
    loc: entry.loc,
    width: screen.width,
    target: selectionTarget(entry, site, byLoc(entry.node.ownerDocument).get(entry.loc)?.length ?? 0),
  }))
}
