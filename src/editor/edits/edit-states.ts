import { useMemo, useSyncExternalStore } from 'react'
import { stateText, type State } from '../../runtime/state.ts'
import { edits } from './store.ts'
import { isPlaced, type Item } from './model.ts'

// Where an open edit was made: the combination, and the width of its frame;
// with no `width`, the one of the screen.
export type EditState = { state: State; width?: number }

// The places in which the open edits of each screen were made, each one time:
// the canvas shows a frame for each (`withEditStates`), thus an edit has the
// frame where its element is. An edit of the screen itself (no target) has no
// element to find: its width gets no frame of its own, and neither does the
// default combination.
export function statesOfEdits(screens: Readonly<Record<string, readonly Item[]>>): [string, EditState[]][] {
  return Object.entries(screens).flatMap(([screenId, items]): [string, EditState[]][] => {
    const states = new Map<string, EditState>()
    for (const { edit } of items) {
      const state = edit.controls ?? {}
      const text = stateText(state)
      if (isPlaced(edit)) states.set(`${edit.width}\n${text}`, { state, width: edit.width })
      else if (text !== '') states.set(`\n${text}`, { state })
    }
    return states.size === 0 ? [] : [[screenId, [...states.values()]]]
  })
}

// The text changes only with a combination or a width, thus an edit renders
// nothing that reads this.
const snapshot = () => JSON.stringify(statesOfEdits(edits.screens()))

export function useEditStates(): [string, EditState[]][] {
  const text = useSyncExternalStore(edits.subscribe, snapshot, snapshot)
  return useMemo(() => JSON.parse(text) as [string, EditState[]][], [text])
}
