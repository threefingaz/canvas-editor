import { describe, expect, test } from 'vitest'
import {
  addressOf,
  changesPage,
  editorAddress,
  editorPlaceOf,
  flowGroups,
  flowTitle,
  hashOf,
  noFlowTitle,
  ownRouter,
  routeOf,
  screenAt,
  type EditorPlace,
  type PrototypeScreen,
} from './route.ts'

const screen = (id: string, fields: Partial<PrototypeScreen> = {}): PrototypeScreen => ({
  id,
  flow: id.split('/').slice(0, -1).join('/'),
  title: id,
  ...fields,
})

const files = [screen('home'), screen('onboarding/welcome'), screen('onboarding/workspace')]

describe('routeOf', () => {
  test('gives the index for no hash, for the forms of the index and for a place on the page', () => {
    for (const hash of ['', '#', '#/', '#//', '#top']) expect(routeOf(hash, files)).toEqual({ kind: 'index' })
  })

  test('gives the screen of an address, also an encoded one and one with a slash at the end', () => {
    for (const hash of ['#/onboarding/welcome', '#/onboarding%2Fwelcome', '#/onboarding/welcome/']) {
      expect(routeOf(hash, files)).toEqual({ kind: 'screen', screen: files[1] })
    }
  })

  test('names the address of an id that no screen has', () => {
    expect(routeOf('#/onboarding/gone', files)).toEqual({ kind: 'unknown' })
    expect(routeOf('#/%E0%A4%A', files)).toEqual({ kind: 'unknown' })
  })
})

describe('ownRouter', () => {
  test('only a list with addresses is of an app with its own router', () => {
    expect(ownRouter(files)).toBe(false)
    expect(ownRouter([])).toBe(false)
    expect(ownRouter([screen('clients/list', { path: '/clients' })])).toBe(true)
  })
})

describe('hashOf and changesPage', () => {
  test('a lone hash and an anchor keep the page', () => {
    expect(hashOf('http://x/#')).toBe('#')
    expect(hashOf('http://x/')).toBe('')
    expect(['', '#/', '#/home', '#', '#top'].map(changesPage)).toEqual([true, true, true, false, false])
  })
})

describe('addressOf', () => {
  test('a screen file is at its hash, with the state and the mark of a frame in the search', () => {
    expect(addressOf(files[1])).toBe('/#/onboarding/welcome')
    expect(addressOf(files[1], { state: { size: 'large' } })).toBe('/?state=size%3Alarge#/onboarding/welcome')
    expect(addressOf(files[1], { state: { size: 'large' }, frame: true })).toBe('/?state=size%3Alarge&canvas-frame#/onboarding/welcome')
    expect(addressOf(files[1], { frame: true })).toBe('/?canvas-frame#/onboarding/welcome')
  })

  test('a screen with a path is at its path, with its own parameters and its own hash', () => {
    expect(addressOf(screen('a/b', { path: '/clients/42' }), { state: { a: 'b' } })).toBe('/clients/42?state=a%3Ab')
    expect(addressOf(screen('a/b', { path: '/list?tab=open' }), { frame: true })).toBe('/list?tab=open&canvas-frame')
    expect(addressOf(screen('a/b', { path: '/#/clients/42' }), { frame: true })).toBe('/?canvas-frame#/clients/42')
  })

  test('is below the base of the app; a relative base is the root', () => {
    expect(addressOf(files[0], { base: '/app/' })).toBe('/app/#/home')
    expect(addressOf(screen('a', { path: '/x' }), { base: '/app' })).toBe('/app/x')
    expect(addressOf(files[0], { base: './' })).toBe('/#/home')
  })

  test('with no screen it is the app itself', () => {
    expect(addressOf(null, { base: '/app/', state: { a: 'b' } })).toBe('/app/?state=a%3Ab')
  })
})

