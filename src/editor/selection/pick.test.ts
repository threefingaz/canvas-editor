import { describe, expect, test } from 'vitest'
import { loc, record } from '../locate/fiber-fixtures.ts'
import { fiberOf, sameComponent, screenElement, type Fiber } from '../locate/fiber.ts'
import { markedPage } from '../../runtime/marks-fixtures.ts'
import {
  clickSelection,
  findAgain,
  hiddenBy,
  hitAt,
  likeOf,
  nodesAt,
  nodesByLoc,
  pickAt,
  pickElement,
  picksByLoc,
  refind,
  refindAll,
  samePicks,
  screenRendered,
  siblingsOf,
  sitesIn,
  type FrameDocument,
} from './pick.ts'

// The preview hides no node.
const nothing = () => false

// Plain objects in place of DOM nodes. A node has the key of its record, as
// React gives it, and its parent node.
function host(tag: string, parent: Fiber, parentNode: object | null): { fiber: Fiber; node: Element } {
  const fiber = record(tag, null, parent)
  const node = { tag, parentNode, __reactFiber$test: fiber } as unknown as Element
  fiber.stateNode = node
  return { fiber, node }
}

// The names of the components of the records are different from the tags
// that the screen file writes: the name of an element comes from its tag.
function StackRoot() {}
function ChipRoot() {}
function Row() {}
function CardRoot() {}

const stackLoc = 'screens/a.tsx:10:5'
const chipLoc = 'screens/a.tsx:12:9'

// A Stack with three Chips from one line (a `map`); each Chip is a `div` with a `span`.
function screen() {
  const root = record(null, null, null)
  const stack = record(StackRoot, loc(stackLoc, 'Stack', 'library'), root)
  const stackDiv = host('div', stack, null)
  const chips = [0, 1, 2].map(() => {
    const chip = record(ChipRoot, loc(chipLoc, 'Chip', 'library'), stackDiv.fiber)
    const div = host('div', chip, stackDiv.node)
    const span = host('span', div.fiber, div.node)
    return { div: div.node, span: span.node }
  })
  // A node that React did not make, inside the second chip.
  const extra = { tag: 'i', parentNode: chips[1].span } as unknown as Element
  const nodes = [stackDiv.node, ...chips.flatMap((chip) => [chip.div, chip.span]), extra]
  return { nodes, stackDiv: stackDiv.node, chips, extra }
}

const rowLoc = 'screens/b.tsx:20:7'
const cardLoc = 'screens/b.tsx:8:10'

// Two `Row`s from one line (a `map`). `Row` is a component of the screen file
// that renders no node of its own: it renders a `Card` written on a different
// line, and the `Card` is a `div` with a `span`.
function rows() {
  const root = record(null, null, null)
  const list = host('section', root, null)
  const items = [0, 1].map(() => {
    const row = record(Row, loc(rowLoc, 'Row', 'local'), list.fiber)
    const card = record(CardRoot, loc(cardLoc, 'Card', 'library'), row)
    const div = host('div', card, list.node)
    const span = host('span', div.fiber, div.node)
    return { row, div: div.node, span: span.node }
  })
  const nodes = [list.node, ...items.flatMap((item) => [item.div, item.span])]
  return { nodes, items }
}

// `root`: the root element, with the marks of the runtime (`markedPage`).
function frameDocument(
  nodes: Element[],
  atPoint: Element | null,
  rendered = true,
  root: FrameDocument['documentElement'] = { hasAttribute: () => false },
): FrameDocument {
  return {
    elementFromPoint: () => atPoint,
    documentElement: root,
    // Before the app mounts, the page has only the nodes of its HTML file.
    body: { getElementsByTagName: () => (rendered ? nodes : [{} as Element]) },
  }
}

