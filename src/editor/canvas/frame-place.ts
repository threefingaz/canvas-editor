import { readyAttribute, renderErrorAttribute } from '../../runtime/marks.ts'
import { screenAt } from '../../runtime/route.ts'
import { frameParameter, searchOf, stateOf, stateText } from '../../runtime/state.ts'
import { screenRendered, type FrameDocument } from '../selection/pick.ts'

// The place of the app that a frame shows. With Preview on the app works in
// its frame: a link goes to a different screen there, and a control changes the
// combination. `placeIn` is the one rule of it, for each part of the editor
// that reads a frame:
//
// - `home`: the frame shows its screen at its own address. Only then what the
//   page has is of the frame: its issues, and the controls of its combination;
// - `screen`: its screen, at a different combination. The preview of the edits
//   works there, and the page says which combination it is (`watchPage`);
// - `away`: a different page: nothing in it is of the screen of the frame.
//
// With Preview off the pointer does not reach the app: an address that changes
// then is a change of the app itself (a router that redirects, or that takes
// an unknown parameter out of the address), and the frame stays at home. With
// Preview on its home is the address that it had at the switch, or at the load
// of its own address (`enterFrame`, `holdHome`, `freeHome`). A frame that loads
// its own address again after Preview keeps its old home until the new document
// is there, thus the page that goes away is not read as the frame.

export type FramePlace = 'home' | 'screen' | 'away'

type Place = Pick<Location, 'pathname' | 'search' | 'hash'>

type PlaceDocument = {
  documentElement: { getAttribute: (name: string) => string | null; hasAttribute: (name: string) => boolean }
  location: Place | null
}

// An address as the page and the combination that it names. The mark of a frame
// says nothing: a link of the app drops it.
type Spot = { page: string; state: string }

function spotOf({ pathname, search, hash }: Place): Spot {
  const parameters = new URLSearchParams(search)
  parameters.delete(frameParameter)
  return { page: `${pathname}${searchOf({}, parameters.toString())}${hash}`, state: stateText(stateOf(search)) }
}

// The parts of an address of the app, as `location` writes them.
function placeOf(address: string): Place {
  const { pathname, search, hash } = new URL(address, 'http://app')
  return { pathname, search, hash }
}

type Home = {
  // The address of home while Preview is on; null for a page that a link of
  // the app loaded, which is never home. Undefined with Preview off.
  held?: Spot | null
  elsewhere: (place: Place) => boolean
}

const homes = new WeakMap<object, Home>()

// Tells whether a place of the app is a different screen of the list than
// `address`, the address of the frame. An address that the list does not have is
// not one: an app with its own router redirects to it.
export function elsewhereOf(screens: readonly { id: string; path?: string }[], address: string, base: string): (place: Place) => boolean {
  const own = screenAt(screens, placeOf(address), base)
  return (place) => {
    const screen = screenAt(screens, place, base)
    return screen !== null && screen.id !== own?.id
  }
}

export type Entered = {
  // Preview is on.
  operating: boolean
  // The editor loaded the address of the frame. Else the page loaded by itself:
  // the person went to a link, or the code changed and it loaded again.
  asked: boolean
  // The document of the frame before this one.
  last: object | null
  elsewhere: Home['elsewhere']
}

// The frame has a new document.
export function enterFrame(document: PlaceDocument, { operating, asked, last, elsewhere }: Entered) {
  const here = document.location && spotOf(document.location)
  // The page of home that loads again keeps its home, also at a different
  // combination.
  const before = last === null ? null : (homes.get(last)?.held ?? null)
  const held = asked ? here : before?.page === here?.page ? before : null
  homes.set(document, operating ? { held, elsewhere } : { elsewhere })
}

// Preview goes on: the frame is at home now.
export function holdHome(document: PlaceDocument) {
  const home = homes.get(document)
  if (home && home.held === undefined && document.location) homes.set(document, { ...home, held: spotOf(document.location) })
}

// Preview goes off, and the frame is at home.
export function freeHome(document: PlaceDocument) {
  const home = homes.get(document)
  if (home) homes.set(document, { elsewhere: home.elsewhere })
}

// The person went to a different address with Preview on: a different page, or
// a different combination.
export function leftHome(document: PlaceDocument): boolean {
  const held = homes.get(document)?.held
  if (held === undefined || document.location === null) return false
  const here = spotOf(document.location)
  return held?.page !== here.page || held.state !== here.state
}

// What the frame of the screen `screenId` shows now. `<Prototype />` names the
// screen that it has rendered. Until then, after an error of the screen, and in
// an app with its own router, the address says it.
export function placeIn(document: PlaceDocument, screenId: string): FramePlace {
  const named = document.documentElement.getAttribute(readyAttribute)
  if (named !== null) {
    if (named !== screenId) return 'away'
  } else if (document.location !== null) {
    const home = homes.get(document)
    if (home?.elsewhere(document.location)) return 'away'
    if (home?.held !== undefined && home.held?.page !== spotOf(document.location).page) return 'away'
  }
  return leftHome(document) ? 'screen' : 'home'
}

// What a frame document has for the parts of the editor that read its screen,
// at home or at a different combination:
// - `loading`: no screen yet;
// - `other`: a different page (`away`), or the error of a screen that failed:
//   its elements and its controls are not gone;
// - `own`: the screen of the frame.
export function shownIn(document: PlaceDocument & FrameDocument, screenId: string): 'loading' | 'other' | 'own' {
  if (placeIn(document, screenId) === 'away') return 'other'
  if (!screenRendered(document)) return 'loading'
  return document.documentElement.hasAttribute(renderErrorAttribute) ? 'other' : 'own'
}

// Loads `address` in a frame, as a new document. A new hash alone loads
// nothing, thus the page loads again after it. For each other address there is
// no second call: a reload would stop the navigation and load the old address.
export function loadAddress(location: Place & Pick<Location, 'replace' | 'reload'>, address: string) {
  const to = placeOf(address)
  let here: Place | null = null
  try {
    here = { pathname: location.pathname, search: location.search, hash: location.hash }
  } catch {
    // A page of a different origin: only `replace` is permitted.
  }
  const samePage = here !== null && here.pathname === to.pathname && here.search === to.search
  if (!samePage || here!.hash !== to.hash) location.replace(address)
  if (samePage && (here!.hash === to.hash || address.includes('#'))) location.reload()
}
