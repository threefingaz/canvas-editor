import { describe, expect, test } from 'vitest'
import { flowErrors, flowSequence, movedOrder, orderScreens, parseFlow, readFlows, type OrderedScreen } from './flow.ts'

describe('parseFlow', () => {
  test('reads the names of `order`', () => {
    expect(parseFlow('{ "order": ["welcome", "workspace"] }')).toEqual({ order: ['welcome', 'workspace'], pinned: {} })
  })

  test('leaves other keys alone', () => {
    expect(parseFlow('{ "order": [], "note": "x" }')).toEqual({ order: [], pinned: {} })
  })

  test('gives an error and no names for a file that is not valid', () => {
    for (const text of ['{', '[]', 'null', '{}', '{ "order": "a" }', '{ "order": [1] }', '{ "order": [""] }', '{ "order": ["a/b"] }', '{ "order": ["a", "a"] }']) {
      const result = parseFlow(text)
      expect(result.order).toEqual([])
      expect(result.error).toBeTypeOf('string')
    }
  })

  test('reads the pinned frames of each screen, also with no `order`', () => {
    const pinned = { workspace: [{ state: { invites: 'empty' }, width: 390 }, { width: 1440 }], welcome: [] }
    expect(parseFlow(JSON.stringify({ pinned }))).toEqual({
      order: [],
      // A frame with no `state` has the first value of each control; an empty
      // list has no entry.
      pinned: { workspace: [{ state: { invites: 'empty' }, width: 390 }, { state: {}, width: 1440 }] },
    })
  })

  test('takes the same pin one time, with no regard to the sequence of its values', () => {
    const pins = [
      { state: { a: '1', b: '2' }, width: 390 },
      { state: { b: '2', a: '1' }, width: 390 },
      { state: { a: '1', b: '2' }, width: 1440 },
    ]
    expect(parseFlow(JSON.stringify({ order: [], pinned: { one: pins } })).pinned).toEqual({ one: [pins[0], pins[2]] })
  })

  test('a name such as `__proto__` is an own key', () => {
    const { pinned } = parseFlow('{ "pinned": { "__proto__": [{ "width": 390 }] } }')
    expect(Object.keys(pinned)).toEqual(['__proto__'])
  })

  test.each([
    ['a list', [], '`pinned` must be an object'],
    ['a name with no list', { one: {} }, "'one' must have a list"],
    ['a pin that is not an object', { one: ['x'] }, "each item of 'one'"],
    ['a value that is not a text', { one: [{ state: { a: 1 }, width: 390 }] }, "each item of 'one'"],
    ['no width', { one: [{ state: {} }] }, "each item of 'one'"],
    ['a width that is not a whole number from 1', { one: [{ width: 0 }] }, "each item of 'one'"],
  ])('gives an error, no names and no pins for `pinned` with %s', (_name, pinned, error) => {
    const result = parseFlow(JSON.stringify({ order: ['one'], pinned }))
    expect(result).toEqual({ order: [], pinned: {}, error: expect.stringContaining(error) })
  })
})

describe('readFlows and flowErrors', () => {
  const flows = readFlows([
    { flow: 'a', file: 'src/screens/a/flow.json', text: '{ "order": ["two"], "pinned": { "one": [{ "width": 390 }] } }' },
    { flow: 'b', file: 'src/screens/b/flow.json', text: 'no json' },
  ])

  test('give the order and the pins of a valid file, and the error of a different one', () => {
    const error = expect.stringMatching(/^not valid JSON/)
    expect(flows).toEqual([
      { flow: 'a', file: 'src/screens/a/flow.json', order: ['two'], pinned: { one: [{ state: {}, width: 390 }] } },
      { flow: 'b', file: 'src/screens/b/flow.json', order: [], pinned: {}, error },
    ])
    expect(flowErrors(flows)).toEqual([{ flow: 'b', file: 'src/screens/b/flow.json', error }])
  })
})

