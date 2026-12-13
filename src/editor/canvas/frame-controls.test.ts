import { describe, expect, test } from 'vitest'
import type { ScreenEntry } from 'virtual:canvas-screens'
import type { FramePin } from '../../related/pins.ts'
import { cleanState, frameEntryOf, frameState, framesOf, framesOfScreens, homeFrame, knownControls, oneFrame, showsEdit, type FramePage } from './frame-controls.ts'
import { frameIdOf } from './frame-id.ts'
import type { Control } from '../../runtime/controls.ts'

const screen = (id: string, fields: Partial<ScreenEntry> = {}): ScreenEntry => ({
  id,
  flow: 'a',
  name: id.slice(2),
  title: id,
  width: 1440,
  file: `src/screens/${id}.tsx`,
  links: [],
  ...fields,
})

const list = { name: 'list', values: ['full', 'empty', 'error'] }
const theme = { name: 'theme', values: ['light', 'dark'] }

// The controls that the main frame reports.
const known = (...controls: Control[]) => knownControls([{ state: {}, controls }])

const brief = (frames: readonly { id: string; kind: string }[]) => frames.map((frame) => [frame.id, frame.kind])

describe('cleanState', () => {
  test('leaves out a default and an unknown value, and keeps a control that no frame declared yet', () => {
    expect(cleanState({ list: 'full', theme: 'dark', later: 'x' }, known(list, theme))).toEqual({ theme: 'dark', later: 'x' })
    expect(cleanState({ list: 'nothing' }, known(list))).toEqual({})
  })

  test('stays as it is while the controls are not known', () => {
    expect(cleanState({ list: 'full' }, undefined)).toEqual({ list: 'full' })
  })
})

describe('a control that is there only in some combination', () => {
  const sort = { name: 'sort', values: ['name', 'date'] }
  const view = { name: 'view', values: ['rows', 'cards'] }
  // The list has a sequence only when it is not empty; an error has a view.
  const some = knownControls([
    { state: { list: 'error' }, controls: [list, view] },
    { state: { list: 'empty' }, controls: [list] },
    { state: {}, controls: [list, sort] },
  ])

  test('the default combination comes first, and the controls are the ones of each frame', () => {
    expect(some.reports.map((report) => report.state)).toEqual([{}, { list: 'error' }, { list: 'empty' }])
    expect(some.controls).toEqual([list, sort, view])
  })

  test('its values have a frame at the combination that shows it', () => {
    expect(framesOf(screen('a/one'), some).map((frame) => frame.state)).toEqual([
      {},
      { list: 'empty' },
      { list: 'error' },
      { sort: 'date' },
      { list: 'error', view: 'cards' },
    ])
  })

  test('no frame of a value before the main frame is read', () => {
    const early = knownControls([{ state: { list: 'empty' }, controls: [list] }])
    expect(framesOf(screen('a/one'), early).map((frame) => frame.kind)).toEqual(['main'])
  })

  test('a frame whose page says nothing yet has only the controls that an earlier page had there', () => {
    const id = frameIdOf('a/one', { list: 'empty', sort: 'date' })
    expect(frameState(id, undefined, some)).toEqual({ list: 'empty', sort: 'date' })
    const read = knownControls([...some.reports, { state: { list: 'empty', sort: 'date' }, controls: [list] }])
    expect(frameState(id, undefined, read)).toEqual({ list: 'empty' })
  })
})

