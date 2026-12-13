import { describe, expect, test } from 'vitest'
import type { Change, Edit, Target } from '../../requests/format.ts'
import type { Control } from '../../runtime/controls.ts'
import type { State } from '../../runtime/state.ts'
import type { FramePin } from '../../related/pins.ts'
import { framesOf, knownControls, oneFrame, showsEdit } from '../canvas/frame-controls.ts'
import { frameIdOf, framePartsOf } from '../canvas/frame-id.ts'
import { noVisits, withEditStates } from '../canvas/view-mode.ts'
import type { ScreenElement } from '../edits/anchor.ts'
import { statesOfEdits } from '../edits/edit-states.ts'
import { isPlaced } from '../edits/model.ts'
import { createEditsStore, type EditsStore } from '../edits/store.ts'
import { createEditCheck } from './edit-check.ts'

const screen = 'a/one'
const file = 'screens/a/one.tsx'
const list: Control = { name: 'list', values: ['full', 'empty'] }
const empty = { list: 'empty' }

const element = (line: number, tag: string, label: string, column = 7): ScreenElement => ({ file, line, column, tag, label })

const editOf = (id: string, at: ScreenElement, controls?: State, change: Change = { kind: 'comment', text: id }): Edit => {
  const target: Target = { ...at, origin: 'library', element: 'div', copies: 1 }
  return { id, target, width: 1440, ...(controls && { controls }), change }
}

// A screen with a list, or with a different branch when the list is empty; the
// two branches have a button with the same look. `lines` moves all of it.
const full = (lines = 0) => [
  element(10 + lines, 'Heading', 'Orders'),
  element(14 + lines, 'IconButton', ''),
  element(20 + lines, 'Button', 'Add order'),
  element(24 + lines, 'Text', 'Three orders'),
]
const none = (lines = 0) => [
  element(10 + lines, 'Heading', 'Orders'),
  element(14 + lines, 'IconButton', ''),
  element(34 + lines, 'Button', 'Add order'),
]

// The editor with the frames of one screen: `show` mounts the frames of a view
// and takes the others out, as a switch of the state or of the view does, and
// `change` is a change of the file by the agent.
function editor() {
  const store = createEditsStore()
  const check = createEditCheck<object>(store, () => undefined)
  const shown = new Map<string, State>()
  let code = 0
  // `fails`: the value of the list whose screen fails. `without`: the label of
  // an element that the agent took out.
  let now: { fails?: string; without?: string } = {}
  const read = (id: string, state: State) => {
    if (now.fails !== undefined && state.list === now.fails) {
      check.leave(screen, id)
      return
    }
    // The effect runs again after a check that changed the edits.
    const elements = (state.list === 'empty' ? none(code) : full(code)).filter(({ label }) => label === '' || label !== now.without)
    for (let runs = 0; runs < 3 && !check.check(screen, id, elements, { state, controls: [list] }); runs++);
  }
  const load = () => {
    for (const id of shown.keys()) check.attach(screen, id, {})
    for (const [id, state] of shown) read(id, state)
  }
  return {
    store,
    show: (...frames: { state: State; one: boolean }[]) => {
      const next = new Map(frames.map(({ state, one }) => [frameIdOf(screen, state, { one }), state]))
      for (const id of [...shown.keys()]) if (!next.has(id)) check.detach(screen, id)
      for (const id of next.keys()) if (!shown.has(id)) check.mount(screen, id, 1440)
      shown.clear()
      for (const [id, state] of next) shown.set(id, state)
      load()
    },
    change: (lines: number, next: typeof now = {}) => {
      check.outdate([screen], file)
      code = lines
      now = next
      load()
    },
    load,
    items: () => store.get(screen).map(({ edit, stale, waits }) => [edit.id, edit.target?.line, stale ? 'stale' : waits ? 'waits' : 'ok']),
  }
}

const one = (state: State = {}) => ({ state, one: true })
const canvas = [
  { state: {}, one: false },
  { state: empty, one: false },
]

