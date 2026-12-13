import { useEffect } from 'react'
import type { ScreenEntry } from 'virtual:canvas-screens'
import { renderErrorAttribute } from '../../runtime/marks.ts'
import { linkTarget, screenPrefix } from '../../runtime/screen-link.ts'
import type { Issue } from '../../requests/format.ts'
import { messageOf, type Token } from '../../tokens/format.ts'
import type { Item } from '../edits/model.ts'
import { edits } from '../edits/store.ts'
import { frameWindowOf } from '../frame-window.ts'
import { targetOf } from '../inspector/edit.ts'
import { inspectorModel } from '../inspector/model.ts'
import { placeIn } from '../canvas/frame-place.ts'
import { elementOf, isWithin, type Site } from '../locate/fiber.ts'
import { codeText } from '../preview/apply.ts'
import { hiddenIn } from '../preview/css.ts'
import { fileErrors } from '../requests/file-errors.ts'
import { screenRendered, sitesIn } from '../selection/pick.ts'
import { useTokenFile } from '../tokens/token-store.ts'
import { frameTokens } from '../tokens/frame-tokens.ts'
import { passHolds, readStyles, stylePass, type StylePass } from '../tokens/read-styles.ts'
import { overflowText, screenIssues, type Crossing, type IssueElement } from './model.ts'
import { createScheduler, messageLater, type Reading, type Scheduler } from './schedule.ts'
import { issues } from './store.ts'

// Reads the Issues list of a screen from its frame document: the screen
// elements (the first copy of each place in the code), their styles with the
// open previews applied, and the text of a render error. The list is read
// again `collectDelay` ms after the last change of the frame document: a
// load, a render, and each change of the preview write into the document. The
// reading runs in slices (`schedule.ts`), and the list goes to the issues
// store (`store.ts`) when the reading ended.

// A place in the code: the first DOM node of its first visible copy, its
// site, and the count of its copies. `inner` is true when the place is the
// inner element of its node: of the elements that share one first node (a
// local component that returns a library element), only the inner one gives
// the rows of the styles, thus a value is not counted two times.
export type ScreenPlace<N> = { node: N; site: Site; copies: number; inner: boolean }

// The location of the inner screen element of each node: the first site of
// the node, because `sites` are inner first for the elements of one node
// (`sitesIn`).
export function innerLocs<N>(sites: readonly { node: N; site: Site }[]): Map<N, string> {
  const innerOf = new Map<N, string>()
  for (const { node, site } of sites) if (!innerOf.has(node)) innerOf.set(node, site.loc)
  return innerOf
}

// The places of the screen elements of a document, in the sequence of their
// first visible copy. `sites` are in document order, inner first for the
// elements of one node (`sitesIn`); `innerOf` is `innerLocs(sites)`. A place
// whose copies the preview hides all (a removed element) is left out: it goes
// away when the agent applies the request.
export function placesOf<N>(
  sites: readonly { node: N; site: Site }[],
  hidden: (node: N) => boolean,
  innerOf: ReadonlyMap<N, string> = innerLocs(sites),
): ScreenPlace<N>[] {

  const places = new Map<string, { node: N | null; site: Site; copies: number }>()
  for (const { node, site } of sites) {
    let place = places.get(site.loc)
    if (!place) {
      place = { node: null, site, copies: 0 }
      places.set(site.loc, place)
    }
    place.copies += 1
    if (place.node === null && !hidden(node)) place.node = node
  }

  const result: ScreenPlace<N>[] = []
  for (const { node, site, copies } of places.values()) {
    if (node !== null) result.push({ node, site, copies, inner: innerOf.get(node) === site.loc })
  }
  return result
}

// The screen elements that go over the right edge of a screen `width` wide,
// scrolled by `scrolled` to the side: each visible copy, not only the first
// copy of a place, because a later item of a list can be the wide one.
export function crossingSites<N>(
  sites: readonly { node: N; site: Site }[],
  hidden: (node: N) => boolean,
  rectOf: (node: N) => { right: number; width: number },
  width: number,
  scrolled: number,
): Crossing[] {
  const crossing: Crossing[] = []
  for (const { node, site } of sites) {
    if (hidden(node)) continue
    const rect = rectOf(node)
    if (rect.width > 0 && rect.right + scrolled - width >= 1) crossing.push({ tag: site.tag, file: site.file, line: site.line, width: rect.width })
  }
  return crossing
}

// The selector of the links to a screen address. It finds each link of the
// document, also a link that a library part draws inside its own nodes.
export const screenLinkSelector = `a[href^="${screenPrefix}"]`

// The fields of a link node that the lookup reads.
export type LinkNode = {
  getAttribute(name: string): string | null
  parentElement: LinkNode | null
}

