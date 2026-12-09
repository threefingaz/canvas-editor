import { describe, expect, test } from 'vitest'
import type { Token } from '../../tokens/format.ts'
import type { InspectorModel, InspectorRow, InspectorSection, RowState, SectionTitle } from './model.ts'
import {
  actionToken,
  pickFor,
  sameRow,
  sharedAction,
  sharedControl,
  sharedSections,
  sharedSides,
  sharedText,
  unevenSides,
  type SharedRow,
} from './shared.ts'

function spacing(factor: number, value = `${factor * 8}px`): Token {
  return { id: `spacing.${factor}`, group: 'spacing', name: `spacing.${factor}`, value, cssVar: '--spacing', factor, code: factor }
}
const steps = [spacing(1), spacing(2), spacing(4)]
const primary: Token = {
  id: 'palette.primary.main',
  group: 'color',
  name: 'primary.main',
  value: '#1f4fd8',
  cssVar: '--palette-primary-main',
  code: 'primary.main',
}

const linked = (token: Token): RowState => ({ state: 'linked', token })
const equal = (token: Token): RowState => ({ state: 'equal', token })
const near = (token: Token | null): RowState => ({ state: 'none', nearest: token })

const paddingSides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left']

function row(label: string, state: RowState | null, value = '16px', extra: Partial<InspectorRow> = {}): InspectorRow {
  return {
    label,
    value,
    group: 'spacing',
    state,
    missing: state !== null && state.state !== 'linked' && state.state !== 'empty',
    properties: label === 'Padding' ? paddingSides : [label.toLowerCase().replace(' ', '-')],
    tokens: steps,
    ...extra,
  }
}

function colorRow(state: RowState | null, value = '#1F4FD8'): InspectorRow {
  return row('Background', state, value, { group: 'color', properties: ['background-color'], tokens: [primary] })
}

function layoutRow(value: string): InspectorRow {
  return row('Direction', null, value, { group: null, properties: ['flex-direction'], tokens: [] })
}

function section(title: SectionTitle, ...rows: InspectorRow[]): InspectorSection {
  return { title, rows }
}

function model(...sections: InspectorSection[]): InspectorModel {
  return { sections, noToken: 0 }
}

function shared(...rows: InspectorRow[]): SharedRow {
  return { row: rows[0], rows, mixed: rows.some((entry) => !sameRow(entry, rows[0])) }
}