describe('the open edits of a screen over its frames', () => {
  test('one frame: a comment of the default state, a different state, a change of the file, and back', () => {
    const { store, show, change, load, items } = editor()
    show(one())
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    store.apply(screen, editOf('icon', element(14, 'IconButton', '')))
    load()
    // The other branch has the same button at line 34.
    show(one(empty))
    const before = store.get(screen)
    load()
    expect(store.get(screen)).toBe(before)
    expect(items()).toEqual([
      ['button', 20, 'ok'],
      ['icon', 14, 'ok'],
    ])
    store.apply(screen, editOf('other', element(34, 'Button', 'Add order'), empty))
    load()
    change(2)
    // This state shows the icon button too; the button of the other one waits.
    expect(items()).toEqual([
      ['button', 20, 'waits'],
      ['icon', 16, 'ok'],
      ['other', 36, 'ok'],
    ])
    change(5)
    show(one())
    expect(items()).toEqual([
      ['button', 25, 'ok'],
      ['icon', 19, 'ok'],
      ['other', 39, 'ok'],
    ])
  })

  test('one frame: after the change the canvas shows each state, and each comment is on its element', () => {
    const { store, show, change, load, items } = editor()
    show(one())
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    store.apply(screen, editOf('icon', element(14, 'IconButton', '')))
    load()
    show(one(empty))
    change(3)
    show(...canvas)
    expect(items()).toEqual([
      ['button', 23, 'ok'],
      ['icon', 17, 'ok'],
    ])
  })

  test('the canvas, then one frame in a different state, a change, and the canvas again', () => {
    const { store, show, change, load, items } = editor()
    show(...canvas)
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    store.apply(screen, editOf('other', element(34, 'Button', 'Add order'), empty))
    load()
    show(one(empty))
    change(1)
    expect(items()).toEqual([
      ['button', 20, 'waits'],
      ['other', 35, 'ok'],
    ])
    show(...canvas)
    expect(items()).toEqual([
      ['button', 21, 'ok'],
      ['other', 35, 'ok'],
    ])
  })

  test('a comment from the request file is not decided in a different state, and is in its own', () => {
    const { store, show, items } = editor()
    // The place is an old one.
    store.replace(screen, [editOf('button', element(18, 'Button', 'Add order'))])
    show(one(empty))
    expect(items()).toEqual([['button', 18, 'waits']])
    show(one())
    expect(items()).toEqual([['button', 20, 'ok']])
  })

  test('an edit whose element the agent removed while a different state shows is stale only when its own shows', () => {
    const { store, show, change, load, items } = editor()
    show(one())
    store.apply(screen, editOf('gone', element(24, 'Text', 'Three orders')))
    load()
    show(one(empty))
    change(6, { without: 'Three orders' })
    expect(items()).toEqual([['gone', 24, 'waits']])
    show(one())
    expect(items()).toEqual([['gone', 24, 'stale']])
  })

  test('a state that fails after a change decides nothing, and its comment moves when it works again', () => {
    const { store, show, change, load, items } = editor()
    show(...canvas)
    store.apply(screen, editOf('other', element(34, 'Button', 'Add order'), empty))
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    load()
    change(4, { fails: 'empty' })
    expect(items()).toEqual([
      ['other', 34, 'waits'],
      ['button', 24, 'ok'],
    ])
    change(7)
    expect(items()).toEqual([
      ['other', 41, 'ok'],
      ['button', 27, 'ok'],
    ])
  })

  test('an edit that waits does not merge with a new edit at its old place', () => {
    const { store, show, change, load } = editor()
    const text = (after: string): Change => ({ kind: 'text', before: 'Add order', after })
    show(one())
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order'), undefined, text('New')))
    load()
    show(one(empty))
    change(-14)
    // Line 20 is the button of the other branch now.
    store.apply(screen, editOf('other', element(20, 'Button', 'Add order'), empty, text('First')))
    expect(store.get(screen).map(({ edit }) => [edit.id, edit.change])).toEqual([
      ['button', text('New')],
      ['other', text('First')],
    ])
  })
})

// One screen whose frames a test mounts, loads and reads one by one, each with
// the elements that it gives.
function bench(...edits: Edit[]) {
  const store = createEditsStore()
  const check = createEditCheck<object>(store, () => undefined)
  if (edits.length > 0) store.replace(screen, edits)
  const widths = new Map<string, number>()
  return {
    store,
    mount: (state: State = {}, width = 1440) => {
      const id = frameIdOf(screen, state, width === 1440 ? {} : { width })
      widths.set(id, width)
      check.mount(screen, id, width)
      check.attach(screen, id, {})
      return id
    },
    close: (id: string) => check.detach(screen, id),
    leave: (id: string) => check.leave(screen, id),
    // `page`: the combination that its page shows; the one of its id else.
    read: (id: string, elements: readonly ScreenElement[], page: State = framePartsOf(id).state) => {
      let ready = false
      for (let runs = 0; runs < 3 && !ready; runs++) ready = check.check(screen, id, elements, { state: page, controls: [list] })
      return ready
    },
    // The code changes; `load` gives a frame its new document.
    outdate: (changed: string | null = file) => check.outdate([screen], changed),
    load: (id: string) => check.attach(screen, id, {}),
    items: () => store.get(screen).map(({ edit, stale, waits }) => [edit.id, edit.target?.line, stale ? 'stale' : waits ? 'waits' : 'ok']),
  }
}

const up = (elements: readonly ScreenElement[], lines: number) => elements.map((entry) => ({ ...entry, line: entry.line + lines }))

