import { describe, expect, test } from 'vitest'
import type { Target } from '../../requests/format.ts'
import { loc, record } from '../locate/fiber-fixtures.ts'
import type { Fiber, Site } from '../locate/fiber.ts'
import type { Selected } from './store.ts'
import { groupMembers, selectionSites, selectionTarget } from './target.ts'

// Plain objects in place of DOM nodes: a node has the key of its record, as
// React gives it, its tag, its text nodes and its document.
type PlainNode = {
  tagName: string
  nodeType: number
  childNodes: { nodeType: number; nodeValue: string }[]
  parentNode: null
  isConnected: boolean
  ownerDocument: object
  __reactFiber$test: Fiber
}

const buttonLoc = 'screens/a.tsx:12:9'

function Button() {}

const site: Site = {
  loc: buttonLoc,
  file: 'screens/a.tsx',
  line: 12,
  column: 9,
  tag: 'Button',
  origin: 'library',
}

// A screen with `count` copies of one `Button` (a `map`), each a `button`
// node with one text node.
function screen(texts: string[], place = buttonLoc) {
  const nodes: PlainNode[] = []
  // A live frame document: it has its window. `walks` counts the walks of
  // its nodes.
  const document = {
    walks: 0,
    defaultView: {},
    body: {
      getElementsByTagName: () => {
        document.walks++
        return nodes
      },
    },
  }
  const root = record(null, null, null)
  for (const text of texts) {
    const component = record(Button, loc(place, 'Button', 'library'), root)
    const fiber = record('button', null, component)
    const node: PlainNode = {
      tagName: 'BUTTON',
      nodeType: 1,
      childNodes: [{ nodeType: 3, nodeValue: text }],
      parentNode: null,
      isConnected: true,
      ownerDocument: document,
      __reactFiber$test: fiber,
    }
    fiber.stateNode = node
    nodes.push(node)
  }
  return nodes as unknown as Element[]
}

describe('selectionTarget', () => {
  test('one copy gives the place, the tag of the node and the text', () => {
    const [node] = screen(['Continue'])
    const expected: Target = {
      file: 'screens/a.tsx',
      line: 12,
      column: 9,
      tag: 'Button',
      origin: 'library',
      element: 'button',
      copies: 1,
      label: 'Continue',
    }
    expect(selectionTarget({ node, loc: buttonLoc }, site)).toEqual(expected)
  })

  test('more than one copy gives their count and the text of the selected copy', () => {
    const nodes = screen(['One', 'Two', 'Three'])
    expect(selectionTarget({ node: nodes[1], loc: buttonLoc }, site)).toEqual({
      file: 'screens/a.tsx',
      line: 12,
      column: 9,
      tag: 'Button',
      origin: 'library',
      element: 'button',
      copies: 3,
      label: 'Two',
    })
  })

  test('a long label is cut to 80 characters, and white space is joined', () => {
    const long = `Plan   your\nteam ${'week '.repeat(30)}`
    const [node] = screen([long])
    const target = selectionTarget({ node, loc: buttonLoc }, site)
    expect(target.label).toBe(`Plan your team ${'week '.repeat(30)}`.slice(0, 80).trimEnd())
    expect(target.label.length).toBeLessThanOrEqual(80)
  })

  test('a node that the document does not list still counts as one copy', () => {
    const [node] = screen(['Continue'])
    const lone = { ...(node as unknown as PlainNode), ownerDocument: { body: null } } as unknown as Element
    expect(selectionTarget({ node: lone, loc: buttonLoc }, site).copies).toBe(1)
  })
})