describe('the combination that a frame shows', () => {
  const id = frameIdOf('a/one', { list: 'empty' }, { one: true })
  const page = (state: FramePage['state'], ...controls: Control[]): FramePage => ({ state, controls })
  const controls = (state: FramePage['state']) => ({ controls: state })

  test('is the one of its page, also when the person changed it there, else the one of its id', () => {
    expect(frameState(id, undefined, known(list))).toEqual({ list: 'empty' })
    expect(frameState(id, page({ list: 'error' }, list), known(list))).toEqual({ list: 'error' })
    expect(showsEdit(controls({ list: 'error' }), id, page({ list: 'error' }, list), known(list))).toBe(true)
    expect(showsEdit(controls({ list: 'empty' }), id, page({ list: 'error' }, list), known(list))).toBe(false)
  })

  test('of an id whose control the screen no longer has is the default one', () => {
    expect(showsEdit({}, id, undefined, known(theme))).toBe(false)
    expect(showsEdit({}, id, page({}, theme), known(theme))).toBe(true)
    // The same for a control that is there only in a different combination.
    expect(showsEdit({}, id, page({}), known(list))).toBe(true)
  })

  test('a value of an edit that the page does not have counts as its default; a different value does not', () => {
    expect(showsEdit(controls({ list: 'gone', theme: 'dark' }), id, page({ theme: 'dark' }, list, theme), undefined)).toBe(true)
    expect(showsEdit(controls({ list: 'error' }), id, page({}, list), undefined)).toBe(false)
  })

  test('a page with no control yet is not the one of an edit of a value', () => {
    expect(showsEdit(controls({ list: 'empty' }), 'a/one', { state: {}, controls: null }, undefined)).toBe(false)
    expect(showsEdit({}, 'a/one', { state: {}, controls: null }, undefined)).toBe(true)
  })
})

describe('framesOf', () => {
  test('the main frame, then one for each other value of each control', () => {
    expect(brief(framesOf(screen('a/one'), known(list, theme)))).toEqual([
      ['a/one', 'main'],
      [frameIdOf('a/one', { list: 'empty' }), 'value'],
      [frameIdOf('a/one', { list: 'error' }), 'value'],
      [frameIdOf('a/one', { theme: 'dark' }), 'value'],
    ])
  })

  test('before the controls are known: the main frame and the pins', () => {
    const pins = [{ state: { list: 'empty', theme: 'dark' }, width: 390 }]
    expect(brief(framesOf(screen('a/one', { pins }), undefined))).toEqual([
      ['a/one', 'main'],
      [frameIdOf('a/one', { list: 'empty', theme: 'dark' }, { width: 390 }), 'pin'],
    ])
  })

  test('a combination at a width shows one time; a pin with the width of the screen has the id with no width', () => {
    const pins: FramePin[] = [
      { state: { list: 'empty' }, width: 1440 },
      { state: { list: 'full' }, width: 390 },
      { state: {}, width: 390 },
    ]
    expect(brief(framesOf(screen('a/one', { pins }), known(list)))).toEqual([
      ['a/one', 'main'],
      [frameIdOf('a/one', { list: 'empty' }), 'value'],
      [frameIdOf('a/one', { list: 'error' }), 'value'],
      [frameIdOf('a/one', {}, { width: 390 }), 'pin'],
    ])
  })

  test('a pin keeps its combination of the file, also with a value that is gone', () => {
    const pin = { state: { list: 'gone', theme: 'dark' }, width: 1440 }
    const frames = framesOf(screen('a/one', { pins: [pin] }), known(list, { name: 'theme', values: ['dark', 'light'] }))
    expect(frames.some((frame) => frame.kind === 'pin')).toBe(false)
    const narrow = { ...pin, width: 390 }
    expect(framesOf(screen('a/one', { pins: [narrow] }), known(list, theme)).at(-1)).toMatchObject({ state: { theme: 'dark' }, kind: 'pin', pin: narrow })
  })

  test('a combination that is there only for now comes last, and not next to the same pin', () => {
    const visit = { state: { list: 'empty', theme: 'dark' }, width: 1440 }
    expect(framesOf(screen('a/one'), known(list, theme), [visit]).at(-1)).toMatchObject({ kind: 'visit', state: visit.state })
    expect(framesOf(screen('a/one', { pins: [visit] }), known(list, theme), [visit]).filter((frame) => frame.kind === 'visit')).toEqual([])
  })

  test('an option shows its main frame and its pins; a file with an error its main frame only', () => {
    const pins = [{ state: {}, width: 390 }]
    expect(framesOf(screen('a/one-b', { optionOf: 'a/one', pins }), known(list)).map((frame) => frame.kind)).toEqual(['main', 'pin'])
    expect(framesOf(screen('a/one', { error: 'no meta', pins }), known(list)).map((frame) => frame.kind)).toEqual(['main'])
  })
})