describe('which frame says what about an edit', () => {
  const at = element(40, 'Button', 'Add order')
  const phone = [element(10, 'Page', ''), at]
  const desktop = [element(10, 'Page', ''), element(60, 'Button', 'Add order')]

  test('a frame of a different width, read first, does not move an edit of the request file', () => {
    const { mount, read, items } = bench({ ...editOf('a', at), width: 390 })
    const main = mount()
    const narrow = mount({}, 390)
    read(main, desktop)
    expect(items()).toEqual([['a', 40, 'waits']])
    read(narrow, phone)
    expect(items()).toEqual([['a', 40, 'ok']])
  })

  test('with no frame of its width an edit is never stale: it waits, or a frame that has its exact place confirms it', () => {
    const { mount, read, items } = bench({ ...editOf('a', at), width: 390 }, { ...editOf('b', element(60, 'Button', 'Add order')), width: 390 })
    read(mount(), desktop)
    expect(items()).toEqual([
      ['a', 40, 'waits'],
      ['b', 60, 'ok'],
    ])
  })

  test('a frame that has the element in the code before and after a change moves it, also one of a different state', () => {
    // The editor opened at the empty list, and the edits are of the full one.
    const { mount, read, load, outdate, items } = bench(editOf('icon', element(14, 'IconButton', '')), editOf('text', element(24, 'Text', 'Three orders')))
    const other = mount(empty)
    read(other, none())
    expect(items()).toEqual([
      ['icon', 14, 'ok'],
      ['text', 24, 'waits'],
    ])
    outdate()
    load(other)
    read(other, none(6))
    expect(items()).toEqual([
      ['icon', 20, 'ok'],
      ['text', 24, 'waits'],
    ])
    read(mount(), full(6))
    expect(items()).toEqual([
      ['icon', 20, 'ok'],
      ['text', 30, 'ok'],
    ])
  })

  test('after a change, an edit of the file with no text that no frame had is stale in its own frame, not on its sibling', () => {
    const icons = (lines: number) => [element(8 + lines, 'IconButton', ''), element(14 + lines, 'IconButton', '')]
    const { mount, read, load, outdate, items } = bench(editOf('icon', icons(0)[1]))
    const other = mount(empty)
    read(other, [element(10, 'Heading', 'Orders')])
    outdate()
    load(other)
    read(other, [element(16, 'Heading', 'Orders')])
    expect(items()).toEqual([['icon', 14, 'waits']])
    // The first icon button is at the old line of the second one now.
    read(mount(), icons(6))
    expect(items()).toEqual([['icon', 14, 'stale']])
  })

  test('the same for an edit that the store had before the first frame was read', () => {
    const { mount, read, load, outdate, items } = bench(editOf('icon', element(14, 'IconButton', '')))
    const main = mount()
    outdate()
    load(main)
    read(main, [element(14, 'IconButton', ''), element(20, 'IconButton', '')])
    expect(items()).toEqual([['icon', 14, 'stale']])
  })

  test('a page that shows a different state than the id of its frame decides for that state', () => {
    const { mount, read, load, outdate, items, store } = bench()
    const main = mount()
    read(main, full())
    store.apply(screen, editOf('text', element(24, 'Text', 'Three orders')))
    read(main, full())
    // With Preview on the person empties the list in the app; two changes.
    read(main, none(), empty)
    expect(items()).toEqual([['text', 24, 'ok']])
    for (const lines of [1, 2]) {
      outdate()
      load(main)
      read(main, none(lines), empty)
      expect(items()).toEqual([['text', 24, 'waits']])
    }
    load(main)
    read(main, full(2))
    expect(items()).toEqual([['text', 26, 'ok']])
  })

  test('an edit that the user makes while the frame still shows the code before a change moves with that code', () => {
    const { mount, read, load, outdate, items, store } = bench()
    const main = mount()
    const other = mount(empty)
    read(main, full())
    read(other, none())
    outdate()
    expect(read(main, full())).toBe(false)
    store.apply(screen, editOf('icon', element(14, 'IconButton', '')))
    // The other frame is the first one with the new code.
    load(other)
    read(other, [element(14, 'IconButton', ''), ...none(6)])
    load(main)
    read(main, full(6))
    expect(items()).toEqual([['icon', 20, 'ok']])
  })

  test('an edit at a place that two frames of its combination have, each with a different code, is stale and not a guess', () => {
    const icons = (lines: number) => [element(14 + lines, 'IconButton', ''), element(17 + lines, 'Text', 'Name'), element(20 + lines, 'IconButton', '')]
    const { mount, read, outdate, load, items, store } = bench()
    const main = mount()
    const other = mount(empty)
    read(main, icons(0))
    outdate()
    load(other)
    // The page of the other frame went to the full list. Its first icon button
    // is at the line that the second one has in the main frame.
    read(other, icons(6), {})
    store.apply(screen, editOf('second', icons(0)[2]))
    read(other, icons(6), {})
    load(main)
    read(main, icons(6))
    expect(items()).toEqual([['second', 20, 'stale']])
  })

  test('an edit that no list ever had finds its look; one that a different state had does not take its twin there', () => {
    // The button is in each state; the full list has a second one that looks the same.
    const own = element(30, 'Button', 'Cancel')
    const { mount, read, load, outdate, items } = bench(editOf('a', own))
    const other = mount(empty)
    read(other, [element(10, 'Page', ''), own])
    expect(items()).toEqual([['a', 30, 'ok']])
    outdate()
    load(other)
    read(other, [element(16, 'Page', '')])
    read(mount(), [element(16, 'Page', ''), element(21, 'Button', 'Cancel')])
    expect(items()).toEqual([['a', 30, 'stale']])
  })

  test('an edit of the file that the user discards before a frame is read, and that comes back after a change, has an old place', () => {
    const { mount, read, outdate, items, store } = bench(editOf('line', element(14, 'Divider', '')))
    store.discard(screen, 'line')
    outdate()
    store.undo()
    read(mount(), [element(14, 'Divider', ''), element(20, 'Divider', '')])
    expect(items()).toEqual([['line', 14, 'stale']])
  })

  test('a frame with the code before a change takes no preview, and one with the new code does not wait for it', () => {
    const { mount, read, load, outdate } = bench()
    const main = mount()
    const other = mount(empty)
    expect([read(main, full()), read(other, none())]).toEqual([true, true])
    outdate()
    expect(read(main, full())).toBe(false)
    load(main)
    expect([read(main, full(1)), read(other, none())]).toEqual([true, false])
  })
})