describe('groupMembers', () => {
  const welcome = { id: 'onboarding/welcome', file: 'screens/a.tsx', width: 1280 }
  const mobile = { id: 'onboarding/welcome-mobile', file: 'screens/b.tsx', width: 390 }
  const cardLoc = 'components/PlanCard.tsx:8:5'

  const selectedOf = (screenId: string, nodes: Element[], place = buttonLoc): Selected[] =>
    nodes.map((node, index) => ({ screenId, loc: place, index, name: 'Button', node }))

  const documentOf = (node: Element) => node.ownerDocument as unknown as { walks: number; defaultView: object | null }

  test('gives one member for each element, in their sequence, with its screen, its width and its target', () => {
    const one = selectedOf(welcome.id, screen(['One', 'Two']))
    const two = selectedOf(mobile.id, screen(['Next'], 'screens/b.tsx:4:3'), 'screens/b.tsx:4:3')
    const selected = [one[1], two[0], one[0]]
    const members = groupMembers(selected, selectionSites(selected), [welcome, mobile])
    expect(members?.map((member) => [member.screenId, member.screenFile, member.loc, member.width, member.target.label])).toEqual([
      [welcome.id, 'screens/a.tsx', buttonLoc, 1280, 'Two'],
      [mobile.id, 'screens/b.tsx', 'screens/b.tsx:4:3', 390, 'Next'],
      [welcome.id, 'screens/a.tsx', buttonLoc, 1280, 'One'],
    ])
    expect(members?.map((member) => member.target.copies)).toEqual([2, 1, 2])
    expect(members?.[1].target).toEqual(selectionTarget(two[0], selectionSites(two)[0]!))
  })

  test('counts the copies of the places in one walk of each document', () => {
    const one = selectedOf(welcome.id, screen(['One', 'Two', 'Three']))
    const two = selectedOf(mobile.id, screen(['Next', 'Back'], 'screens/b.tsx:4:3'), 'screens/b.tsx:4:3')
    const selected = [...one, ...two]
    const sites = selectionSites(selected)
    documentOf(one[0].node).walks = 0
    documentOf(two[0].node).walks = 0
    expect(groupMembers(selected, sites, [welcome, mobile])).toHaveLength(5)
    expect(documentOf(one[0].node).walks).toBe(1)
    expect(documentOf(two[0].node).walks).toBe(1)
  })

  test('a member inside an own component has its target in the file of the component, not of its screen', () => {
    const selected = selectedOf(welcome.id, screen(['Plan'], cardLoc), cardLoc)
    const [member] = groupMembers(selected, selectionSites(selected), [welcome]) ?? []
    expect(member.target.file).toBe('components/PlanCard.tsx')
    expect(member.screenFile).toBe('screens/a.tsx')
  })

  // A group that is not whole takes no edit: a list with fewer members would
  // give each element the row of a different one.
  test('null when an element has no place in the code', () => {
    const selected = selectedOf(welcome.id, screen(['One', 'Two']))
    const sites = selectionSites(selected)
    expect(groupMembers(selected, [sites[0], null], [welcome])).toBeNull()
  })

  test('null when the screen of an element is not in the list', () => {
    const one = selectedOf(welcome.id, screen(['One']))
    const two = selectedOf('onboarding/gone', screen(['Two']))
    const selected = [...one, ...two]
    expect(groupMembers(selected, selectionSites(selected), [welcome, mobile])).toBeNull()
  })

  test('null when the node of an element is not in a live frame', () => {
    const selected = selectedOf(welcome.id, screen(['One', 'Two']))
    const sites = selectionSites(selected)
    const out = { ...selected[1], node: { ...(selected[1].node as unknown as PlainNode), isConnected: false } as unknown as Element }
    expect(groupMembers([selected[0], out], sites, [welcome])).toBeNull()
    documentOf(selected[0].node).defaultView = null
    expect(groupMembers(selected, sites, [welcome])).toBeNull()
  })

  test('no element gives no member', () => {
    expect(groupMembers([], [], [welcome])).toEqual([])
  })
})

describe('selectionSites', () => {
  test('gives the place of each element, and null for an element with none', () => {
    const [node] = screen(['One'])
    const sites = selectionSites([
      { node, loc: buttonLoc },
      { node, loc: 'screens/a.tsx:99:1' },
    ])
    expect(sites.map((entry) => entry?.loc ?? null)).toEqual([buttonLoc, null])
  })
})
