import { describe, expect, test } from 'vitest'
import type { Edit, Target } from '../requests/format.ts'
import { appSentence } from '../editor/requests/agent-sentence.ts'
import { copyAction } from './comment/agent-copy.ts'
import { commentRows, defaultCombination } from './comment/session.ts'
import {
  actionHref,
  commentKey,
  commentTitles,
  copyTitle,
  escapeKey,
  focusInPanel,
  keyOf,
  panelEscape,
  panelEvents,
  panelMode,
  panelModel,
  panelRows,
  panelView,
  popoverAfter,
  popoverDrawn,
  pressedOutside,
  statesLimit,
  switchersOf,
  type CommentRow,
  type KeyLike,
  type PanelAction,
  type PanelInput,
  type PopoverState,
} from './panel-model.ts'

const controls = [{ name: 'size', values: ['small', 'large'] }]

const input = (fields: Partial<PanelInput>): PanelInput => ({
  mode: 'dev',
  controls,
  state: { size: 'large' },
  place: { pathname: '/', search: '?state=size:large', hash: '#/a/one' },
  screens: [{ id: 'a/one', flow: 'a', title: 'One' }],
  base: '/',
  ...fields,
})

describe('panelMode', () => {
  test('a frame is only in the dev server', () => {
    expect(panelMode('', true)).toBe('dev')
    expect(panelMode('?canvas-frame', true)).toBe('frame')
    expect(panelMode('?canvas-frame', false)).toBe('build')
    // A link of the app can drop the mark of the address: the frame says it.
    expect(panelMode('', true, true)).toBe('frame')
    expect(panelMode('', false, true)).toBe('build')
  })
})

describe('panelModel', () => {
  const rows = [{ name: 'size', kind: 'buttons', values: ['small', 'large'], value: 'large' }]

  test('the dev server has the switchers, the button Comment with no link, and the way to the canvas with the screen and the state', () => {
    const model = panelModel(input({}))!
    expect(model.rows).toEqual(rows)
    expect(model.actions.map(({ label, href }) => [label, href])).toEqual([
      ['Comment', null],
      ['Canvas', '/__canvas/?screen=a%2Fone&state=size%3Alarge'],
    ])
    expect(actionHref(model, 'Comment')).toBeNull()
  })

  test('reads the state of the store: a router can drop it from the address', () => {
    const model = panelModel(input({ place: { pathname: '/', search: '', hash: '#/a/one' } }))!
    expect(model.rows).toEqual(rows)
    expect(actionHref(model, 'Canvas')).toBe('/__canvas/?screen=a%2Fone&state=size%3Alarge')
  })

  test('the values of the controls of a different screen do not go into the editor', () => {
    const model = panelModel(input({ state: { size: 'large', invites: 'empty' } }))!
    expect(actionHref(model, 'Canvas')).toBe('/__canvas/?screen=a%2Fone&state=size%3Alarge')
  })

  test('a page that is no screen has no Comment', () => {
    const model = panelModel(input({ place: { pathname: '/', search: '', hash: '' }, controls: [] }))!
    expect(model).toMatchObject({ rows: [], actions: [{ label: 'Canvas', href: '/__canvas/' }] })
    expect(model.actions.map(({ label }) => label)).toEqual(['Canvas'])
  })

  test('a build has the switchers only, and nothing with no control', () => {
    expect(panelModel(input({ mode: 'build' }))).toEqual({ rows, actions: [] })
    expect(panelModel(input({ mode: 'build', controls: [] }))).toBeNull()
  })
})