describe('what is certain in one version of the code', () => {
  const dividers = [element(14, 'Divider', ''), element(15, 'Divider', '')]

  test('a change of a different file moves nothing, also an element that nothing tells apart from the next one', () => {
    const { mount, read, load, outdate, items, store } = bench()
    const main = mount()
    read(main, dividers)
    store.apply(screen, editOf('line', dividers[0]))
    read(main, dividers)
    outdate('src/shell.tsx')
    load(main)
    read(main, dividers)
    expect(items()).toEqual([['line', 14, 'ok']])
    // The same for its own file is not certain: the two can have traded places.
    outdate()
    load(main)
    read(main, dividers)
    expect(items()).toEqual([['line', 14, 'stale']])
  })

  test('an element that leaves the page for a time is stale, comes back, and moves from the last list that had it', () => {
    const { mount, read, load, outdate, items, store } = bench()
    const main = mount()
    const hidden = full().filter((entry) => entry.tag !== 'Button')
    read(main, full())
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    read(main, full())
    read(main, hidden)
    expect(items()).toEqual([['button', 20, 'stale']])
    read(main, full())
    expect(items()).toEqual([['button', 20, 'ok']])
    read(main, hidden)
    outdate()
    load(main)
    // It comes late in the new document too.
    read(main, up(hidden, 2))
    expect(items()).toEqual([['button', 20, 'stale']])
    read(main, full(2))
    expect(items()).toEqual([['button', 22, 'ok']])
  })

  test('an edit of the file moves to the one element with its look, but a removal and an edit with no text do not', () => {
    const remove = editOf('remove', element(18, 'Button', 'Add order'), undefined, { kind: 'remove' })
    const { mount, read, items } = bench(editOf('button', element(18, 'Button', 'Add order')), remove, editOf('icon', element(12, 'IconButton', '')))
    read(mount(), full())
    expect(items()).toEqual([
      ['button', 20, 'ok'],
      ['remove', 18, 'stale'],
      ['icon', 12, 'stale'],
    ])
  })

  test('an edit of the file that its own frame did not have does not go to an element that comes with its look later', () => {
    const { mount, read, load, outdate, items } = bench(editOf('a', element(5, 'Text', 'New text')))
    const main = mount()
    read(main, full())
    expect(items()).toEqual([['a', 5, 'stale']])
    outdate()
    load(main)
    read(main, [...full(), element(40, 'Text', 'New text')])
    expect(items()).toEqual([['a', 5, 'stale']])
  })

  test('an old place that comes back with the request file moves again, and an undo of a discard after a change moves too', () => {
    const { mount, read, load, outdate, items, store } = bench()
    const main = mount()
    read(main, full())
    store.apply(screen, editOf('icon', element(14, 'IconButton', '')))
    read(main, full())
    const old = store.get(screen).map(({ edit }) => edit)
    outdate()
    load(main)
    read(main, full(3))
    store.replace(screen, old)
    read(main, full(3))
    expect(items()).toEqual([['icon', 17, 'ok']])
    store.apply(screen, editOf('other', element(27, 'Text', 'Three orders')))
    read(main, full(3))
    store.discard(screen, 'icon')
    for (const lines of [5, 6]) {
      outdate()
      load(main)
      read(main, full(lines))
    }
    store.undo()
    read(main, full(6))
    expect(items()).toEqual([
      ['icon', 20, 'ok'],
      ['other', 30, 'ok'],
    ])
  })

  test('a frame with no element, at a different screen or with an error says nothing', () => {
    const { mount, read, leave, close, load, outdate, items, store } = bench()
    const main = mount()
    read(main, full())
    store.apply(screen, editOf('button', element(20, 'Button', 'Add order')))
    read(main, full())
    outdate()
    load(main)
    read(main, [])
    expect(items()).toEqual([['button', 20, 'waits']])
    leave(main)
    read(mount(empty), none(2))
    expect(items()).toEqual([['button', 20, 'waits']])
    close(main)
    read(mount(), full(2))
    expect(items()).toEqual([['button', 22, 'ok']])
  })

  test('a comment on the screen has no place: no mark', () => {
    const { mount, read, items } = bench({ id: 'c', target: null, width: 390, change: { kind: 'comment', text: 'Add an empty state.' } })
    expect(read(mount(), full())).toBe(true)
    expect(items()).toEqual([['c', undefined, 'ok']])
  })
})