// The addresses of the broken links of a document, by the location of the
// screen element that each link belongs to: the inner screen element of the
// link node or of its nearest parent node that is the first node of a screen
// element. `sites` are as `sitesIn` gives them, `links` are the link nodes,
// `innerOf` is `innerLocs(sites)`. A link to a screen of the list, or to an
// address that is not a screen address, is not broken. A link that the preview
// hides (a removed element), or that belongs to no screen element, is left
// out. Each address comes once for a place, also when its copies have the same
// link.
export function brokenLinks<N extends LinkNode>(
  sites: readonly { node: N; site: Site }[],
  links: readonly N[],
  ids: readonly string[],
  hidden: (node: N) => boolean,
  innerOf: ReadonlyMap<LinkNode, string> = innerLocs<LinkNode>(sites),
): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const link of links) {
    const href = link.getAttribute('href')
    if (href === null || hidden(link) || linkTarget(href, ids).kind !== 'unknown-screen') continue
    let loc: string | undefined
    for (let node: LinkNode | null = link; node && loc === undefined; node = node.parentElement) loc = innerOf.get(node)
    if (loc === undefined) continue
    const list = result.get(loc)
    if (!list) result.set(loc, [href])
    else if (!list.includes(href)) list.push(href)
  }
  return result
}

// The issues of a screen from its frame document, with the edits of the
// screen applied as a preview, in steps: the first step reads the elements of
// the screen, each next one the styles of one element, and the last one gives
// the list. `ids` are the ids of the list of screens, for the links;
// `relation` is the cause of a broken relation of the screen, or null. The
// list is null while the screen is not rendered yet and shows no error.
// `pass` (`stylePass` of the document) is shared by the steps: the parents
// that the elements share are read one time. The steps write nothing; between
// two of them the
// document can change, thus a caller that runs them in more than one task
// tests `passHolds(pass)` and watches the nodes (`issuesReading`).
export function* issueSteps(
  document: Document,
  items: readonly Item[],
  tokens: readonly Token[],
  ids: readonly string[],
  relation: string | null,
  pass: StylePass,
  // The file of the screen: the elements of the shell of the app around the
  // screen are left out. Null counts each element of the page (an app with its
  // own router, whose screens have no file of their own), and no link: `#/…` is
  // then an address of that router, not one of a screen.
  file: string | null,
): Generator<void, Issue[] | null> {
  const error = document.documentElement.getAttribute(renderErrorAttribute)
  if (error === null && !screenRendered(document)) return null
  const hidden = hiddenIn(items)
  const all = sitesIn(document)
  const sites = file === null ? all : all.filter(({ node, site }) => isWithin(elementOf(node, site.loc), file))
  const innerOf = innerLocs<Element>(sites)
  const links = brokenLinks(sites, file === null ? [] : Array.from(document.querySelectorAll(screenLinkSelector)), ids, hidden, innerOf)
  const places = placesOf(sites, hidden, innerOf)
  const elements: IssueElement[] = []
  for (const place of places) {
    yield
    elements.push({
      target: targetOf(place.site, place.node.tagName.toLowerCase(), place.copies, codeText(place.node)),
      rows: place.inner ? inspectorModel(readStyles(place.node, pass), tokens).sections.flatMap((section) => section.rows) : [],
      links: links.get(place.site.loc) ?? [],
      set: place.site.set === true,
      ...(place.site.values ? { values: place.site.values } : {}),
    })
  }
  yield
  // The content against the width of the screen. A scroll to the side is
  // what an agent cannot see in its code. A screen with a render error shows
  // the message of the frame, not the screen: its width says nothing.
  // The width of the screen is the width of the frame window, not the width
  // less a scroll bar: a frame that is lower than its content for a moment
  // has a scroll bar at its side.
  const root = document.documentElement
  const frameWindow = frameWindowOf(document)
  const width = frameWindow?.innerWidth ?? root.clientWidth
  let layout: string | null = null
  if (error === null && root.scrollWidth - width >= 1) {
    const scrolled = frameWindow?.scrollX ?? 0
    const crossing = crossingSites(sites, hidden, (node) => node.getBoundingClientRect(), width, scrolled)
    layout = overflowText(width, root.scrollWidth, crossing)
  }
  return screenIssues(elements, error, relation, layout)
}

// The reading of the Issues list of a frame document for the scheduler
// (`schedule.ts`). `steps` gives the steps of one reading with its pass
// (`issueSteps`), and `report` takes the result or the error. A frame that
// started to load again has nothing to read: its new document reads its
// list. The steps go on while their pass holds (`passHolds`), and end with no
// result when the document lost its window.
export function issuesReading<T>(
  document: Document,
  steps: (pass: StylePass) => Iterator<unknown, T>,
  report: Pick<Reading<T>, 'done' | 'failed'>,
): Reading<T> {
  return {
    begin: () => {
      if (!frameWindowOf(document)) return null
      const pass = stylePass(document)
      const iterator = steps(pass)
      return { next: () => iterator.next(), holds: () => passHolds(pass), live: () => frameWindowOf(document) !== null }
    },
    done: report.done,
    failed: report.failed,
  }
}