describe('the shared rows of the models', () => {
  test('equal rows are shared and not mixed', () => {
    const a = row('Padding', linked(spacing(2)))
    const b = row('Padding', linked(spacing(2)))
    expect(sharedSections([model(section('Spacing', a)), model(section('Spacing', b))])).toEqual([
      { title: 'Spacing', rows: [{ row: a, rows: [a, b], mixed: false }] },
    ])
  })

  test('rows with different values are mixed', () => {
    const a = row('Padding', linked(spacing(2)))
    const b = row('Padding', linked(spacing(4)), '32px')
    const [spacingSection] = sharedSections([model(section('Spacing', a)), model(section('Spacing', b))])
    expect(spacingSection.rows).toEqual([{ row: a, rows: [a, b], mixed: true }])
  })

  // A token with `media` values: 16px in the desktop frame, 8px in the
  // mobile frame. The two elements have the same token.
  test('rows that are linked to the same token are not mixed, also with different values', () => {
    const a = row('Padding', linked(spacing(2)))
    const b = row('Padding', linked(spacing(2, '8px')), '8px')
    expect(sameRow(a, b)).toBe(true)
    const [spacingSection] = sharedSections([model(section('Spacing', a)), model(section('Spacing', b))])
    expect(spacingSection.rows).toEqual([{ row: a, rows: [a, b], mixed: false }])
  })

  test('rows with different values that are only equal to the same token are mixed', () => {
    const a = row('Padding', equal(spacing(2)))
    const b = row('Padding', equal(spacing(2, '8px')), '8px')
    expect(sameRow(a, b)).toBe(false)
  })

  test('rows with one value and different states are mixed', () => {
    const a = row('Padding', linked(spacing(2)))
    const b = row('Padding', equal(spacing(2)))
    const c = row('Padding', near(spacing(2)))
    const models = [a, b, c].map((entry) => model(section('Spacing', entry)))
    expect(sharedSections(models)[0].rows[0].mixed).toBe(true)
    expect(sharedSections([models[0], models[0]])[0].rows[0].mixed).toBe(false)
    // A value with no token and a different nearest token is a different state.
    const far = row('Padding', near(spacing(4)))
    expect(sharedSections([models[2], model(section('Spacing', far))])[0].rows[0].mixed).toBe(true)
    // A layout value has no state: only its value counts.
    const layout = (value: string) => model(section('Layout', layoutRow(value)))
    expect(sharedSections([layout('row'), layout('row')])[0].rows[0].mixed).toBe(false)
    expect(sharedSections([layout('row'), layout('column')])[0].rows[0].mixed).toBe(true)
  })

  test('a row that one element lacks is left out', () => {
    const padding = row('Padding', linked(spacing(2)))
    const gap = row('Gap', linked(spacing(1)), '8px')
    const first = model(section('Spacing', padding, gap))
    const second = model(section('Spacing', padding))
    const third = model(section('Spacing', gap, padding))
    expect(sharedSections([first, second])[0].rows.map((entry) => entry.row.label)).toEqual(['Padding'])
    // The sequence is that of the first model.
    expect(sharedSections([first, third])[0].rows.map((entry) => entry.row.label)).toEqual(['Padding', 'Gap'])
    expect(sharedSections([third, first])[0].rows.map((entry) => entry.row.label)).toEqual(['Gap', 'Padding'])
  })

  test('a row with the same label and different properties or a different group is not shared', () => {
    const all = row('Padding', linked(spacing(2)))
    const top = row('Padding', linked(spacing(2)), '16px', { properties: ['padding-top'] })
    expect(sharedSections([model(section('Spacing', all)), model(section('Spacing', top))])).toEqual([])
    const noGroup = row('Padding', null, '16px', { group: null })
    expect(sharedSections([model(section('Spacing', all)), model(section('Spacing', noGroup))])).toEqual([])
    // The same row in a different section is not shared either.
    expect(sharedSections([model(section('Spacing', all)), model(section('Corners', all))])).toEqual([])
  })

  test('a section with no shared row is left out', () => {
    const padding = row('Padding', linked(spacing(2)))
    const background = colorRow(linked(primary))
    const first = model(section('Color', background), section('Spacing', padding))
    const second = model(section('Spacing', padding))
    expect(sharedSections([first, second]).map((entry) => entry.title)).toEqual(['Spacing'])
    expect(sharedSections([second, first]).map((entry) => entry.title)).toEqual(['Spacing'])
    expect(sharedSections([first, model()])).toEqual([])
  })

  test('no model gives no section; one model gives its rows, not mixed', () => {
    expect(sharedSections([])).toEqual([])
    const padding = row('Padding', linked(spacing(2)))
    const background = colorRow(near(null), '#123456')
    const one = model(section('Color', background), section('Spacing', padding), section('Layout'))
    expect(sharedSections([one])).toEqual([
      { title: 'Color', rows: [{ row: background, rows: [background], mixed: false }] },
      { title: 'Spacing', rows: [{ row: padding, rows: [padding], mixed: false }] },
    ])
  })
})

