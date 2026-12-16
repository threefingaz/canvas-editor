import { describe, expect, it } from 'vitest'
import { createPreviewListeners, listensTo } from './preview-listeners.ts'

describe('listensTo', () => {
  it('takes one id or a list', () => {
    expect(listensTo('a', 'a')).toBe(true)
    expect(listensTo('a', 'b')).toBe(false)
    expect(listensTo(['a', 'b'], 'b')).toBe(true)
    expect(listensTo(['a', 'b'], 'c')).toBe(false)
    expect(listensTo([], 'a')).toBe(false)
  })
})

describe('createPreviewListeners', () => {
  it('calls no listener of a different frame', () => {
    const listeners = createPreviewListeners()
    const calls: string[] = []
    listeners.add('flow/a', () => calls.push('a'))
    listeners.add('flow/b', () => calls.push('b'))
    listeners.notify('flow/a')
    expect(calls).toEqual(['a'])
  })

  it('calls a listener of a list for each of its frames', () => {
    const listeners = createPreviewListeners()
    const calls: string[] = []
    listeners.add(['flow/a', 'flow/b'], () => calls.push('group'))
    listeners.notify('flow/a')
    listeners.notify('flow/b')
    listeners.notify('flow/c')
    expect(calls).toEqual(['group', 'group'])
  })

  it('calls the listener of a frame of a different combination only for that frame', () => {
    const listeners = createPreviewListeners()
    const calls: string[] = []
    const frame = 'flow/a?state=case:large&w=390'
    listeners.add(frame, () => calls.push('frame'))
    listeners.add('flow/a', () => calls.push('main'))
    listeners.notify(frame)
    expect(calls).toEqual(['frame'])
  })

  it('removes only its own listener at a stop', () => {
    const listeners = createPreviewListeners()
    const calls: string[] = []
    const listener = () => calls.push('x')
    const stopFirst = listeners.add('flow/a', listener)
    listeners.add('flow/a', listener)
    stopFirst()
    listeners.notify('flow/a')
    expect(calls).toEqual(['x'])
  })

  it('lets a listener stop itself while the listeners run', () => {
    const listeners = createPreviewListeners()
    const calls: string[] = []
    const stop = listeners.add('flow/a', () => {
      calls.push('first')
      stop()
    })
    listeners.add('flow/a', () => calls.push('second'))
    listeners.notify('flow/a')
    listeners.notify('flow/a')
    expect(calls).toEqual(['first', 'second', 'second'])
  })
})
