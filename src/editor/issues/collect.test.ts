import { describe, expect, test } from 'vitest'
import type { Fiber, Site } from '../locate/fiber.ts'
import { loc, record } from '../locate/fiber-fixtures.ts'
import { stylePass, type StylePass } from '../tokens/read-styles.ts'
import type { LinkNode } from '../../frame/screen-link.ts'
import {
  brokenLinks,
  collectDelay,
  crossingSites,
  innerLocs,
  issueSteps,
  issuesReading,
  issuesWatch,
  placesOf,
  type Timers,
} from './collect.ts'
import { createScheduler } from './schedule.ts'

function site(line: number, tag: string, origin: Site['origin'] = 'library'): Site {
  const file = 'screens/onboarding/welcome.tsx'
  return { loc: `${file}:${line}:5`, file, line, column: 5, tag, origin }
}

const stack = site(51, 'Stack')
const chip = site(53, 'Chip')
const feature = site(60, 'Feature', 'local')
const box = site(20, 'Box')

describe('innerLocs', () => {
  test('gives each node the location of its first site, the inner element', () => {
    const inner = innerLocs([
      { node: 'box', site: box },
      { node: 'box', site: feature },
      { node: 'chip-1', site: chip },
    ])
    expect([...inner]).toEqual([
      ['box', box.loc],
      ['chip-1', chip.loc],
    ])
  })
})

describe('placesOf', () => {
  test('one place for each location, with the first copy and the count of copies', () => {
    const places = placesOf(
      [
        { node: 'stack', site: stack },
        { node: 'chip-1', site: chip },
        { node: 'chip-2', site: chip },
        { node: 'chip-3', site: chip },
      ],
      () => false,
    )
    expect(places).toEqual([
      { node: 'stack', site: stack, copies: 1, inner: true },
      { node: 'chip-1', site: chip, copies: 3, inner: true },
    ])
  })

  test('the first visible copy is the node; a place with no visible copy is left out', () => {
    const places = placesOf(
      [
        { node: 'stack', site: stack },
        { node: 'chip-1', site: chip },
        { node: 'chip-2', site: chip },
      ],
      (node) => node === 'stack' || node === 'chip-1',
    )
    expect(places).toEqual([{ node: 'chip-2', site: chip, copies: 2, inner: true }])
  })

  test('of the elements of one node, only the inner one gives the rows', () => {
    // `sitesIn` gives the inner element of a node first.
    const places = placesOf(
      [
        { node: 'box', site: box },
        { node: 'box', site: feature },
      ],
      () => false,
    )
    expect(places).toEqual([
      { node: 'box', site: box, copies: 1, inner: true },
      { node: 'box', site: feature, copies: 1, inner: false },
    ])
  })
})

// A DOM element as `brokenLinks` reads it.
type FakeNode = LinkNode & { name: string; parentElement: FakeNode | null; removed?: true }

function node(name: string, parentElement: FakeNode | null = null, href: string | null = null): FakeNode {
  return {
    name,
    localName: href === null ? 'div' : 'a',
    parentElement,
    getAttribute: (attribute) => (attribute === 'href' ? href : null),
  }
}

