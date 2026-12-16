import { describe, expect, it } from 'vitest'
import type { Site } from '../locate/fiber.ts'
import { editAttribute, previewAttribute } from './css.ts'
import { documentChanges, dropWalk, elementsStale, walkOf, type WalkEntry } from './document-walk.ts'

describe('documentChanges', () => {
  it('lets each attribute through, thus a batch of a class only reaches elementsStale', () => {
    expect(documentChanges).toEqual({ childList: true, subtree: true, characterData: true, attributes: true })
    expect(documentChanges.attributeFilter).toBeUndefined()
  })
})

describe('elementsStale', () => {
  const previewStyle = { getAttribute: (name: string) => (name === previewAttribute ? '' : null) }
  const plain = { getAttribute: () => null }

  it('takes a node that comes or goes and a new text', () => {
    expect(elementsStale([{ type: 'childList', target: plain }])).toBe(true)
    expect(elementsStale([{ type: 'childList', target: {} }])).toBe(true)
    expect(elementsStale([{ type: 'characterData', target: {} }])).toBe(true)
  })

  it('keeps the elements for the inline styles and the marks of the preview only', () => {
    expect(elementsStale([{ type: 'attributes', attributeName: 'style' }])).toBe(false)
    expect(elementsStale([{ type: 'attributes', attributeName: editAttribute }])).toBe(false)
    expect(elementsStale([{ type: 'attributes', attributeName: previewAttribute }])).toBe(false)
    expect(elementsStale([{ type: 'attributes', attributeName: 'style' }, { type: 'attributes', attributeName: 'style' }])).toBe(false)
    expect(elementsStale([])).toBe(false)
  })

  it('keeps them for a new text of the style element of the preview', () => {
    expect(elementsStale([{ type: 'childList', target: previewStyle }])).toBe(false)
  })

  it('takes a batch of other attributes only: React kept the node of a different place', () => {
    // `cond ? <Button variant="a" /> : <Button variant="b" />`: one host node,
    // a new place in the code, and only a new class.
    expect(elementsStale([{ type: 'attributes', attributeName: 'class' }])).toBe(true)
    expect(elementsStale([{ type: 'attributes', attributeName: 'data-variant' }])).toBe(true)
  })

  it('takes a batch with one record of a node among attributes', () => {
    expect(elementsStale([{ type: 'attributes', attributeName: 'style' }, { type: 'childList', target: plain }])).toBe(true)
    expect(elementsStale([{ type: 'attributes', attributeName: 'style' }, { type: 'characterData' }])).toBe(true)
  })
})

describe('walkOf', () => {
  const site = (line: number, tag: string): Site => ({ file: 'src/screens/a.tsx', line, column: 1, loc: `a:${line}`, tag, origin: 'library' }) as Site
  type Doc = { entries: WalkEntry[] }
  const node = (name: string) => ({ name }) as unknown as Element
  const nameOf = (element: Element) => (element as unknown as { name: string }).name
  const stack = node('stack')
  const chip1 = node('chip 1')
  const chip2 = node('chip 2')
  const counting = () => {
    const calls = { walks: 0, elements: 0 }
    const of = (document: Doc) =>
      walkOf(
        document as unknown as Document,
        () => {
          calls.walks++
          return document.entries
        },
        ({ node, site }) => {
          calls.elements++
          return { file: site.file, line: site.line, column: site.column, tag: site.tag, label: nameOf(node) }
        },
      )
    return { calls, of }
  }
  const document = (): Doc => ({
    entries: [
      { node: stack, site: site(1, 'Stack'), index: 0 },
      { node: chip1, site: site(2, 'Chip'), index: 0 },
      { node: chip1, site: site(3, 'Label'), index: 0 },
      { node: chip2, site: site(2, 'Chip'), index: 1 },
      // An element that repeats the place of an inner element of its node.
      { node: chip2, site: site(2, 'Chip'), index: null },
    ],
  })
  const drop = (doc: Doc) => dropWalk(doc as unknown as Document)

  it('gives the elements and the places from one walk', () => {
    const { calls, of } = counting()
    const doc = document()
    const walk = of(doc)
    expect(walk.elements().map((element) => element.label)).toEqual(['stack', 'chip 1', 'chip 1', 'chip 2', 'chip 2'])
    expect([...walk.places()]).toEqual([
      ['a:1', [stack]],
      ['a:2', [chip1, chip2]],
      ['a:3', [chip1]],
    ])
    // A second reader of the same document walks nothing and derives nothing.
    const again = of(doc)
    expect(again.elements()).toBe(walk.elements())
    expect(again.places()).toBe(walk.places())
    expect(calls).toEqual({ walks: 1, elements: 5 })
  })

  it('derives no form that no reader asks for', () => {
    const { calls, of } = counting()
    of(document()).places()
    expect(calls).toEqual({ walks: 1, elements: 0 })
  })

  it('walks a stale document again', () => {
    const { calls, of } = counting()
    const doc = document()
    const first = of(doc).places()
    drop(doc)
    doc.entries = doc.entries.slice(0, 2)
    const second = of(doc).places()
    expect(second).not.toBe(first)
    expect([...second.keys()]).toEqual(['a:1', 'a:2'])
    expect(calls.walks).toBe(2)
  })

  it('keeps a walk of each document', () => {
    const { calls, of } = counting()
    const one = document()
    const two = document()
    of(one)
    of(two)
    drop(two)
    of(one)
    of(two)
    expect(calls.walks).toBe(3)
  })
})
