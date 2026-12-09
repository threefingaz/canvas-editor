import { startTransition, useEffect, useId, useReducer, useState, useSyncExternalStore } from 'react'
import { messageOf, type Token } from '../../tokens/format.ts'
import { editBlock } from '../edits/keep.ts'
import { edits } from '../edits/store.ts'
import { frameWindowOf, inLiveFrame } from '../frame-window.ts'
import { createScheduler, messageLater } from '../issues/schedule.ts'
import { cached, groupBy } from '../lists.ts'
import { editAttribute } from '../preview/css.ts'
import { frameTokens } from '../tokens/frame-tokens.ts'
import { passHolds, readStyles, stylePass, type ElementStyles, type StylePass } from '../tokens/read-styles.ts'
import { groupReading } from './group.ts'

// What the Design tab reads from the frame and from the edits store, for one
// selected element and for more than one.

export type ReadResult = { styles: ElementStyles | null; error: string | null }

// The styles of the element. No styles when the node is no longer in a live
// frame (a frame reloads, and the selection finds the element again; until
// then the node stays in the old document, which has no window). An error of
// the reading is shown in place of the sections. `pass`: the reading pass
// that the elements of one document share.
export function stylesOf(node: Element, pass?: StylePass): ReadResult {
  if (!inLiveFrame(node)) return { styles: null, error: null }
  try {
    return { styles: readStyles(node, pass), error: null }
  } catch (error) {
    console.error(error)
    return { styles: null, error: messageOf(error) }
  }
}

// A count that grows when the styles of one of the nodes can have changed:
// its class, its inline style or the edits of the preview on it, or the style
// elements of its frame (a hot update of the theme of the library writes new
// rules there, and the preview writes its rules there). The end of a
// transition counts too: the computed value of a property with a transition
// (the fill of a Button) reaches the new value only at the end.
//
// The new count renders in a transition of React: the reading of the styles
// and the rows of the sections render in tasks of their own, not in the task
// of the click whose edit the preview wrote (a large stylesheet makes the
// reading cost some milliseconds).
//
// `nodes` is a list that stays the same while its nodes are the same (the
// list of the selection, or a memo of one node).
export function useStyleChanges(nodes: readonly Element[]): number {
  const [count, increase] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    // One observer for the nodes of each frame document, and its head one
    // time.
    const stops = [...groupBy(nodes, (node) => node.ownerDocument)].map(([document, own]) => {
      const frameWindow = frameWindowOf(document)
      if (!frameWindow) return () => {}
      const observer = new frameWindow.MutationObserver(() => startTransition(() => increase()))
      for (const node of own) {
        observer.observe(node, { attributes: true, attributeFilter: ['class', 'style', editAttribute] })
      }
      if (document.head) observer.observe(document.head, { childList: true, subtree: true, characterData: true })
      const ended = (event: Event) => {
        if (event.target === event.currentTarget) increase()
      }
      for (const node of own) {
        node.addEventListener('transitionend', ended)
        node.addEventListener('transitioncancel', ended)
      }
      return () => {
        observer.disconnect()
        for (const node of own) {
          node.removeEventListener('transitionend', ended)
          node.removeEventListener('transitioncancel', ended)
        }
      }
    })
    return () => stops.forEach((stop) => stop())
  }, [nodes])
  return count
}

// A count that grows when the own text of one of the nodes changes: the
// preview of a text edit sets it, and React can put in a new text node. A
// change of a text deeper in a node does not count. `nodes` is a list that
// stays the same while its nodes are the same, as for `useStyleChanges`.
export function useTextChanges(nodes: readonly Element[]): number {
  const [count, increase] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    const stops = [...groupBy(nodes, (node) => node.ownerDocument)].map(([document, own]) => {
      const frameWindow = frameWindowOf(document)
      if (!frameWindow) return () => {}
      const watched = new Set<Node | null>(own)
      const observer = new frameWindow.MutationObserver((records) => {
        if (records.some((record) => watched.has(record.target) || watched.has(record.target.parentNode))) increase()
      })
      for (const node of own) observer.observe(node, { childList: true, characterData: true, subtree: true })
      return () => observer.disconnect()
    })
    return () => stops.forEach((stop) => stop())
  }, [nodes])
  return count
}

// The reason why the screen takes no edit (`editBlock`), or null. A text or
// null: the view renders again only when it changes, not at each edit of the
// screen, thus an edit does not render the rows of the sections.
export function useEditBlock(screenId: string): string | null {
  const get = () => editBlock(edits.get(screenId))
  return useSyncExternalStore(edits.subscribe, get, get)
}

// The styles of one element of a group, with the tokens of the width of its
// frame (`frameTokens`).
export type GroupEntry = { styles: ElementStyles; tokens: readonly Token[] }

// The reading of a group: the entry of each element of `nodes`, in their
// sequence, or the error of the reading.
export type GroupRead = { nodes: readonly Element[]; entries: GroupEntry[]; error: string | null }

// The scheduler of the readings of the Design tab of a group, apart from the
// one of the Issues lists: a group does not wait for the lists of the screens.
// The slices are messages, as there (`messageLater`).
const groupReadings = createScheduler({
  now: () => performance.now(),
  later: messageLater(() => new MessageChannel()),
})

// The styles of the elements of a group, read in slices (`groupReading`): one
// reading pass for each document, and the tokens of each frame. A group of
// the limit with a large stylesheet costs more than one task should (about
// 70 ms for 50 elements, measured), thus the reading is not in the render. A
// new list of `nodes`, a new count of `changes` and a new token list read
// again. Null until the first reading of `nodes` ended, and while an element
// is not in a live frame at the start (its frame reloads, and the selection
// finds the elements again, with a new list), and with no token list, also
// after a reading (a token file that is no longer valid). After a new count
// of `changes` the earlier reading of the same nodes stays until the new one
// ended.
export function useGroupStyles(
  nodes: readonly Element[],
  changes: number,
  tokens: readonly Token[] | null,
): GroupRead | null {
  const key = useId()
  const [read, setRead] = useState<GroupRead | null>(null)
  useEffect(() => {
    // No token file, or one that is not valid: no rows, as for one element
    // (the panel shows the error of the file).
    if (!tokens) return
    const open = () => {
      if (nodes.some((node) => !inLiveFrame(node))) return null
      const frames = new Map<Document, { pass: StylePass; tokens: readonly Token[] }>()
      const frameOf = (document: Document) =>
        cached(frames, document, () => ({ pass: stylePass(document), tokens: frameTokens(tokens, document) }))
      return {
        read: (node: Element): GroupEntry => {
          const frame = frameOf(node.ownerDocument)
          return { styles: readStyles(node, frame.pass), tokens: frame.tokens }
        },
        holds: () => [...frames.values()].every((frame) => passHolds(frame.pass)),
        live: () => nodes.every((node) => inLiveFrame(node)),
      }
    }
    groupReadings.start(
      key,
      groupReading(nodes, open, {
        // The rows render in a transition, as after `useStyleChanges`.
        done: (entries) => startTransition(() => setRead({ nodes, entries, error: null })),
        failed: (error) => {
          console.error(error)
          setRead({ nodes, entries: [], error: messageOf(error) })
        },
      }),
    )
    return () => groupReadings.stop(key)
  }, [key, nodes, changes, tokens])
  return tokens && read !== null && read.nodes === nodes ? read : null
}