describe('the button Comment', () => {
  const comment = (fields: Partial<PanelInput>) => panelModel(input(fields))!.actions.find((action) => action.label === 'Comment')
  const rows = (count: number): CommentRow[] =>
    Array.from({ length: count }, (_, index) => ({ id: `c${index}`, text: 'Text', quote: null, state: {}, combination: defaultCombination, replied: false, title: 'Text (Default state)' }))

  test('is a toggle, with the count of the comments of the screen once it is known', () => {
    expect(comment({})).toEqual({ label: 'Comment', title: commentTitles.off, href: null, pressed: false })
    expect(comment({ comment: { mode: 'on', list: rows(3) } })).toEqual({
      label: 'Comment',
      title: commentTitles.on,
      href: null,
      pressed: true,
      count: 3,
      name: `${commentTitles.on}, 3 comments`,
    })
    expect(comment({ comment: { mode: 'off', list: [] } })).toMatchObject({ pressed: false, count: 0, name: `${commentTitles.off}, 0 comments` })
    expect(comment({ comment: { mode: 'off', list: rows(1) } })).toMatchObject({ name: `${commentTitles.off}, 1 comment` })
  })

  test('is busy and not pressed while its layer loads', () => {
    expect(comment({ comment: { mode: 'loading', list: rows(2) } })).toEqual({
      label: 'Comment',
      title: commentTitles.loading,
      href: null,
      pressed: false,
      busy: true,
      count: 2,
      name: `${commentTitles.loading}, 2 comments`,
    })
    // No list of the comments before the mode is on.
    expect(panelModel(input({ comment: { mode: 'loading', list: rows(1) } }))!.comments).toBeUndefined()
  })

  test('an app with its own router has it on a route of the list, and not on a different one', () => {
    const screens = [{ id: 'clients/list', flow: 'clients', title: 'Clients', path: '/clients' }]
    expect(comment({ screens, place: { pathname: '/clients', search: '', hash: '' } })).toBeDefined()
    expect(comment({ screens, place: { pathname: '/settings', search: '', hash: '' } })).toBeUndefined()
    expect(comment({ screens, place: { pathname: '/clients', search: '', hash: '#/a/one' } })).toBeUndefined()
  })
})