describe('brokenLinks', () => {
  const ids = ['onboarding/welcome', 'onboarding/workspace']
  const button = site(70, 'Button')
  const card = site(40, 'Card')
  const local = site(30, 'Feature', 'local')

  test('a link to a screen of the list is not broken; a link to an unknown screen is, on its element', () => {
    const ok = node('ok', null, '#/onboarding/workspace')
    const wrong = node('wrong', null, '#/onboarding/nothing')
    const links = brokenLinks(
      [
        { node: ok, site: button },
        { node: wrong, site: site(72, 'Button') },
      ],
      [ok, wrong],
      ids,
      () => false,
    )
    expect([...links]).toEqual([[site(72, 'Button').loc, ['#/onboarding/nothing']]])
  })

  test('an address that is not a screen address is not broken', () => {
    const links = ['#/', '#top', 'https://example.com', 'mailto:team@example.com', '#'].map((href) =>
      node(href, null, href),
    )
    const sites = links.map((link, index) => ({ node: link, site: site(80 + index, 'Link') }))
    expect(brokenLinks(sites, links, ids, () => false).size).toBe(0)
  })

  test('a link inside a library part belongs to the nearest screen element above it', () => {
    const root = node('card')
    const inner = node('inner', root)
    const link = node('a', inner, '#/missing')
    const label = node('label', link)
    const links = brokenLinks([{ node: root, site: card }], [link], ids, () => false)
    expect([...links]).toEqual([[card.loc, ['#/missing']]])
    // The label of the link is not a link: only the nodes that the scan gives count.
    expect(brokenLinks([{ node: root, site: card }], [label], ids, () => false).size).toBe(0)
  })

  test('of the elements of one node, the inner one takes the link', () => {
    const link = node('a', null, '#/missing')
    const links = brokenLinks(
      [
        { node: link, site: button },
        { node: link, site: local },
      ],
      [link],
      ids,
      () => false,
    )
    expect([...links]).toEqual([[button.loc, ['#/missing']]])
  })

  test('the copies of a place give each address once', () => {
    const first = node('a1', null, '#/missing')
    const second = node('a2', null, '#/missing')
    const third = node('a3', null, '#/other%20missing')
    const links = brokenLinks(
      [
        { node: first, site: button },
        { node: second, site: button },
        { node: third, site: button },
      ],
      [first, second, third],
      ids,
      () => false,
    )
    expect([...links]).toEqual([[button.loc, ['#/missing', '#/other%20missing']]])
  })

  test('a hidden link and a link with no screen element are left out', () => {
    const hiddenLink = node('hidden', null, '#/missing')
    const loose = node('loose', node('body'), '#/missing')
    const links = brokenLinks([{ node: hiddenLink, site: button }], [hiddenLink, loose], ids, (n) => n === hiddenLink)
    expect(links.size).toBe(0)
  })

  test('a link inside a removed element is left out: the mark is on an element above the link', () => {
    // As `hiddenBy` reads the DOM: a node is hidden when it or a node above it
    // has the mark of a remove edit.
    const hidden = (n: FakeNode) => {
      for (let current: FakeNode | null = n; current; current = current.parentElement) if (current.removed) return true
      return false
    }
    const removedCard = { ...node('card'), removed: true as const }
    const inner = node('inner', removedCard)
    const link = node('a', inner, '#/missing')
    const keptCard = node('kept')
    const keptLink = node('a2', node('inner2', keptCard), '#/missing')
    const links = brokenLinks(
      [
        { node: removedCard, site: card },
        { node: link, site: button },
        { node: keptCard, site: site(90, 'Card') },
      ],
      [link, keptLink],
      ids,
      hidden,
    )
    expect([...links]).toEqual([[site(90, 'Card').loc, ['#/missing']]])
  })
})

describe('crossingSites', () => {
  test('each visible copy that goes over the right edge, also a later copy of a place', () => {
    const rects: Record<string, { right: number; width: number }> = {
      stack: { right: 390, width: 390 },
      'chip-1': { right: 100, width: 80 },
      'chip-2': { right: 420, width: 80 },
      'chip-3': { right: 500, width: 80 },
    }
    const sites = [
      { node: 'stack', site: stack },
      { node: 'chip-1', site: chip },
      { node: 'chip-2', site: chip },
      { node: 'chip-3', site: chip },
    ]
    expect(crossingSites(sites, (node) => node === 'chip-3', (node) => rects[node], 390, 0)).toEqual([
      { tag: 'Chip', file: 'screens/onboarding/welcome.tsx', line: 53, width: 80 },
    ])
    // Scrolled to the side: the right edge of a rectangle is in the view.
    expect(crossingSites(sites, () => false, (node) => rects[node], 390, 40).map((entry) => entry.line)).toEqual([51, 53, 53])
  })
})

// A frame document of plain objects with two screen elements: a `Stack` (a
// `div`) and a `Chip` (a `span` in it). It has the members that
// `issueSteps` and `readStyles` read; `styleSheets` can change.
function issueDocument() {
  const styleSheets: object[] = []
  const window = {
    getComputedStyle: () => ({ getPropertyValue: () => '', getPropertyPriority: () => '' }),
    matchMedia: () => ({ matches: true }),
    CSS: { supports: () => true },
    innerWidth: 390,
    scrollX: 0,
  }
  const nodes: Element[] = []
  const document = {
    defaultView: window as unknown,
    styleSheets,
    documentElement: { getAttribute: () => null, scrollWidth: 390, clientWidth: 390 },
    body: { getElementsByTagName: () => nodes },
    getElementById: () => ({ hasChildNodes: () => true }),
    querySelectorAll: () => [],
  }
  const host = (tag: string, parent: Fiber, parentNode: Element | null) => {
    const fiber = record(tag, null, parent)
    const node = {
      tagName: tag.toUpperCase(),
      localName: tag,
      nodeType: 1,
      childNodes: [],
      ownerDocument: document,
      parentNode,
      parentElement: parentNode,
      getAttribute: () => null,
      matches: () => false,
      __reactFiber$test: fiber,
    } as unknown as Element
    fiber.stateNode = node
    nodes.push(node)
    return { fiber, node }
  }
  const root = record(null, null, null)
  const stack = record(function StackRoot() {}, loc('screens/a.tsx:10:5', 'Stack', 'library'), root)
  const div = host('div', stack, null)
  const chip = record(function ChipRoot() {}, loc('screens/a.tsx:12:9', 'Chip', 'library'), div.fiber)
  host('span', chip, div.node)
  return { document: document as unknown as Document, raw: document }
}

