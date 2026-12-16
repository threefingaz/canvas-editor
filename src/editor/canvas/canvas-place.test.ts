import { describe, expect, test } from 'vitest'
import { frameIdOf } from './frame-id.ts'
import { changedAddress, listedFrame, noVisits, placeOf, prototypeAddress, withVisit } from './canvas-place.ts'

const screens = [{ id: 'a/one' }, { id: 'clients', path: '/clients?tab=open' }]

describe('placeOf', () => {
  test('a screen of the list with its combination', () => {
    expect(placeOf('?screen=a%2Fone&state=list:empty', screens)).toEqual({ screen: 'a/one', state: { list: 'empty' } })
  })

  test('an older address of the view of one frame opens the canvas at that screen', () => {
    expect(placeOf('?screen=a%2Fone&view=one&state=list:empty', screens)).toEqual({ screen: 'a/one', state: { list: 'empty' } })
  })

  test('the canvas with no screen for no screen and for a screen that is gone', () => {
    const canvas = { screen: null, state: {} }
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
  const place = { screen: 'a/one', state: { list: 'empty' } }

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
