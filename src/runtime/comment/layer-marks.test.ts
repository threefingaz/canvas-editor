import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { pinSize } from '../../editor/comments/pins.ts'
import type { Edit, RequestFile, Target } from '../../requests/format.ts'
import type { ControlStore } from '../controls.ts'
import type { Rect } from '../dom.ts'
import { markPlace, type PageElement, type PageMark } from './comment-model.ts'
import { createMarks, markRect } from './layer-marks.ts'

const mark = (key: string, x: number, y: number): PageMark => ({
  key,
  number: 1,
  ids: [key],
  replied: false,
  rect: { x, y, width: 100, height: 40 },
  title: 'Mark 1',
})

describe('markRect: the mark of a thread from the record of a pass', () => {
  test('the place of the mark at its element, with the size that the pass read', () => {
    const record = { marks: [mark('a', 400, 200)], sizes: new Map([['a', { width: 36, height: pinSize }]]) }
    const { left, top } = markPlace({ x: 400, y: 200, width: 100, height: 40 })
    expect(markRect(record, 'a')).toEqual({ x: left, y: top, width: 36, height: pinSize })
  })

  test('a mark with no node yet has the size of a pin', () => {
    const record = { marks: [mark('a', 400, 200)], sizes: new Map() }
    expect(markRect(record, 'a')).toMatchObject({ width: pinSize, height: pinSize })
  })

  test('no mark of the key: null', () => {
    expect(markRect({ marks: [mark('a', 0, 0)], sizes: new Map() }, 'b')).toBeNull()
  })
})

// The page and the DOM of the marks as plain objects: a node of a place has
// its text and its rectangle; a node of the layer keeps its children, text
// and attributes.
const page = vi.hoisted(() => ({
  walks: 0,
  texts: 0,
  nodes: new Map<string, { isConnected: boolean; text: string; rect: { x: number; y: number; width: number; height: number } }>(),
}))

vi.mock('../../editor/canvas/screen-rects.ts', () => ({
  targetNodes: () => {
    page.walks += 1
    return new Map(page.nodes)
  },
}))
vi.mock('../../editor/preview/apply.ts', () => ({
  codeText: (node: { text: string }) => {
    page.texts += 1
    return node.text
  },
}))
vi.mock('./comment-model.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./comment-model.ts')>()),
  // The element of a node, as the records of React would give it.
  pageElementOf: (
    node: { isConnected: boolean } | undefined,
    loc: string,
    text: (node: never) => string,
    rect: (node: never) => Rect,
  ): PageElement | null => {
    if (node === undefined || !node.isConnected) return null
    const [file, line, column] = loc.split(':')
    return {
      element: { file, line: Number(line), column: Number(column), tag: 'Button', label: text(node as never) },
      rect: rect(node as never),
    }
  },
}))
vi.mock('../dom.ts', () => {
  type FakeNode = {
    children: FakeNode[]
    textContent: string
    style: Record<string, string>
    attributes: Map<string, string>
    title: string
    append: (...nodes: (FakeNode | string)[]) => void
    replaceChildren: (...nodes: (FakeNode | string)[]) => void
    remove: () => void
    setAttribute: (name: string, value: string) => void
    toggleAttribute: (name: string, on: boolean) => void
    addEventListener: () => void
  }
  const textOf = (nodes: (FakeNode | string)[]) => nodes.map((child) => (typeof child === 'string' ? child : child.textContent)).join('')
  const element = (_tag: string, attributes: Record<string, string>, children: (FakeNode | string)[] = []): FakeNode => {
    const node: FakeNode = {
      children: [],
      textContent: textOf(children),
      style: {},
      attributes: new Map(Object.entries(attributes)),
      title: '',
      append: (...nodes) => node.children.push(...nodes.filter((child): child is FakeNode => typeof child !== 'string')),
      replaceChildren: (...nodes) => {
        node.textContent = textOf(nodes)
      },
      remove: () => {},
      setAttribute: (name, value) => node.attributes.set(name, value),
      toggleAttribute: () => {},
      addEventListener: () => {},
    }
    return node
  }
  return {
    element,
    rectOf: (node: { rect: Rect }) => node.rect,
    sizeOf: () => ({ width: 20, height: 20 }),
  }
})

describe('createMarks: the reads and the places of a pass', () => {
  const target: Target = { file: 'src/screens/a/one.tsx', line: 4, column: 7, tag: 'Button', origin: 'library', element: 'button', copies: 1, label: 'Send' }
  const loc = 'src/screens/a/one.tsx:4:7'
  const comment = (id: string): Edit => ({ id, target, width: 1440, change: { kind: 'comment', text: `Text ${id}` } })
  const controls = { controls: () => [], state: () => ({}) } as unknown as ControlStore
  // The page itself: the walk is a stub (`targetNodes`).
  beforeAll(() => vi.stubGlobal('document', {}))
  afterAll(() => vi.unstubAllGlobals())
  const setUp = (edits: Edit[]) => {
    page.walks = 0
    page.texts = 0
    page.nodes = new Map([[loc, { isConnected: true, text: 'Send', rect: { x: 10, y: 400, width: 100, height: 20 } }]])
    let file: RequestFile = { screen: 'a/one', file: 'src/screens/a/one.tsx', edits } as unknown as RequestFile
    const marks = createMarks({ controls, file: () => file, open: () => {} })
    return { marks, setFile: (next: Edit[]) => (file = { ...file, edits: next }) }
  }

  test('the walk and the texts are read once until the marks are stale', () => {
    const { marks } = setUp([comment('a')])
    marks.read()
    marks.read()
    expect(page).toMatchObject({ walks: 1, texts: 1 })
    marks.stale()
    marks.read()
    expect(page).toMatchObject({ walks: 2, texts: 2 })
  })

  test('a place is resized only for a new node or a new text, and a second pass with the same marks ends', () => {
    const { marks, setFile } = setUp([comment('a')])
    expect(marks.place(marks.read())).toBe(true)
    // The same marks: the layer plans no further pass.
    expect(marks.place(marks.read())).toBe(false)
    // A second comment on the element: a new text of the mark.
    setFile([comment('a'), comment('b')])
    expect(marks.place(marks.read())).toBe(true)
    expect(marks.place(marks.read())).toBe(false)
    expect(marks.list()).toHaveLength(1)
    expect(marks.list()[0].ids).toEqual(['a', 'b'])
  })
})
