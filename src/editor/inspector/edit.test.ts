import { describe, expect, test } from 'vitest'
import { commentLimit, optionCounts, type Change, type Target } from '../../requests/format.ts'
import type { TextStyle, Token } from '../../tokens/format.ts'
import { addEdit, type Item } from '../edits/model.ts'
import type { Site } from '../locate/fiber.ts'
import type { Siblings } from '../selection/pick.ts'
import {
  commentEdit,
  commentText,
  controlOf,
  currentItem,
  hasNone,
  keepEdit,
  layoutEdit,
  layoutKeywords,
  movePlan,
  newEditId,
  noneEdit,
  noneItem,
  askLabel,
  optionsEdit,
  orderEdit,
  pickEdit,
  pickedToken,
  rowAction,
  removeEdit,
  rowEdit,
  selectItems,
  selectLabel,
  sidesAction,
  styleEdit,
  targetOf,
  textEdit,
  textEditable,
  textStyleEdit,
  valueSummary,
} from './edit.ts'
import type { InspectorRow } from './model.ts'

function spacing(factor: number): Token {
  return {
    id: `spacing.${factor}`,
    group: 'spacing',
    name: `spacing.${factor}`,
    value: `${factor * 8}px`,
    cssVar: '--mui-spacing',
    factor,
    code: factor,
  }
}
const primary: Token = {
  id: 'palette.primary.main',
  group: 'color',
  name: 'primary.main',
  value: '#1f4fd8',
  cssVar: '--mui-palette-primary-main',
  code: 'primary.main',
}
const secondary: Token = {
  id: 'palette.secondary.main',
  group: 'color',
  name: 'secondary.main',
  value: '#6941c6',
  cssVar: '--mui-palette-secondary-main',
  code: 'secondary.main',
}

const steps = [spacing(1), spacing(2), spacing(4)]

function textStyle(name: string, fontSize: string, lineHeight: string, fontWeight: string): Token {
  const value: TextStyle = { fontFamily: 'system-ui', fontSize, fontWeight, lineHeight, letterSpacing: '0px' }
  return { id: `typography.${name}`, group: 'textStyle', name, value, cssVar: `--mui-font-${name}`, code: name }
}
const body1 = textStyle('body1', '16px', '24px', '400')
const button = textStyle('button', '14px', '24.5px', '500')
const textStyles = [body1, button]

function textStyleRow(state: InspectorRow['state'], value = '16px / 24px · 400'): InspectorRow {
  return {
    label: 'Text style',
    value,
    group: 'textStyle',
    state,
    missing: state?.state !== 'linked',
    properties: ['font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'],
    tokens: textStyles,
  }
}

function paddingRow(state: InspectorRow['state'], value = '16px', extra: Partial<InspectorRow> = {}): InspectorRow {
  return {
    label: 'Padding',
    value,
    group: 'spacing',
    state,
    missing: state?.state !== 'linked',
    properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
    tokens: steps,
    ...extra,
  }
}

function stroke(width: number): Token {
  return {
    id: `stroke.${width}`,
    group: 'stroke',
    name: `stroke.${width}`,
    value: `${width}px`,
    cssVar: `--stroke-${width}`,
    code: `stroke-${width}`,
  }
}

// The width of a border: four equal sides, or one side with `properties`.
function strokeRow(state: InspectorRow['state'], value = '1px', extra: Partial<InspectorRow> = {}): InspectorRow {
  return {
    label: 'Width',
    value,
    group: 'stroke',
    state,
    missing: state?.state !== 'linked',
    properties: ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
    tokens: [stroke(1), stroke(2)],
    ...extra,
  }
}

const site: Site = {
  loc: 'screens/onboarding/welcome.tsx:12:7',
  file: 'screens/onboarding/welcome.tsx',
  line: 12,
  column: 7,
  tag: 'CardContent',
  origin: 'library',
}

const target: Target = {
  file: 'screens/onboarding/welcome.tsx',
  line: 12,
  column: 7,
  tag: 'CardContent',
  origin: 'library',
  element: 'div',
  copies: 1,
  label: 'Welcome',
}

describe('targetOf', () => {
  test('takes the place and the tag from the site', () => {
    expect(targetOf(site, 'div', 1, 'Welcome')).toEqual(target)
  })

  test('the label is cut and has one space for each run of white space', () => {
    const result = targetOf({ ...site, tag: 'Stack' }, 'div', 3, ` Get\n started ${'x'.repeat(100)}`)
    expect(result.tag).toBe('Stack')
    expect(result.copies).toBe(3)
    expect(result.label.startsWith('Get started x')).toBe(true)
    expect(result.label.length).toBe(80)
  })
})

