import type { Edit, Target } from '../../requests/format.ts'
import { counted } from '../../words.ts'
import { isLive, sameTarget, type Item } from '../edits/model.ts'
import type { EditChange } from '../edits/store.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { cached } from '../lists.ts'

// The edits of a group: a selection of more than one element. An edit of the
// request format has one target, thus a change of a group is one usual edit
// for each place in the code, and `edits.applyAll` writes them in one history
// record.

// One element of a group: its screen with the path of the screen file, its
// place (`loc` of the selection), the width of its frame, and its target,
// read from the frame at the time of the edit.
export type Member = { screenId: string; screenFile: string; loc: string; width: number; target: Target }

// The edit of one member, or null for none (the element has the value
// already). `index` is the index of the member in the list of the group, thus
// a builder reads the row or the text of its own element.
export type GroupBuild = (index: number, target: Target, width: number) => Edit | null

// A place of a group: the screen and the location of an element, and `own`,
// true for a place in a different file than its screen (an own component).
export type GroupPlace = { screenId: string; loc: string; own: boolean }

// The key of a place. A place in the file of its screen is a place of that
// screen. A place in a different file (an own component) is the same place in
// each screen that imports the component, thus its key has no screen. Two
// frames of one screen show one place.
function placeKey(place: GroupPlace): string {
  return JSON.stringify(place.own ? [place.loc] : [screenIdOf(place.screenId), place.loc])
}

// The count of the places of a group in the code: the most changes that
// `groupChanges` gives for its elements. Two copies of one place are one
// place.
export function placeCount(places: readonly GroupPlace[]): number {
  return new Set(places.map(placeKey)).size
}

// True when a screen has an open edit that an edit would merge with
// (`mergesWith`).
export type OpenEdit = (screenId: string, edit: Edit) => boolean

// True when a list of items has an open edit that a new edit of the same
// place would merge with (`addEdit`): an item of that place with a preview
// (`isLive`: not stale, no reply of the agent, not a comment or a different
// task) and of the same kind, for a style edit with one of its properties. A
// comment, an item that the agent did not apply and an edit of a different
// property say nothing about the value that the new edit sets.
export function mergesWith(items: readonly Item[], edit: Edit): boolean {
  const change = edit.change
  return items.some((item) => {
    if (!isLive(item) || !sameTarget(item.edit.target, edit.target)) return false
    const earlier = item.edit.change
    if (earlier.kind !== 'style' || change.kind !== 'style') return earlier.kind === change.kind
    return earlier.properties.some((property) => change.properties.includes(property))
  })
}

// The changes of a group, in the sequence of the members: one for each place
// in the code. Two copies of one place are one target, and a place of an own
// component in more than one screen gets one edit, in the first screen of the
// group that gives one, with the width of that screen: the agent would else
// change one line more than one time. A null edit is left out, and its place
// stays free: when the first member of a place has the value already and a
// later one (the same component in a frame of a different width) does not,
// the later one gives the edit of the place.
//
// `open`: an edit of a place of an own component that would merge with an
// open edit in a screen of the group belongs to that screen (the first such
// screen), and only its members give the edit, which merges with the open
// one there. The preview of an edit is by screen: after a change of the group
// only that screen shows the new value, its member has it already (a null
// edit), and a different screen would else give a second edit of the same
// line, in a second request file. An item of the place that the edit does
// not merge with (a comment, an edit of a different property) takes the
// place for no screen.
export function groupChanges(members: readonly Member[], build: GroupBuild, open: OpenEdit = () => false): EditChange[] {
  const keys = members.map((member) =>
    placeKey({ screenId: member.screenId, loc: member.loc, own: member.target.file !== member.screenFile }),
  )
  // The screens of each place of an own component, in the sequence of the
  // members.
  const screensOf = new Map<string, string[]>()
  members.forEach((member, index) => {
    if (member.target.file === member.screenFile) return
    const list = cached(screensOf, keys[index], () => [])
    const screenId = screenIdOf(member.screenId)
    if (!list.includes(screenId)) list.push(screenId)
  })
  const seen = new Set<string>()
  const changes: EditChange[] = []
  members.forEach((member, index) => {
    const key = keys[index]
    if (seen.has(key)) return
    const edit = build(index, member.target, member.width)
    if (edit === null) return
    const home = (screensOf.get(key) ?? []).find((screenId) => open(screenId, edit))
    if (home !== undefined && home !== screenIdOf(member.screenId)) return
    seen.add(key)
    changes.push({ screenId: member.screenId, edit })
  })
  return changes
}

export const noPlaceInGroup = 'One of the elements has no place in the code, thus the group takes no edit.'

export const screenNotListed = 'The screen is no longer in the list of the screens, thus the group takes no edit.'

// The reason why a group takes no edit, or null when it takes one. `blocks`:
// each screen of the group with its title, the reason why it takes no edit
// (`editBlock`), and `listed`, false for a screen that left the list of the
// screens (the selection drops its elements with the next layout). `placed`:
// each element has a place in the code. A change of a part of the group would
// not be what the user sees selected, thus one screen or one element blocks
// all. The reason of a screen names it, because a group can have more than
// one screen.
export function groupBlock(
  blocks: readonly { title: string; block: string | null; listed: boolean }[],
  placed: boolean,
): string | null {
  if (!placed) return noPlaceInGroup
  for (const screen of blocks) {
    if (!screen.listed) return `${screen.title}: ${screenNotListed}`
    if (screen.block !== null) return `${screen.title}: ${screen.block}`
  }
  return null
}

// The total of a request for options of a group, said before the request:
// each element gets its own item, and the agent writes `count` option screens
// for each ("3 elements × 3 options: 9 option screens"). `elements`: the
// count of the places of the group, each of which gets one item
// (`groupChanges`).
export function optionsTotal(elements: number, count: number): string {
  return `${counted(elements, 'element')} × ${counted(count, 'option')}: ${counted(elements * count, 'option screen')}`
}
