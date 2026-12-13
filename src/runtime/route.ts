// The addresses of the screens in an app, and the screen of an address. Pure:
// the prototype (`Prototype.tsx`), the panel and the editor share it.
//
// The list of the app has one of two forms (`tools/options.ts`):
//
// - the screen files of a folder: a screen is at the hash `#/<id>` of the
//   page that renders `<Prototype />`;
// - the screens of an app with its own router: each has a `path` in the app,
//   from its root (`/clients/42`, `/#/clients/42`).

import { screenHash, screenIdFromHash, screenPrefix } from './screen-link.ts'
import { frameParameter, searchOf, stateOf, type State } from './state.ts'

// A screen as the app knows it (`virtual:canvas-prototype`).
export type PrototypeScreen = {
  id: string
  flow: string
  title: string
  // The address in the app; none for a screen file.
  path?: string
  // The base of an option: the index leaves it out.
  optionOf?: string
}

// True for the second form of the list: the routes of the app are the screens,
// and `<Prototype />` shows none of them.
export function ownRouter(screens: readonly { path?: string }[]): boolean {
  return screens.some((screen) => screen.path !== undefined)
}

// The parts of `window.location` that name a screen and its state.
export type PagePlace = { pathname: string; search: string; hash: string }

export type Route<S> =
  | { kind: 'index' }
  | { kind: 'screen'; screen: S }
  | { kind: 'unknown' }

// No hash, `#`, `#/` and a hash that is not a screen address (`#top`) give the
// index; `#/<screen id>` gives that screen when the list has it.
export function routeOf<S extends { id: string }>(hash: string, screens: readonly S[]): Route<S> {
  const id = screenIdFromHash(hash)
  if (id === null) return { kind: 'index' }
  const screen = screens.find((entry) => entry.id === id)
  return screen ? { kind: 'screen', screen } : { kind: 'unknown' }
}

// The hash of an address: the text from the first `#`, also a lone `#`, which
// `location.hash` gives as an empty text. Empty for an address with no hash.
export function hashOf(href: string): string {
  const at = href.indexOf('#')
  return at === -1 ? '' : href.slice(at)
}

// True when a new hash goes to a different page: no hash (the index) and a
// hash that starts with `#/` (the index or a screen). A different hash (`#`,
// `#top`) is a place on the current page: the page stays.
export function changesPage(hash: string): boolean {
  return hash === '' || hash.startsWith(screenPrefix)
}

// The three parts of a path in the app.
function partsOf(path: string): PagePlace {
  const [, pathname, search = '', hash = ''] = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(path)!
  return { pathname, search, hash }
}

// The base of an app (`base` of its Vite config) as the start of a path: one
// `/` at the end. A relative base (`./`) has no address of its own; the app is
// then at the root of the dev server.
function baseOf(base: string): string {
  if (!base.startsWith('/')) return '/'
  return base.endsWith('/') ? base : `${base}/`
}

export type AddressOptions = {
  // `base` of the app; `/` when not given.
  base?: string
  state?: State
  // The mark of a frame of the canvas.
  frame?: boolean
}

// The address of a screen in the app, with a state. With no screen, the
// address of the app itself.
export function addressOf(screen: { id: string; path?: string } | null, { base = '/', state = {}, frame = false }: AddressOptions = {}): string {
  const { pathname, search, hash } =
    screen === null ? partsOf('/') : partsOf(screen.path ?? `/${screenHash(screen.id)}`)
  let parameters = searchOf(state, search)
  if (frame) parameters += `${parameters === '' ? '?' : '&'}${frameParameter}`
  return `${baseOf(base)}${pathname.slice(1)}${parameters}${hash}`
}

const withoutSlash = (path: string) => (path.length > 1 ? path.replace(/\/+$/, '') : path)

// The path of a page from the root of the app, or null for a page that is not
// below its base. A router can write the root with no slash at the end (`/app`).
function pathInApp(pathname: string, base: string): string | null {
  const root = baseOf(base)
  if (pathname === root.slice(0, -1)) return '/'
  return pathname.startsWith(root) ? withoutSlash(`/${pathname.slice(root.length)}`) : null
}

