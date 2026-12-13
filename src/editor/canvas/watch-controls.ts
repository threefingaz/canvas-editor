import { controlsKey, declaredState, type Control, type ControlStore } from '../../runtime/controls.ts'
import { readyAttribute, renderErrorAttribute } from '../../runtime/marks.ts'
import { screenAt } from '../../runtime/route.ts'
import { stateOf, type State } from '../../runtime/state.ts'
import { watchAddress } from '../../runtime/watch-address.ts'
import { frameWindowOf, type FrameWindow } from '../frame-window.ts'
import { screenRendered } from '../selection/pick.ts'
import type { FramePage } from './frame-controls.ts'
import { placeIn, shownIn } from './frame-place.ts'

// The time after which a control that is not there does not come.
const lateDelay = 500

// The store of the controls that the runtime has on the window of a page.
const storeOf = (frameWindow: FrameWindow) => (frameWindow as unknown as Record<string, ControlStore | undefined>)[controlsKey]

// A screen that failed has no controls on the page: they say nothing about its
// combination.
const failed = (frameWindow: FrameWindow) => frameWindow.document.documentElement.hasAttribute(renderErrorAttribute)

// The combination that the page in a frame shows now: from its store, because
// a router of the app can drop the state from the address. For a screen that
// failed it is the whole state, the one that it failed in.
export function pageState(frameWindow: FrameWindow): State {
  const store = storeOf(frameWindow)
  if (!store) return stateOf(frameWindow.location.search)
  return failed(frameWindow) ? store.state() : declaredState(store.state(), store.controls())
}

// Reads the store that the runtime has on the window of a frame, and again
// after each change. It reads only a rendered screen with no error, and only
// the screen of the frame: with Preview on, a link can show a different one
// there. A component declares its controls in an effect, and React can run it
// two times: the reading waits for the end of the task. `read` gives false when
// a control could still come (the screen can be on the page before its
// controls are): it is then called again after a time with no change, with
// `late`. The result stops the watch.
function watch(document: Document, screenId: string, read: (store: ControlStore | undefined, late: boolean) => boolean): () => void {
  const frameWindow = frameWindowOf(document)
  if (!frameWindow) return () => {}
  let pending = false
  let live = true
  let later = 0
  const store = storeOf(frameWindow)
  const shown = () => live && frameWindowOf(document) !== null && shownIn(document, screenId) === 'own'
  const schedule = () => {
    if (pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!shown()) return
      window.clearTimeout(later)
      if (!read(store, false)) later = window.setTimeout(() => shown() && read(store, true), lateDelay)
    })
  }
  const unsubscribe = store?.subscribe(schedule)
  // The mark of a screen that is ready comes as a node of the body.
  const observer = new frameWindow.MutationObserver(schedule)
  observer.observe(document.documentElement, { childList: true, subtree: true })
  schedule()
  return () => {
    live = false
    window.clearTimeout(later)
    unsubscribe?.()
    observer.disconnect()
  }
}

// The controls that the screen of a frame declares in the combination of the
// frame, thus only while the page is at home (`placeIn`): after Preview the page
// of a different combination is there until the frame has loaded again. No
// control is sure only after a time.
export function watchControls(document: Document, screenId: string, report: (controls: readonly Control[]) => void): () => void {
  return watch(document, screenId, (store, late) => {
    if (!store || placeIn(document, screenId) !== 'home') return true
    const controls = store.controls()
    if (controls.length === 0 && !late) return false
    report(controls)
    return true
  })
}

// What the page in a frame shows (`FramePage`). A value in its address of a
// control that the page does not have is of a control that the code no longer
// has, or of one that is not declared yet: only after a time it is the first,
// and the page says nothing before.
export function watchPage(document: Document, screenId: string, report: (page: FramePage) => void): () => void {
  const gone = new Set<string>()
  return watch(document, screenId, (store, late) => {
    if (!store) {
      const frameWindow = frameWindowOf(document)
      if (frameWindow) report({ state: pageState(frameWindow), controls: null })
      return true
    }
    const controls = store.controls()
    const state = store.state()
    const absent = Object.keys(state).filter((name) => !controls.some((control) => control.name === name))
    if (late) for (const name of absent) gone.add(name)
    if (absent.some((name) => !gone.has(name))) return false
    const sure = controls.length > 0 || late
    report({ state: declaredState(state, controls), controls: sure ? controls : null })
    return sure
  })
}

// A screen of the list and a combination of it.
export type AppPlace = { screen: string; state: State }

// Where the app in a frame is, at each screen of the list; null at a page that
// is no screen of it.
export function appPlace(frameWindow: FrameWindow, screens: readonly { id: string; path?: string }[], base: string): AppPlace | null {
  const screen = screenAt(screens, frameWindow.location, base)
  return screen && { screen: screen.id, state: pageState(frameWindow) }
}

// Reads the place of the app in a frame (`read`, `appPlace`) now and after each
// change of it: the view of one frame follows the app with Preview on. Nothing
// while the next screen loads, thus its combination is there with its first
// place: the nodes of the screen read the place again. Nothing at a page that is
// no screen of the list either: the last place holds. The result stops the watch.
export function watchPlace(document: Document, read: (frameWindow: FrameWindow) => AppPlace | null, report: (place: AppPlace) => void): () => void {
  const frameWindow = frameWindowOf(document)
  if (!frameWindow) return () => {}
  let pending = false
  let live = true
  let last: string | undefined
  const schedule = () => {
    if (pending) return
    pending = true
    queueMicrotask(() => {
      pending = false
      if (!live || frameWindowOf(document) === null) return
      const place = read(frameWindow)
      const named = document.documentElement.getAttribute(readyAttribute)
      if (place === null || !screenRendered(document) || (named !== null && named !== place.screen)) return
      const text = JSON.stringify(place)
      if (text === last) return
      last = text
      report(place)
    })
  }
  const unsubscribe = storeOf(frameWindow)?.subscribe(schedule)
  const observer = new frameWindow.MutationObserver(schedule)
  observer.observe(document.documentElement, { childList: true, subtree: true })
  const stopAddress = watchAddress(frameWindow, schedule)
  schedule()
  return () => {
    live = false
    unsubscribe?.()
    observer.disconnect()
    stopAddress()
  }
}
