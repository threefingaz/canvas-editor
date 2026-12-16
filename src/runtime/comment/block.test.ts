import { describe, expect, test, vi } from 'vitest'
import type { KeyLike } from '../panel-model.ts'
import { heldEvents, holdApp, holdOptions, holds } from './block.ts'

const key = (fields: Partial<KeyLike> = {}): KeyLike => ({
  code: 'KeyA',
  key: 'a',
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...fields,
})

describe('holds', () => {
  test('the pointer, the mouse and the touch of the app stop, with their default', () => {
    for (const type of ['pointerdown', 'pointerup', 'pointermove', 'pointerover', 'mousedown', 'mouseup', 'mousemove', 'mouseenter', 'touchstart', 'touchend']) {
      expect(holds(type, false), type).toBe('stop')
    }
  })

  test('a click, a submit, the start of a drag and the input of a text lose their default too', () => {
    for (const type of ['click', 'dblclick', 'auxclick', 'contextmenu', 'submit', 'dragstart', 'beforeinput']) expect(holds(type, false), type).toBe('block')
  })

  test('the focus and the input of the app stop: a field that got the focus at a press does not know it', () => {
    for (const type of ['focusin', 'focusout', 'input', 'change']) expect(holds(type, false), type).toBe('stop')
  })

  test('the keys of the app stop, the keys of the comment mode go on to the panel', () => {
    expect(holds('keydown', false, key())).toBe('stop')
    expect(holds('keyup', false, key({ key: 'Enter', code: 'Enter' }))).toBe('stop')
    expect(holds('keydown', false, key({ key: 'Escape', code: 'Escape' }))).toBe('pass')
    expect(holds('keydown', false, key({ key: 'ç', code: 'KeyC', altKey: true }))).toBe('pass')
    expect(holds('keydown', false, key({ key: 'c', code: 'KeyC', ctrlKey: true }))).toBe('stop')
  })

  test('the release of a key of the comment mode and a held key stop: the panel takes only the press', () => {
    for (const type of ['keyup', 'keypress']) {
      expect(holds(type, false, key({ key: 'Escape', code: 'Escape' })), type).toBe('stop')
      expect(holds(type, false, key({ key: 'ç', code: 'KeyC', altKey: true })), type).toBe('stop')
    }
    expect(holds('keydown', false, key({ key: 'Escape', code: 'Escape', repeat: true }))).toBe('stop')
  })

  test('an event of the layer or the panel goes on', () => {
    for (const type of ['pointerdown', 'click', 'keydown', 'submit']) expect(holds(type, true, key()), type).toBe('pass')
  })

  test('a different event goes on: the scroll, the wheel, the focus and the blur of the window, a resize', () => {
    for (const type of ['scroll', 'wheel', 'focus', 'blur', 'resize']) expect(holds(type, false), type).toBe('pass')
  })

  test('the selection of a text goes on: a press keeps its default, and the events of the selection pass', () => {
    // A press on a text selects it as the browser does: only the layer
    // prevents the default of a press that starts a rectangle.
    for (const type of ['pointerdown', 'mousedown', 'mousemove', 'mouseup']) expect(holds(type, false), type).toBe('stop')
    for (const type of ['selectstart', 'selectionchange', 'copy']) expect(holds(type, false), type).toBe('pass')
  })
})

describe('holdOptions', () => {
  test('the touch of a scroll is passive: the hold never prevents its default', () => {
    for (const type of ['touchstart', 'touchmove']) {
      expect(holdOptions(type), type).toEqual({ capture: true, passive: true })
      expect(holds(type, false), type).not.toBe('block')
    }
  })

  test('a press of the mouse is never passive: the layer prevents its default to start a rectangle', () => {
    for (const type of ['mousedown', 'pointerdown', 'click', 'touchend', 'keydown']) {
      expect(holdOptions(type).passive, type).toBeUndefined()
      expect(holdOptions(type).capture, type).toBe(true)
    }
  })

  test('each held event is in the capture phase, and only the touch of a scroll is passive', () => {
    const passive = heldEvents.filter((type) => holdOptions(type).passive === true)
    expect(passive.sort()).toEqual(['touchmove', 'touchstart'])
    for (const type of heldEvents) expect(holdOptions(type).capture, type).toBe(true)
  })
})

describe('holdApp', () => {
  type Listener = (event: Event) => void
  const target = () => {
    const listeners = new Map<string, Listener>()
    return {
      listeners,
      addEventListener: vi.fn((type: string, listener: Listener, options: AddEventListenerOptions) => {
        expect(options.capture).toBe(true)
        // Only the touch of a scroll is passive: a press keeps its default
        // to prevent.
        if (type === 'touchstart' || type === 'touchmove') expect(options.passive, type).toBe(true)
        else expect(options.passive, type).toBeUndefined()
        listeners.set(type, listener)
      }),
      // Only the same listener in the same phase goes, as in a browser.
      removeEventListener: vi.fn((type: string, listener: Listener, capture: boolean) => {
        if (listeners.get(type) === listener && capture === true) listeners.delete(type)
      }),
    }
  }
  const event = (type: string, fields: object = {}) =>
    ({ type, stopImmediatePropagation: vi.fn(), preventDefault: vi.fn(), composedPath: () => [], ...fields }) as unknown as Event & {
      stopImmediatePropagation: ReturnType<typeof vi.fn>
      preventDefault: ReturnType<typeof vi.fn>
    }

  test('listens in the capture phase, reads each event first, stops the app, and ends', () => {
    const window = target()
    const before = vi.fn()
    const stop = holdApp(window as never, (entry) => (entry as unknown as { own?: boolean }).own === true, before)
    expect([...window.listeners.keys()].sort()).toEqual([...heldEvents].sort())

    const click = event('click')
    window.listeners.get('click')!(click)
    expect(before).toHaveBeenCalledWith(click, false)
    expect(click.stopImmediatePropagation).toHaveBeenCalled()
    expect(click.preventDefault).toHaveBeenCalled()

    const down = event('pointerdown')
    window.listeners.get('pointerdown')!(down)
    expect(down.stopImmediatePropagation).toHaveBeenCalled()
    expect(down.preventDefault).not.toHaveBeenCalled()

    const own = event('click', { own: true })
    window.listeners.get('click')!(own)
    expect(before).toHaveBeenLastCalledWith(own, true)
    expect(own.stopImmediatePropagation).not.toHaveBeenCalled()

    const escape = event('keydown', { key: 'Escape', code: 'Escape', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false })
    window.listeners.get('keydown')!(escape)
    expect(escape.stopImmediatePropagation).not.toHaveBeenCalled()

    // Alt+C in a field of the app is no key of the comment mode (Option+C
    // types a letter on a Mac): it stops, and its text does not go in.
    const field = { tagName: 'INPUT', type: 'text' }
    const typed = event('keydown', { key: 'ç', code: 'KeyC', altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, composedPath: () => [field] })
    window.listeners.get('keydown')!(typed)
    expect(typed.stopImmediatePropagation).toHaveBeenCalled()

    stop()
    // Each listener goes: the same function in the capture phase.
    expect(window.removeEventListener).toHaveBeenCalledTimes(heldEvents.length)
    expect(window.listeners.size).toBe(0)
  })
})
