import type { IdChange, ScreenAction } from '../../requests/api.ts'
import { samePin, type FramePin } from '../../related/pins.ts'
import type { ScreenEntry } from 'virtual:canvas-screens'
import { framesOf, type FrameEntry, type KnownControls } from '../canvas/frame-controls.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { isBase } from '../../related/groups.ts'
import { flowProblem, idOf, memberName, nameProblem, renameClashes } from '../../related/names.ts'
import { capitalized } from '../../words.ts'
import { movedScreens } from './follow.ts'

// The screen actions of the menu at the end of the title row of a frame
// (`ScreenMenu.tsx`), pure: which actions a screen has, why one is off, what
// a rename and a delete change, and what the editor shows after an action.
// The server checks each action again (`tools/screen-ops.ts`); these checks
// only tell the user before the call.

// A screen of the list, with the fields that the actions read.
export type ActionScreen = {
  id: string
  flow: string
  name: string
  title: string
  optionOf?: string
  error?: string
  links: readonly string[]
  path?: string
}

const leastPinWidth = 200
const mostPinWidth = 4000

export type MenuAction = 'rename' | 'title' | 'flow' | 'left' | 'right' | 'delete'

// One item of the menu: `off` is why it cannot run now, or null.
export type MenuItem = { action: MenuAction; label: string; off: string | null }

export const menuLabels: Record<MenuAction, string> = {
  rename: 'Rename…',
  title: 'Change the title…',
  flow: 'Move to flow…',
  left: 'Move left',
  right: 'Move right',
  delete: 'Delete…',
}

// The place of a base screen among the base screens of its row, in the
// sequence of the list (`flow.json`, then by name), at each width: the
// position that `reorder` takes. Null for an option and an unknown id.
export function rowPlace(list: readonly ActionScreen[], id: string): { index: number; count: number } | null {
  const screen = list.find((item) => item.id === id)
  if (!screen || !isBase(screen)) return null
  const row = list.filter((item) => item.flow === screen.flow && isBase(item))
  return { index: row.findIndex((item) => item.id === id), count: row.length }
}

// The items of the menu of a screen. An option has the place of its base in
// the row, thus no "Move left" and no "Move right"; it stays in the flow of
// its base, thus "Move to flow…" is off. A file with an
// error can only be deleted: the server reads the other actions from the
// file. A screen of an app with its own router (`path`) has only its move in
// the row, which `flow.json` holds: it has no file that the tool can move.
export function menuItems(list: readonly ActionScreen[], id: string): MenuItem[] {
  const screen = list.find((item) => item.id === id)
  if (!screen) return []
  const error = screen.error === undefined ? null : 'The screen file has an error: fix it first'
  const place = rowPlace(list, id)
  const item = (action: MenuAction, off: string | null): MenuItem => ({ action, label: menuLabels[action], off })
  const hasFile = screen.path === undefined
  const items: MenuItem[] = []
  if (hasFile) {
    items.push(item('rename', error))
    items.push(item('title', error))
    items.push(item('flow', error ?? (isBase(screen) ? null : 'An option stays in the flow of its base')))
  }
  if (place !== null) {
    items.push(item('left', error ?? (place.index === 0 ? 'The screen is the first of its row' : null)))
    items.push(item('right', error ?? (place.index === place.count - 1 ? 'The screen is the last of its row' : null)))
  }
  if (hasFile) items.push(item('delete', null))
  return items
}

export type FrameAction = 'add-frame' | 'keep-frame' | 'remove-frame'

// The items of the menu about the frames of the screen: a new frame at a
// combination and a width, and for a frame that is on the canvas only for now
// or that is pinned, to keep it or to take it out.
export function frameItems({ kind, error }: Pick<FrameEntry, 'kind' | 'error'>): { action: FrameAction; label: string }[] {
  if (error !== undefined) return []
  const items: { action: FrameAction; label: string }[] = [{ action: 'add-frame', label: 'Add a frame…' }]
  if (kind === 'visit') items.push({ action: 'keep-frame', label: 'Keep this frame' })
  if (kind === 'pin') items.push({ action: 'remove-frame', label: 'Remove this frame' })
  return items
}

// Why a frame cannot be added, or null: a width that is not a whole number of
// pixels, or a frame that the canvas shows anyway.
export function pinProblem(screen: ScreenEntry | undefined, pin: FramePin, known: KnownControls | undefined): string | null {
  if (!screen) return 'The screen is no longer in the list'
  if (!Number.isInteger(pin.width) || pin.width < leastPinWidth || pin.width > mostPinWidth) {
    return `The width is a whole number from ${leastPinWidth} to ${mostPinWidth}`
  }
  const there = framesOf(screen, known).some((frame) => samePin(frame, pin))
  return there ? 'The canvas has this frame already: choose a different value or width' : null
}

