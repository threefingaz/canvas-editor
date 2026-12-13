import { useMemo, useSyncExternalStore } from 'react'
import type { ScreenEntry } from 'virtual:canvas-screens'
import { frameEntryOf } from '../canvas/frame-controls.ts'
import { screenIdOf } from '../canvas/frame-id.ts'
import { editBlock } from '../edits/keep.ts'
import { edits } from '../edits/store.ts'
import type { Site } from '../locate/fiber.ts'
import { groupOff, inOwnComponent, type BarAction } from './bar.ts'
import { groupBlock, groupChanges, mergesWith, placeCount, type GroupBuild } from './group.ts'
import type { Selected } from './store.ts'
import { groupMembers, selectionSites } from './target.ts'

// What the bar, the panel and the Design tab of a group read of it.
export type Group = {
  // The place in the code of each element; null for an element with none.
  sites: readonly (Site | null)[]
  // The screen of each element; undefined for a screen that left the list.
  entries: readonly (ScreenEntry | undefined)[]
  // The ids of the screens of the group, in the sequence of their first
  // element.
  screenIds: readonly string[]
  // The reason why the group takes no edit (`groupBlock`), or null.
  blocked: string | null
  // For each action of the group, the reason why it is off, or null
  // (`groupOff`).
  off: Record<BarAction, string | null>
  // The count of the places of the group in the code (`placeCount`).
  places: number
  // Makes the edits of the group, one for each place (`groupChanges`), in one
  // step of the history (`applyAll`): true when one went to the store. An
  // edit of a place of an own component that merges with an open edit in a
  // screen of the group goes to that screen (`mergesWith`). Null when the
  // group is not whole (`groupMembers`), thus it takes no edit.
  apply: (build: GroupBuild) => boolean | null
}

// The reason why a group takes no edit (`groupBlock`), or null. `screens`:
// each screen of the group with its title, and `listed`, false for a screen
// that left the list of the screens; `placed`: each element has a place in
// the code. A text or null, as `useEditBlock` of the Design tab: the parts of
// the group render again only when it changes, not at each edit of a screen.
function useGroupBlock(
  screens: readonly { screenId: string; title: string; listed: boolean }[],
  placed: boolean,
): string | null {
  const get = () =>
    groupBlock(
      screens.map((screen) => ({ title: screen.title, listed: screen.listed, block: editBlock(edits.get(screen.screenId)) })),
      placed,
    )
  return useSyncExternalStore(edits.subscribe, get, get)
}

// The state of a group (more than one selected element, of one screen or of
// more) for each of its parts. `screens` is the list of the screens: the
// caller imports it, a module of components.
export function useGroup(selected: readonly Selected[], screens: readonly ScreenEntry[]): Group {
  const sites = useMemo(() => selectionSites(selected), [selected])
  const entries = useMemo(
    () => selected.map((entry) => frameEntryOf(screens, entry.screenId)),
    [selected, screens],
  )
  const titles = useMemo(() => {
    const byId = new Map(selected.map((entry, index) => [screenIdOf(entry.screenId), entries[index]]))
    return [...byId].map(([screenId, screen]) => ({ screenId, title: screen?.title ?? screenId, listed: screen !== undefined }))
  }, [selected, entries])
  const screenIds = useMemo(() => titles.map((screen) => screen.screenId), [titles])
  const blocked = useGroupBlock(
    titles,
    sites.every((site) => site !== null),
  )
  const own = selected.map((_, index) => inOwnComponent(sites[index]?.file ?? null, entries[index]?.file ?? null))
  return {
    sites,
    entries,
    screenIds,
    blocked,
    off: groupOff({
      block: blocked,
      option: entries.some((screen) => screen?.optionOf !== undefined),
      route: entries.some((screen) => screen?.path !== undefined),
      inComponent: own.includes(true),
    }),
    places: placeCount(selected.map((entry, index) => ({ screenId: entry.screenId, loc: entry.loc, own: own[index] }))),
    apply: (build) => {
      const members = groupMembers(selected, sites, screens)
      return members === null ? null : edits.applyAll(groupChanges(members, build, (screenId, edit) => mergesWith(edits.get(screenId), edit)))
    },
  }
}