// What the editor shows of the screen: the canvas, or the one frame in a
// combination. `width` is the one of the `meta`.
type Shows = { width: number; pins: readonly FramePin[]; one: State | null }

const known = knownControls([
  { state: {}, controls: [list] },
  { state: empty, controls: [list] },
])

// The frames that the editor has then, as `App.tsx` makes them.
function framesFor({ width, pins, one: single }: Shows, store: EditsStore) {
  const entry = { id: screen, title: 'One', file, flow: 'a', name: 'one', links: [], width, pins: [...pins] }
  if (single) return [oneFrame(entry, single)]
  return framesOf(entry, known, withEditStates(noVisits, [entry], statesOfEdits(store.screens())).get(screen))
}

// Each open edit with a place that has no frame of its combination and its
// width on the canvas: with one, the check can always decide it.
const withoutFrame = (shows: Shows, store: EditsStore) => {
  const frames = framesFor({ ...shows, one: null }, store)
  return store.get(screen).flatMap(({ edit }) =>
    !isPlaced(edit) || frames.some((frame) => frame.width === edit.width && showsEdit(edit, frame.id, undefined, known)) ? [] : [edit.id],
  )
}

describe('the canvas has a frame that can decide each open edit', () => {
  // Elements that are there at each width, and one for each of two widths.
  const code = (lines: number, width: number, gone = false) => [
    element(10 + lines, 'Heading', 'Orders'),
    ...(width >= 1440 && !gone ? [element(20 + lines, 'Button', 'Add order')] : []),
    ...(width < 600 && !gone ? [element(30 + lines, 'Button', 'Add order')] : []),
    element(40 + lines, 'Text', 'Three orders'),
  ]

  function studio(shows: Shows) {
    const store = createEditsStore()
    const check = createEditCheck<object>(store, () => known)
    const mounted = new Map<string, number>()
    const editor = {
      store,
      shows,
      ids: () => framesFor(shows, store).map((frame) => frame.id),
      // Mounts the frames of now, each with the document of the code `lines`.
      load: (lines: number, gone = false) => {
        const frames = framesFor(shows, store)
        for (const [id, width] of mounted) {
          if (frames.some((frame) => frame.id === id && frame.width === width)) continue
          check.detach(screen, id)
          mounted.delete(id)
        }
        for (const { id, width } of frames) {
          if (!mounted.has(id)) check.mount(screen, id, width)
          mounted.set(id, width)
          check.attach(screen, id, {})
        }
        for (let runs = 0; runs < 3; runs++) {
          for (const { id, width, state } of frames) check.check(screen, id, code(lines, width, gone), { state, controls: [list] })
        }
      },
      change: (lines: number, next: Partial<Shows> = {}, gone = false) => {
        check.outdate([screen], file)
        Object.assign(shows, next)
        editor.load(lines, gone)
      },
      items: () => store.get(screen).map(({ edit, stale, waits }) => [edit.id, edit.target?.line, stale ? 'stale' : waits ? 'waits' : 'ok']),
    }
    return editor
  }

  const at = (id: string, line: number, width: number, controls?: State): Edit => ({ ...editOf(id, element(line, 'Button', 'Add order'), controls), width })

  test('after a change of the width in the meta: a frame of the old width, until the edit goes', () => {
    const { store, shows, load, change, items, ids } = studio({ width: 1440, pins: [], one: null })
    load(0)
    store.apply(screen, at('a', 20, 1440))
    load(0)
    expect(ids()).toEqual([screen, frameIdOf(screen, empty)])
    for (const lines of [1, 2, 3]) {
      change(lines, { width: 1280 })
      expect(items()).toEqual([['a', 20 + lines, 'ok']])
    }
    expect(withoutFrame(shows, store)).toEqual([])
    expect(ids()).toContain(frameIdOf(screen, {}, { width: 1440 }))
    change(4, {}, true)
    expect(items()).toEqual([['a', 23, 'stale']])
    store.discard(screen, 'a')
    expect(ids()).toEqual([screen, frameIdOf(screen, empty)])
  })

  test('after the user takes out the frame of a width, and for an edit of the request file at a width with no frame', () => {
    const phone = { state: {}, width: 390 }
    const narrow = frameIdOf(screen, {}, { width: 390 })
    const { store, load, change, items, ids } = studio({ width: 1440, pins: [phone], one: null })
    load(0)
    store.apply(screen, at('a', 30, 390))
    load(0)
    change(2, { pins: [] })
    expect(items()).toEqual([['a', 32, 'ok']])
    expect(ids()).toContain(narrow)
    store.replace(screen, [at('file', 28, 390)])
    load(2)
    expect(items()).toEqual([['file', 32, 'ok']])
    store.replace(screen, [])
    expect(ids()).not.toContain(narrow)
  })

  test('an edit of the view of one frame is at its element there and on the canvas, for a wide screen and for a phone', () => {
    for (const [width, line] of [
      [1440, 20],
      [390, 30],
    ]) {
      // The window has a different width than the screen.
      const { store, load, change, items, ids } = studio({ width, pins: [], one: {} })
      store.replace(screen, [at('a', line, width)])
      load(0)
      expect(items()).toEqual([['a', line, 'ok']])
      change(5)
      change(5, { one: null })
      expect(items()).toEqual([['a', line + 5, 'ok']])
      expect(ids()).toEqual([screen, frameIdOf(screen, empty)])
    }
  })

  test('a frame that gets a new width with its old document still has the code before the change', () => {
    const dividers = (lines: number) => [element(14 + lines, 'Divider', ''), element(20 + lines, 'Text', 'Name'), element(26 + lines, 'Divider', '')]
    const store = createEditsStore()
    const check = createEditCheck<object>(store, () => known)
    const page = { state: {}, controls: [list] }
    const pinned = frameIdOf(screen, {}, { width: 1280 })
    const old = {}
    const read = (id: string, elements: readonly ScreenElement[]) => {
      let ready = false
      for (let runs = 0; runs < 3; runs++) ready = check.check(screen, id, elements, page)
      return ready
    }
    for (const [id, width] of [[screen, 1440], [pinned, 1280]] as const) {
      check.mount(screen, id, width)
      check.attach(screen, id, id === screen ? old : {})
      read(id, dividers(0))
    }
    store.apply(screen, { ...editOf('a', dividers(0)[2]), width: 1280 })
    read(pinned, dividers(0))
    // The agent adds lines, and the width of the screen is the one of the pin.
    check.outdate([screen], file)
    check.detach(screen, pinned)
    check.detach(screen, screen)
    check.mount(screen, screen, 1280)
    check.attach(screen, screen, old)
    expect(read(screen, dividers(0))).toBe(false)
    check.attach(screen, screen, {})
    read(screen, dividers(12))
    expect(store.get(screen).map(({ edit, stale, waits }) => [edit.target?.line, stale, waits])).toEqual([[38, undefined, undefined]])
  })
})

