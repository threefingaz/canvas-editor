import { counted } from '../../words.ts'
import type { Reading } from '../issues/schedule.ts'
import type { GroupBuild } from '../selection/group.ts'
import { currentItem, layoutEdit, newEditId, noneItem, pickEdit, rowEdit, textEdit, type TokenPick } from './edit.ts'
import { actionToken, pickFor, type SharedRow } from './shared.ts'

// The Design tab of a group, a selection of more than one element: the limit
// of its reading, the builders of the edits of its rows (`GroupBuild` of
// `selection/group.ts`, which makes the edits of a group), the texts of its
// header, and the reading of its styles in slices.

// The most elements whose styles the Design tab reads for a group. Above it
// the tab shows the count and a message and reads no styles.
export const groupLimit = 50

// True for a group of more elements than the limit.
export function overLimit(elements: number): boolean {
  return elements > groupLimit
}

// The builders of the edits of a shared row of the Design tab (`SharedRow`
// of `sharedSections`). Each takes the row of its own element: the `before`
// and the `media` of an edit are those of that element. `id` gives the id of
// each edit.

// A pick in the select of a shared row: each element gets the token with the
// id of the pick from the tokens of its own row (`pickFor`: an element of a
// frame of a different width has the token with its own value), or "None".
// No edit for an element whose row has that item as its current one (a mixed
// row where one element has the token already), and for a row with no such
// token.
export function pickBuild(shared: SharedRow, pick: TokenPick, id: () => string = newEditId): GroupBuild {
  return (index, target, width) => {
    const row = shared.rows[index]
    if (row === undefined) return null
    const own = pickFor(row, pick)
    if (own === null || currentItem(row) === (own === 'none' ? noneItem : own.id)) return null
    return pickEdit(row, own, target, width, id())
  }
}

// "Link" and "Use nearest" of a shared row: each element gets the token of
// its own action (`actionToken`: the token that its value is equal to, or
// its nearest one).
export function actionBuild(shared: SharedRow, id: () => string = newEditId): GroupBuild {
  return (index, target, width) => {
    const row = shared.rows[index]
    const token = row === undefined ? null : actionToken(row)
    return row === undefined || token === null ? null : rowEdit(row, token, target, width, id())
  }
}

// A keyword of the layout control of a shared row: no edit for an element
// that has the value already (`layoutEdit`).
export function layoutBuild(shared: SharedRow, property: string, value: string, id: () => string = newEditId): GroupBuild {
  return (index, target, width) => {
    const row = shared.rows[index]
    return row === undefined ? null : layoutEdit(property, row.value, value, target, width, row.media, id())
  }
}

// A new text of the Content section of a group: each element gets it, as an
// edit from its own text (`texts`: the text of each element of the group, in
// their sequence; null for an element with no text of its own). No edit for
// an element that has the text already, and none at all for an empty text
// (`textEdit`).
export function textBuild(texts: readonly (string | null)[], next: string, id: () => string = newEditId): GroupBuild {
  return (index, target, width) => {
    const text = texts[index]
    return text === undefined || text === null ? null : textEdit(text, next, target, width, id())
  }
}

// The names of the elements of a group for its header: each tag name one
// time, in the sequence of the elements, with its count when it is there
// more than one time ("3 Button, Typography").
export function groupNames(names: readonly string[]): string {
  const counts = new Map<string, number>()
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1)
  return [...counts].map(([name, count]) => (count > 1 ? `${count} ${name}` : name)).join(', ')
}

// The head line of a group: the count of its elements, and the count of
// their screens when there is more than one ("3 elements in 2 screens").
export function groupTitle(elements: number, screens: number): string {
  const count = counted(elements, 'element')
  return screens > 1 ? `${count} in ${counted(screens, 'screen')}` : count
}

// The message of the Design tab for a group over `groupLimit`.
export function overLimitText(elements: number): string {
  return `The Design tab shows the values of a group of ${groupLimit} elements or fewer; ${elements} are selected. Remove and a comment still go to each of them.`
}

// What an open reading of the styles of a group gives: `read` reads one
// element; `holds` is true while what the reading read of the frames did not
// change (the pass of each document); `live` is true while each element is in
// a live frame.
export type GroupOpened<N, S> = { read: (node: N) => S; holds: () => boolean; live: () => boolean }

// The reading of the styles of the elements of a group for a scheduler of
// slices (`createScheduler`): one step for each element, thus a group of many
// elements with a large stylesheet is read in tasks of some milliseconds, not
// in one long task. `open` starts the reading (a new pass for each document;
// the scheduler calls it again when the reading does not hold), or gives null
// when an element is not in a live frame: the reading then ends with no
// result. The result has the reading of each element, in their sequence.
export function groupReading<N, S>(
  nodes: readonly N[],
  open: () => GroupOpened<N, S> | null,
  report: Pick<Reading<S[]>, 'done' | 'failed'>,
): Reading<S[]> {
  return {
    begin: () => {
      const opened = open()
      if (!opened) return null
      const results: S[] = []
      return {
        next: () => {
          if (results.length < nodes.length) results.push(opened.read(nodes[results.length]))
          return results.length < nodes.length ? { done: false, value: undefined } : { done: true, value: results }
        },
        holds: opened.holds,
        live: opened.live,
      }
    },
    done: report.done,
    failed: report.failed,
  }
}
