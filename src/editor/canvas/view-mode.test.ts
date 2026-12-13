import { describe, expect, test } from 'vitest'
import { frameIdOf } from './frame-id.ts'
import {
  changedAddress,
  firstOne,
  inList,
  listedFrame,
  noVisits,
  oneAfterPreview,
  oneFrom,
  oneSize,
  oneStrip,
  oneView,
  placeOf,
  prototypeAddress,
  renamedOne,
  withVisit,
} from './view-mode.ts'
import { toolbarStrip } from './viewport.ts'

const screens = [{ id: 'a/one' }, { id: 'clients', path: '/clients?tab=open' }]

describe('placeOf', () => {
  test('the view of one frame of a screen of the list', () => {
    expect(placeOf('?screen=a%2Fone&view=one&state=list:empty', screens)).toEqual({ screen: 'a/one', state: { list: 'empty' }, view: 'one' })
  })

  test('the canvas for no screen and for a screen that is gone', () => {
    const canvas = { screen: null, state: {}, view: 'all' }
    expect(placeOf('', screens)).toEqual(canvas)
    expect(placeOf('?screen=a%2Fgone&view=one&state=list:empty', screens)).toEqual(canvas)
  })
})

describe('the way to the prototype', () => {
  test('keeps the screen and the state', () => {
    const address = new URL(prototypeAddress({ screen: 'a/one', state: { list: 'empty' } }, screens, '/'), 'http://localhost')
    expect([address.pathname, address.searchParams.get('state'), address.hash]).toEqual(['/', 'list:empty', '#/a/one'])
    expect(prototypeAddress({ screen: 'clients', state: {} }, screens, '/app/')).toBe('/app/clients?tab=open')
  })

  test('the app itself with no screen', () => {
    expect(prototypeAddress({ screen: null, state: {} }, screens, '/')).toBe('/')
  })
})

describe('changedAddress', () => {
  const place = { screen: 'a/one', state: { list: 'empty' }, view: 'one' as const }

  test('null when the address has the place already: a reload writes nothing', () => {
    const address = changedAddress(place, { pathname: '/__canvas/', search: '' })!
    const [pathname, search] = address.split('?')
    expect(changedAddress(place, { pathname, search: `?${search}` })).toBeNull()
    expect(placeOf(`?${search}`, screens)).toEqual(place)
  })
})

describe('the frames that show only for now', () => {
  const sized = [
    { id: 'a/one', width: 1440 },
    { id: 'a/two', width: 390 },
  ]
  const empty = { list: 'empty' }

  test('each combination of a screen one time, at the width of the screen', () => {
    const first = withVisit(noVisits, sized, 'a/two', empty)
    expect([...first]).toEqual([['a/two', [{ state: empty, width: 390 }]]])
    expect(withVisit(first, sized, 'a/two', { list: 'empty' })).toBe(first)
    const second = withVisit(withVisit(first, sized, 'a/two', { list: 'long' }), sized, 'a/one', empty)
    expect(second.get('a/two')).toEqual([{ state: empty, width: 390 }, { state: { list: 'long' }, width: 390 }])
    expect(second.get('a/one')).toEqual([{ state: empty, width: 1440 }])
    expect(noVisits.size).toBe(0)
  })

  test('a screen that the list does not have shows nothing', () => {
    expect(withVisit(noVisits, sized, 'a/gone', empty)).toBe(noVisits)
    expect(withVisit(noVisits, sized, 'a/two', empty, 1024).get('a/two')).toEqual([{ state: empty, width: 1024 }])
  })
})

describe('listedFrame', () => {
  const empty = frameIdOf('a/one', { list: 'empty' })
  const frames = [{ id: 'a/one' }, { id: empty }, { id: 'a/two' }]

  test('the listed frame, the main frame when it is gone, and none for a screen that is gone', () => {
    expect(listedFrame(empty, frames)).toBe(empty)
    expect(listedFrame(empty, [{ id: 'a/two' }, { id: 'a/one' }])).toBe('a/one')
    expect(listedFrame(empty, [{ id: 'a/two' }])).toBeNull()
    expect(listedFrame(null, frames)).toBeNull()
  })
})

