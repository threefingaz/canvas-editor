// The part of the panel of the prototype that only the dev server has: the
// comment session (`commentAfter`) with its layer, the request file of the
// screen of the page (the count and the list of its comments, and the marks
// of the layer), and "Copy for the agent" with the counts of the open changes
// of all screens. The panel loads this module inside a literal
// `if (import.meta.env.DEV)`, thus a build has none of it. The panel draws
// what the source gives (`input`), calls it for the actions of its buttons,
// and draws again at `changed`.

import { resultDelay, writeClipboard, type ClipboardLike, type CopyState } from '../../editor/copy-state.ts'
import { appSentence } from '../../editor/requests/agent-sentence.ts'
import { createRequestsClient, type Fetch } from '../../editor/requests/client.ts'
import type { RequestCounts } from '../../requests/api.ts'
import type { RequestFile } from '../../requests/format.ts'
import type { ControlStore } from '../controls.ts'
import type { CommentRow, PanelInput } from '../panel-model.ts'
import type { PrototypeScreen } from '../route.ts'
import { copyAction, copyIcons, loadCounts, type CopyAction } from './agent-copy.ts'
import type { CommentSession, startComment } from './index.ts'
import { watchRequests, type HotEvents } from './requests-client.ts'
import { commentAfter, commentOff, commentRows, controlChanges, latestRead, type CommentEvent } from './session.ts'

// The comment layer and the hold of the app (`index.ts`).
export type LayerModule = { startComment: typeof startComment }

export type SourceOptions = {
  // The host of the panel: its events are its own, as the ones of the layer.
  host: Node
  controls: ControlStore
  // The screen of the page now; null for a page that is no screen.
  screen: () => PrototypeScreen | null
  // What the panel shows changed: it draws again.
  changed: () => void
  // The pointer is on the panel: a refused copy stays while it is.
  hovered: () => boolean
  fetch: Fetch
  clipboard: () => ClipboardLike | undefined
  // The client of the dev server; the one of the page when not given.
  hot?: HotEvents
  // Loads the layer at the first use of Comment; `index.ts` when not given.
  loadLayer?: () => Promise<LayerModule>
}

export type PanelSource = {
  // The comment mode with the rows of the comments of the screen, and "Copy
  // for the agent" once the counts were read once.
  input: () => Pick<PanelInput, 'comment' | 'copy'>
  // What a screen reader announces after a copy.
  status: () => string
  // The path of the icon of "Copy for the agent" now.
  copyIcon: () => string
  // The comment mode is not off: Escape is a key of the mode.
  active: () => boolean
  // The button Comment or Alt+C.
  toggle: () => void
  // Escape: closes what the layer has open, else ends the mode.
  leave: () => void
  // "Copy for the agent".
  copy: () => void
  // The popover of a refused copy closes (Escape, a press outside the panel,
  // the closed panel): the copy is at rest again.
  dismissCopy: () => void
  // A row of the list: the controls go to the combination of the comment, and
  // the layer opens its comments.
  openRow: (row: CommentRow) => void
  // The page went to a new address.
  addressChanged: () => void
}