describe('valueSummary', () => {
  const colorRow = (state: InspectorRow['state'], missing = state?.state !== 'linked'): InspectorRow => ({
    label: 'Background',
    value: '#1F4FD8',
    group: 'color',
    state,
    swatch: 'rgb(31, 79, 216)',
    missing,
    properties: ['background-color'],
    tokens: [primary, secondary],
  })

  test('a linked value names its token', () => {
    expect(valueSummary(colorRow({ state: 'linked', token: primary }))).toEqual({
      main: 'primary.main',
      hint: null,
      linked: true,
      empty: false,
      title: 'primary.main: #1F4FD8',
    })
  })

  test('an equal value shows the raw value and the token with that value', () => {
    expect(valueSummary(colorRow({ state: 'equal', token: primary }))).toEqual({
      main: '#1F4FD8',
      hint: { mark: 'equal', text: 'primary.main', tone: 'attention' },
      linked: false,
      empty: false,
      title: '#1F4FD8. Equal to primary.main, but not linked to it',
    })
  })

  test('a value with no token shows the nearest token, or "no token"', () => {
    const near = valueSummary(textStyleRow({ state: 'none', nearest: body1 }, '15px / 22px · 400'))
    expect(near.main).toBe('15px / 22px · 400')
    expect(near.hint).toEqual({ mark: 'none', text: '≈ body1', tone: 'attention' })
    expect(near.title).toBe('15px / 22px · 400. No token has this value. The nearest is body1')
    const far = valueSummary(colorRow({ state: 'none', nearest: null }))
    expect(far.hint).toEqual({ mark: 'none', text: 'no token', tone: 'attention' })
    expect(far.title).toBe('#1F4FD8. No token is near this value')
  })

  test('a linked text style names its token', () => {
    expect(valueSummary(textStyleRow({ state: 'linked', token: body1 }))).toEqual({
      main: 'body1',
      hint: null,
      linked: true,
      empty: false,
      title: 'body1: 16px / 24px · 400',
    })
  })

  test('a group with no tokens in the file has a muted mark', () => {
    const row: InspectorRow = { ...colorRow({ state: 'none', nearest: null }, false), tokens: [] }
    const summary = valueSummary(row)
    expect(summary.hint?.tone).toBe('muted')
    expect(summary.title).toBe('#1F4FD8. The token file has no tokens of this kind')
  })

  test('a negative value names its token with a minus sign', () => {
    expect(valueSummary(paddingRow({ state: 'linked', token: spacing(2), negative: true }, '-16px'))).toEqual({
      main: '−spacing.2',
      hint: null,
      linked: true,
      empty: false,
      title: '−spacing.2: -16px',
    })
    expect(valueSummary(paddingRow({ state: 'equal', token: spacing(2), negative: true }, '-16px'))).toEqual({
      main: '-16px',
      hint: { mark: 'equal', text: '−spacing.2', tone: 'attention' },
      linked: false,
      empty: false,
      title: '-16px. Equal to −spacing.2, but not linked to it. A negative value has no token control: a token gives a positive value',
    })
    expect(valueSummary(paddingRow({ state: 'none', nearest: spacing(1), negative: true }, '-9px'))).toEqual({
      main: '-9px',
      hint: { mark: 'none', text: '≈ −spacing.1', tone: 'attention' },
      linked: false,
      empty: false,
      title: '-9px. No token has this value. The nearest is −spacing.1. A negative value has no token control: a token gives a positive value',
    })
  })

  test('a spacing value says the same as a color: the token, or the raw value and its mark', () => {
    expect(valueSummary(paddingRow({ state: 'linked', token: spacing(2) })).main).toBe('spacing.2')
    expect(valueSummary(paddingRow({ state: 'equal', token: spacing(2) }))).toEqual({
      main: '16px',
      hint: { mark: 'equal', text: 'spacing.2', tone: 'attention' },
      linked: false,
      empty: false,
      title: '16px. Equal to spacing.2, but not linked to it',
    })
    expect(valueSummary(paddingRow({ state: 'none', nearest: spacing(2) }, '15px')).hint).toEqual({
      mark: 'none',
      text: '≈ spacing.2',
      tone: 'attention',
    })
  })

  test('a layout value is the raw value only', () => {
    const row: InspectorRow = { ...paddingRow(null, 'row'), group: null, tokens: [] }
    expect(valueSummary(row)).toEqual({ main: 'row', hint: null, linked: false, empty: false, title: 'row' })
  })
})

describe('controlOf', () => {
  const linked = paddingRow({ state: 'linked', token: spacing(2) })

  test('a select for spacing, radius, shadow and color, by the group of the row', () => {
    expect(controlOf(linked)).toBe('spacing')
    expect(controlOf({ ...linked, group: 'radius' })).toBe('radius')
    expect(controlOf({ ...linked, group: 'shadow' })).toBe('shadow')
    expect(controlOf(paddingRow({ state: 'equal', token: spacing(4) }, '32px'))).toBe('spacing')
    expect(controlOf(paddingRow({ state: 'none', nearest: spacing(1) }, '13px'))).toBe('spacing')
    expect(controlOf(paddingRow({ state: 'none', nearest: null }, '13px'))).toBe('spacing')
    expect(controlOf({ ...linked, group: 'color', state: { state: 'none', nearest: primary }, tokens: [primary] })).toBe(
      'color',
    )
  })

  test('a select for the text style', () => {
    expect(controlOf(textStyleRow({ state: 'linked', token: body1 }))).toBe('textStyle')
    expect(controlOf(textStyleRow({ state: 'none', nearest: body1 }, '15px / 21.75px · 500'))).toBe('textStyle')
  })

  test('a select for the width of a border, and for a group with one token', () => {
    expect(controlOf(strokeRow({ state: 'linked', token: stroke(1) }))).toBe('stroke')
    expect(controlOf(strokeRow({ state: 'none', nearest: stroke(2) }, '3px'))).toBe('stroke')
    expect(controlOf({ ...linked, tokens: [spacing(2)] })).toBe('spacing')
    expect(controlOf(strokeRow({ state: 'equal', token: stroke(1) }, '1px', { tokens: [stroke(1)] }))).toBe('stroke')
  })

  test('read-only: no tokens, no state, a negative value, a layout value', () => {
    expect(controlOf({ ...linked, tokens: [] })).toBeNull()
    expect(controlOf(strokeRow({ state: 'none', nearest: null }, '1px', { tokens: [] }))).toBeNull()
    expect(controlOf(paddingRow(null))).toBeNull()
    expect(controlOf(paddingRow({ state: 'linked', token: spacing(2), negative: true }, '-16px'))).toBeNull()
    expect(controlOf({ ...linked, group: null })).toBeNull()
    expect(controlOf({ ...textStyleRow({ state: 'linked', token: body1 }), tokens: [] })).toBeNull()
    expect(controlOf(textStyleRow(null))).toBeNull()
  })
})

describe('sidesAction', () => {
  const sides = (split: boolean) => ({ sides: { key: 'Padding' as const, split } })

  test('a row of four sides with a select can be split, and a split row joined', () => {
    expect(sidesAction(paddingRow({ state: 'linked', token: spacing(2) }, '16px', sides(false)))).toBe('split')
    expect(sidesAction(strokeRow({ state: 'linked', token: stroke(1) }, '1px', sides(false)))).toBe('split')
    expect(sidesAction(paddingRow({ state: 'linked', token: spacing(2) }, '16px', sides(true)))).toBe('join')
  })

  test('no split of a row with no select (the width of a border with no stroke tokens); a split one still joins', () => {
    const noTokens = strokeRow({ state: 'none', nearest: null }, '1px', { tokens: [], ...sides(false) })
    expect(controlOf(noTokens)).toBeNull()
    expect(sidesAction(noTokens)).toBeNull()
    expect(sidesAction({ ...noTokens, ...sides(true) })).toBe('join')
    expect(sidesAction(paddingRow({ state: 'linked', token: spacing(2) }))).toBeNull()
  })
})