describe('sitesIn', () => {
  const place = (result: ReturnType<typeof sitesIn>) =>
    result.map(({ node, site }) => [(node as unknown as { tag: string }).tag, site.loc, site.tag, site.origin])

  test('gives each copy of each place with its first node, and skips nodes with no own element', () => {
    const { nodes, chips, stackDiv } = screen()
    const result = sitesIn(frameDocument(nodes, null))
    expect(result.map((entry) => entry.node)).toEqual([stackDiv, chips[0].div, chips[1].div, chips[2].div])
    expect(place(result)).toEqual([
      ['div', stackLoc, 'Stack', 'library'],
      ['div', chipLoc, 'Chip', 'library'],
      ['div', chipLoc, 'Chip', 'library'],
      ['div', chipLoc, 'Chip', 'library'],
    ])
  })

  test('gives the elements that share a node, inner first', () => {
    const { nodes, items } = rows()
    const result = sitesIn(frameDocument(nodes, null))
    expect(result.map((entry) => entry.node)).toEqual([items[0].div, items[0].div, items[1].div, items[1].div])
    expect(result.map((entry) => entry.site.loc)).toEqual([cardLoc, rowLoc, cardLoc, rowLoc])
  })

  test('a document with no body gives nothing', () => {
    expect(sitesIn({ ...frameDocument([], null), body: null })).toEqual([])
  })

  test('each copy of a `map` has its index among the copies of its place, as a click gives it', () => {
    const { nodes, chips } = screen()
    const document = frameDocument(nodes, null)
    const result = sitesIn(document)
    expect(result.map((entry) => entry.index)).toEqual([0, 0, 1, 2])
    for (const entry of result) {
      expect(findAgain(document, entry.site.loc, entry.index!)?.node).toBe(entry.node)
    }
    expect(pickAt(frameDocument(nodes, chips[2].span), { x: 0, y: 0 }, nothing)?.index).toBe(result[3].index)
  })

  test('the inner and the outer element of one node each have the index of their own place', () => {
    const { nodes } = rows()
    const document = frameDocument(nodes, null)
    const result = sitesIn(document)
    expect(result.map((entry) => [entry.site.loc, entry.index])).toEqual([
      [cardLoc, 0],
      [rowLoc, 0],
      [cardLoc, 1],
      [rowLoc, 1],
    ])
    for (const entry of result) {
      expect(findAgain(document, entry.site.loc, entry.index!)?.node).toBe(entry.node)
    }
  })

  test('an element that repeats the location of an inner element of its node has no index, and counts no copy', () => {
    const root = record(null, null, null)
    const [first, second] = [0, 1].map(() => {
      // A component that renders itself through a second one: two records
      // with one location on one node, and one of a different place between.
      const outer = record(Row, loc(rowLoc, 'Row', 'local'), root)
      const card = record(CardRoot, loc(cardLoc, 'Card', 'library'), outer)
      const inner = record(Row, loc(rowLoc, 'Row', 'local'), card)
      return host('div', inner, null).node
    })
    const document = frameDocument([first, second], null)
    expect(sitesIn(document).map((entry) => [entry.site.loc, entry.index])).toEqual([
      [rowLoc, 0],
      [cardLoc, 0],
      [rowLoc, null],
      [rowLoc, 1],
      [cardLoc, 1],
      [rowLoc, null],
    ])
    expect(nodesByLoc(document).get(rowLoc)).toEqual([first, second])
    expect(findAgain(document, rowLoc, 1)?.node).toBe(second)
  })

  test('each entry has the type of its record', () => {
    const { nodes } = rows()
    expect(sitesIn(frameDocument(nodes, null)).map((entry) => entry.type)).toEqual([CardRoot, Row, CardRoot, Row])
  })
})

describe('picksByLoc', () => {
  test('gives each copy of each place as findAgain gives it', () => {
    for (const { nodes } of [screen(), rows()]) {
      const document = frameDocument(nodes, null)
      for (const [place, picks] of picksByLoc(document)) {
        expect(picks).toEqual(nodesAt(document, place).map((_, index) => findAgain(document, place, index)))
      }
    }
    expect([...picksByLoc(frameDocument(screen().nodes, null)).keys()]).toEqual([stackLoc, chipLoc])
  })
})

describe('pickElement', () => {
  test('a parent element of the breadcrumb gives its first node and its index', () => {
    const { nodes, chips, stackDiv } = screen()
    const stack = screenElement(fiberOf(chips[2].div))!.return!.return!
    expect(pickElement(frameDocument(nodes, null), stack)).toEqual({ node: stackDiv, loc: stackLoc, index: 0, name: 'Stack' })
  })

  test('an element that shares its node with an inner element gives its own location and index', () => {
    const { nodes, items } = rows()
    expect(pickElement(frameDocument(nodes, null), items[1].row)).toEqual({ node: items[1].div, loc: rowLoc, index: 1, name: 'Row' })
  })

  test('a record with no location, or none at all, gives null', () => {
    const { nodes, chips } = screen()
    expect(pickElement(frameDocument(nodes, null), fiberOf(chips[0].span))).toBeNull()
    expect(pickElement(frameDocument(nodes, null), null)).toBeNull()
  })

  test('an element whose node is not among the nodes of the document gives null, not the first index', () => {
    const { nodes, chips } = screen()
    const chip = screenElement(fiberOf(chips[1].div))
    const others = nodes.filter((node) => node !== chips[1].div)
    expect(pickElement(frameDocument(others, null), chip)).toBeNull()
  })
})