describe('the way to the view of one frame', () => {
  const empty = frameIdOf('a/one', { list: 'empty' }, { width: 390 })

  test('the address opens it only with a screen of the list', () => {
    expect(firstOne(placeOf('?screen=a%2Fone&view=one&state=list:empty', screens))).toEqual({ screen: 'a/one', state: { list: 'empty' }, load: 0 })
    expect(firstOne(placeOf('?screen=a%2Fone&state=list:empty', screens))).toBeNull()
    expect(firstOne(placeOf('?screen=a%2Fgone&view=one', screens))).toBeNull()
  })

  test('the frame of the selection, then the listed one, then the first one with no error', () => {
    const frames = [{ id: 'a/broken', error: 'no meta' }, { id: 'a/two' }]
    expect(oneFrom(empty, 'a/two', frames)).toEqual({ screen: 'a/one', state: { list: 'empty' }, load: 0 })
    expect(oneFrom(undefined, empty, frames)).toMatchObject({ screen: 'a/one', state: { list: 'empty' } })
    expect(oneFrom(undefined, null, frames)).toEqual({ screen: 'a/two', state: {}, load: 0 })
    expect(oneFrom(undefined, null, frames.slice(0, 1))).toBeNull()
  })

  test('after Preview it goes with the app, and loads its own screen again where the app has none', () => {
    const one = { screen: 'a/one', state: { list: 'empty' }, load: 2 }
    expect(oneAfterPreview(one, { screen: 'a/two', state: { step: '2' } })).toEqual({ screen: 'a/two', state: { step: '2' }, load: 3 })
    expect(oneAfterPreview(one, null)).toEqual({ ...one, load: 3 })
  })
})

describe('the view of one frame after a change of the list', () => {
  const one = { screen: 'a/one', state: { list: 'empty' }, load: 0 }
  const open = inList(one, true)

  test('a screen that leaves the list ends its view, also when the id comes back', () => {
    expect(inList(open, true)).toBe(open)
    const gone = inList(open, false)
    expect(gone.listed).toBe(false)
    expect(inList(gone, true)).toBe(gone)
  })

  test('a rename keeps the view, with its answer before the new list and after it', () => {
    const before = renamedOne(open, 'a/new')!
    expect(inList(before, false)).toBe(before)
    expect(inList(before, true)).toEqual({ screen: 'a/new', state: { list: 'empty' }, load: 0, listed: true })
    const after = renamedOne(inList(open, false), 'a/new')!
    expect(inList(after, true).listed).toBe(true)
  })

  test('a deleted screen has no view, and an action on a different screen changes nothing', () => {
    expect(renamedOne(open, null)).toBe(null)
    expect(renamedOne(open, 'a/one')).toBe(open)
  })
})

describe('the view of one frame', () => {
  const canvas = { width: 1200, height: 800 }
  const room = 800 - oneStrip
  const at = (y: number, height: number, width = 1200) => oneView({ x: 40, y, scale: 2 }, canvas, { width, height })

  test('the frame fills the height of the window, and is smaller in a window that is narrower than the screen', () => {
    expect(oneSize(canvas, 1200)).toEqual({ scale: 1, height: room })
    expect(oneSize(canvas, 390)).toEqual({ scale: 1, height: room })
    expect(oneSize(canvas, 2400)).toEqual({ scale: 0.5, height: room * 2 })
    expect(oneSize({ width: 0, height: 0 }, 1440)).toEqual({ scale: 1, height: 1 })
  })

  test('no pan to a side and no zoom; a frame that fits does not move', () => {
    for (const y of [-500, 0, 500]) expect(at(y, room)).toEqual({ x: 0, y: oneStrip, scale: 1 })
  })

  test('a frame of its least height does not move at each width of the window', () => {
    for (let width = 1024; width <= 2000; width++) {
      const window = { width, height: 777 }
      const { height } = oneSize(window, 1440)
      expect(oneView({ x: 0, y: -50, scale: 1 }, window, { width: 1440, height }).y).toBe(oneStrip)
    }
  })

  test('a frame that is not as wide as the window is in the middle, and one that is wider shows all of its width', () => {
    expect(at(0, room, 390)).toEqual({ x: 405, y: oneStrip, scale: 1 })
    expect(at(0, room * 2, 2400)).toEqual({ x: 0, y: oneStrip, scale: 0.5 })
  })

  test('a taller frame scrolls from its top to its end, with room for the toolbar', () => {
    expect(at(500, room + 1000).y).toBe(oneStrip)
    expect(at(-300, room + 1000).y).toBe(-300)
    expect(at(-5000, room + 1000).y).toBe(oneStrip - 1000 - toolbarStrip)
    expect(at(-5000, room * 2 + 1000, 2400).y).toBe(oneStrip - 500 - toolbarStrip)
  })
})