describe('the rows of four sides in two forms', () => {
  const one = (label: string) => row(label, linked(spacing(2)), '16px', { properties: paddingSides })
  const each = (key: string) =>
    ['top', 'right', 'bottom', 'left'].map((side) => row(`${key} ${side}`, linked(spacing(2))))

  test('a key with one row in a model and four rows in a different one is uneven', () => {
    const joined = model(section('Spacing', one('Padding'), one('Margin')))
    const split = model(section('Spacing', ...each('Padding'), one('Margin')))
    expect(unevenSides([joined, split])).toEqual(['Padding'])
    expect(unevenSides([split, joined, joined])).toEqual(['Padding'])
  })

  test('the same form in each model is even', () => {
    const joined = model(section('Spacing', one('Padding')))
    const split = model(section('Spacing', ...each('Padding')))
    expect(unevenSides([joined, joined])).toEqual([])
    expect(unevenSides([split, split])).toEqual([])
    expect(unevenSides([joined])).toEqual([])
    expect(unevenSides([])).toEqual([])
  })

  test('a model with no row of the key does not count', () => {
    const joined = model(section('Stroke', one('Width')))
    const split = model(section('Stroke', ...each('Width')))
    expect(unevenSides([joined, model()])).toEqual([])
    expect(unevenSides([joined, model(), split])).toEqual(['Width'])
  })

  test('the keys come in a fixed sequence, from each section', () => {
    const joined = model(section('Spacing', one('Margin'), one('Padding')), section('Corners', one('Radius')))
    const split = model(
      section('Spacing', ...each('Margin'), ...each('Padding')),
      section('Corners', ...each('Radius')),
    )
    expect(unevenSides([joined, split])).toEqual(['Padding', 'Margin', 'Radius'])
  })
})

describe('the select of a shared row', () => {
  test('the row has the select when each of its rows has it', () => {
    const a = row('Padding', linked(spacing(2)))
    expect(sharedControl(shared(a, row('Padding', near(null), '15px')))).toBe(true)
    // A negative value has no select.
    const negative = row('Padding', { state: 'linked', token: spacing(2), negative: true }, '-16px')
    expect(sharedControl(shared(a, negative))).toBe(false)
    expect(sharedControl(shared(a, row('Padding', linked(spacing(2)), '16px', { tokens: [] })))).toBe(false)
    expect(sharedControl(shared(layoutRow('row'), layoutRow('row')))).toBe(false)
  })

  test('a row of four sides splits only with the select of each row, and a split row joins', () => {
    const one = { sides: { key: 'Margin' as const, split: false } }
    const a = row('Margin', linked(spacing(2)), '16px', one)
    const negative = row('Margin', { state: 'linked', token: spacing(2), negative: true }, '-16px', one)
    expect(sharedSides(shared(a, a))).toBe('split')
    // The row of the first element has the select, the second one not.
    expect(sharedSides(shared(a, negative))).toBeNull()
    expect(sharedSides(shared(negative, a))).toBeNull()
    const each = { sides: { key: 'Margin' as const, split: true } }
    const splitRow = row('Margin top', linked(spacing(2)), '16px', each)
    // A split row joins also when it is read-only.
    expect(sharedSides(shared(splitRow, { ...negative, ...each }))).toBe('join')
    // The user split the row, and one side of the second element then got a
    // different value: its row of a side is no split row, and the elements
    // cannot have one row for all sides.
    const side = row('Margin top', linked(spacing(4)), '32px')
    expect(sharedSides(shared(splitRow, side))).toBeNull()
    expect(sharedSides(shared(side, splitRow))).toBeNull()
    expect(sharedSides(shared(row('Gap', linked(spacing(2))), row('Gap', linked(spacing(2)))))).toBeNull()
  })

  test('the pick of a row is its own token with the id of the pick', () => {
    // A frame of a different width has the same token with a different value.
    const narrow = [spacing(1, '4px'), spacing(2, '12px'), spacing(4, '24px')]
    const wide = row('Padding', linked(spacing(1)), '8px')
    const small = row('Padding', linked(spacing(1, '4px')), '4px', { tokens: narrow })
    const pick = spacing(2)
    expect(pickFor(wide, pick)).toBe(steps[1])
    expect(pickFor(small, pick)).toBe(narrow[1])
    expect(pickFor(small, pick)).toMatchObject({ id: 'spacing.2', value: '12px' })
  })

  test('"None" is the pick of each row', () => {
    expect(pickFor(row('Padding', linked(spacing(2))), 'none')).toBe('none')
    expect(pickFor(row('Padding', linked(spacing(2)), '16px', { tokens: [] }), 'none')).toBe('none')
  })

  test('"None" is the zero token of a row whose group has one', () => {
    // A token with `media` values is zero only at the width of the second
    // frame: the select there has it in the place of "None".
    const narrow = [spacing(1, '0px'), spacing(2, '12px')]
    const small = row('Padding', linked(spacing(2, '12px')), '12px', { tokens: narrow })
    expect(pickFor(small, 'none')).toBe(narrow[0])
    // A color has no "None" and no zero token.
    expect(pickFor(row('Color', linked(primary), '#1f4fd8', { group: 'color', tokens: [primary] }), 'none')).toBe('none')
  })

  test('a token that the row lacks gives no pick', () => {
    const few = row('Padding', linked(spacing(1)), '8px', { tokens: [spacing(1)] })
    expect(pickFor(few, spacing(4))).toBeNull()
    expect(pickFor(few, primary)).toBeNull()
  })
})