describe('pickAt', () => {
  test('an inner node gives the screen element, its first node and its index', () => {
    const { nodes, chips } = screen()
    const picked = pickAt(frameDocument(nodes, chips[1].span), { x: 5, y: 5 }, nothing)
    expect(picked).toEqual({ node: chips[1].div, loc: chipLoc, index: 1, name: 'Chip' })
  })

  test('a node that React did not make gives the element of its parent node', () => {
    const { nodes, chips, extra } = screen()
    expect(pickAt(frameDocument(nodes, extra), { x: 5, y: 5 }, nothing)?.node).toBe(chips[1].div)
  })

  test('no node at the point gives null', () => {
    const { nodes } = screen()
    expect(pickAt(frameDocument(nodes, null), { x: 5, y: 5 }, nothing)).toBeNull()
  })

  test('a node outside the screen elements gives null', () => {
    const { nodes } = screen()
    const outside = { tag: 'body', parentNode: null } as unknown as Element
    expect(pickAt(frameDocument(nodes, outside), { x: 5, y: 5 }, nothing)).toBeNull()
  })
})

describe('hitAt', () => {
  test('gives the screen element at the point with no index', () => {
    const { nodes, chips } = screen()
    expect(hitAt(frameDocument(nodes, chips[1].span), { x: 5, y: 5 }, nothing)).toEqual({ node: chips[1].div, loc: chipLoc, name: 'Chip' })
    expect(hitAt(frameDocument(nodes, null), { x: 5, y: 5 }, nothing)).toBeNull()
  })
})

describe('a node that the preview hides', () => {
  test('pickAt and hitAt give null for an element whose first node is hidden', () => {
    const { nodes, chips } = screen()
    const hidden = (node: Element) => node === chips[1].div
    expect(pickAt(frameDocument(nodes, chips[1].span), { x: 5, y: 5 }, hidden)).toBeNull()
    expect(hitAt(frameDocument(nodes, chips[1].span), { x: 5, y: 5 }, hidden)).toBeNull()
    expect(pickAt(frameDocument(nodes, chips[0].span), { x: 5, y: 5 }, hidden)?.node).toBe(chips[0].div)
  })

  test('hiddenBy: the node or one of its parents matches the selector', () => {
    const inside = { closest: (selector: string) => (selector === '[data-canvas-edit~="e1"]' ? {} : null) }
    const outside = { closest: () => null }
    expect(hiddenBy('[data-canvas-edit~="e1"]')(inside)).toBe(true)
    expect(hiddenBy('[data-canvas-edit~="e1"]')(outside)).toBe(false)
  })

  test('hiddenBy with no selector hides nothing', () => {
    expect(hiddenBy(null)({ closest: () => ({}) })).toBe(false)
  })
})

describe('clickSelection', () => {
  const picked = { loc: chipLoc, index: 0 }

  test('a plain click selects the element at the point', () => {
    expect(clickSelection(false, picked)).toEqual({ action: 'select', picked })
  })

  test('a plain click on no element clears the selection', () => {
    expect(clickSelection(false, null)).toEqual({ action: 'clear' })
  })

  test('a click with a modifier adds the element or takes it out', () => {
    expect(clickSelection(true, picked)).toEqual({ action: 'toggle', picked })
  })

  test('a click with a modifier on no element does nothing', () => {
    expect(clickSelection(true, null)).toBeNull()
  })
})

// The components of a frame document: each frame loads its own copy of each
// module, thus a second call gives new functions with the same text.
function components() {
  return {
    // The own component `Button` of the project.
    Own: function Button() {
      return 'own'
    },
    // A different component with the same name, from a different file.
    Other: function Button() {
      return 'other'
    },
    // The `Button` of the library.
    Library: function Button() {
      return 'library'
    },
  }
}

// A section with five elements, each a `button` node: a library `Button`, two
// own `Button`s from one line (a `map`), a `Button` of a different file, and
// a `Card.Header` of the library.
function buttons(file = 'screens/a.tsx') {
  const types = components()
  const root = record(null, null, null)
  const section = host('section', root, null)
  const element = (type: unknown, place: string, tag: string, origin: 'library' | 'local') => {
    const fiber = record(type, loc(place, tag, origin), section.fiber)
    return { fiber, node: host('button', fiber, section.node).node }
  }
  const library = element(types.Library, `${file}:5:7`, 'Button', 'library')
  const own = [0, 1].map(() => element(types.Own, `${file}:7:9`, 'Button', 'local'))
  const other = element(types.Other, `${file}:9:7`, 'Button', 'local')
  const header = element(function CardHeader() {}, `${file}:11:7`, 'Card.Header', 'library')
  const nodes = [section.node, library.node, ...own.map((item) => item.node), other.node, header.node]
  return { document: frameDocument(nodes, null), library, own, other, header, file }
}