describe('the pick in the select of a row', () => {
  const pick = (row: InspectorRow, id: string) => {
    const picked = pickedToken(row, id)
    return picked === null ? null : pickEdit(row, picked, target, 360, 'e1')
  }

  test('the current item is only the token of a linked value', () => {
    expect(currentItem(paddingRow({ state: 'linked', token: spacing(2) }))).toBe('spacing.2')
    expect(currentItem(paddingRow({ state: 'equal', token: spacing(2) }))).toBeNull()
    expect(currentItem(paddingRow({ state: 'none', nearest: spacing(2) }, '15px'))).toBeNull()
    expect(currentItem(paddingRow(null))).toBeNull()
  })

  test('the token that the value is equal to gives the link edit', () => {
    const edit = pick(paddingRow({ state: 'equal', token: spacing(2) }), 'spacing.2')
    expect(edit?.change).toEqual({
      kind: 'style',
      properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      before: { value: '16px', observed: true },
      after: { value: '16px', token: { id: 'spacing.2', name: 'spacing.2', code: 2 } },
    })
  })

  test('the nearest token gives an edit', () => {
    const edit = pick(paddingRow({ state: 'none', nearest: spacing(2) }, '15px'), 'spacing.2')
    expect(edit?.change).toMatchObject({ before: { value: '15px', observed: true }, after: { value: '16px' } })
  })

  test('the linked token gives no edit; a different token does', () => {
    const row = paddingRow({ state: 'linked', token: spacing(2) })
    expect(pickedToken(row, 'spacing.2')).toBeNull()
    expect(pick(row, 'spacing.4')?.change).toMatchObject({ after: { value: '32px' } })
  })

  test('the same rule for a color and a text style', () => {
    const color = paddingRow({ state: 'equal', token: primary }, '#1F4FD8', {
      label: 'Background',
      group: 'color',
      properties: ['background-color'],
      tokens: [primary, secondary],
    })
    expect(pick(color, primary.id)?.change).toMatchObject({ after: { token: { id: primary.id } } })
    expect(pickedToken({ ...color, state: { state: 'linked', token: primary } }, primary.id)).toBeNull()
    expect(pick(textStyleRow({ state: 'equal', token: body1 }), body1.id)?.change.kind).toBe('textStyle')
    expect(pickedToken(textStyleRow({ state: 'linked', token: body1 }), body1.id)).toBeNull()
  })

  test('no token for no id or an id that is not a token of the row', () => {
    const row = paddingRow({ state: 'equal', token: spacing(2) })
    expect(pickedToken(row, null)).toBeNull()
    expect(pickedToken(row, 'palette.primary.main')).toBeNull()
  })

  test('a mixed row has no current item: each item of the row is a change', () => {
    const linked = paddingRow({ state: 'linked', token: spacing(2) })
    expect(pickedToken(linked, 'spacing.2', true)).toEqual(spacing(2))
    expect(pickedToken(linked, 'spacing.2', false)).toBeNull()
    expect(pickedToken(linked, 'spacing.4', true)).toEqual(spacing(4))
    // "None" of a zero row is a change too.
    const zero = paddingRow({ state: 'empty', token: null }, '0px')
    expect(pickedToken(zero, noneItem)).toBeNull()
    expect(pickedToken(zero, noneItem, true)).toBe('none')
    // What is not an item of the row is still no pick.
    expect(pickedToken(linked, null, true)).toBeNull()
    expect(pickedToken(linked, 'palette.primary.main', true)).toBeNull()
    const withZero = paddingRow({ state: 'linked', token: spacing(2) }, '16px', { tokens: [spacing(0), ...steps] })
    expect(pickedToken(withZero, noneItem, true)).toBeNull()
  })
})

