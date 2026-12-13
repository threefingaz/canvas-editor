import { describe, expect, test } from 'vitest'
import { actionHref, panelMode, panelModel, panelRows, type PanelInput } from './panel-model.ts'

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

  test('the dev server has the switchers and the two ways into the editor, with the screen and the state', () => {
    const model = panelModel(input({}))!
    expect(model.rows).toEqual(rows)
    expect(model.actions.map(({ label, href }) => [label, href])).toEqual([
      ['Comment', '/__canvas/?screen=a%2Fone&view=one&state=size%3Alarge'],
      ['Canvas', '/__canvas/?screen=a%2Fone&state=size%3Alarge'],
    ])
  })

  test('reads the state of the store: a router can drop it from the address', () => {
    const model = panelModel(input({ place: { pathname: '/', search: '', hash: '#/a/one' } }))!
    expect(model.rows).toEqual(rows)
    expect(model.actions[0].href).toBe('/__canvas/?screen=a%2Fone&view=one&state=size%3Alarge')
  })

  test('the values of the controls of a different screen do not go into the editor', () => {
    const model = panelModel(input({ state: { size: 'large', invites: 'empty' } }))!
    expect(model.actions.map(({ href }) => href)).toEqual([
      '/__canvas/?screen=a%2Fone&view=one&state=size%3Alarge',
      '/__canvas/?screen=a%2Fone&state=size%3Alarge',
    ])
  })

  test('a page that is no screen has no Comment', () => {
    const model = panelModel(input({ place: { pathname: '/', search: '', hash: '' }, controls: [] }))!
    expect(model).toMatchObject({ rows: [], actions: [{ label: 'Canvas', href: '/__canvas/' }] })
    // A link to Comment that is still there has no address.
    expect([actionHref(model, 'Comment'), actionHref(model, 'Canvas')]).toEqual([null, '/__canvas/'])
  })

  test('a build has the switchers only, and nothing with no control', () => {
    expect(panelModel(input({ mode: 'build' }))).toEqual({ rows, actions: [] })
    expect(panelModel(input({ mode: 'build', controls: [] }))).toBeNull()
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