describe('the button Copy for the agent', () => {
  const copyOf = (fields: Partial<PanelInput>) => panelModel(input(fields))!.actions.find((action) => action.label === 'Copy')

  test('is there only once its part is loaded, between Comment and Canvas, also on a page that is no screen', () => {
    expect(copyOf({})).toBeUndefined()
    const copy = copyAction({ changes: 2, replied: 0 }, 'idle')
    expect(panelModel(input({ copy }))!.actions.map((action) => action.label)).toEqual(['Comment', 'Copy', 'Canvas'])
    expect(panelModel(input({ copy, place: { pathname: '/', search: '', hash: '#/a/none' } }))!.actions.map((action) => action.label)).toEqual(['Copy', 'Canvas'])
  })

  test('no change: the count 0, and the button is off', () => {
    expect(copyOf({ copy: copyAction({ changes: 0, replied: 0 }, 'idle') })).toEqual({
      label: 'Copy',
      title: 'Copy for the agent: no changes to apply',
      href: null,
      name: 'Copy for the agent, 0 changes. Copy the sentence for the agent, then paste it into the chat of the agent',
      count: 0,
      off: true,
    })
  })

  test('changes: the count of all screens, and the button copies', () => {
    expect(copyOf({ copy: copyAction({ changes: 3, replied: 0 }, 'idle') })).toEqual({
      label: 'Copy',
      title: '3 changes. Copy the sentence for the agent, then paste it into the chat of the agent',
      href: null,
      name: 'Copy for the agent, 3 changes. Copy the sentence for the agent, then paste it into the chat of the agent',
      count: 3,
    })
  })

  test('changes with replies: a second count, and the tooltip says where the reply is', () => {
    const copy = copyOf({ copy: copyAction({ changes: 3, replied: 1 }, 'idle') })!
    expect(copy).toMatchObject({ count: 3, replied: 1, name: expect.stringContaining('3 changes, 1 not applied') })
    expect(copy.title).toMatch(/^3 changes, 1 not applied\. .* One change was not applied: the agent replied\./)
    expect(copy.off).toBeUndefined()
  })

  test('counts that are not known: no badge, and the button still copies', () => {
    const copy = copyOf({ copy: copyAction(null, 'idle') })!
    expect(copy).not.toHaveProperty('count')
    expect(copy.off).toBeUndefined()
  })

  test('says Copied after a copy; after a refused copy it says so, and the panel shows the sentence to select', () => {
    expect(copyOf({ copy: copyAction({ changes: 1, replied: 0 }, 'copied') })).toMatchObject({ said: 'Copied', name: expect.stringContaining('The sentence is copied') })
    const failed = panelModel(input({ copy: copyAction({ changes: 1, replied: 0 }, 'failed') }))!
    expect(failed.actions.find((action) => action.label === 'Copy')).toMatchObject({ said: 'Not copied' })
    expect(failed.copyFailed).toEqual({ text: 'Cannot copy to the clipboard. Give the agent:', sentence: appSentence })
    expect(panelView(failed, 'open')).toMatchObject({ popover: { kind: 'copy-failed', failed: { sentence: appSentence } } })
    expect(panelModel(input({ copy: copyAction({ changes: 1, replied: 0 }, 'idle') }))!.copyFailed).toBeUndefined()
  })

  test('the popover of a refused copy shows only while the copy is refused, and in the place of the popover of the states', () => {
    const controls = Array.from({ length: 3 }, (_, index) => ({ name: `c${index}`, values: ['one', 'two'] }))
    const view = (copy: Parameters<typeof copyAction>[1], statesOpen: boolean) =>
      panelView(panelModel(input({ controls, state: {}, copy: copyAction({ changes: 1, replied: 0 }, copy) }))!, 'open', statesOpen)
    expect(view('failed', false)).toMatchObject({ popover: { kind: 'copy-failed' } })
    // One popover at a time: the refused copy, not the states.
    expect(view('failed', true)).toMatchObject({ popover: { kind: 'copy-failed' } })
    expect(view('idle', true)).toMatchObject({ popover: { kind: 'states' } })
    expect(view('copied', false)).toMatchObject({ popover: null })
    expect(view('idle', false)).toMatchObject({ popover: null })
    // The closed form has none.
    expect(panelView(panelModel(input({ copy: copyAction({ changes: 1, replied: 0 }, 'failed') }))!, 'closed')).toEqual({ form: 'closed', toggle: 'Show the prototype panel' })
  })

  test('the tooltip of a result: none at rest, "Copied" after a copy, and none while the popover of a refused copy says it', () => {
    const tip = (copy: Parameters<typeof copyAction>[1]) => {
      const view = panelView(panelModel(input({ copy: copyAction({ changes: 1, replied: 0 }, copy) }))!, 'open')
      return view.form === 'open' ? view.tip : undefined
    }
    expect(tip('idle')).toBeNull()
    expect(tip('copied')).toBe('Copied')
    expect(tip('failed')).toBeNull()
    expect(panelView(panelModel(input({}))!, 'open')).toMatchObject({ tip: null })
  })

  test('its native tooltip is only for the copy at rest: it does not show with the tooltip of a result', () => {
    const button = (copy: Parameters<typeof copyAction>[1]) => copyOf({ copy: copyAction({ changes: 1, replied: 0 }, copy) }) as Extract<PanelAction, { label: 'Copy' }>
    expect(copyTitle(button('idle'))).toBe(button('idle').title)
    expect(copyTitle(button('copied'))).toBeNull()
    expect(copyTitle(button('failed'))).toBeNull()
  })

  test('a build has no such button', () => {
    expect(panelModel(input({ mode: 'build', copy: copyAction({ changes: 3, replied: 1 }, 'idle') }))).toEqual({
      rows: [{ name: 'size', kind: 'buttons', values: ['small', 'large'], value: 'large' }],
      actions: [],
    })
  })
})