describe('flowSequence', () => {
  test('gives the named names first, then the others by name, and drops a name that no screen has', () => {
    expect(flowSequence(['c', 'gone', 'a'], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd'])
  })
})

function entry(id: string, more: Partial<OrderedScreen> = {}): OrderedScreen {
  const slash = id.lastIndexOf('/')
  return { id, flow: slash === -1 ? '' : id.slice(0, slash), name: id.slice(slash + 1), ...more }
}

const ids = (list: readonly OrderedScreen[]) => list.map((screen) => screen.id)

describe('orderScreens', () => {
  test('with no file: by flow, then by name', () => {
    const list = [entry('onboarding/welcome'), entry('home'), entry('account/profile'), entry('onboarding/start')]
    expect(ids(orderScreens(list, []))).toEqual(['home', 'account/profile', 'onboarding/start', 'onboarding/welcome'])
  })

  test('does not change the list that is given', () => {
    const list = [entry('b/x'), entry('a/y')]
    orderScreens(list, [])
    expect(ids(list)).toEqual(['b/x', 'a/y'])
  })

  test('puts the named base screens first, then the others by name; a name that no screen has does nothing', () => {
    const list = [entry('a/one'), entry('a/two'), entry('a/three'), entry('a/four')]
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['three', 'gone', 'one'] }]))).toEqual(['a/three', 'a/one', 'a/four', 'a/two'])
  })

  test('keeps an option with its base, also when `order` names the option', () => {
    const list = [entry('a/alpha'), entry('a/beta'), entry('a/beta-option-1', { optionOf: 'a/beta' }), entry('a/beta-option-2', { optionOf: 'a/beta' })]
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['beta', 'alpha'] }]))).toEqual(['a/beta', 'a/beta-option-1', 'a/beta-option-2', 'a/alpha'])
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['beta-option-1', 'alpha'] }]))).toEqual([
      'a/alpha',
      'a/beta',
      'a/beta-option-1',
      'a/beta-option-2',
    ])
  })

  test('two widths of one screen are two base screens', () => {
    const list = [entry('a/welcome'), entry('a/welcome-mobile'), entry('a/workspace')]
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['workspace', 'welcome-mobile', 'welcome'] }]))).toEqual([
      'a/workspace',
      'a/welcome-mobile',
      'a/welcome',
    ])
    // A width that the list does not name comes after the named screens.
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['workspace', 'welcome'] }]))).toEqual(['a/workspace', 'a/welcome', 'a/welcome-mobile'])
  })

  test('a relation to a screen that is not in the flow gives a group of its own', () => {
    const list = [entry('a/one'), entry('a/two', { optionOf: 'b/one' }), entry('b/one')]
    expect(ids(orderScreens(list, [{ flow: 'a', order: ['two', 'one'] }]))).toEqual(['a/two', 'a/one', 'b/one'])
  })

  test('sorts each flow by its own order', () => {
    const list = [entry('a/x'), entry('a/y'), entry('b/x'), entry('b/y')]
    expect(ids(orderScreens(list, [{ flow: 'b', order: ['y'] }]))).toEqual(['a/x', 'a/y', 'b/y', 'b/x'])
  })
})

describe('movedOrder', () => {
  test('moves a name to a position of the shown sequence', () => {
    expect(movedOrder([], ['a', 'b', 'c'], 'c', 0)).toEqual(['c', 'a', 'b'])
    expect(movedOrder(['c', 'a'], ['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'c', 'b'])
  })

  test('keeps the position in the range', () => {
    expect(movedOrder([], ['a', 'b', 'c'], 'a', 9)).toEqual(['b', 'c', 'a'])
    expect(movedOrder([], ['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
  })

  test('drops a name that no screen has; an unknown name changes nothing', () => {
    expect(movedOrder(['gone', 'b'], ['a', 'b'], 'x', 0)).toEqual(['b', 'a'])
  })
})
