// The changes of the comment layer to the request file of a screen, through
// the client of the editor (`src/editor/requests/client.ts`) over the `fetch`
// of the page. A change is read, applied to the file and written with
// `If-Match`; at a conflict the answer has the current file, and the change is
// applied to it again, `writeTries` times at most. A call never throws: an
// error of the network, of the server or of the content gives a result with
// the error text.
//
// The layer writes only comments: a change never touches a target, an item
// that is not a comment, or an item of a different screen.

import { editBlock } from '../../editor/edits/keep.ts'
import { createRequestsClient, type Fetch } from '../../editor/requests/client.ts'
import { requestChangedEvent } from '../../requests/api.ts'
import type { Edit, RequestFile } from '../../requests/format.ts'

export type Written = { status: 'saved'; file: RequestFile } | { status: 'error'; error: string }

// A change of a request file: the new file, the same file for no change (no
// write), or the reason why it cannot be made.
export type Change = (file: RequestFile) => RequestFile | { refused: string }

// The writes of one change: the first, and one again after each of two
// conflicts.
export const writeTries = 3

export const conflictText = `the request file changed ${writeTries} times during the write`

// Reads the request file of a screen, applies `change` and writes the result.
export async function changeRequest(fetch: Fetch, id: string, change: Change): Promise<Written> {
  const client = createRequestsClient(fetch)
  const loaded = await client.loadRequest(id)
  if (loaded.status === 'error') return loaded
  let { file, hash } = loaded
  for (let tries = 0; tries < writeTries; tries += 1) {
    const next = change(file)
    if ('refused' in next) return { status: 'error', error: next.refused }
    if (next === file) return { status: 'saved', file }
    const saved = await client.saveRequest(next, hash)
    if (saved.status === 'error') return saved
    if (saved.status === 'saved') return { status: 'saved', file: saved.file }
    // A conflict: the current file, with its hash.
    file = saved.file
    hash = saved.hash
  }
  return { status: 'error', error: conflictText }
}

// Adds comments. An edit whose id is there already is of a write before that
// reached the disk with no answer (the box keeps the ids of its text): no
// second copy. A screen with an open `keep` takes no comment on an element, as
// on the canvas (`editBlock`): the option replaces the markup of the screen,
// thus the place of the comment would be of the old markup.
export function addComments(edits: readonly Edit[]): Change {
  return (file) => {
    const block = edits.some((edit) => edit.target !== null) ? editBlock(file.edits.map((edit) => ({ edit }))) : null
    if (block !== null) return { refused: block }
    const fresh = edits.filter((edit) => !file.edits.some((there) => there.id === edit.id))
    return fresh.length === 0 ? file : { ...file, edits: [...file.edits, ...fresh] }
  }
}

const gone = 'the comment is gone: the agent applied it, or it was discarded'

// A new text of a comment. It keeps its quote; a reply of the agent goes, as
// on the canvas (`replaceComment`): it answered the old text.
export function changeComment(id: string, text: string): Change {
  return (file) => {
    const index = file.edits.findIndex((edit) => edit.id === id)
    const edit = file.edits[index]
    if (edit === undefined || edit.change.kind !== 'comment') return { refused: gone }
    if (edit.change.text === text && edit.reply === undefined) return file
    const { reply: _, ...rest } = edit
    const edits = [...file.edits]
    edits[index] = { ...rest, change: { ...edit.change, text } }
    return { ...file, edits }
  }
}

// Takes a comment out; one that is gone already is no change.
export function discardComment(id: string): Change {
  return (file) => {
    const edit = file.edits.find((entry) => entry.id === id)
    if (edit === undefined) return file
    if (edit.change.kind !== 'comment') return { refused: 'the item is not a comment' }
    return { ...file, edits: file.edits.filter((entry) => entry !== edit) }
  }
}

// The part of the client of the dev server (`import.meta.hot`) that the watch
// needs; an argument, thus a test gives its own.
export type HotEvents = { on: (event: string, handler: (data: unknown) => void) => void; off: (event: string, handler: (data: unknown) => void) => void }

// Calls `listener` with the screen id when the dev server says that a request
// file changed (the canvas in a second tab, the agent). The result stops it.
export function watchRequests(listener: (id: string) => void, hot: HotEvents | undefined = import.meta.hot): () => void {
  if (!hot) return () => {}
  const handler = (data: unknown) => {
    const id = (data as { id?: unknown } | null)?.id
    if (typeof id === 'string') listener(id)
  }
  hot.on(requestChangedEvent, handler)
  return () => hot.off(requestChangedEvent, handler)
}