describe('sameComponent', () => {
  test('the same type, and two functions with the same text of two frame documents', () => {
    const first = components()
    const second = components()
    expect(sameComponent(first.Own, first.Own)).toBe(true)
    expect(sameComponent(first.Own, second.Own)).toBe(true)
    expect(sameComponent('div', 'div')).toBe(true)
  })

  test('two components with one name and different texts are two', () => {
    const { Own, Other } = components()
    expect(Own.name).toBe(Other.name)
    expect(sameComponent(Own, Other)).toBe(false)
  })

  // A known limit: the value of a location prop does not carry the import of
  // its tag, thus two thin wrappers with one name and one text, from two
  // files, cannot be told apart, and "Select all the same" takes the two.
  test('two components with one name and the same text from two files count as one', () => {
    const one = function Button(props: object) {
      return props
    }
    const two = function Button(props: object) {
      return props
    }
    expect(one).not.toBe(two)
    expect(sameComponent(one, two)).toBe(true)
  })

  test('a type of `memo` or `forwardRef` is compared by its function', () => {
    const first = components()
    const second = components()
    expect(sameComponent({ type: { render: first.Own } }, { type: { render: second.Own } })).toBe(true)
    expect(sameComponent({ render: first.Own }, { render: first.Other })).toBe(false)
  })

  test('a type with no function is the same only as itself', () => {
    expect(sameComponent('div', 'span')).toBe(false)
    expect(sameComponent({}, {})).toBe(false)
    expect(sameComponent(null, components().Own)).toBe(false)
  })
})

describe('samePicks', () => {
  test('the copies of a `map` come with their index, in document order', () => {
    const { nodes, chips } = screen()
    const like = likeOf(screenElement(fiberOf(chips[1].div)))!
    expect(like).toMatchObject({ tag: 'Chip', origin: 'library' })
    expect(samePicks(frameDocument(nodes, null), like, nothing)).toEqual(
      chips.map((chip, index) => ({ node: chip.div, loc: chipLoc, name: 'Chip', index })),
    )
  })

  test('an element that shares its node with an inner element has its own location and index', () => {
    const { nodes, items } = rows()
    expect(samePicks(frameDocument(nodes, null), likeOf(items[0].row)!, nothing)).toEqual(
      items.map((item, index) => ({ node: item.div, loc: rowLoc, name: 'Row', index })),
    )
    const card = screenElement(fiberOf(items[1].div))
    expect(samePicks(frameDocument(nodes, null), likeOf(card)!, nothing).map((picked) => [picked.loc, picked.index])).toEqual([
      [cardLoc, 0],
      [cardLoc, 1],
    ])
  })

  test('a tag with a dot is one name', () => {
    const { document, header, file } = buttons()
    expect(samePicks(document, likeOf(header.fiber)!, nothing)).toEqual([
      { node: header.node, loc: `${file}:11:7`, name: 'Card.Header', index: 0 },
    ])
    expect(samePicks(document, { tag: 'Card', origin: 'library', type: null }, nothing)).toEqual([])
  })

  test('an element that the preview hides is left out, and counts for the index of the next copy', () => {
    const { nodes, chips } = screen()
    const like = likeOf(screenElement(fiberOf(chips[0].div)))!
    const hidden = (node: Element) => node === chips[1].div
    expect(samePicks(frameDocument(nodes, null), like, hidden).map((picked) => picked.index)).toEqual([0, 2])
  })

  test('an own component and a library component with one name are two', () => {
    const { document, library, own } = buttons()
    expect(samePicks(document, likeOf(library.fiber)!, nothing).map((picked) => picked.node)).toEqual([library.node])
    expect(samePicks(document, likeOf(own[0].fiber)!, nothing).map((picked) => [picked.node, picked.index])).toEqual([
      [own[0].node, 0],
      [own[1].node, 1],
    ])
  })

  test('two `local` components with one name from different files are two', () => {
    const { document, other, file } = buttons()
    expect(samePicks(document, likeOf(other.fiber)!, nothing)).toEqual([
      { node: other.node, loc: `${file}:9:7`, name: 'Button', index: 0 },
    ])
  })

  test('an element of a different frame document finds the same component there', () => {
    const first = buttons('screens/a.tsx')
    const second = buttons('screens/a-mobile.tsx')
    expect(first.own[0].fiber.type).not.toBe(second.own[0].fiber.type)
    expect(samePicks(second.document, likeOf(first.own[0].fiber)!, nothing).map((picked) => picked.node)).toEqual(
      second.own.map((item) => item.node),
    )
    expect(samePicks(second.document, likeOf(first.library.fiber)!, nothing).map((picked) => picked.node)).toEqual([
      second.library.node,
    ])
  })

  test('with no other element of its kind, it gives the element itself', () => {
    const { nodes, stackDiv } = screen()
    const like = likeOf(screenElement(fiberOf(stackDiv)))!
    expect(samePicks(frameDocument(nodes, null), like, nothing)).toEqual([{ node: stackDiv, loc: stackLoc, name: 'Stack', index: 0 }])
  })

  test('a document with no element of the kind, or with no body, gives nothing', () => {
    const { nodes } = screen()
    const like = { tag: 'Button', origin: 'library' as const, type: null }
    expect(samePicks(frameDocument(nodes, null), like, nothing)).toEqual([])
    expect(samePicks({ ...frameDocument([], null), body: null }, like, nothing)).toEqual([])
  })

  test('likeOf: an element with no place in the code gives null', () => {
    expect(likeOf(record('div', null, null))).toBeNull()
    expect(likeOf(null)).toBeNull()
  })
})