describe('issueSteps', () => {
  test('one step before each place and one before the result', () => {
    const { document } = issueDocument()
    const steps = issueSteps(document, [], [], [], null, stylePass(document))
    let count = 0
    let step = steps.next()
    while (!step.done) {
      count += 1
      step = steps.next()
    }
    // Two places, then the result.
    expect(count).toBe(3)
    const list = step.value
    expect(list).not.toBeNull()

    const again = issueSteps(document, [], [], [], 'no such base', stylePass(document))
    let last = again.next()
    while (!last.done) last = again.next()
    expect(last.value).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'relation' })]))
    expect(last.value?.filter((issue) => issue.kind !== 'relation')).toEqual(list)
  })

  test('a screen that is not rendered yet gives no list, with no step', () => {
    const { document, raw } = issueDocument()
    raw.getElementById = () => ({ hasChildNodes: () => false })
    expect(issueSteps(document, [], [], [], null, stylePass(document)).next()).toEqual({ done: true, value: null })
  })
})

describe('issuesReading', () => {
  const report = () => {
    const log: string[] = []
    return { log, report: { done: (list: unknown) => void log.push(`done ${JSON.stringify(list)}`), failed: () => void log.push('failed') } }
  }

  test('a frame with no window has nothing to read', () => {
    const { document, raw } = issueDocument()
    raw.defaultView = null
    expect(issuesReading(document, (pass) => issueSteps(document, [], [], [], null, pass), report().report).begin()).toBeNull()
  })

  test('the steps hold while their pass holds, and are not live when the frame lost its window', () => {
    const { document, raw } = issueDocument()
    const steps = issuesReading(document, (pass) => issueSteps(document, [], [], [], null, pass), report().report).begin()
    if (!steps) throw new Error('no steps')
    // The first element read the stylesheets.
    steps.next()
    steps.next()
    expect(steps.holds()).toBe(true)
    expect(steps.live()).toBe(true)
    raw.styleSheets.push({ disabled: false, media: { mediaText: '' }, cssRules: [] })
    expect(steps.holds()).toBe(false)
    expect(steps.live()).toBe(true)
    raw.defaultView = null
    expect(steps.live()).toBe(false)
  })

  test('in a scheduler: a frame that is gone at the next slice gives no result, and a frame that stays gives its list', () => {
    let time = 0
    const tasks: (() => void)[] = []
    const scheduler = createScheduler({ now: () => time, later: (slice) => void tasks.push(slice) }, 10)
    const gone = issueDocument()
    const stays = issueDocument()
    const { log, report: reported } = report()
    // Each step takes 6 ms: a slice runs two steps.
    const slow = (document: Document) => (pass: StylePass) => {
      const steps = issueSteps(document, [], [], [], null, pass)
      return {
        next: () => {
          time += 6
          return steps.next()
        },
      }
    }
    scheduler.start('gone', issuesReading(gone.document, slow(gone.document), reported))
    scheduler.start('stays', issuesReading(stays.document, slow(stays.document), reported))
    tasks.shift()?.()
    gone.raw.defaultView = null
    while (tasks.length > 0) tasks.shift()?.()
    expect(log).toHaveLength(1)
    expect(log[0]).toMatch(/^done \[/)
  })
})

describe('issuesWatch', () => {
  function testTimers() {
    const pending = new Map<number, { run: () => void; ms: number }>()
    let next = 0
    const timers: Timers = {
      set: (run, ms) => {
        next += 1
        pending.set(next, { run, ms })
        return next
      },
      clear: (timer) => void pending.delete(timer as number),
    }
    const fire = () => {
      for (const [key, { run }] of [...pending]) {
        pending.delete(key)
        run()
      }
    }
    return { timers, pending, fire }
  }

  const reading = { begin: () => null, done: () => {}, failed: () => {} }

  test('a change holds the reading and starts it again after the delay; a second change waits again', () => {
    const calls: string[] = []
    const readings = {
      start: (key: string, started: unknown) => void calls.push(`start ${key} ${started === reading}`),
      hold: (key: string) => void calls.push(`hold ${key}`),
      stop: (key: string) => void calls.push(`stop ${key}`),
    }
    const { timers, pending, fire } = testTimers()
    const watch = issuesWatch(readings, 'a', reading, timers)
    watch.change()
    expect([...pending.values()].map((timer) => timer.ms)).toEqual([collectDelay])
    watch.change()
    expect(pending.size).toBe(1)
    expect(calls).toEqual(['hold a', 'hold a'])
    fire()
    expect(calls).toEqual(['hold a', 'hold a', 'start a true'])
  })

  test('dispose stops the reading and the timer for good', () => {
    const calls: string[] = []
    const readings = {
      start: (key: string) => void calls.push(`start ${key}`),
      hold: (key: string) => void calls.push(`hold ${key}`),
      stop: (key: string) => void calls.push(`stop ${key}`),
    }
    const { timers, pending, fire } = testTimers()
    const watch = issuesWatch(readings, 'a', reading, timers)
    watch.change()
    watch.dispose()
    expect(pending.size).toBe(0)
    fire()
    expect(calls).toEqual(['hold a', 'stop a'])
  })
})