describe('screenAt', () => {
  const place = (address: string) => {
    const url = new URL(address, 'http://x')
    return { pathname: url.pathname, search: url.search, hash: url.hash }
  }

  test('finds the screen of each address that addressOf gives', () => {
    const routed = [
      screen('r/list', { path: '/list' }),
      screen('r/open', { path: '/list?tab=open' }),
      screen('r/client', { path: '/clients/42/' }),
      screen('r/hash', { path: '/#/settings' }),
      screen('r/home', { path: '/' }),
    ]
    for (const list of [files, routed]) {
      for (const base of ['/', '/app/', './']) {
        for (const entry of list) {
          expect(screenAt(list, place(addressOf(entry, { base, state: { a: 'b' }, frame: true })), base)).toBe(entry)
        }
      }
    }
  })

  test('gives null for a page that no screen names', () => {
    expect(screenAt(files, place('/'))).toBeNull()
    expect(screenAt(files, place('/#/gone'))).toBeNull()
    expect(screenAt([screen('a', { path: '/list' })], place('/list/7'))).toBeNull()
  })

  // The path of the screen of an address, or null.
  const pathAt = (paths: string[], address: string, base?: string) =>
    screenAt(paths.map((path) => screen(path, { path })), place(address), base)?.path ?? null

  test('the root of an app below a base has its slash or none, and a page out of the base is no screen', () => {
    const paths = ['/', '/other']
    expect(pathAt(paths, '/app', '/app/')).toBe('/')
    expect(pathAt(paths, '/app?state=a:b', '/app')).toBe('/')
    expect(pathAt(paths, '/app/other', '/app/')).toBe('/other')
    expect(pathAt(paths, '/other', '/app/')).toBeNull()
    expect(pathAt(paths, '/', '/app/')).toBeNull()
    expect(pathAt(paths, '/app-old/other', '/app/')).toBeNull()
  })

  test('a route in the hash is a page of its own; a place on the page is not', () => {
    const paths = ['/', '/#/clients', '/list']
    expect(pathAt(paths, '/#/clients/')).toBe('/#/clients')
    expect(pathAt(paths, '/#/settings')).toBeNull()
    expect(pathAt(paths, '/#!/settings')).toBeNull()
    for (const address of ['/', '/#', '/#/', '/#top']) expect(pathAt(paths, address), address).toBe('/')
    expect(pathAt(paths, '/list#rows')).toBe('/list')
    expect(pathAt(['/#/'], '/')).toBe('/#/')
  })

  test('a place on the page in a path must be in the address', () => {
    expect(pathAt(['/list', '/list#rows'], '/list#rows')).toBe('/list#rows')
    expect(pathAt(['/list', '/list#rows'], '/list')).toBe('/list')
  })

  test('a path with letters that the browser encodes', () => {
    expect(pathAt(['/клиенты/a b'], '/клиенты/a b')).toBe('/клиенты/a b')
    expect(pathAt(['/#/клиенты'], '/#/клиенты')).toBe('/#/клиенты')
  })
})

describe('the address of the editor', () => {
  test('keeps the screen and the state in the two directions', () => {
    const places: EditorPlace[] = [
      { screen: 'onboarding/welcome', state: { size: 'large' } },
      { screen: 'home', state: {} },
      { screen: null, state: {} },
    ]
    for (const given of places) {
      const address = editorAddress(given)
      expect(address.startsWith('/__canvas/')).toBe(true)
      expect(editorPlaceOf(address.slice('/__canvas/'.length))).toEqual(given)
    }
  })

  test('an older address of the view of one frame names the same place on the canvas', () => {
    expect(editorPlaceOf('?screen=onboarding%2Fwelcome&view=one&state=size%3Alarge')).toEqual({
      screen: 'onboarding/welcome',
      state: { size: 'large' },
    })
    expect(editorPlaceOf('?view=one')).toEqual({ screen: null, state: {} })
    expect(editorAddress(editorPlaceOf('?screen=a%2Fone&view=one'))).toBe('/__canvas/?screen=a%2Fone')
  })
})

describe('flowGroups', () => {
  test('gives one group for each flow in the order of the list, and leaves out the options', () => {
    const list = [screen('home'), screen('a/one'), screen('a/one-option-1', { optionOf: 'a/one' }), screen('a/b/two'), screen('a/three')]
    expect(flowGroups(list).map((group) => [group.flow, group.screens.map((entry) => entry.id)])).toEqual([
      ['', ['home']],
      ['a', ['a/one', 'a/three']],
      ['a/b', ['a/b/two']],
    ])
    expect(flowGroups([])).toEqual([])
  })
})

describe('flowTitle', () => {
  test('writes the folder names as a heading', () => {
    expect(flowTitle('test-loop')).toBe('Test loop')
    expect(flowTitle('onboarding/team_forms')).toBe('Onboarding / Team forms')
    expect(flowTitle('')).toBe(noFlowTitle)
  })
})