describe('findAgain', () => {
  test('finds the element with the same location and index in a new document', () => {
    const before = screen()
    const picked = pickAt(frameDocument(before.nodes, before.chips[2].span), { x: 5, y: 5 }, nothing)!
    const after = screen()
    expect(findAgain(frameDocument(after.nodes, null), picked.loc, picked.index)).toEqual({
      node: after.chips[2].div,
      loc: chipLoc,
      index: 2,
      name: 'Chip',
    })
  })

  test('counts the first node of each element with the location, in document order', () => {
    const { nodes, chips, stackDiv } = screen()
    const document = frameDocument(nodes, null)
    expect([0, 1, 2].map((index) => findAgain(document, chipLoc, index)?.node)).toEqual(chips.map((chip) => chip.div))
    expect(findAgain(document, stackLoc, 0)?.node).toBe(stackDiv)
    expect(findAgain(document, stackLoc, 1)).toBeNull()
  })

  test('finds an element that shares its node with an inner element', () => {
    const { nodes, items } = rows()
    const document = frameDocument(nodes, null)
    expect(findAgain(document, rowLoc, 1)).toEqual({ node: items[1].div, loc: rowLoc, index: 1, name: 'Row' })
    expect(findAgain(document, cardLoc, 1)).toEqual({ node: items[1].div, loc: cardLoc, index: 1, name: 'Card' })
  })

  test('gives null when the element is gone', () => {
    const { nodes } = screen()
    expect(findAgain(frameDocument(nodes, null), chipLoc, 3)).toBeNull()
    expect(findAgain(frameDocument(nodes, null), 'screens/a.tsx:99:1', 0)).toBeNull()
  })
})

describe('nodesAt', () => {
  test('gives the first node of each copy of a place, in document order', () => {
    const { nodes, chips, stackDiv } = screen()
    const document = frameDocument(nodes, null)
    expect(nodesAt(document, chipLoc)).toEqual(chips.map((chip) => chip.div))
    expect(nodesAt(document, stackLoc)).toEqual([stackDiv])
  })

  test('gives the shared node of an element that renders no node of its own', () => {
    const { nodes, items } = rows()
    const document = frameDocument(nodes, null)
    expect(nodesAt(document, rowLoc)).toEqual(items.map((item) => item.div))
    expect(nodesAt(document, cardLoc)).toEqual(items.map((item) => item.div))
  })

  test('gives no node for a place that draws nothing, or a document with no body', () => {
    const { nodes } = screen()
    expect(nodesAt(frameDocument(nodes, null), 'screens/a.tsx:99:1')).toEqual([])
    expect(nodesAt({ ...frameDocument(nodes, null), body: null }, chipLoc)).toEqual([])
  })
})

describe('nodesByLoc', () => {
  test('gives the nodes of each place in one walk, as nodesAt gives them', () => {
    const one = screen()
    const document = frameDocument(one.nodes, null)
    const map = nodesByLoc(document)
    expect([...map.keys()]).toEqual([stackLoc, chipLoc])
    expect(map.get(chipLoc)).toEqual(nodesAt(document, chipLoc))
    expect(map.get(stackLoc)).toEqual(nodesAt(document, stackLoc))
    const two = rows()
    const shared = frameDocument(two.nodes, null)
    expect(nodesByLoc(shared).get(rowLoc)).toEqual(nodesAt(shared, rowLoc))
    expect(nodesByLoc(shared).get(cardLoc)).toEqual(nodesAt(shared, cardLoc))
  })
})