// The item "None" of a spacing, a radius and a shadow: the value goes to zero
// with no token, and a zero row (`empty`) takes a token from `0px`.
describe('None in the select of a row', () => {
  const zero: Token = { ...spacing(0), id: 'spacing.0', name: 'spacing.0', value: '0px' }
  const empty = paddingRow({ state: 'empty', token: null }, '0px', { missing: false })
  const shadowToken: Token = {
    id: 'shadows.1',
    group: 'shadow',
    name: 'shadows.1',
    value: '0px 1px 2px 0px rgba(16, 24, 40, 0.05)',
    cssVar: '--mui-shadows-1',
    code: 1,
  }
  const shadowRow = paddingRow({ state: 'linked', token: shadowToken }, 'rgba(16, 24, 40, 0.05) 0px 1px 2px 0px', {
    label: 'Shadow',
    group: 'shadow',
    properties: ['box-shadow'],
    tokens: [shadowToken],
  })

  test('a spacing, a radius and a shadow have "None" first; a color, a width and a text style have none', () => {
    const linked = paddingRow({ state: 'linked', token: spacing(2) })
    expect(selectItems(linked).map((item) => item.value)).toEqual([noneItem, 'spacing.1', 'spacing.2', 'spacing.4'])
    expect(selectItems(linked)[0].token).toBeNull()
    expect(hasNone({ ...linked, group: 'radius' })).toBe(true)
    expect(hasNone(shadowRow)).toBe(true)
    expect(hasNone(strokeRow({ state: 'linked', token: stroke(1) }))).toBe(false)
    expect(hasNone(textStyleRow({ state: 'linked', token: body1 }))).toBe(false)
    expect(hasNone({ ...linked, group: 'color', tokens: [primary] })).toBe(false)
  })

  test('a token of the value zero takes the place of "None"', () => {
    const row = paddingRow({ state: 'linked', token: spacing(2) }, '16px', { tokens: [zero, ...steps] })
    expect(hasNone(row)).toBe(false)
    expect(selectItems(row).map((item) => item.value)).toEqual(['spacing.0', 'spacing.1', 'spacing.2', 'spacing.4'])
    // A pick of the zero token gives a token, which the agent writes.
    expect(pickEdit(row, pickedToken(row, 'spacing.0')!, target, 360, 'e1')?.change).toMatchObject({
      after: { value: '0px', token: { id: 'spacing.0' } },
    })
    // On a zero row the zero token is the current item: no edit.
    const zeroRow = paddingRow({ state: 'empty', token: zero }, '0px', { missing: false, tokens: [zero, ...steps] })
    expect(currentItem(zeroRow)).toBe('spacing.0')
    expect(pickedToken(zeroRow, 'spacing.0')).toBeNull()
    expect(pickedToken(zeroRow, noneItem)).toBeNull()
  })

  test('"None" gives a style edit to 0px with no token; a shadow goes to none', () => {
    const row = paddingRow({ state: 'linked', token: spacing(2) })
    expect(pickedToken(row, noneItem)).toBe('none')
    expect(pickEdit(row, 'none', target, 360, 'e1')).toEqual({
      id: 'e1',
      target,
      width: 360,
      change: {
        kind: 'style',
        properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
        before: { value: '16px', token: { id: 'spacing.2', name: 'spacing.2', code: 2 } },
        after: { value: '0px' },
      },
    })
    expect(noneEdit(paddingRow({ state: 'none', nearest: spacing(2) }, '15px', { media: '(min-width: 600px)' }), target, 360, 'e2')?.change).toEqual({
      kind: 'style',
      properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      before: { value: '15px', observed: true },
      after: { value: '0px' },
      media: '(min-width: 600px)',
    })
    expect(noneEdit(shadowRow, target, 360, 'e3')?.change).toMatchObject({
      properties: ['box-shadow'],
      before: { value: shadowToken.value, token: { id: 'shadows.1' } },
      after: { value: 'none' },
    })
  })

  test('"None" on a radius row', () => {
    const radius = paddingRow({ state: 'equal', token: spacing(1) }, '8px', {
      label: 'Radius',
      group: 'radius',
      properties: ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
      tokens: [{ ...spacing(1), id: 'shape.radius', group: 'radius' }],
    })
    expect(pickedToken(radius, noneItem)).toBe('none')
    expect(noneEdit(radius, target, 360, 'e1')?.change).toEqual({
      kind: 'style',
      properties: radius.properties,
      before: { value: '8px', observed: true },
      after: { value: '0px' },
    })
  })

  test('"None" on a zero value is no change; no "None" edit on a negative value, a row with no state, or a group with no "None"', () => {
    expect(currentItem(empty)).toBe(noneItem)
    expect(pickedToken(empty, noneItem)).toBeNull()
    expect(noneEdit(paddingRow({ state: 'linked', token: spacing(2), negative: true }, '-16px'), target, 360)).toBeNull()
    expect(noneEdit(paddingRow(null), target, 360)).toBeNull()
    expect(noneEdit(strokeRow({ state: 'linked', token: stroke(1) }), target, 360)).toBeNull()
    expect(pickedToken(strokeRow({ state: 'linked', token: stroke(1) }), noneItem)).toBeNull()
  })

  test('a token on a zero row gives a style edit from 0px, observed', () => {
    const picked = pickedToken(empty, 'spacing.1')
    expect(picked).toEqual(spacing(1))
    expect(pickEdit(empty, picked!, target, 360, 'e1')?.change).toEqual({
      kind: 'style',
      properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      before: { value: '0px', observed: true },
      after: { value: '8px', token: { id: 'spacing.1', name: 'spacing.1', code: 1 } },
    })
  })

  test('a zero row with a zero token: a token and then the zero token again leave no edit', () => {
    const zeroRow = paddingRow({ state: 'empty', token: zero }, '0px', { missing: false, tokens: [zero, ...steps] })
    const first = pickEdit(zeroRow, pickedToken(zeroRow, 'spacing.2')!, target, 360, 'e1')!
    // The zero row is at its zero token: `before` has it, as a linked row.
    expect(first.change).toMatchObject({
      before: { value: '0px', token: { id: 'spacing.0' } },
      after: { value: '16px', token: { id: 'spacing.2' } },
    })
    const added = addEdit([], first)
    // The preview shows the token of the first edit: the row is linked now.
    const previewed = paddingRow({ state: 'linked', token: spacing(2) }, '16px', { tokens: [zero, ...steps] })
    const back = pickEdit(previewed, pickedToken(previewed, 'spacing.0')!, target, 360, 'e2')!
    expect(addEdit(added, back)).toEqual([])
    // A zero token with no unit: `before` and `after` have its text.
    const bare: Token = { ...zero, value: '0' }
    const bareRow = paddingRow({ state: 'empty', token: bare }, '0px', { missing: false, tokens: [bare, ...steps] })
    const bareAdded = addEdit([], pickEdit(bareRow, spacing(1), target, 360, 'e3')!)
    const bareBack = paddingRow({ state: 'linked', token: spacing(1) }, '8px', { tokens: [bare, ...steps] })
    expect(addEdit(bareAdded, pickEdit(bareBack, bare, target, 360, 'e4')!)).toEqual([])
  })

  test('a token on a gap of `normal` gives a style edit from 0px, observed', () => {
    // The inspector gives a gap of `normal` the value `0px` (`zeroRow`).
    const gap = paddingRow({ state: 'empty', token: null }, '0px', { label: 'Gap', missing: false, properties: ['row-gap', 'column-gap'] })
    expect(pickEdit(gap, pickedToken(gap, 'spacing.2')!, target, 360, 'e2')?.change).toEqual({
      kind: 'style',
      properties: ['row-gap', 'column-gap'],
      before: { value: '0px', observed: true },
      after: { value: '16px', token: { id: 'spacing.2', name: 'spacing.2', code: 2 } },
    })
  })

  test('a zero row says "None" in its value line and its select', () => {
    expect(valueSummary(empty)).toEqual({ main: 'None', hint: null, linked: false, empty: true, title: 'None: 0px' })
    expect(selectLabel(empty)).toBe('Padding: None: 0px')
    expect(controlOf(empty)).toBe('spacing')
  })

  test('the merge: "None" over an earlier edit keeps its before; back to zero from zero goes out', () => {
    const row = paddingRow({ state: 'equal', token: spacing(2) })
    const first = addEdit([], pickEdit(row, spacing(4), target, 360, 'e1')!)
    // The preview shows the token of the first edit: the row is linked now.
    const previewed = paddingRow({ state: 'linked', token: spacing(4) }, '32px')
    const none = addEdit(first, pickEdit(previewed, 'none', target, 360, 'e2')!)
    expect(none.map((item) => item.edit.change)).toEqual([
      {
        kind: 'style',
        properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
        before: { value: '16px', observed: true },
        after: { value: '0px' },
      },
    ])
    // A padding added to a zero row, then "None" again: no edit is left.
    const added = addEdit([], pickEdit(empty, spacing(1), target, 360, 'e3')!)
    const back = paddingRow({ state: 'linked', token: spacing(1) }, '8px')
    expect(addEdit(added, pickEdit(back, 'none', target, 360, 'e4')!)).toEqual([])
  })
})

