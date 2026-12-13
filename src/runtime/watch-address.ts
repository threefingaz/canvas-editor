// A new address of a page: the panel reads it on its own page, and the editor in
// a frame. A router of the app changes it with `pushState` or `replaceState`,
// which give no `popstate` and no `hashchange`. The app is not changed for it:
// its `history` stays as it is, and nothing goes into its document.

import { onChange } from './on-change.ts'

// The parts of a window that the watch uses.
export type AddressWindow = {
  location: Pick<Location, 'href'>
  document: Pick<Document, 'documentElement'>
  navigation?: unknown
  addEventListener: (type: string, listener: () => void, options: { signal: AbortSignal }) => void
  requestAnimationFrame: (run: () => void) => number
  MutationObserver: new (run: () => void) => Pick<MutationObserver, 'observe' | 'disconnect'>
}

type Events = Pick<AddressWindow, 'addEventListener'>

// The Navigation API of a window, or null. A browser with none of it gives the
// element with the id `navigation` by that name, and an app can have a variable
// of that name: the property of the event says that it is the API.
function navigationOf({ navigation }: AddressWindow): Events | null {
  return typeof navigation === 'object' && navigation !== null && 'oncurrententrychange' in navigation ? (navigation as unknown as Events) : null
}

// Calls `run` after each new address. With the Navigation API its event says it,
// at once. With none, a router that changes the address also changes the page,
// if only a text or an attribute: one look at the address in the animation frame
// after such changes. The result stops the watch. It does not touch the window:
// the window of a frame can have a page of a different origin by then, and each
// use of it fails.
export function watchAddress(window: AddressWindow, run: () => void): () => void {
  const check = onChange(() => window.location.href, run)
  const stopped = new AbortController()
  const { signal } = stopped
  for (const event of ['hashchange', 'popstate']) window.addEventListener(event, check, { signal })
  const navigation = navigationOf(window)
  if (navigation !== null) {
    navigation.addEventListener('currententrychange', check, { signal })
    return () => stopped.abort()
  }
  let planned = false
  const observer = new window.MutationObserver(() => {
    if (planned) return
    planned = true
    window.requestAnimationFrame(() => {
      planned = false
      if (!signal.aborted) check()
    })
  })
  observer.observe(window.document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true })
  return () => {
    stopped.abort()
    observer.disconnect()
  }
}
