// The store of the controls of a page, joined with the address of the page. It
// is on the window, thus a second load of this module (a hot update) finds it.

import { controlsKey, createControls, type ControlStore } from './controls.ts'
import { searchOf, stateOf } from './state.ts'

// The parts of a window that the store uses.
export type PageWindow = {
  location: Pick<Location, 'pathname' | 'search' | 'hash'>
  history: Pick<History, 'state' | 'replaceState'>
  addEventListener: (type: 'popstate', listener: () => void) => void
}

export function pageStore(window: PageWindow): ControlStore {
  const holder = window as unknown as Record<string, ControlStore | undefined>
  const there = holder[controlsKey]
  if (there) return there
  // A change of a value is no step of the history: the Back button of the
  // browser goes to the screen before, not through each switch.
  let known = window.location.search
  const store = createControls(stateOf(known), (state) => {
    const { pathname, search, hash } = window.location
    window.history.replaceState(window.history.state, '', `${pathname}${searchOf(state, search)}${hash}`)
    known = window.location.search
  })
  // A link to a hash gives this event too, with the same search part: it says
  // nothing new, also when the browser refused the last state for the address.
  window.addEventListener('popstate', () => {
    if (window.location.search === known) return
    known = window.location.search
    store.replace(stateOf(known))
  })
  holder[controlsKey] = store
  return store
}