describe('selectLabel', () => {
  test('the name of the row and the full text of its value', () => {
    expect(selectLabel(textStyleRow({ state: 'linked', token: body1 }))).toBe('Text style: body1: 16px / 24px · 400')
    expect(selectLabel(textStyleRow({ state: 'none', nearest: body1 }, '15px / 22px · 400'))).toBe(
      'Text style: 15px / 22px · 400. No token has this value. The nearest is body1',
    )
  })
})

describe('newEditId', () => {
  test('gives a different short id each time', () => {
    const a = newEditId()
    const b = newEditId()
    expect(a).toMatch(/^[0-9a-f]{12}$/)
    expect(a).not.toBe(b)
  })
})

describe('styleEdit', () => {
  test('a linked value: before has the token, after has the new token', () => {
    const edit = styleEdit(paddingRow({ state: 'linked', token: spacing(2) }), spacing(4), target, 390, 'e1')
    expect(edit).toEqual({
      id: 'e1',
      target,
      width: 390,
      change: {
        kind: 'style',
        properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
        before: { value: '16px', token: { id: 'spacing.2', name: 'spacing.2', code: 2 } },
        after: { value: '32px', token: { id: 'spacing.4', name: 'spacing.4', code: 4 } },
      },
    })
  })

  test('a value with no token link is observed, with no token', () => {
    const equal = styleEdit(paddingRow({ state: 'equal', token: spacing(2) }), spacing(4), target, 390, 'e1')
    expect(equal?.change).toMatchObject({ before: { value: '16px', observed: true } })
    expect(equal?.change.kind === 'style' && equal.change.before.token).toBeUndefined()
    const none = styleEdit(paddingRow({ state: 'none', nearest: spacing(1) }, '13px'), spacing(1), target, 390, 'e2')
    expect(none?.change).toMatchObject({ before: { value: '13px', observed: true }, after: { value: '8px' } })
  })

  test('the media condition of the row goes with the edit', () => {
    const row = paddingRow({ state: 'linked', token: spacing(2) }, '16px', { media: '(min-width: 600px)' })
    const edit = styleEdit(row, spacing(1), target, 1280, 'e1')
    expect(edit?.change).toMatchObject({ kind: 'style', media: '(min-width: 600px)' })
    expect(edit?.width).toBe(1280)
    const plain = styleEdit(paddingRow({ state: 'linked', token: spacing(2) }), spacing(1), target, 390, 'e2')
    expect(plain?.change).not.toHaveProperty('media')
  })

  test('a color: an opaque color keeps its hex text, a color with opacity gives its computed value; after has the form of before', () => {
    const fill: InspectorRow = {
      label: 'Fill',
      value: '#1F4FD8',
      group: 'color',
      state: { state: 'linked', token: primary },
      swatch: 'rgb(31, 79, 216)',
      missing: false,
      properties: ['background-color'],
      tokens: [primary, secondary],
    }
    const edit = styleEdit(fill, secondary, target, 390, 'e1')
    expect(edit?.change).toEqual({
      kind: 'style',
      properties: ['background-color'],
      before: { value: '#1F4FD8', token: { id: 'palette.primary.main', name: 'primary.main', code: 'primary.main' } },
      after: { value: '#6941C6', token: { id: 'palette.secondary.main', name: 'secondary.main', code: 'secondary.main' } },
    })
    const faded = { ...fill, value: '#000000 60%', swatch: 'rgba(0, 0, 0, 0.6)', state: { state: 'none' as const, nearest: primary } }
    expect(styleEdit(faded, primary, target, 390, 'e2')?.change).toMatchObject({
      before: { value: 'rgba(0, 0, 0, 0.6)', observed: true },
    })
    const scrim: Token = { ...secondary, id: 'palette.scrim', value: 'rgba(0, 0, 0, 0.5)' }
    expect(styleEdit(fill, scrim, target, 390, 'e3')?.change).toMatchObject({ after: { value: 'rgba(0, 0, 0, 0.5)' } })
  })

  test('a linked value has the value of its token in the form of after: a change back to it gives the same value', () => {
    const scrim: Token = { ...secondary, id: 'palette.scrim', name: 'scrim', value: 'rgba(0, 0, 0, 0.5)' }
    const veil: Token = { ...secondary, id: 'palette.veil', name: 'veil', value: 'rgba(0, 0, 0, 0.3)' }
    const row = (token: Token, value: string): InspectorRow => ({
      label: 'Fill',
      value,
      group: 'color',
      state: { state: 'linked', token },
      swatch: token.value as string,
      missing: false,
      properties: ['background-color'],
      tokens: [scrim, veil],
    })
    const there = styleEdit(row(scrim, '#000000 50%'), veil, target, 390, 'e1')
    expect(there?.change).toMatchObject({ before: { value: 'rgba(0, 0, 0, 0.5)' }, after: { value: 'rgba(0, 0, 0, 0.3)' } })
    const back = styleEdit(row(veil, '#000000 30%'), scrim, target, 390, 'e2')
    expect(back?.change.kind === 'style' && back.change.after.value).toBe(there?.change.kind === 'style' && there.change.before.value)
    const shadow: Token = { ...spacing(1), id: 'shadows.1', group: 'shadow', value: '0 1px 2px rgba(0,0,0,0.2)' }
    const shadowRow: InspectorRow = { ...paddingRow({ state: 'linked', token: shadow }, 'rgba(0, 0, 0, 0.2) 0px 1px 2px 0px'), group: 'shadow', tokens: [shadow] }
    expect(styleEdit(shadowRow, shadow, target, 390, 'e3')?.change).toMatchObject({ before: { value: shadow.value }, after: { value: shadow.value } })
  })

  test('a new id when none is given', () => {
    const edit = styleEdit(paddingRow({ state: 'linked', token: spacing(2) }), spacing(4), target, 390)
    expect(edit?.id).toMatch(/^[0-9a-f]{12}$/)
  })

  test('no edit for a token of a different group, a row with no state, a layout row, or a negative value', () => {
    const linked = paddingRow({ state: 'linked', token: spacing(2) })
    expect(styleEdit(linked, primary, target, 390)).toBeNull()
    expect(styleEdit(paddingRow(null), spacing(1), target, 390)).toBeNull()
    expect(styleEdit({ ...linked, group: null, state: null, tokens: [] }, spacing(1), target, 390)).toBeNull()
    const negative = paddingRow({ state: 'linked', token: spacing(2), negative: true }, '-16px')
    expect(styleEdit(negative, spacing(1), target, 390)).toBeNull()
  })

  test('no edit for a text style token: a text style has its own edit', () => {
    const body1: Token = { ...spacing(1), id: 'typography.body1', group: 'textStyle' }
    const row: InspectorRow = { ...paddingRow({ state: 'linked', token: body1 }), group: 'textStyle', tokens: [body1] }
    expect(styleEdit(row, body1, target, 390)).toBeNull()
  })
})

