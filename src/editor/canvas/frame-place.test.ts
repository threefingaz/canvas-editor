import { describe, expect, test } from 'vitest'
import { prototypeAttribute, readyAttribute, renderErrorAttribute } from '../../runtime/marks.ts'
import { elsewhereOf, enterFrame, freeHome, holdHome, leftHome, loadAddress, placeIn, shownIn, type Entered } from './frame-place.ts'

const page = (pathname: string, search: string, hash: string, marks: Record<string, string> = {}) => ({
  documentElement: {
    getAttribute: (name: string) => marks[name] ?? null,
    hasAttribute: (name: string) => name in marks,
  },
  location: { pathname, search, hash },
})

const entered = (fields: Partial<Entered> = {}): Entered => ({ operating: false, asked: true, last: null, elsewhere: () => false, ...fields })

describe('leftHome', () => {
  test('a page that the editor does not know has no home to leave', () => {
    expect(leftHome(page('/', '?canvas-frame', '#/a/one'))).toBe(false)
  })

  test('with Preview off a different address is the change of the app itself', () => {
    const document = page('/clients', '?canvas-frame', '')
    enterFrame(document, entered())
    document.location = { pathname: '/clients/list', search: '', hash: '' }
    expect(leftHome(document)).toBe(false)
    // The place of the switch is the home, not the address of the load.
    holdHome(document)
    expect(leftHome(document)).toBe(false)
    document.location.pathname = '/clients/42'
    expect(leftHome(document)).toBe(true)
    document.location.pathname = '/clients/list'
    expect(leftHome(document)).toBe(false)
    freeHome(document)
    document.location.pathname = '/clients/42'
    expect(leftHome(document)).toBe(false)
  })

  test('a second switch does not move the home', () => {
    const document = page('/', '?canvas-frame', '#/a/one')
    enterFrame(document, entered({ operating: true }))
    document.location.hash = '#/a/two'
    holdHome(document)
    expect(leftHome(document)).toBe(true)
  })

  test('a page that a link loaded with Preview on is not home', () => {
    const first = page('/clients', '?canvas-frame', '')
    enterFrame(first, entered({ operating: true }))
    const second = page('/clients/42', '', '')
    enterFrame(second, entered({ operating: true, asked: false, last: first }))
    expect(leftHome(second)).toBe(true)
  })

  test('a page that loads again with Preview on keeps its home: the code changed', () => {
    const first = page('/', '?canvas-frame', '#/a/one')
    enterFrame(first, entered({ operating: true }))
    // At the other screen: the new document has the mark of a frame too.
    const away = page('/', '?canvas-frame', '#/a/two')
    enterFrame(away, entered({ operating: true, asked: false, last: first }))
    expect(leftHome(away)).toBe(true)
    const home = page('/', '?canvas-frame', '#/a/one')
    enterFrame(home, entered({ operating: true, asked: false, last: first }))
    expect(leftHome(home)).toBe(false)
  })
})