describe('commentKey', () => {
  const key = (fields: Partial<KeyLike>): KeyLike => ({ code: 'KeyA', key: 'a', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...fields })

  test('Alt+C by the key on the keyboard, in each layout', () => {
    expect(commentKey(key({ code: 'KeyC', key: 'ç', altKey: true }))).toBe('toggle')
    expect(commentKey(key({ code: 'KeyC', key: 'с', altKey: true }))).toBe('toggle')
    expect(commentKey(key({ code: 'KeyC', key: 'c' }))).toBeNull()
    expect(commentKey(key({ code: 'KeyC', key: 'c', altKey: true, ctrlKey: true }))).toBeNull()
    expect(commentKey(key({ code: 'KeyC', key: 'C', altKey: true, shiftKey: true }))).toBeNull()
  })

  test('Alt+C in a field that takes a text is none: Option+C types a letter there on a Mac', () => {
    expect(commentKey(key({ code: 'KeyC', key: 'ç', altKey: true, editable: true }))).toBeNull()
    expect(commentKey(key({ code: 'Escape', key: 'Escape', editable: true }))).toBe('leave')
  })

  test('keyOf: a field that takes a text is the first node of the path, also in a shadow root', () => {
    const event = (node: object | undefined) => ({ ...key({ code: 'KeyC', key: 'ç', altKey: true }), composedPath: () => (node === undefined ? [] : [node, {}]) })
    for (const node of [{ tagName: 'TEXTAREA' }, { tagName: 'INPUT' }, { tagName: 'input', type: 'Email' }, { tagName: 'DIV', isContentEditable: true }]) {
      expect(keyOf(event(node)).editable, JSON.stringify(node)).toBe(true)
    }
    for (const node of [{ tagName: 'INPUT', type: 'checkbox' }, { tagName: 'BUTTON' }, { tagName: 'SELECT' }, { tagName: 'DIV', isContentEditable: false }, undefined]) {
      expect(keyOf(event(node)).editable, JSON.stringify(node)).toBe(false)
    }
    expect(keyOf(event(undefined))).toEqual({ ...key({ code: 'KeyC', key: 'ç', altKey: true }), isComposing: undefined, editable: false })
  })

  test('Escape leaves; a key of a composition is none', () => {
    expect(commentKey(key({ code: 'Escape', key: 'Escape' }))).toBe('leave')
    expect(commentKey(key({ code: 'Escape', key: 'Escape', isComposing: true }))).toBeNull()
    expect(commentKey(key({ code: 'Escape', key: 'Escape', metaKey: true }))).toBeNull()
  })

  test('a held key that repeats is none: the mode does not go on and off, and a held Escape does not leave it', () => {
    expect(commentKey(key({ code: 'KeyC', key: 'ç', altKey: true, repeat: true }))).toBeNull()
    expect(commentKey(key({ code: 'Escape', key: 'Escape', repeat: true }))).toBeNull()
    expect(commentKey(key({ code: 'Escape', key: 'Escape', repeat: false }))).toBe('leave')
  })
})

describe('Escape of the panel', () => {
  const key = (fields: Partial<KeyLike>): KeyLike => ({ code: 'Escape', key: 'Escape', altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...fields })

  test('escapeKey: Escape with no modifier, not of a composition and not held', () => {
    expect(escapeKey(key({}))).toBe(true)
    for (const fields of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { isComposing: true }, { repeat: true }, { key: 'Esc' }]) {
      expect(escapeKey(key(fields)), JSON.stringify(fields)).toBe(false)
    }
  })

  test('panelEscape: the popover first, then the comment mode', () => {
    expect(panelEscape('states', true, true)).toBe('popover')
    expect(panelEscape('states', false, true)).toBe('popover')
    expect(panelEscape('copy-failed', true, true)).toBe('popover')
    expect(panelEscape('copy-failed', false, true)).toBe('popover')
    expect(panelEscape(null, true, true)).toBe('comment')
    expect(panelEscape(null, false, true)).toBeNull()
  })

  test('panelEscape: with the focus out of the panel (a modal of the app) the popover stays and the key goes on', () => {
    expect(panelEscape('states', false, false)).toBeNull()
    expect(panelEscape('copy-failed', false, false)).toBeNull()
    expect(panelEscape('states', true, false)).toBe('comment')
  })

  test('focusInPanel: a node of the shadow root of the panel, the body or no focus; not a node of the app', () => {
    const body = { name: 'body' }
    const app = { name: 'input' }
    expect(focusInPanel({ name: 'button' }, { name: 'host' }, body)).toBe(true)
    expect(focusInPanel(null, body, body)).toBe(true)
    expect(focusInPanel(null, null, body)).toBe(true)
    expect(focusInPanel(null, app, body)).toBe(false)
  })
})