test('framesOfScreens reads the controls and the visits by the screen', () => {
  const frames = framesOfScreens([screen('a/one'), screen('a/two')], new Map([['a/two', known(theme)]]), new Map([['a/one', [{ state: { x: 'y' }, width: 1440 }]]]))
  expect(brief(frames)).toEqual([
    ['a/one', 'main'],
    [frameIdOf('a/one', { x: 'y' }), 'visit'],
    ['a/two', 'main'],
    [frameIdOf('a/two', { theme: 'dark' }), 'value'],
  ])
})

describe('the width of an edit', () => {
  test('is the one of its frame; the one frame has the width of the screen, as its frame on the canvas', () => {
    const pinned = framesOf(screen('a/one', { pins: [{ state: {}, width: 390 }] }), known())[1]
    expect(pinned.width).toBe(390)
    const one = oneFrame(screen('a/one'), { list: 'empty' })
    expect([one.width, one.kind]).toEqual([1440, 'one'])
  })

  test('frameEntryOf gives the same from the id of the frame, with no kind: the id does not say it', () => {
    const screens = [screen('a/one')]
    expect(frameEntryOf(screens, frameIdOf('a/one', { list: 'empty' }, { width: 390 }))).toMatchObject({
      screenId: 'a/one',
      state: { list: 'empty' },
      width: 390,
    })
    expect(frameEntryOf(screens, oneFrame(screens[0], {}).id)).toMatchObject({ screenId: 'a/one', width: 1440 })
    expect(frameEntryOf(screens, 'a/one')).not.toHaveProperty('kind')
    expect(frameEntryOf(screens, 'a/gone')).toBeUndefined()
  })
})

describe('homeFrame', () => {
  const frames = framesOf(screen('a/one', { pins: [{ state: { list: 'empty' }, width: 390 }] }), known(list))
  const empty = { list: 'empty' }

  test('the frame of the combination at the width of the edit, else the first one of the combination', () => {
    expect(homeFrame({ width: 390, controls: empty }, 'a/one', frames, undefined, known(list))).toBe(frameIdOf('a/one', empty, { width: 390 }))
    expect(homeFrame({ width: 1440, controls: empty }, 'a/one', frames, undefined, known(list))).toBe(frameIdOf('a/one', empty))
    expect(homeFrame({ width: 1024, controls: empty }, 'a/one', frames, undefined, known(list))).toBe(frameIdOf('a/one', empty))
  })

  test('the main frame for the default combination, and for one that no frame shows', () => {
    expect(homeFrame({ width: 1440 }, 'a/one', frames, undefined, known(list))).toBe('a/one')
    expect(homeFrame({ width: 1440, controls: { gone: 'x' } }, 'a/one', frames, undefined, known(list))).toBe('a/one')
  })

  test('a value that the screen no longer has, and a default that is written, count as the default', () => {
    expect(homeFrame({ width: 1440, controls: { list: 'gone' } }, 'a/one', frames, undefined, known(list))).toBe('a/one')
    const visit = oneFrame(screen('a/one'), { list: 'full' })
    expect(homeFrame({ width: 1440 }, 'a/one', [visit], undefined, known(list))).toBe(visit.id)
  })

  test('in the view of one frame, each edit of its combination is in it', () => {
    const one = oneFrame(screen('a/one'), empty)
    expect(homeFrame({ width: 1440, controls: empty }, 'a/one', [one], undefined, known(list))).toBe(one.id)
    expect(homeFrame({ width: 1440 }, 'a/one', [one], undefined, known(list))).toBe('a/one')
  })

  test('a frame is at home with what its page shows, not with its id', () => {
    const pages = new Map([['a/one', { state: empty, controls: [list] }]])
    expect(homeFrame({ width: 390, controls: empty }, 'a/one', frames, pages, known(list))).toBe(frameIdOf('a/one', empty, { width: 390 }))
    expect(homeFrame({ width: 1440, controls: empty }, 'a/one', frames.slice(0, 1), pages, known(list))).toBe('a/one')
    const one = oneFrame(screen('a/one'), { gone: 'x' })
    expect(homeFrame({ width: 1440 }, 'a/one', [one], new Map([[one.id, { state: {}, controls: [list] }]]), known(list))).toBe(one.id)
  })
})