describe('placeIn', () => {
  test('the prototype names the screen that it shows', () => {
    const marks = { 'data-canvas-prototype': '', 'data-canvas-ready': 'a/two' }
    expect(placeIn(page('/', '?canvas-frame', '#/a/two', marks), 'a/two')).toBe('home')
    expect(placeIn(page('/', '?canvas-frame', '#/a/two', marks), 'a/one')).toBe('away')
    expect(placeIn(page('/', '?canvas-frame', '#/a/two', { 'data-canvas-prototype': '' }), 'a/one')).toBe('home')
  })

  test('an app with its own router can redirect, and shows no different screen of the list', () => {
    const screens = [
      { id: 'clients', path: '/clients' },
      { id: 'card', path: '/clients/42' },
    ]
    const document = page('/app/clients', '?canvas-frame', '')
    enterFrame(document, entered({ elsewhere: elsewhereOf(screens, '/app/clients?canvas-frame', '/app/') }))
    expect(placeIn(document, 'clients')).toBe('home')
    document.location = { pathname: '/app/clients/all', search: '', hash: '' }
    expect(placeIn(document, 'clients')).toBe('home')
    document.location.pathname = '/app/clients/42'
    expect(placeIn(document, 'clients')).toBe('away')
  })

  test('an app with its own router does not show its screen where a person went with Preview on', () => {
    const document = page('/clients', '?canvas-frame', '')
    enterFrame(document, entered({ operating: true }))
    expect(placeIn(document, 'clients')).toBe('home')
    document.location.pathname = '/clients/all'
    expect(placeIn(document, 'clients')).toBe('away')
  })

  test('a changed control with Preview on is the same screen at a different combination, in each kind of app', () => {
    const marks = { [prototypeAttribute]: '', [readyAttribute]: 'a/one' }
    for (const document of [page('/clients', '?tab=open&canvas-frame', ''), page('/', '?canvas-frame', '#/a/one', marks)]) {
      const home = document.location.search
      enterFrame(document, entered({ operating: true }))
      document.location.search = `${home}&state=list%3Aempty`
      expect([placeIn(document, 'a/one'), leftHome(document)]).toEqual(['screen', true])
      document.location.search = home
      expect([placeIn(document, 'a/one'), leftHome(document)]).toEqual(['home', false])
    }
  })

  test('a different parameter of the address is a different page', () => {
    const document = page('/clients', '?tab=open&canvas-frame', '')
    enterFrame(document, entered({ operating: true }))
    document.location.search = '?tab=closed'
    expect(placeIn(document, 'clients')).toBe('away')
  })

  test('a different screen that failed, and one that still loads, are not the screen of the frame', () => {
    const elsewhere = elsewhereOf([{ id: 'a/one' }, { id: 'a/two' }], '/?canvas-frame#/a/one', '/')
    for (const marks of [{ [renderErrorAttribute]: 'Boom' }, {}] as Record<string, string>[]) {
      const document = page('/', '?canvas-frame', '#/a/one', { [prototypeAttribute]: '', ...marks })
      enterFrame(document, entered({ operating: true, elsewhere }))
      expect(placeIn(document, 'a/one')).toBe('home')
      document.location.hash = '#/a/two'
      expect(placeIn(document, 'a/one')).toBe('away')
    }
  })

  test('a page that loads again at a different combination keeps its home', () => {
    const first = page('/clients', '?canvas-frame', '')
    enterFrame(first, entered({ operating: true }))
    const again = page('/clients', '?canvas-frame&state=list%3Aempty', '')
    enterFrame(again, entered({ operating: true, asked: false, last: first }))
    expect([placeIn(again, 'clients'), leftHome(again)]).toEqual(['screen', true])
  })
})

describe('loadAddress', () => {
  const calls = (here: string, address: string) => {
    const { pathname, search, hash } = new URL(here, 'http://app')
    const log: string[] = []
    loadAddress({ pathname, search, hash, replace: (url) => void log.push(`replace ${url}`), reload: () => void log.push('reload') }, address)
    return log
  }

  test('the same address loads again', () => {
    expect(calls('/?canvas-frame#/a/one', '/?canvas-frame#/a/one')).toEqual(['reload'])
    expect(calls('/clients?canvas-frame', '/clients?canvas-frame')).toEqual(['reload'])
    // A character that the browser encodes.
    expect(calls('/%C3%A9?canvas-frame', '/é?canvas-frame')).toEqual(['reload'])
  })

  test('a new hash loads nothing by itself', () => {
    expect(calls('/?canvas-frame#/a/two', '/?canvas-frame#/a/one')).toEqual(['replace /?canvas-frame#/a/one', 'reload'])
  })

  test('a different page, a different state and an address with no hash have one navigation, with no reload that stops it', () => {
    expect(calls('/clients/42', '/clients?canvas-frame')).toEqual(['replace /clients?canvas-frame'])
    expect(calls('/?state=size%3Alarge&canvas-frame#/a/one', '/?canvas-frame#/a/one')).toEqual(['replace /?canvas-frame#/a/one'])
    expect(calls('/clients?canvas-frame#top', '/clients?canvas-frame')).toEqual(['replace /clients?canvas-frame'])
  })

  test('a page of a different origin gets only the new address', () => {
    const log: string[] = []
    const location = {
      get pathname(): string {
        throw new Error('SecurityError')
      },
      search: '',
      hash: '',
      replace: (url: string | URL) => void log.push(`replace ${url}`),
      reload: () => void log.push('reload'),
    }
    loadAddress(location, '/?canvas-frame#/a/one')
    expect(log).toEqual(['replace /?canvas-frame#/a/one'])
  })
})

test('shownIn tells a page with no screen yet from a different screen, and an error from the screen', () => {
  const at = (marks: Record<string, string>) =>
    shownIn({ ...page('/', '', '#/a/one', { [prototypeAttribute]: '', ...marks }), elementFromPoint: () => null, body: null }, 'a/one')
  expect(at({})).toBe('loading')
  expect(at({ [readyAttribute]: 'a/one' })).toBe('own')
  expect(at({ [readyAttribute]: 'a/two' })).toBe('other')
  expect(at({ [renderErrorAttribute]: 'failed' })).toBe('other')
})