export function startPanelSource(options: SourceOptions): PanelSource {
  const { host, controls, screen: screenNow, changed, hovered, fetch } = options
  const client = createRequestsClient(fetch)
  const loadLayer = options.loadLayer ?? (() => import('./index.ts'))

  // The request file of the screen, for the count and the list of its
  // comments and for the marks of the layer. An answer for a screen that the
  // page left is dropped, and so is an older answer that comes after a newer
  // one (`latestRead`).
  let requests: { screen: string; file: RequestFile; text: string } | null = null
  // The screen whose file was read last.
  let fileScreen: string | null = null
  const fileReads = latestRead()
  const fileNow = (): RequestFile | null => {
    const screen = screenNow()
    return screen !== null && requests?.screen === screen.id ? requests.file : null
  }

  // The comment session, and its layer once it is loaded.
  let comment = commentOff
  let commentLoad: Promise<LayerModule> | null = null
  let commentModule: LayerModule | null = null
  let session: CommentSession | null = null

  // "Copy for the agent": the counts of the open changes of all screens (null
  // while not known), whether they were read once (the button shows only
  // then), and the result of the last copy, which shows for a short time.
  let counts: RequestCounts | null = null
  let countsRead = false
  let copyState: CopyState = 'idle'
  let copyTimer: ReturnType<typeof setTimeout> | null = null
  const countReads = latestRead()
  const copyNow = (): CopyAction | undefined => (countsRead ? copyAction(counts, copyState) : undefined)

  const readFile = () => {
    const screen = screenNow()
    fileScreen = screen?.id ?? null
    if (screen === null) return
    const asked = fileReads.ask()
    void client.loadRequest(screen.id).then((loaded) => {
      if (loaded.status !== 'loaded' || !fileReads.holds(asked) || screenNow()?.id !== screen.id) return
      const text = JSON.stringify(loaded.file)
      if (requests?.screen === screen.id && requests.text === text) return
      requests = { screen: screen.id, file: loaded.file, text }
      if (session?.screen === screen.id) session.setFile(loaded.file)
      changed()
    })
  }

  // The counts of the open changes of all screens. An older answer that comes
  // after a newer one is dropped.
  const readCounts = () => {
    const asked = countReads.ask()
    void loadCounts(fetch).then((next) => {
      if (!countReads.holds(asked)) return
      countsRead = true
      counts = next
      changed()
    })
  }

  // The layer wrote a change: the file of the answer is the file of the
  // screen at once, and a read that was asked before the write changes
  // nothing when it answers (`latestRead`). A write of a screen that the page
  // left changes nothing of the file: the read of the new screen goes on. The
  // counts are read again here too: a dev server with no web socket sends no
  // event of the write. The layer has the file already (`saved` of
  // `layer.ts`).
  const written = (screen: string, file: RequestFile) => {
    if (screenNow()?.id === screen) {
      fileReads.ask()
      fileScreen = screen
      requests = { screen, file, text: JSON.stringify(file) }
      changed()
    }
    readCounts()
  }

  // An event of the comment session (`commentAfter`), and its effects: the
  // mode goes on with the layer, thus until it is loaded the button is not
  // pressed and the app is not held.
  const commentEvent = (event: CommentEvent) => {
    const before = comment
    const { state, effects } = commentAfter(comment, event)
    comment = state
    for (const effect of effects) {
      switch (effect) {
        case 'stop':
          session?.stop()
          session = null
          break
        case 'load':
          // A load that failed is not kept: the next toggle tries again.
          commentLoad ??= loadLayer()
          commentLoad.then(
            (module) => {
              commentModule = module
              commentEvent({ type: 'loaded', screen: screenNow()?.id ?? null })
            },
            (error: unknown) => {
              commentLoad = null
              console.error('The comment layer did not load', error)
              commentEvent({ type: 'failed' })
            },
          )
          break
        case 'start': {
          // `start` comes only after `loaded`: the layer is there.
          const screen = screenNow()
          if (screen !== null && commentModule !== null) {
            session = commentModule.startComment({ screen, controls, fetch, panel: host, file: fileNow(), written: (file) => written(screen.id, file) })
          }
          break
        }
      }
    }
    if (comment.mode !== before.mode) changed()
  }

  const copy = () => {
    if (!countsRead) return
    void writeClipboard(options.clipboard(), appSentence).then((result) => {
      copyState = result
      if (copyTimer !== null) clearTimeout(copyTimer)
      // A refused copy stays while the pointer is on the panel: the person
      // selects the sentence there.
      const reset = () => {
        if (copyState === 'failed' && hovered()) {
          copyTimer = setTimeout(reset, resultDelay('copied'))
          return
        }
        copyTimer = null
        copyState = 'idle'
        changed()
      }
      copyTimer = setTimeout(reset, resultDelay(result))
      changed()
    })
  }

  const dismissCopy = () => {
    if (copyTimer !== null) clearTimeout(copyTimer)
    copyTimer = null
    if (copyState === 'idle') return
    copyState = 'idle'
    changed()
  }

  watchRequests((id) => {
    if (id === screenNow()?.id) readFile()
    readCounts()
  }, options.hot)
  readFile()
  readCounts()

  return {
    input: () => {
      const file = fileNow()
      const copying = copyNow()
      return { comment: { mode: comment.mode, list: file === null ? null : commentRows(file.edits) }, ...(copying === undefined ? {} : { copy: copying }) }
    },
    status: () => copyNow()?.status ?? '',
    copyIcon: () => copyIcons[copyState],
    active: () => comment.mode !== 'off',
    toggle: () => commentEvent({ type: 'toggle', screen: screenNow()?.id ?? null }),
    leave: () => {
      if (!session?.escape()) commentEvent({ type: 'leave' })
    },
    copy,
    dismissCopy,
    openRow: (row) => {
      for (const [name, value] of controlChanges(controls.controls(), controls.state(), row.state)) {
        if (value === null) controls.unset(name)
        else controls.set(name, value)
      }
      session?.reveal(row.id)
    },
    // The session follows the screen of the address: a different screen
    // starts a new one, a page that is no screen ends it.
    addressChanged: () => {
      const screen = screenNow()
      if ((screen?.id ?? null) !== fileScreen) readFile()
      commentEvent({ type: 'address', screen: screen?.id ?? null })
    },
  }
}