// `refind` with the place of the element as it is, and a walk of the document
// for the element at a place.
function refindIn(
  selected: Parameters<typeof refind>[0],
  document: Parameters<typeof refind>[1],
  placeOf: (loc: string) => string | null = (loc) => loc,
) {
  return refind(selected, document, placeOf, (loc, index) => findAgain(document, loc, index), () => true)
}

describe('refind', () => {
  const ownNode = (ownerDocument: unknown, isConnected: boolean) => ({ ownerDocument, isConnected })

  test('keeps a node that is still in the current document', () => {
    const { nodes } = screen()
    const document = frameDocument(nodes, null)
    expect(refindIn({ node: ownNode(document, true), loc: chipLoc, index: 0 }, document)).toEqual({ action: 'keep' })
  })

  test('waits while the new document has no screen yet', () => {
    const document = frameDocument([], null, false)
    expect(refindIn({ node: ownNode({}, true), loc: chipLoc, index: 0 }, document)).toEqual({ action: 'wait' })
  })

  test('selects the element again in a new document, or in the same document when the node is out', () => {
    const { nodes, chips } = screen()
    const document = frameDocument(nodes, null)
    const expected = { action: 'select', picked: { node: chips[1].div, loc: chipLoc, index: 1, name: 'Chip' } }
    expect(refindIn({ node: ownNode({}, true), loc: chipLoc, index: 1 }, document)).toEqual(expected)
    expect(refindIn({ node: ownNode(document, false), loc: chipLoc, index: 1 }, document)).toEqual(expected)
  })

  test('clears when the element is gone', () => {
    const { nodes } = screen()
    expect(refindIn({ node: ownNode({}, true), loc: chipLoc, index: 3 }, frameDocument(nodes, null))).toEqual({ action: 'clear' })
  })

  test('selects the element at the place that placeOf gives after a change of the screen file', () => {
    const { nodes, chips } = screen()
    const old = 'screens/a.tsx:9:9'
    const placeOf = (loc: string) => (loc === old ? chipLoc : null)
    expect(refindIn({ node: ownNode({}, true), loc: old, index: 2 }, frameDocument(nodes, null), placeOf)).toEqual({
      action: 'select',
      picked: { node: chips[2].div, loc: chipLoc, index: 2, name: 'Chip' },
    })
  })

  test('clears when the new place is not certain or has no such element', () => {
    const { nodes } = screen()
    const document = frameDocument(nodes, null)
    const old = 'screens/a.tsx:9:9'
    expect(refindIn({ node: ownNode({}, true), loc: old, index: 0 }, document, () => null)).toEqual({ action: 'clear' })
    expect(refindIn({ node: ownNode({}, true), loc: old, index: 3 }, document, () => chipLoc)).toEqual({ action: 'clear' })
  })

  test('never takes the element at the old place when placeOf gives no place: a sibling can be there now', () => {
    // The agent added lines above: a Chip is at the old place of the selected
    // element, whose new place is not certain.
    const { nodes } = screen()
    const asked: string[] = []
    const placeOf = (loc: string) => {
      asked.push(loc)
      return null
    }
    expect(refindIn({ node: ownNode({}, true), loc: chipLoc, index: 1 }, frameDocument(nodes, null), placeOf)).toEqual({
      action: 'clear',
    })
    expect(asked).toEqual([chipLoc])
  })

  test('takes the new place over the old one when the two have an element', () => {
    const { nodes, stackDiv } = screen()
    const placeOf = (loc: string) => (loc === chipLoc ? stackLoc : null)
    const result = refindIn({ node: ownNode({}, true), loc: chipLoc, index: 0 }, frameDocument(nodes, null), placeOf)
    expect(result).toMatchObject({ action: 'select', picked: { loc: stackLoc, index: 0 } })
    expect(result.action === 'select' && result.picked.node).toBe(stackDiv)
  })
})