// Random sequences of events against a model that knows which element each edit
// is really on. The one rule: an open edit with no mark is at its element.
describe('random sequences', () => {
  type Code = readonly (ScreenElement & { uid: number; state: 'full' | 'empty' | null; width: number | null })[]
  type Shown = { id: string; width: number; state: State; code: Code | null; read: boolean; document: object }
  const states: State[] = [{}, empty]

  // A small generator with a fixed seed (mulberry32).
  const randomOf = (seed: number) => {
    let value = seed
    return (count: number) => {
      value = (value + 0x6d2b79f5) | 0
      let mixed = Math.imul(value ^ (value >>> 15), 1 | value)
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
      return ((mixed ^ (mixed >>> 14)) >>> 0) % count
    }
  }

  // A file: siblings with no text, texts that are there more than one time, and
  // elements of one state or of one width only.
  const codeOf = (random: (count: number) => number): Code => {
    let line = 10
    return Array.from({ length: 6 + random(8) }, (_, uid) => {
      const tag = ['IconButton', 'Divider', 'Button', 'Text'][random(4)]
      const label = tag === 'Button' ? ['Save', 'Cancel'][random(2)] : tag === 'Text' ? ['Note', `Text ${uid}`, `Text ${uid}`][random(3)] : ''
      line += 1 + random(3)
      return { ...element(line, tag, label, 5 + 2 * random(2)), uid, state: ([null, null, null, 'full', 'empty'] as const)[random(5)], width: [null, null, null, 1440, 390][random(5)] }
    })
  }
  const visible = (code: Code, { state, width }: Pick<Shown, 'state' | 'width'>) =>
    code.filter((entry) => (entry.state === null || entry.state === (state.list ?? 'full')) && (entry.width === null || entry.width === width))

  // `fromFile`: the edits come from the request file too. The look of such an
  // edit is its only proof until a frame has it, thus a change then takes away
  // no element that a second one looks like.
  // `ofEditor`: the frames are the ones that the editor makes from the pins, the
  // width of the screen and the open edits (`framesFor`), on the canvas and in
  // the view of one frame; else each combination and width comes and goes by
  // itself.
  function run(seed: number, fromFile: boolean, ofEditor: boolean) {
    const random = randomOf(seed)
    const store = createEditsStore()
    const check = createEditCheck<object>(store, () => known)
    const truth = new Map<string, number>()
    const frames = new Map<string, Shown>()
    const log: string[] = []
    let code = codeOf(random)
    let settled = false
    const pick = <T,>(values: readonly T[]): T | undefined => values[random(values.length || 1)]
    const twin = (entry: Code[number]) => code.some((other) => other.uid !== entry.uid && other.tag === entry.tag && other.label === entry.label)

    // Each frame with a document that it read runs again after each change of
    // the edits, as its effect does.
    const shows: Shows = { width: 1440, pins: [], one: null }
    // The frames of now. A frame with a new width keeps its document.
    const place = () => {
      const next = framesFor(shows, store)
      for (const { id, width } of [...frames.values()]) {
        if (next.some((frame) => frame.id === id)) continue
        frames.delete(id)
        check.detach(screen, id)
        log.push(`${id} at ${width} goes`)
      }
      for (const { id, width, state } of next) {
        const there = frames.get(id)
        if (there?.width === width) continue
        if (there) check.detach(screen, id)
        check.mount(screen, id, width)
        if (there?.code) check.attach(screen, id, there.document)
        frames.set(id, there ? { ...there, width } : { id, width, state, code: null, read: false, document: {} })
        log.push(`${id} at ${width} comes`)
      }
    }
    const load = (frame: Shown, read: boolean) => {
      // A page that loads again at its address has the state of its id.
      Object.assign(frame, { code, read, state: framePartsOf(frame.id).state, document: {} })
      check.attach(screen, frame.id, frame.document)
    }
    const settle = () => {
      for (let rounds = 0; rounds < 4; rounds++) {
        const before = store.get(screen)
        for (const frame of frames.values()) {
          if (!frame.read) continue
          check.check(screen, frame.id, visible(frame.code!, frame), { state: frame.state, controls: [list] })
          if (frame.code === code) settled = true
        }
        if (store.get(screen) === before) return
      }
      throw new Error('The check does not settle')
    }

    const events: (() => string | undefined)[] = [
      function mount() {
        if (ofEditor) {
          // The switch of the view, or of the state in the view of one frame.
          shows.one = random(2) === 0 ? null : states[random(2)]
          return `show ${shows.one ? `one frame, ${shows.one.list ?? 'full'}` : 'the canvas'}`
        }
        const state = states[random(2)]
        const width = [1440, 390][random(2)]
        const id = frameIdOf(screen, state, width === 1440 ? {} : { width })
        if (frames.has(id)) return undefined
        frames.set(id, { id, width, state, code: null, read: false, document: {} })
        check.mount(screen, id, width)
        return `mount ${id}`
      },
      function unmount() {
        if (ofEditor) {
          const state = states[random(2)]
          const there = shows.pins.filter((pin) => pin.state !== state)
          shows.pins = there.length < shows.pins.length ? there : [...there, { state, width: 390 }]
          return `pins ${shows.pins.map((pin) => pin.state.list ?? 'full').join(', ')}`
        }
        const frame = pick([...frames.values()])
        if (!frame) return undefined
        frames.delete(frame.id)
        check.detach(screen, frame.id)
        return `unmount ${frame.id}`
      },
      function loadAndRead() {
        const frame = pick([...frames.values()].filter((entry) => !entry.read || entry.code !== code))
        if (!frame) return undefined
        load(frame, random(4) > 0)
        return `load ${frame.id}${frame.read ? '' : ', not read'}`
      },
      function changeInThePage() {
        const frame = pick([...frames.values()].filter((entry) => entry.read))
        if (!frame) return undefined
        frame.state = frame.state.list ? {} : empty
        return `in ${frame.id} the page goes to ${frame.state.list ?? 'full'}`
      },
      function moveLines() {
        const from = 5 + random(40)
        const lines = 1 + random(6)
        code = code.map((entry) => (entry.line >= from ? { ...entry, line: entry.line + lines } : entry))
        settled = false
        check.outdate(null, file)
        return `${lines} lines at ${from}`
      },
      function removeOrRename() {
        const entry = pick(code.filter((other) => !fromFile || other.label === '' || !twin(other)))
        if (!entry || code.length < 4) return undefined
        const gone = entry.label === '' || random(2) === 0
        code = gone ? code.filter((other) => other !== entry) : code.map((other) => (other === entry ? { ...other, label: `New ${log.length}` } : other))
        settled = false
        check.outdate([screen], file)
        return `${gone ? 'remove' : 'rename'} ${entry.uid}`
      },
      function changeOfAnotherFile() {
        code = [...code]
        settled = false
        check.outdate(null, 'src/shell.tsx')
        return 'a different file'
      },
      function widthOfTheScreen() {
        if (!ofEditor) return undefined
        // The message of the changed file and the new list come in each order.
        const listFirst = random(2) === 0
        code = [...code]
        settled = false
        shows.width = pick([1440, 1280, 390].filter((width) => width !== shows.width))!
        if (listFirst) place()
        check.outdate([screen], file)
        return `the screen is ${shows.width} wide`
      },
      function edit() {
        const frame = pick([...frames.values()].filter((entry) => entry.read))
        const entry = frame && pick(visible(frame.code!, frame))
        if (!frame || !entry) return undefined
        // The page still has the code before a change: so has the edit, until a
        // frame with the new code is read.
        if (frame.code !== code) settled = false
        const id = `e${log.length}`
        truth.set(id, entry.uid)
        store.apply(screen, { ...editOf(id, entry, frame.state.list ? empty : undefined), width: frame.width })
        return `edit ${id} of ${entry.uid} in ${frame.id}`
      },
      function editFromTheFile() {
        // While a frame still has the code before a change, nobody can say of
        // which code the place in the file is: the model leaves this out.
        if (!fromFile || [...frames.values()].some((frame) => frame.read && frame.code !== code)) return undefined
        const state = states[random(2)]
        const width = [1440, 390][random(2)]
        const entry = pick(visible(code, { state, width }))
        if (!entry) return undefined
        const id = `f${log.length}`
        truth.set(id, entry.uid)
        // An element that is the only one with its text can have an old place.
        settled = false
        const old = entry.label !== '' && !twin(entry) ? random(3) : 0
        const at = { ...entry, line: entry.line - old }
        store.replace(screen, [...store.get(screen).map(({ edit }) => edit), { ...editOf(id, at, state.list ? empty : undefined), width }])
        return `file ${id} of ${entry.uid}, ${width} ${state.list ?? 'full'}`
      },
      function undo() {
        // An edit that comes back has its marks only after a frame is read.
        settled = false
        const list = store.get(screen)
        if (list.length > 2) store.discard(screen, pick(list)!.edit.id)
        else if (store.canUndo()) store.undo()
        return 'discard or undo'
      },
    ]

    const count = { ok: 0, stale: 0, waits: 0, needless: 0, decided: 0 }
    for (let step = 0; step < 60; step++) {
      const said = events[[0, 0, 1, 2, 2, 2, 2, 3, 4, 5, 6, 7, 8, 8, 9, 10][random(16)]]()
      if (said === undefined) continue
      log.push(said)
      compare()
    }
    if (ofEditor) {
      // The canvas with each frame read decides each edit. A page with no
      // element says nothing.
      shows.one = null
      place()
      for (const frame of frames.values()) load(frame, true)
      log.push('the canvas, all read')
      compare()
      if ([...frames.values()].some((frame) => visible(code, frame).length === 0)) return count
      count.decided++
      expect(store.get(screen).filter(({ waits }) => waits), `seed ${seed}\n${log.join('\n')}`).toEqual([])
    }
    return count

    function compare() {
      if (ofEditor) {
        place()
        expect(withoutFrame(shows, store)).toEqual([])
      }
      settle()
      // Before a frame has the new code nobody knows the places.
      if (!settled) return
      for (const { edit: open, stale, waits } of store.get(screen)) {
        const element = code.find((entry) => entry.uid === truth.get(open.id))
        if (stale) {
          count.stale++
          if (element) count.needless++
        } else if (waits) count.waits++
        else {
          count.ok++
          const at = { line: open.target!.line, column: open.target!.column }
          expect(at, `seed ${seed}, ${open.id} after\n${log.join('\n')}`).toEqual(element && { line: element.line, column: element.column })
        }
      }
    }
  }

  test.each([
    ['of the user', false, false],
    ['of the user and of the request file', true, false],
    ['of the user, in the frames of the editor,', false, true],
    ['of the user and of the request file, in the frames of the editor,', true, true],
  ])('an edit %s with no mark is always at its element', (_, fromFile, ofEditor) => {
    const total = { ok: 0, stale: 0, waits: 0, needless: 0, decided: 0 }
    for (let seed = 1; seed <= 400; seed++) {
      for (const [name, count] of Object.entries(run(seed, fromFile, ofEditor))) total[name as keyof typeof total] += count
    }
    // The sequences reach each result.
    expect(Math.min(total.ok, total.stale, total.waits)).toBeGreaterThan(500)
    if (ofEditor) expect(total.decided).toBeGreaterThan(300)
  })
})