// The route in a hash, of an app that routes by the hash (`#/clients`,
// `#!/clients`): '' for its root and for a hash that is a place on the page
// (`#top`).
const isRoute = (hash: string) => hash === '' || /^#!?\//.test(hash)
const hashRoute = (hash: string) => (isRoute(hash) ? hash.replace(/^#!?\/|\/+$/g, '') : '')

// The screen of a page of the app, or null: the screen of the hash, or for a
// screen with a path the one whose path the page has. A route in the hash must
// be the same, also none: `/` is not the screen of `/#/settings`. A parameter
// and a place on the page (`#top`) of a path must be in the address; the address
// can have more.
export function screenAt<S extends { id: string; path?: string }>(screens: readonly S[], place: PagePlace, base = '/'): S | null {
  const id = screenIdFromHash(place.hash)
  const file = screens.find((screen) => screen.path === undefined && screen.id === id)
  if (file) return file
  const pathname = pathInApp(place.pathname, base)
  if (pathname === null) return null
  const search = new URLSearchParams(place.search)
  const found = screens.filter((screen) => {
    if (screen.path === undefined) return false
    // As the browser writes it in `location`, with each letter that it encodes.
    const path = new URL(screen.path, 'http://app')
    if (withoutSlash(path.pathname) !== pathname) return false
    if (isRoute(path.hash) ? hashRoute(path.hash) !== hashRoute(place.hash) : path.hash !== place.hash) return false
    return [...path.searchParams].every(([name, value]) => search.get(name) === value)
  })
  // The path that says the most: `/list?tab=open` before `/list`.
  return found.sort((a, b) => b.path!.length - a.path!.length)[0] ?? null
}

// The address of the editor for a page of the app: the canvas with all the
// frames, or (`one`) the view of one frame with the comment tools. The screen
// and the state go with it, thus the way back finds them.
export const editorBase = '/__canvas/'

export type EditorPlace = { screen: string | null; state: State; view: 'all' | 'one' }

export function editorAddress({ screen, state, view }: EditorPlace): string {
  const parameters = new URLSearchParams()
  if (screen !== null) parameters.set('screen', screen)
  if (view === 'one') parameters.set('view', 'one')
  const search = searchOf(state, parameters.toString())
  return `${editorBase}${search}`
}

// The place that an address of the editor names. The view of one frame needs
// a screen.
export function editorPlaceOf(search: string): EditorPlace {
  const parameters = new URLSearchParams(search)
  const screen = parameters.get('screen') || null
  return { screen, state: stateOf(search), view: screen !== null && parameters.get('view') === 'one' ? 'one' : 'all' }
}

// The titles of the index and of the page for an unknown id.
export const indexTitle = 'Screens'
export const unknownTitle = 'Unknown screen'

// The headings of the index: the folder names with spaces in place of `-` and
// `_`, the first letter of each part in upper case, and ` / ` between the
// parts. The screens directly in the folder have no flow.
export const noFlowTitle = 'Other screens'

export function flowTitle(flow: string): string {
  if (flow === '') return noFlowTitle
  return flow
    .split('/')
    .map((part) => part.replace(/[-_]+/g, ' ').trim())
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' / ')
}

// The screens of the index by flow, in the order of the list. An option is a
// choice that is still open, thus it is not in the index; it opens at its
// address all the same.
export function flowGroups<S extends PrototypeScreen>(screens: readonly S[]): { flow: string; screens: S[] }[] {
  const flows = new Map<string, S[]>()
  for (const screen of screens) {
    if (screen.optionOf !== undefined) continue
    const flow = flows.get(screen.flow)
    if (flow) flow.push(screen)
    else flows.set(screen.flow, [screen])
  }
  return [...flows].map(([flow, list]) => ({ flow, screens: list }))
}