// What a reading of the Issues list of a frame does with its result: `set`
// takes a list, but only of the frame at home (`placeIn`): with Preview on it can
// show a different screen, or a different combination of its own; `fail` takes the text of an error, or null.
export function issuesReport(
  document: Document,
  { id, screenId }: { id: string; screenId: string },
  set: (list: Issue[]) => void,
  fail: (text: string | null) => void,
): Pick<Reading<Issue[] | null>, 'done' | 'failed'> {
  return {
    done: (list) => {
      if (list && placeIn(document, screenId) === 'home') set(list)
      fail(null)
    },
    failed: (error) => {
      console.error(error)
      fail(`Cannot read the issues of ${id}: ${messageOf(error)}`)
    },
  }
}

// The time after the last change of a frame document before its issues are
// read again.
export const collectDelay = 500

// The timers that `issuesWatch` uses.
export type Timers = {
  set: (run: () => void, ms: number) => unknown
  clear: (timer: unknown) => void
}

// What a change of a frame document does to the reading of its list. A
// `change` holds a reading that runs or waits (it read the old nodes; it
// keeps its place in the sequence of the scheduler, `hold`), and starts it
// again `collectDelay` ms after the last change. `dispose` stops the reading
// and the timer for good.
export function issuesWatch<T>(
  readings: Scheduler,
  key: string,
  reading: Reading<T>,
  timers: Timers,
): { change: () => void; dispose: () => void } {
  let timer: unknown
  const run = () => {
    timer = undefined
    readings.start(key, reading)
  }
  return {
    change: () => {
      readings.hold(key)
      if (timer !== undefined) timers.clear(timer)
      timer = timers.set(run, collectDelay)
    },
    dispose: () => {
      if (timer !== undefined) timers.clear(timer)
      timer = undefined
      readings.stop(key)
    },
  }
}

// One scheduler for the screens of the canvas: their readings run one after
// the other, in slices of their own tasks. The slices are messages, not
// timers: a hidden tab runs them too (see `messageLater`).
const readings = createScheduler({
  now: () => performance.now(),
  later: messageLater(() => new MessageChannel()),
})

const browserTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
}

// Keeps the Issues list of a screen in the issues store. A screen whose file
// cannot be read (an `error` in the list of screens) has no frame document:
// its list is the render error. The cause of a broken relation
// (`relationError` of the entry) is an issue of the list too. `ids` are the
// ids of the list of screens: a new list reads the links again.
// `screen` is the entry of the frame: its `id` is the one of the frame.
export function useIssues(screen: ScreenEntry & { screenId: string }, document: Document | null, ids: readonly string[]) {
  const { id, screenId, error } = screen
  const file = screen.path === undefined ? screen.file : null
  const relation = screen.relationError ?? null
  // New tokens can link a value or take a link away: the list is read again.
  const tokenFile = useTokenFile()
  useEffect(() => {
    if (error !== undefined) {
      issues.set(id, screenIssues([], error, relation))
      return
    }
    const frameWindow = frameWindowOf(document)
    if (!document || !frameWindow) return

    // An error of the reading shows in the toolbar, as an error of a save:
    // the Issues list and its file then stay old.
    const errorKey = `collect:${id}`
    const reading = issuesReading(
      document,
      (pass) => issueSteps(document, edits.get(id), frameTokens(tokenFile.tokens ?? [], document), ids, relation, pass, file),
      issuesReport(document, { id, screenId }, (list) => issues.set(id, list), (text) => fileErrors.report(errorKey, text)),
    )
    // A change of the document holds a reading that runs: it read the old
    // nodes. The reading starts again after the delay.
    const watch = issuesWatch(readings, id, reading, browserTimers)
    const schedule = watch.change

    const observer = new frameWindow.MutationObserver(schedule)
    observer.observe(document, { childList: true, subtree: true, attributes: true, characterData: true })
    // An image or a font that loads later can make the content wider than
    // the screen, and changes no node.
    document.addEventListener('load', schedule, true)
    document.fonts?.addEventListener('loadingdone', schedule)
    schedule()
    return () => {
      observer.disconnect()
      document.removeEventListener('load', schedule, true)
      document.fonts?.removeEventListener('loadingdone', schedule)
      watch.dispose()
      fileErrors.report(errorKey, null)
    }
  }, [id, screenId, file, error, relation, document, tokenFile, ids])
}