describe('refindAll', () => {
  const ownNode = (ownerDocument: unknown, isConnected: boolean) => ({ ownerDocument, isConnected })

  test('gives the result of refind for each element, in their sequence', () => {
    const { nodes, chips, stackDiv } = screen()
    const document = frameDocument(nodes, null)
    const selected = [
      { node: ownNode({}, true), loc: chipLoc, index: 2 },
      { node: ownNode(document, true), loc: chipLoc, index: 0 },
      { node: ownNode({}, true), loc: stackLoc, index: 0 },
      { node: ownNode({}, true), loc: chipLoc, index: 3 },
    ]
    expect(refindAll(selected, document)).toEqual(selected.map((entry) => refindIn(entry, document)))
    expect(refindAll(selected, document).map((result) => (result.action === 'select' ? result.picked.node : result.action))).toEqual([
      chips[2].div,
      'keep',
      stackDiv,
      'clear',
    ])
  })

  test('takes the place of each element from placeOf, and clears one with no certain place', () => {
    const { nodes, chips } = screen()
    const old = 'screens/a.tsx:9:9'
    const selected = [
      { node: ownNode({}, true), loc: old, index: 1 },
      { node: ownNode({}, true), loc: chipLoc, index: 1 },
    ]
    const results = refindAll(selected, frameDocument(nodes, null), (entry) => (entry.loc === old ? chipLoc : null))
    expect(results).toEqual([
      { action: 'select', picked: { node: chips[1].div, loc: chipLoc, index: 1, name: 'Chip' } },
      { action: 'clear' },
    ])
  })

  test('walks the document one time for all elements, and not at all while each node is kept', () => {
    const { nodes } = screen()
    let walks = 0
    const counted = (document: FrameDocument): FrameDocument => ({
      ...document,
      // The marks of `<Prototype />` say that the screen is there.
      documentElement: { hasAttribute: () => true },
      body: {
        getElementsByTagName: () => {
          walks++
          return nodes
        },
      },
    })
    const document = counted(frameDocument(nodes, null))
    refindAll([{ node: ownNode(document, true), loc: chipLoc, index: 0 }], document)
    expect(walks).toBe(0)
    const gone = [0, 1, 2].map((index) => ({ node: ownNode({}, true), loc: chipLoc, index }))
    expect(refindAll(gone, document).every((result) => result.action === 'select')).toBe(true)
    expect(walks).toBe(1)
  })

  test('waits while the new document has no screen yet', () => {
    const document = frameDocument([], null, false)
    expect(refindAll([{ node: ownNode({}, true), loc: chipLoc, index: 0 }], document)).toEqual([{ action: 'wait' }])
  })
})

describe('an element after a reload of the frame', () => {
  const gone = (loc: string) => ({ node: { ownerDocument: {}, isConnected: true }, loc, index: 0 })
  const actions = (document: FrameDocument, loc: string) => refindAll([gone(loc)], document).map((result) => result.action)

  test('`<Prototype />` says when the screen is there: until then the element waits, next to the nodes of the shell', () => {
    const page = markedPage()
    page.prototype()
    const shell = frameDocument(rows().nodes, null, true, page.root)
    expect(screenRendered(shell)).toBe(false)
    expect(actions(shell, chipLoc)).toEqual(['wait'])
    page.ready('a')
    expect(actions(frameDocument(screen().nodes, null, true, page.root), chipLoc)).toEqual(['select'])
    // The screen is there, and no element of its file: it is gone.
    expect(actions(shell, chipLoc)).toEqual(['clear'])
  })

  test('a screen that failed is there too', () => {
    const page = markedPage()
    page.prototype()
    page.error('Boom')
    const document = frameDocument([], null, true, page.root)
    expect(screenRendered(document)).toBe(true)
    expect(actions(document, chipLoc)).toEqual(['clear'])
  })

  test('in an app with its own router it waits for an element of its file', () => {
    expect(actions(frameDocument(rows().nodes, null), chipLoc)).toEqual(['wait'])
    const { nodes } = screen()
    expect(actions(frameDocument(nodes, null), chipLoc)).toEqual(['select'])
    expect(actions(frameDocument(nodes, null), 'screens/a.tsx:99:1')).toEqual(['clear'])
  })
})

describe('screenRendered', () => {
  test('in an app with its own router, the first node of React says it, also next to nodes of the HTML file', () => {
    const { nodes } = screen()
    expect(screenRendered(frameDocument([{} as Element, ...nodes], null))).toBe(true)
  })

  test('is false while the page has no node of React', () => {
    expect(screenRendered(frameDocument([], null))).toBe(false)
    expect(screenRendered(frameDocument([], null, false))).toBe(false)
  })
})