describe('the popover of the panel', () => {
  const closed: PopoverState = { statesOpen: false, shown: null }
  const states: PopoverState = { statesOpen: true, shown: 'states' }
  const failed: PopoverState = { statesOpen: false, shown: 'copy-failed' }

  test('the button "States (N)" opens the popover of the states, with the focus in it', () => {
    expect(popoverAfter(closed, { type: 'states-button' })).toEqual({ state: { statesOpen: true, shown: null }, dismissCopy: false, focus: 'popover' })
  })

  test('the button again closes it, with the focus back on the button', () => {
    expect(popoverAfter(states, { type: 'states-button' })).toEqual({ state: closed, dismissCopy: false, focus: 'states' })
  })

  test('the button opens it in the place of a refused copy, which is at rest again', () => {
    expect(popoverAfter(failed, { type: 'states-button' })).toEqual({ state: { statesOpen: true, shown: 'copy-failed' }, dismissCopy: true, focus: 'popover' })
  })

  test('Escape closes the popover and gives the focus back to its button', () => {
    expect(popoverAfter(states, { type: 'escape' })).toEqual({ state: closed, dismissCopy: false, focus: 'states' })
    expect(popoverAfter(failed, { type: 'escape' })).toEqual({ state: closed, dismissCopy: true, focus: 'copy' })
  })

  test('a press outside, a drag and the close of the panel close each popover and leave the focus', () => {
    for (const type of ['press-outside', 'drag', 'panel-toggle'] as const) {
      expect(popoverAfter(states, { type }), type).toEqual({ state: closed, dismissCopy: false, focus: null })
      expect(popoverAfter(failed, { type }), type).toEqual({ state: closed, dismissCopy: true, focus: null })
    }
  })

  test('with no popover open, an event that closes changes nothing', () => {
    for (const type of ['escape', 'press-outside', 'drag', 'panel-toggle'] as const) expect(popoverAfter(closed, { type }), type).toBeNull()
  })

  test('a draw keeps the popover of the states while it shows, and a popover that is gone stays closed', () => {
    expect(popoverDrawn({ statesOpen: true, shown: null }, 'states')).toEqual(states)
    // Fewer controls or the closed form: gone, and it does not open again when the controls come back.
    const gone = popoverDrawn(states, null)
    expect(gone).toEqual(closed)
    expect(popoverDrawn(gone, null)).toEqual(closed)
    // A refused copy in its place closes it.
    expect(popoverDrawn(states, 'copy-failed')).toEqual(failed)
  })

  test('pressedOutside: a press whose path has no host of the panel', () => {
    const host = { name: 'canvas-panel' }
    expect(pressedOutside([{ name: 'button' }, host, { name: 'body' }], host)).toBe(false)
    expect(pressedOutside([{ name: 'div' }, { name: 'body' }], host)).toBe(true)
    expect(pressedOutside([], host)).toBe(true)
  })
})

describe('panelRows', () => {
  test('a control with many values, or with long ones, is a list', () => {
    const kinds = (values: string[]) => panelRows([{ name: 'a', values }], {})[0].kind
    expect(kinds(['1', '2', '3', '4'])).toBe('buttons')
    expect(kinds(['1', '2', '3', '4', '5'])).toBe('list')
    expect(kinds(['an order with one line', 'an order with forty lines'])).toBe('list')
  })

  test('a value that the control does not have shows as the default', () => {
    expect(panelRows(controls, { size: 'huge' })[0].value).toBe('small')
  })
})