describe('styleEdit of a border', () => {
  test('the width of four sides, linked from a value equal to a token', () => {
    const edit = styleEdit(strokeRow({ state: 'equal', token: stroke(1) }), stroke(1), target, 390, 'e1')
    expect(edit?.change).toEqual({
      kind: 'style',
      properties: ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
      before: { value: '1px', observed: true },
      after: { value: '1px', token: { id: 'stroke.1', name: 'stroke.1', code: 'stroke-1' } },
    })
  })

  test('the width of one side, from a linked token to a different one', () => {
    const row = strokeRow({ state: 'linked', token: stroke(1) }, '1px', {
      label: 'Width bottom',
      properties: ['border-bottom-width'],
    })
    expect(styleEdit(row, stroke(2), target, 390, 'e1')?.change).toEqual({
      kind: 'style',
      properties: ['border-bottom-width'],
      before: { value: '1px', token: { id: 'stroke.1', name: 'stroke.1', code: 'stroke-1' } },
      after: { value: '2px', token: { id: 'stroke.2', name: 'stroke.2', code: 'stroke-2' } },
    })
  })

  test('the color of four sides and of one side', () => {
    const color = (properties: string[], label: string): InspectorRow => ({
      label,
      value: '#1F4FD8',
      group: 'color',
      state: { state: 'linked', token: primary },
      swatch: 'rgb(31, 79, 216)',
      missing: false,
      properties,
      tokens: [primary, secondary],
    })
    const all = ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color']
    expect(styleEdit(color(all, 'Color'), secondary, target, 390, 'e1')?.change).toEqual({
      kind: 'style',
      properties: all,
      before: { value: '#1F4FD8', token: { id: primary.id, name: primary.name, code: primary.code } },
      after: { value: '#6941C6', token: { id: secondary.id, name: secondary.name, code: secondary.code } },
    })
    expect(styleEdit(color(['border-left-color'], 'Color left'), secondary, target, 390, 'e2')?.change).toMatchObject({
      properties: ['border-left-color'],
      after: { value: '#6941C6' },
    })
  })

  test('no edit with a token of a different group', () => {
    expect(styleEdit(strokeRow({ state: 'linked', token: stroke(1) }), spacing(1), target, 390)).toBeNull()
  })
})

describe('textStyleEdit', () => {
  test('a linked text style: before has its token, after has the new style', () => {
    const edit = textStyleEdit(textStyleRow({ state: 'linked', token: body1 }), button, target, 390, 'e1')
    expect(edit).toEqual({
      id: 'e1',
      target,
      width: 390,
      change: {
        kind: 'textStyle',
        before: { value: '16px / 24px · 400', token: { id: 'typography.body1', name: 'body1', code: 'body1' } },
        after: { value: '14px / 24.5px · 500', token: { id: 'typography.button', name: 'button', code: 'button' } },
      },
    })
  })

  test('a linked text style takes the text of its token, not the rounding of the page', () => {
    const row = textStyleRow({ state: 'linked', token: body1 }, '16px / 23.999999px · 400')
    const change = textStyleEdit(row, body1, target, 390, 'e1')?.change
    expect(change).toMatchObject({ before: { value: '16px / 24px · 400' }, after: { value: '16px / 24px · 400' } })
  })

  test('a text style with no link is observed', () => {
    const row = textStyleRow({ state: 'none', nearest: button }, '15px / 21.75px · 500')
    expect(textStyleEdit(row, button, target, 390, 'e1')?.change).toEqual({
      kind: 'textStyle',
      before: { value: '15px / 21.75px · 500', observed: true },
      after: { value: '14px / 24.5px · 500', token: { id: 'typography.button', name: 'button', code: 'button' } },
    })
  })

  test('no edit for a token that is not a text style, a row of a different group, or a row with no state', () => {
    expect(textStyleEdit(textStyleRow({ state: 'linked', token: body1 }), spacing(2), target, 390)).toBeNull()
    expect(textStyleEdit(paddingRow({ state: 'linked', token: spacing(2) }), body1, target, 390)).toBeNull()
    expect(textStyleEdit(textStyleRow(null), body1, target, 390)).toBeNull()
  })
})

describe('rowEdit', () => {
  test('a text style row gives a text style edit, any other row a style edit', () => {
    expect(rowEdit(textStyleRow({ state: 'linked', token: body1 }), button, target, 390)?.change.kind).toBe('textStyle')
    expect(rowEdit(paddingRow({ state: 'linked', token: spacing(2) }), spacing(4), target, 390)?.change.kind).toBe(
      'style',
    )
  })
})

describe('rowEdit for the row actions', () => {
  test('Link: an equal value gives the same value with its token', () => {
    const edit = rowEdit(paddingRow({ state: 'equal', token: spacing(2) }), spacing(2), target, 390, 'e1')
    expect(edit?.change).toEqual({
      kind: 'style',
      properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      before: { value: '16px', observed: true },
      after: { value: '16px', token: { id: 'spacing.2', name: 'spacing.2', code: 2 } },
    })
  })

  test('Link: an equal text style is linked to its style', () => {
    const edit = rowEdit(textStyleRow({ state: 'equal', token: body1 }), body1, target, 390, 'e1')
    expect(edit?.change).toEqual({
      kind: 'textStyle',
      before: { value: '16px / 24px · 400', observed: true },
      after: { value: '16px / 24px · 400', token: { id: 'typography.body1', name: 'body1', code: 'body1' } },
    })
  })

  test('Use nearest: a value with no token gets the nearest token', () => {
    const edit = rowEdit(paddingRow({ state: 'none', nearest: spacing(1) }, '13px'), spacing(1), target, 390, 'e1')
    expect(edit?.change).toEqual({
      kind: 'style',
      properties: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'],
      before: { value: '13px', observed: true },
      after: { value: '8px', token: { id: 'spacing.1', name: 'spacing.1', code: 1 } },
    })
  })

  test('Use nearest: a text style with no token gets the nearest style', () => {
    const row = textStyleRow({ state: 'none', nearest: button }, '15px / 21.75px · 500')
    expect(rowEdit(row, button, target, 390, 'e1')?.change).toMatchObject({
      kind: 'textStyle',
      after: { token: { id: 'typography.button' } },
    })
  })
})