describe('siblingsOf', () => {
  // A DOM node with its element children and its parent element.
  type Node = { tag: string; parentNode: Node | null; parentElement: Node | null; children: Node[] }

  function element(tag: string, fiber: Fiber, parent: Node | null): Node {
    const node: Node = { tag, parentNode: parent, parentElement: parent, children: [] }
    Object.assign(node, { __reactFiber$test: fiber })
    fiber.stateNode = node
    parent?.children.push(node)
    return node
  }

  // A located element that renders a host node of the tag.
  function placed(location: string, tag: string, parentFiber: Fiber, parentNode: Node | null) {
    const fiber = record(ChipRoot, loc(location, 'Typography', 'library'), parentFiber)
    return { fiber, node: element(tag, record(tag, null, fiber), parentNode) }
  }

  const parentLoc = 'screens/c.tsx:5:3'
  const firstLoc = 'screens/c.tsx:6:5'
  const secondLoc = 'screens/c.tsx:7:5'
  const thirdLoc = 'screens/c.tsx:8:5'

  // A Stack with three sibling elements, each from its own line.
  function stack() {
    const root = record(null, null, null)
    const parent = placed(parentLoc, 'div', root, null)
    const children = [firstLoc, secondLoc, thirdLoc].map((location) => placed(location, 'p', parent.fiber.child!, parent.node))
    return { parent: parent.node, children: children.map((child) => child.node), fibers: children.map((child) => child.fiber) }
  }

  const display = (value: string) => () => value
  const node = (value: Node) => value as unknown as Element

  test('gives the position, the count and the container of the parent', () => {
    const { children } = stack()
    expect(siblingsOf(node(children[1]), secondLoc, 1, display('flex'))).toEqual({
      position: 1,
      count: 3,
      container: 'flex',
      movable: true,
    })
    expect(siblingsOf(node(children[0]), firstLoc, 1, display('inline-grid'))?.container).toBe('grid')
  })

  test('a parent that is not flex or grid has no container, and the move is still possible', () => {
    const { children } = stack()
    expect(siblingsOf(node(children[2]), thirdLoc, 1, display('block'))).toEqual({
      position: 2,
      count: 3,
      container: null,
      movable: true,
    })
  })

  test('reads the display of the parent node', () => {
    const { parent, children } = stack()
    const seen: unknown[] = []
    siblingsOf(node(children[0]), firstLoc, 1, (target) => {
      seen.push(target)
      return 'flex'
    })
    expect(seen).toEqual([parent])
  })

  test('no move for a place that draws more than one copy', () => {
    const { chips, stackDiv } = screen()
    Object.assign(stackDiv, { children: chips.map((chip) => chip.div) })
    for (const chip of chips) Object.assign(chip.div, { parentElement: stackDiv })
    expect(siblingsOf(chips[0].div, chipLoc, 3, display('flex'))?.movable).toBe(false)
    // A list from one line is not a list of different elements, even with one copy counted.
    expect(siblingsOf(chips[0].div, chipLoc, 1, display('flex'))?.movable).toBe(false)
  })

  test('no move when a child node is not the first node of a screen element', () => {
    const { parent, children } = stack()
    element('span', record('span', null, null), parent)
    expect(siblingsOf(node(children[0]), firstLoc, 1, display('flex'))).toMatchObject({ count: 4, movable: false })
  })

  test('no move when a child has a different parent in the code', () => {
    const { parent, children } = stack()
    // An element of a different place in the code whose node is a child of the same parent node.
    const other = record(null, null, null)
    const outer = record(ChipRoot, loc('screens/c.tsx:20:1', 'Box', 'library'), other)
    placed('screens/c.tsx:21:3', 'p', outer, parent)
    expect(siblingsOf(node(children[0]), firstLoc, 1, display('flex'))?.movable).toBe(false)
  })

  test('no move for an inner element that shares its node with an outer element', () => {
    const { parent, fibers } = stack()
    // A wrapper on line 9 whose child element (line 30) renders the node.
    const wrapper = record(Row, loc('screens/c.tsx:9:5', 'Row', 'local'), fibers[0].return)
    const inner = placed('screens/c.tsx:30:3', 'p', wrapper, parent)
    expect(siblingsOf(node(inner.node), 'screens/c.tsx:9:5', 1, display('flex'))).toMatchObject({
      position: 3,
      count: 4,
      movable: true,
    })
    expect(siblingsOf(node(inner.node), 'screens/c.tsx:30:3', 1, display('flex'))?.movable).toBe(false)
  })

  test('no move for an only child', () => {
    const root = record(null, null, null)
    const parent = placed(parentLoc, 'div', root, null)
    const child = placed(firstLoc, 'p', parent.fiber.child!, parent.node)
    expect(siblingsOf(node(child.node), firstLoc, 1, display('flex'))).toEqual({
      position: 0,
      count: 1,
      container: 'flex',
      movable: false,
    })
  })

  test('null for a node with no parent element', () => {
    const root = record(null, null, null)
    const alone = placed(parentLoc, 'div', root, null)
    expect(siblingsOf(node(alone.node), parentLoc, 1, display('flex'))).toBeNull()
  })
})
