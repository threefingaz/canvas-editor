import type { Token } from '../../tokens/format.ts'
import { controlOf, rowAction, sidesAction, textEditable, zeroItem, type TokenPick } from './edit.ts'
import { sameState, type InspectorModel, type InspectorRow, type SectionTitle, type SidesKey } from './model.ts'

// The Design tab of more than one selected element: the rows that each of
// the elements has, thus a change of a row is a change of the same
// properties of each element.
//
// A row is shared when each model has it in the same section, with the same
// label, the same properties and the same token group. The sequence is that
// of the first model. A row whose values or states differ is `mixed`: it
// shows no value, and a pick of a token gives each element that token. The
// rows that are linked to one token are not mixed, also when the token has a
// different value in the frame of each (`sameRow`).

export type SharedRow = {
  // The row of the first element: the label, the properties and the tokens.
  row: InspectorRow
  // The row of each element, in the sequence of the models.
  rows: InspectorRow[]
  // True when the values or the states of the rows differ.
  mixed: boolean
}

export type SharedSection = { title: SectionTitle; rows: SharedRow[] }

// The text in the place of the value of a mixed row.
export const mixedLabel = 'Mixed'

function rowKey(row: InspectorRow): string {
  return `${row.label}|${row.properties.join(',')}|${row.group ?? ''}`
}

// The same value with the same state (`sameState`): the rows show the same
// text. Two rows that are linked to the same token are the same also with
// different values: a token with `media` values has a different value in a
// frame of a different width (the same button in a desktop and a mobile
// frame), and the row shows the token.
export function sameRow(a: InspectorRow, b: InspectorRow): boolean {
  if (!sameState(a.state, b.state)) return false
  return a.value === b.value || (a.state?.state === 'linked' && b.state?.state === 'linked')
}

// The sections of the rows that all models share; a section with no shared
// row is left out. No model gives no section.
export function sharedSections(models: readonly InspectorModel[]): SharedSection[] {
  const [first, ...others] = models
  if (first === undefined) return []
  const sections: SharedSection[] = []
  for (const section of first.sections) {
    const maps = others.map((model) => {
      const rows = model.sections.find((entry) => entry.title === section.title)?.rows ?? []
      return new Map(rows.map((row) => [rowKey(row), row]))
    })
    const rows: SharedRow[] = []
    for (const row of section.rows) {
      const key = rowKey(row)
      const rest = maps.map((map) => map.get(key))
      if (rest.some((entry) => entry === undefined)) continue
      const all = [row, ...(rest as InspectorRow[])]
      rows.push({ row, rows: all, mixed: all.some((entry) => !sameRow(entry, row)) })
    }
    if (rows.length > 0) sections.push({ title: section.title, rows })
  }
  return sections
}

const sidesKeys: readonly SidesKey[] = ['Padding', 'Margin', 'Width', 'Radius']

// The rows of four sides that the models show in two forms: one row for all
// sides in a model whose four values are equal, and one row for each side in
// a model whose values differ. Such rows share no label, thus the caller
// splits these keys in each model (`split` of `inspectorModel`), and the
// elements then share the row of each side. A model with no row of a key (a
// border of no width) does not count.
export function unevenSides(models: readonly InspectorModel[]): SidesKey[] {
  const rows = (model: InspectorModel) => model.sections.flatMap((section) => section.rows)
  return sidesKeys.filter((key) => {
    const forms = models.flatMap((model) => {
      const all = rows(model)
      if (all.some((row) => row.label === key)) return ['one']
      return all.some((row) => row.label.startsWith(`${key} `)) ? ['each'] : []
    })
    return forms.includes('one') && forms.includes('each')
  })
}

// True when the shared row has the select of the tokens: each row has it
// (`controlOf`).
export function sharedControl(shared: SharedRow): boolean {
  return shared.rows.every((row) => controlOf(row) !== null)
}

// The button of a shared row of four sides (`sidesAction`): `join` when the
// row of each element is a split row, and `split` only when the shared row
// has the select (`sharedControl`): when the row of one element is
// read-only, the shared row is, and four read-only rows change nothing. A
// row of a side whose four values differ in one element is no split row (the
// user split the row, and then gave one side of one element a different
// value): the elements now differ in their form (`unevenSides`), thus the
// row cannot be joined, and has no button. Null for a row with no sides.
export function sharedSides(shared: SharedRow): 'split' | 'join' | null {
  const kind = sidesAction(shared.row)
  if (kind === 'join') return shared.rows.every((row) => sidesAction(row) === 'join') ? kind : null
  return kind === 'split' && !sharedControl(shared) ? null : kind
}

// The pick of the select of a shared row for one of its rows: the token of
// that row with the id of the picked token (the same token of the token
// file; an element of a different frame width has it with its own value), or
// `none`. Null when the row has no such token. The select of a row whose
// group has a token of the value zero has that token in the place of "None"
// (`zeroItem`), and a token with `media` values can be zero only at the
// width of one frame: for such a row the pick `none` is its zero token, thus
// "None" of a group of two frame widths takes each element to zero.
export function pickFor(row: InspectorRow, pick: TokenPick): TokenPick | null {
  if (pick === 'none') return zeroItem(row) ?? pick
  return row.tokens.find((token) => token.id === pick.id) ?? null
}

// The action of a shared row that is not mixed ("Link", "Use nearest",
// `rowAction`), when each row has the same one; null for a mixed row.
export function sharedAction(shared: SharedRow): 'link' | 'nearest' | null {
  if (shared.mixed) return null
  const action = rowAction(shared.row)
  return shared.rows.every((row) => rowAction(row) === action) ? action : null
}

// The token of the action of a row (`rowAction`): the token that the value is
// equal to, or the nearest one. Null for a row with no action.
export function actionToken(row: InspectorRow): Token | null {
  const state = row.state
  if (state?.state === 'equal') return state.token
  if (state?.state === 'none') return state.nearest
  return null
}

// The text of the Content section of more than one element: `text` is the
// one text that each element has, and null when the texts differ ("Mixed":
// the field is empty, and a commit gives each element the text).
export type SharedText = { text: string | null }

// The text of the elements, from the texts of the copies of each element (as
// `textEditable` reads them: one entry for each copy of its place, null for a
// copy with no text node of its own or with more than one). Null when one
// element has no editable text: the section then has no field. No element
// gives null.
export function sharedText(texts: readonly (readonly (string | null)[])[]): SharedText | null {
  if (texts.length === 0 || !texts.every((copies) => textEditable(copies))) return null
  const first = texts[0][0]
  return { text: texts.every((copies) => copies[0] === first) ? first : null }
}