describe('rowAction', () => {
  test('link for an equal value, use nearest for a value with a nearest token', () => {
    expect(rowAction(paddingRow({ state: 'equal', token: spacing(2) }))).toBe('link')
    expect(rowAction(textStyleRow({ state: 'equal', token: body1 }))).toBe('link')
    expect(rowAction(paddingRow({ state: 'none', nearest: spacing(1) }, '13px'))).toBe('nearest')
  })

  test('the width and the color of a border have Link and Use nearest too', () => {
    const width = strokeRow({ state: 'equal', token: stroke(1) })
    expect(rowAction(width)).toBe('link')
    expect(rowEdit(width, stroke(1), target, 360, 'e1')?.change).toMatchObject({
      kind: 'style',
      after: { value: '1px', token: { id: 'stroke.1' } },
    })
    expect(rowAction(strokeRow({ state: 'none', nearest: stroke(2) }, '3px'))).toBe('nearest')
    const color = paddingRow({ state: 'none', nearest: primary }, '#1F4FD9', {
      label: 'Color',
      group: 'color',
      properties: ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
      tokens: [primary],
    })
    expect(rowAction(color)).toBe('nearest')
  })

  test('none for a linked value, no nearest token, a negative value, or a layout value', () => {
    expect(rowAction(paddingRow({ state: 'linked', token: spacing(2) }))).toBeNull()
    expect(rowAction(paddingRow({ state: 'none', nearest: null }, '13px'))).toBeNull()
    expect(rowAction(paddingRow({ state: 'equal', token: spacing(2), negative: true }, '-16px'))).toBeNull()
    expect(rowAction(paddingRow({ state: 'empty', token: null }, '0px', { missing: false }))).toBeNull()
    expect(rowAction(paddingRow(null))).toBeNull()
  })
})

describe('layoutEdit', () => {
  test('a keyword value gives a style edit of the property, with the value of the page as before', () => {
    expect(layoutEdit('flex-direction', 'row', 'column', target, 1440, undefined, 'e1')).toEqual({
      id: 'e1',
      target,
      width: 1440,
      change: {
        kind: 'style',
        properties: ['flex-direction'],
        before: { value: 'row', observed: true },
        after: { value: 'column' },
      },
    })
  })

  test('keeps the media condition of the value', () => {
    const edit = layoutEdit('align-items', 'normal', 'center', target, 1440, '(min-width:900px)', 'e1')
    expect(edit?.change).toMatchObject({ properties: ['align-items'], media: '(min-width:900px)' })
  })

  test('each property accepts its keywords', () => {
    for (const [property, keywords] of Object.entries(layoutKeywords)) {
      for (const keyword of keywords) {
        expect(layoutEdit(property, 'initial', keyword, target, 390)).not.toBeNull()
      }
    }
  })

  test('no edit for an equal value, a value that is not a keyword of the property, or a different property', () => {
    expect(layoutEdit('flex-direction', 'row', 'row', target, 390)).toBeNull()
    expect(layoutEdit('flex-direction', 'row', 'center', target, 390)).toBeNull()
    expect(layoutEdit('flex-direction', 'row', 'red; color: red', target, 390)).toBeNull()
    expect(layoutEdit('display', 'block', 'flex', target, 390)).toBeNull()
  })
})

describe('orderEdit', () => {
  test('a move gives an order edit with the positions and the count', () => {
    expect(orderEdit(2, 1, 4, true, target, 1440, 'e1')).toEqual({
      id: 'e1',
      target,
      width: 1440,
      change: { kind: 'order', before: 2, after: 1, of: 4, previewed: true },
    })
    expect(orderEdit(0, 1, 2, false, target, 1440, 'e1')?.change).toEqual({
      kind: 'order',
      before: 0,
      after: 1,
      of: 2,
      previewed: false,
    })
  })

  test('a move before the first place or after the last place gives no edit', () => {
    expect(orderEdit(0, -1, 3, true, target, 390)).toBeNull()
    expect(orderEdit(2, 3, 3, true, target, 390)).toBeNull()
  })

  test('no edit for the same place or a position outside the count', () => {
    expect(orderEdit(1, 1, 3, true, target, 390)).toBeNull()
    expect(orderEdit(3, 2, 3, true, target, 390)).toBeNull()
    expect(orderEdit(1, 0, 1, true, target, 390)).toBeNull()
  })
})

describe('textEdit', () => {
  test('a new text gives a text edit', () => {
    expect(textEdit('Welcome', 'Hello', target, 1440, 'e1')).toEqual({
      id: 'e1',
      target,
      width: 1440,
      change: { kind: 'text', before: 'Welcome', after: 'Hello' },
    })
  })

  test('the text is trimmed at the ends', () => {
    expect(textEdit(' Welcome\n', '  Hello there \t', target, 390, 'e1')?.change).toEqual({
      kind: 'text',
      before: 'Welcome',
      after: 'Hello there',
    })
  })

  test('an equal text gives no edit, also after the trim', () => {
    expect(textEdit('Welcome', 'Welcome', target, 390)).toBeNull()
    expect(textEdit('Welcome', '  Welcome ', target, 390)).toBeNull()
  })

  test('an empty text gives no edit: a removal is a remove edit', () => {
    expect(textEdit('Welcome', '', target, 390)).toBeNull()
    expect(textEdit('Welcome', '   ', target, 390)).toBeNull()
  })
})

describe('removeEdit', () => {
  test('gives a remove edit of the target', () => {
    expect(removeEdit(target, 390, 'e1')).toEqual({ id: 'e1', target, width: 390, change: { kind: 'remove' } })
  })

  test('a new edit gets a new id', () => {
    expect(removeEdit(target, 390).id).not.toBe(removeEdit(target, 390).id)
  })
})

describe('commentText', () => {
  test('a normal text stays, trimmed at the ends; lines inside stay', () => {
    expect(commentText('Make this a table')).toBe('Make this a table')
    expect(commentText('  Make this a table\n\nwith three columns \n')).toBe('Make this a table\n\nwith three columns')
  })

  test('null for an empty text and for spaces only', () => {
    expect(commentText('')).toBeNull()
    expect(commentText('   \n\t ')).toBeNull()
  })

  test('the limit: the most characters stay, one more gives null', () => {
    expect(commentText('a'.repeat(commentLimit))).toBe('a'.repeat(commentLimit))
    expect(commentText(`  ${'a'.repeat(commentLimit)}  `)).toBe('a'.repeat(commentLimit))
    expect(commentText('a'.repeat(commentLimit + 1))).toBeNull()
  })
})