// The action of "Move left" (-1) and "Move right" (1), or null when the
// screen cannot move that way.
export function moveAction(list: readonly ActionScreen[], id: string, step: -1 | 1): ScreenAction | null {
  const place = rowPlace(list, id)
  if (place === null) return null
  const to = place.index + step
  return to < 0 || to >= place.count ? null : { action: 'reorder', screen: id, to }
}

// What a rename to `to` changes, as the server plans it: the id of the
// screen, and the ids of its options (a name that starts with the
// name of the screen and `-` follows the new name). `problem` is why the
// server would refuse it, or null.
export type RenamePreview = { id: string; changes: IdChange[]; problem: string | null }

export function renamePreview(
  list: readonly ActionScreen[],
  id: string,
  to: { flow: string; name: string },
): RenamePreview {
  const screen = list.find((item) => item.id === id)
  const next = idOf(to.flow, to.name)
  const result = (changes: IdChange[], problem: string | null): RenamePreview => ({ id: next, changes, problem })
  if (!screen) return result([], `no screen has the id '${id}'`)
  const problem = (to.name === '' ? 'The name is empty' : null) ?? nameProblem(to.name) ?? flowProblem(to.flow)
  if (problem !== null) return result([], problem)
  if (!isBase(screen) && to.flow !== screen.flow) return result([], 'An option stays in the flow of its base')
  if (next === id) return result([], 'This is the id of the screen now')
  const members = movedScreens(list, { action: 'rename', screen: id, flow: to.flow, name: to.name }).slice(1)
  const byId = new Map(list.map((item) => [item.id, item]))
  const pairs: [string, string][] = [[id, next]]
  for (const member of members) {
    const entry = byId.get(member)!
    const moved = idOf(to.flow, memberName(entry.name, screen.name, to.name))
    if (moved !== member) pairs.push([member, moved])
  }
  const changes: IdChange[] = pairs.map(([from, moved]) => ({ from, to: moved }))
  const clash = renameClashes(
    list.map((item) => item.id),
    pairs,
    to.flow,
  )[0]
  return result(changes, clash === undefined ? null : capitalized(clash))
}

// What a delete takes into the trash with the screen (its options),
// and the screens that link to one
// of these and keep a broken link.
export type DeleteSummary = { members: ActionScreen[]; linkedBy: ActionScreen[] }

export function deleteSummary(list: readonly ActionScreen[], id: string): DeleteSummary {
  const ids = movedScreens(list, { action: 'delete', screen: id })
  const deleted = new Set(ids)
  const byId = new Map(list.map((item) => [item.id, item]))
  return {
    members: ids.slice(1).flatMap((member) => byId.get(member) ?? []),
    linkedBy: list.filter((item) => !deleted.has(item.id) && item.links.some((link) => deleted.has(link))),
  }
}

// Why a title cannot be the title of a screen, or null.
export function titleProblem(title: string, current: string): string | null {
  if (title.trim() === '') return 'The title is empty'
  if (title === current) return 'This is the title of the screen now'
  return null
}

// The flows of the list, each one time, in the sequence of the list: the
// choices of "Move to flow…". '' is the screens folder itself.
export function flowsOf(list: readonly ActionScreen[]): string[] {
  return [...new Set(list.map((item) => item.flow))]
}

// The ids that an action changed, each with its new one (null: deleted).
function movedIds(changes: readonly IdChange[]): Map<string, string | null> {
  return new Map(changes.flatMap((change) => (change.from === null ? [] : [[change.from, change.to] as const])))
}

// The id of a screen after an applied action; null when it was deleted.
export function idAfter(changes: readonly IdChange[], id: string): string | null {
  const moved = movedIds(changes)
  return moved.has(id) ? moved.get(id)! : id
}

// The values by the id of a screen after an applied action, each under its new
// id, and with no deleted screen.
export function keysAfter<T>(changes: readonly IdChange[], values: ReadonlyMap<string, T>): ReadonlyMap<string, T> {
  return new Map([...values].flatMap(([id, value]): [string, T][] => {
    const next = idAfter(changes, id)
    return next === null ? [] : [[next, value]]
  }))
}

// The id of a frame after an applied action, with its combination and its
// width; null when its screen was deleted.
export function frameAfter(changes: readonly IdChange[], frameId: string): string | null {
  const screenId = screenIdOf(frameId)
  const next = idAfter(changes, screenId)
  return next === null ? null : `${next}${frameId.slice(screenId.length)}`
}

// The editor after an applied action: the selected elements and the bubble of
// a screen whose id changed go, because its frame is a new one.
// `selected`: the screen of each selected element. `dropSelection`: the ids
// of the screens whose elements leave the selection, each one time; the
// elements of the other screens stay.
export type ViewAfter = { dropSelection: string[]; closeBubble: boolean }

export function viewAfter(
  changes: readonly IdChange[],
  view: { selected: readonly string[]; bubble: string | null },
): ViewAfter {
  const moved = movedIds(changes)
  return {
    dropSelection: [...new Set(view.selected)].filter((id) => moved.has(id)),
    closeBubble: view.bubble !== null && moved.has(view.bubble),
  }
}