describe('panelView', () => {
  test('closed, the panel is the one button that opens it', () => {
    expect(panelView(panelModel(input({}))!, 'closed')).toEqual({ form: 'closed', toggle: 'Show the prototype panel' })
    expect(panelView(panelModel(input({ mode: 'build' }))!, 'closed')).toEqual({ form: 'closed', toggle: 'Show the states' })
  })

  test('open, the bar has the switchers, the actions and the button that closes it', () => {
    const model = panelModel(input({}))!
    const view = panelView(model, 'open')
    expect(view).toEqual({ form: 'open', switchers: { kind: 'rows', rows: model.rows }, actions: model.actions, comments: [], popover: null, tip: null, toggle: 'Hide the panel' })
    // A build has the switchers only.
    expect(panelView(panelModel(input({ mode: 'build' }))!, 'open')).toMatchObject({ form: 'open', actions: [] })
  })

  const controlsOf = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `c${index}`, values: ['one', 'two'] }))
  const openView = (count: number, mode: PanelInput['mode'] = 'dev') => {
    const view = panelView(panelModel(input({ mode, controls: controlsOf(count), state: {} }))!, 'open')
    if (view.form !== 'open') throw new Error('The panel is closed')
    return view
  }

  test(`up to ${statesLimit} controls are rows of the bar, with no button of the states`, () => {
    for (const count of [0, 1, 2]) {
      const { switchers } = openView(count)
      expect(switchers.kind).toBe('rows')
      expect(switchers.rows.map((row) => row.name)).toEqual(controlsOf(count).map((control) => control.name))
    }
  })

  test('from three controls on the bar has one button of the states, with their count and their rows', () => {
    for (const count of [3, 5]) {
      const { switchers } = openView(count)
      expect(switchers.kind).toBe('states')
      expect(switchers.rows).toHaveLength(count)
    }
  })

  test('the build has the same switchers', () => {
    expect(openView(1, 'build').switchers.kind).toBe('rows')
    expect(openView(3, 'build').switchers).toMatchObject({ kind: 'states', rows: { length: 3 } })
    expect(panelModel(input({ mode: 'build', controls: [], state: {} }))).toBeNull()
  })

  test('the popover of the states shows only while it is open and the bar has the button of the states', () => {
    const view = (count: number, statesOpen: boolean, mode: PanelInput['mode'] = 'dev') =>
      panelView(panelModel(input({ mode, controls: controlsOf(count), state: {} }))!, 'open', statesOpen)
    expect(view(3, true)).toMatchObject({ popover: { kind: 'states' } })
    expect(view(5, true, 'build')).toMatchObject({ popover: { kind: 'states' } })
    expect(view(3, false)).toMatchObject({ popover: null })
    // Fewer controls (a new address): the popover is gone.
    expect(view(2, true)).toMatchObject({ popover: null })
    expect(view(1, true, 'build')).toMatchObject({ popover: null })
    // The closed form has no popover.
    expect(panelView(panelModel(input({ controls: controlsOf(3), state: {} }))!, 'closed', true)).toEqual({ form: 'closed', toggle: 'Show the prototype panel' })
  })

  test('switchersOf takes the rows as they are', () => {
    const rows = panelRows(controlsOf(4), {})
    expect(switchersOf(rows)).toEqual({ kind: 'states', rows })
    expect(switchersOf(rows.slice(0, 2))).toEqual({ kind: 'rows', rows: rows.slice(0, 2) })
  })
})

describe('panelEvents', () => {
  test('the pointer, the mouse, the touch, the keys, the focus, the input and the clipboard of the panel and the layer do not reach the app', () => {
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'contextmenu', 'keydown', 'focusin', 'focusout', 'input', 'wheel', 'paste', 'copy', 'cut']) {
      expect(panelEvents).toContain(type)
    }
  })

  test('an event of the window or the document goes on', () => {
    for (const type of ['resize', 'scroll', 'load', 'popstate', 'visibilitychange']) expect(panelEvents).not.toContain(type)
  })
})

describe('the list of the comments', () => {
  const target: Target = { file: 'src/screens/a/one.tsx', line: 4, column: 7, tag: 'Button', origin: 'library', element: 'button', copies: 1, label: 'Send' }
  const edits: Edit[] = [
    { id: 'c1', target, width: 1440, change: { kind: 'comment', text: 'Make it secondary' } },
    { id: 'r1', target, width: 1440, change: { kind: 'remove' } },
    {
      id: 'c2',
      target: null,
      width: 1440,
      controls: { size: 'large', invites: 'empty' },
      change: { kind: 'comment', text: 'Shorter', quote: 'Invite your team' },
      reply: { status: 'unclear', text: 'Which part?' },
    },
  ]

  test('shows in the open panel while Comment is on, in the dev server only', () => {
    const list = commentRows(edits)
    expect(panelModel(input({ comment: { mode: 'on', list } }))!.comments).toEqual(list)
    expect(panelView(panelModel(input({ comment: { mode: 'on', list } }))!, 'open')).toMatchObject({ comments: list })
    expect(panelModel(input({ comment: { mode: 'off', list } }))!.comments).toBeUndefined()
    expect(panelModel(input({ comment: { mode: 'on', list: [] } }))!.comments).toBeUndefined()
    expect(panelModel(input({ mode: 'build', comment: { mode: 'on', list } }))!.comments).toBeUndefined()
    // A page that is no screen has no Comment and no list.
    expect(panelModel(input({ place: { pathname: '/', search: '', hash: '' }, comment: { mode: 'on', list } }))!.comments).toBeUndefined()
  })
})