describe('commentEdit', () => {
  test('gives a comment on the target with the text', () => {
    expect(commentEdit(target, 1440, 'Make this a table', 'e1')).toEqual({
      id: 'e1',
      target,
      width: 1440,
      change: { kind: 'comment', text: 'Make this a table' },
    })
  })

  test('the target null gives a comment on the screen', () => {
    expect(commentEdit(null, 1440, 'Add a state for an empty list', 'e2')).toEqual({
      id: 'e2',
      target: null,
      width: 1440,
      change: { kind: 'comment', text: 'Add a state for an empty list' },
    })
  })

  test('a new comment gets a new id', () => {
    expect(commentEdit(target, 390, 'A').id).not.toBe(commentEdit(target, 390, 'A').id)
  })
})

describe('askLabel', () => {
  test('names the count, with the singular for one', () => {
    expect(askLabel(1)).toBe('Ask for 1 option')
    expect(askLabel(3)).toBe('Ask for 3 options')
    expect(askLabel(10)).toBe('Ask for 10 options')
  })
})

describe('optionsEdit', () => {
  test('gives a request for options of the target with the trimmed note', () => {
    expect(optionsEdit(target, 1440, 3, '  Fewer fields  ', 'e1')).toEqual({
      id: 'e1',
      target,
      width: 1440,
      change: { kind: 'options', count: 3, note: 'Fewer fields' },
    })
  })

  test('the target null gives a request for options of the screen; the note can be empty', () => {
    expect(optionsEdit(null, 390, optionCounts.min, '   ', 'e2')).toEqual({
      id: 'e2',
      target: null,
      width: 390,
      change: { kind: 'options', count: optionCounts.min, note: '' },
    })
  })

  test('null for a count outside the range or not whole', () => {
    expect(optionsEdit(target, 1440, optionCounts.min - 1, '')).toBeNull()
    expect(optionsEdit(target, 1440, optionCounts.max + 1, '')).toBeNull()
    expect(optionsEdit(target, 1440, 2.5, '')).toBeNull()
    expect(optionsEdit(target, 1440, Number.NaN, '')).toBeNull()
  })

  test('the note can have commentLimit characters after the trim, not more', () => {
    expect(optionsEdit(target, 1440, 3, ` ${'a'.repeat(commentLimit)} `)?.change).toEqual({
      kind: 'options',
      count: 3,
      note: 'a'.repeat(commentLimit),
    })
    expect(optionsEdit(target, 1440, 3, 'a'.repeat(commentLimit + 1))).toBeNull()
  })

  test('a new request gets a new id', () => {
    expect(optionsEdit(null, 390, 3, '')?.id).not.toBe(optionsEdit(null, 390, 3, '')?.id)
  })
})

describe('keepEdit', () => {
  test('a keep with the target null and the width of the base', () => {
    expect(keepEdit(1440, 'onboarding/welcome-option-2', 'k1')).toEqual({
      id: 'k1',
      target: null,
      width: 1440,
      change: { kind: 'keep', option: 'onboarding/welcome-option-2' },
    })
  })

  test('a new id for each edit', () => {
    expect(keepEdit(1440, 'a').id).not.toBe(keepEdit(1440, 'a').id)
  })
})

describe('textEditable', () => {
  test('true for one copy with one text node', () => {
    expect(textEditable(['Welcome'])).toBe(true)
  })

  test('true for copies that all have the same text', () => {
    expect(textEditable(['Open', 'Open', 'Open'])).toBe(true)
  })

  test('false for copies with different texts', () => {
    expect(textEditable(['Real components', 'Design tokens', 'Code first'])).toBe(false)
  })

  test('false for an element with no text node or more than one (null), and for no copies', () => {
    expect(textEditable([null])).toBe(false)
    expect(textEditable(['Open', null])).toBe(false)
    expect(textEditable([])).toBe(false)
  })
})

describe('movePlan', () => {
  const at = (line: number): Target => ({ ...target, line })
  const loc = (line: number) => `screens/onboarding/welcome.tsx:${line}:7`
  const siblings: Siblings = { position: 1, count: 3, container: 'flex', movable: true }
  const order = (id: string, line: number, after: number, extra: Partial<Item> = {}): Item => {
    const change: Change = { kind: 'order', before: 1, after, of: 3, previewed: true }
    return { edit: { id, target: at(line), width: 390, change }, ...extra }
  }
  // The places at the lines 12 to 14 are children of the parent.
  const inParent = (place: string) => [loc(12), loc(13), loc(14)].includes(place)
  const reply = { status: 'conflict' as const, text: 'The code changed' }

  test('null when the element cannot move', () => {
    expect(movePlan(loc(13), null, [], inParent)).toBeNull()
    expect(movePlan(loc(13), { ...siblings, movable: false }, [], inParent)).toBeNull()
  })

  test('the position in the code with no order edit; previewed in a flex or grid parent', () => {
    expect(movePlan(loc(13), siblings, [], inParent)).toEqual({ position: 1, count: 3, previewed: true, replaced: [] })
    expect(movePlan(loc(13), { ...siblings, container: null }, [], inParent)?.previewed).toBe(false)
  })

  test('the previewed position of the live order edit of the element', () => {
    expect(movePlan(loc(13), siblings, [order('e1', 13, 2)], inParent)?.position).toBe(2)
  })

  test('an own order edit with a reply or stale has no preview: the position in the code', () => {
    expect(movePlan(loc(13), siblings, [order('e1', 13, 2, { stale: true })], inParent)?.position).toBe(1)
    const replied = order('e1', 13, 2)
    replied.edit.reply = reply
    expect(movePlan(loc(13), siblings, [replied], inParent)?.position).toBe(1)
  })

  test('replaces the order edits of the siblings, also with a reply or stale, not of other parents', () => {
    const replied = order('e2', 14, 0)
    replied.edit.reply = reply
    const items = [order('e1', 12, 1), replied, order('e3', 14, 2, { stale: true }), order('e4', 30, 0), order('e5', 13, 0)]
    expect(movePlan(loc(13), siblings, items, inParent)?.replaced).toEqual(['e1', 'e2', 'e3'])
  })
})