describe('the action of a shared row', () => {
  test('"Link" when each row is equal to the token', () => {
    const a = row('Padding', equal(spacing(2)))
    expect(sharedAction(shared(a, { ...a }))).toBe('link')
    expect(actionToken(a)).toEqual(spacing(2))
  })

  test('"Use nearest" when each row has the same nearest token', () => {
    const a = row('Padding', near(spacing(2)), '15px')
    expect(sharedAction(shared(a, { ...a }))).toBe('nearest')
    expect(actionToken(a)).toEqual(spacing(2))
  })

  test('no action for a mixed row', () => {
    const a = row('Padding', equal(spacing(2)))
    expect(sharedAction(shared(a, row('Padding', equal(spacing(4)), '32px')))).toBeNull()
    expect(sharedAction(shared(a, row('Padding', linked(spacing(2)))))).toBeNull()
    expect(sharedAction(shared(row('Padding', near(spacing(2)), '15px'), row('Padding', near(spacing(2)), '17px')))).toBeNull()
  })

  test('no action for linked rows, zero rows, a value with no near token and a layout value', () => {
    const linkedRow = row('Padding', linked(spacing(2)))
    expect(sharedAction(shared(linkedRow, { ...linkedRow }))).toBeNull()
    expect(actionToken(linkedRow)).toBeNull()
    const zero = row('Padding', { state: 'empty', token: null }, '0px')
    expect(sharedAction(shared(zero, { ...zero }))).toBeNull()
    expect(actionToken(zero)).toBeNull()
    const far = colorRow(near(null), '#123456')
    expect(sharedAction(shared(far, { ...far }))).toBeNull()
    expect(actionToken(far)).toBeNull()
    expect(sharedAction(shared(layoutRow('row'), layoutRow('row')))).toBeNull()
    expect(actionToken(layoutRow('row'))).toBeNull()
  })

  test('one row has its own action', () => {
    expect(sharedAction(shared(row('Padding', equal(spacing(2)))))).toBe('link')
  })
})

describe('the text of more than one element', () => {
  test('one text of each element', () => {
    expect(sharedText([['Save'], ['Save'], ['Save', 'Save']])).toEqual({ text: 'Save' })
    expect(sharedText([['Save']])).toEqual({ text: 'Save' })
    expect(sharedText([[''], ['']])).toEqual({ text: '' })
  })

  test('different texts are mixed', () => {
    expect(sharedText([['Save'], ['Cancel']])).toEqual({ text: null })
    expect(sharedText([['Save'], ['Save'], ['']])).toEqual({ text: null })
  })

  test('an element with no editable text gives no field', () => {
    expect(sharedText([['Save'], [null]])).toBeNull()
    expect(sharedText([['Save'], []])).toBeNull()
    expect(sharedText([[null], [null]])).toBeNull()
    expect(sharedText([])).toBeNull()
  })

  test('two copies of one place with different texts are not editable', () => {
    expect(sharedText([['Save'], ['One', 'Two']])).toBeNull()
    expect(sharedText([['One', 'Two'], ['One', 'Two']])).toBeNull()
    expect(sharedText([['Save', null]])).toBeNull()
  })
})
