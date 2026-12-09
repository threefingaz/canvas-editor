import { commentLimit, labelOf, optionCounts, tokenRef, type Edit, type EditValue, type Target } from '../../requests/format.ts'
import type { TextStyle, Token, TokenGroup } from '../../tokens/format.ts'
import { isPlaced, liveItems, locOf, type Item, type PlacedItem } from '../edits/model.ts'
import type { Site } from '../locate/fiber.ts'
import type { Siblings } from '../selection/pick.ts'
import { colorText, textStyleText, zeroLength, zeroToken, type InspectorRow } from './model.ts'

// From a change of a control in the inspector to an edit for the edits store,
// and the pure display rules of a row (which control it has, what its value
// line says). The functions are pure: the inspector reads the selection, the
// frame and the row, and gives the values here.

// A new edit id: 12 hex characters. The id names the edit in the request file
// and in the preview rules. `getRandomValues` works in each page; the UUID of
// `crypto` only in a secure context (not at a network address of the dev
// server over http).
export function newEditId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// The target of an edit: the place in the code and the tag name from the
// site, the tag of the first DOM node (`element`), the count of copies that
// the place draws, and the text of the element.
export function targetOf(site: Site, element: string, copies: number, label: string): Target {
  return {
    file: site.file,
    line: site.line,
    column: site.column,
    tag: site.tag,
    origin: site.origin,
    element,
    copies,
    label: labelOf(label),
  }
}

// The control of a row: a select of the tokens of its group, with a list of
// its own for each kind (a color with a swatch, a text style with its size, a
// length with its value, a shadow with its name). One rule for each section:
// a row with a state and one token or more of its group has the select. Null
// for a row that stays read-only: no tokens of its group, no state, a negative
// value (a token gives a positive value), or a layout value. The select stands
// in the place of the value line of its row (the `value` slot of `ValueRow`).
export function controlOf(row: InspectorRow): TokenGroup | null {
  if (row.group === null || row.tokens.length === 0 || row.state === null || row.state.negative) return null
  return row.group
}

// The button of a row of four sides (padding, margin, the width of a border,
// the corners): `split` gives one row for each side, `join` one row for all.
// A row with no control has no split, because four read-only rows change
// nothing; a split row can always be joined. Null for a row with no sides.
export function sidesAction(row: InspectorRow): 'split' | 'join' | null {
  if (!row.sides) return null
  if (row.sides.split) return 'join'
  return controlOf(row) === null ? null : 'split'
}

// The value of the item "None" in the select of a row: no spacing, no radius,
// no shadow. A token id is never empty (`parseTokens`), thus no token has this
// value.
export const noneItem = ''

// The text of the item "None", in the list and in the value of a zero row.
export const noneLabel = 'None'

// The groups whose select has the item "None" (`noneEdit`).
const noneGroups: ReadonlySet<TokenGroup> = new Set(['spacing', 'radius', 'shadow'])

function isNoneGroup(group: TokenGroup | null): group is 'spacing' | 'radius' | 'shadow' {
  return group !== null && noneGroups.has(group)
}

// True when the select of a row has the item "None": a spacing, a radius or a
// shadow whose group has no token with the value zero (`zeroToken`). A group
// with such a token has that token in the place of "None", thus the agent
// writes a token.
export function hasNone(row: InspectorRow): boolean {
  return isNoneGroup(row.group) && zeroToken(row.group, row.tokens) === null
}

// The token in the place of "None" in the select of a row: the token of the
// value zero of a spacing, a radius or a shadow (`zeroToken`). Null for a row
// with the item "None" (`hasNone`), and for a row of a different group.
export function zeroItem(row: InspectorRow): Token | null {
  return isNoneGroup(row.group) ? zeroToken(row.group, row.tokens) : null
}

// The items of the select of a row, in their sequence: "None" first (`hasNone`,
// `token: null`), then the tokens of the row.
export function selectItems(row: InspectorRow): { value: string; token: Token | null }[] {
  const tokens = row.tokens.map((token) => ({ value: token.id, token }))
  return hasNone(row) ? [{ value: noneItem, token: null }, ...tokens] : tokens
}

// The value of the item of the select of a row that shows as the current one:
// the token of a linked value, and for a zero value (`empty`) its zero token
// or "None". A value that is equal to a token, or near one, has no current
// item, thus a pick of that token is a change: it links the value, as "Link"
// and "Use nearest" do.
export function currentItem(row: InspectorRow): string | null {
  const state = row.state
  if (state?.state === 'linked') return state.token.id
  if (state?.state === 'empty') return state.token?.id ?? noneItem
  return null
}

// What a pick in the select of a row gives: a token, or `none`, the pick of
// the item "None" (the item with the value `noneItem`; `pickedToken`).
export type TokenPick = Token | 'none'

// What a pick of the item `value` in the select of a row gives: each item of
// the row but the current one (`currentItem`). Null for the current item and
// for a value that is not an item of the row. `mixed`: the row stands for
// more than one element with different values (`sharedSections`), thus it
// has no current item and each item is a change.
export function pickedToken(row: InspectorRow, value: string | null, mixed = false): TokenPick | null {
  if (value === null || (!mixed && value === currentItem(row))) return null
  if (value === noneItem) return hasNone(row) ? 'none' : null
  return row.tokens.find((token) => token.id === value) ?? null
}

// The label of the select of a row: the name of the row and the full text of
// its value, thus a screen reader hears what the closed select shows.
export function selectLabel(row: InspectorRow): string {
  return `${row.label}: ${valueSummary(row).title}`
}

// What the value of a row says (`valueSummary`): `main` is the main text,
// `hint` the mark at the end with its text and tone, `linked` whether the
// value is linked to a token, `empty` whether it is a zero value (the view
// shows its main text in the muted tone: it is no value), and `title` the full
// text, for the title and the label of the row.
export type ValueSummary = {
  main: string
  hint: { mark: 'equal' | 'none'; text: string; tone: 'attention' | 'muted' } | null
  linked: boolean
  empty: boolean
  title: string
}

// What the value of a row says, for the value line and for the closed select
// of the row, thus the two say the same:
// - linked: the token name;
// - equal: the raw value, the mark `equal` and the token with that value;
// - none: the raw value, the mark `none` and the nearest token, or "no token";
// - empty (a zero spacing or radius): "None", or the token with the value
//   zero, with `empty`;
// - a layout value (no state): the raw value.
// A negative value names its token with a minus sign, and the title of a
// negative value with a mark says why it has no control (`controlOf`). The
// mark has the attention tone when the token file has tokens of the kind
// (`missing`), else a muted tone; the title of a group with no tokens says
// so. The view shows the main text in mono when it is the raw value (not
// `linked`, not `empty`).
export function valueSummary(row: InspectorRow): ValueSummary {
  const state = row.state
  const name = (token: Token) => (state?.negative ? `−${token.name}` : token.name)
  const tone = row.missing ? 'attention' : 'muted'
  if (state === null) return { main: row.value, hint: null, linked: false, empty: false, title: row.value }
  if (state.state === 'empty') {
    const text = state.token?.name ?? noneLabel
    return { main: text, hint: null, linked: false, empty: true, title: `${text}: ${row.value}` }
  }
  if (state.state === 'linked') {
    const text = name(state.token)
    return { main: text, hint: null, linked: true, empty: false, title: `${text}: ${row.value}` }
  }
  // Why a negative value with a mark has no select and no row action.
  const why = state.negative ? '. A negative value has no token control: a token gives a positive value' : ''
  if (state.state === 'equal') {
    const text = name(state.token)
    return {
      main: row.value,
      hint: { mark: 'equal', text, tone },
      linked: false,
      empty: false,
      title: `${row.value}. Equal to ${text}, but not linked to it${why}`,
    }
  }
  const nearest = state.nearest
  const reason = nearest
    ? `No token has this value. The nearest is ${name(nearest)}`
    : row.missing
      ? 'No token is near this value'
      : 'The token file has no tokens of this kind'
  return {
    main: row.value,
    hint: { mark: 'none', text: nearest ? `≈ ${name(nearest)}` : 'no token', tone },
    linked: false,
    empty: false,
    title: `${row.value}. ${reason}${why}`,
  }
}

// The value of the row as the page shows it. A color with an opacity shows as
// `#000000 60%`, which is not CSS: it gives its computed value.
function observedValue(row: InspectorRow): string {
  return row.swatch !== undefined && row.value.includes(' ') ? row.swatch : row.value
}

// `after` of a style edit: the value of the token, and for an opaque color the
// hex text that the row shows (`#6941C6`), thus `before` and `after` have one
// form. A color with an opacity keeps the text of the token.
function tokenValue(row: InspectorRow, value: string): string {
  if (row.group !== 'color') return value
  const text = colorText(value)
  return text.includes(' ') ? value : text
}

// `before` of an edit: the value of the row, with its token when it is
// linked, else `observed`.
function beforeOf(row: InspectorRow, value: string): EditValue {
  const state = row.state
  return state?.state === 'linked' ? { value, token: tokenRef(state.token) } : { value, observed: true }
}

// `before` of a style edit of a row: the value of its token when it is
// linked, else the value of the page, `observed` (`0px` for a zero row).
// A zero row of a group with a zero token has that token, as a linked row:
// the row and the select show it as the current item (`currentItem`), thus a
// pick of a different token and then of the zero token again gives the same
// value and no edit, also when the code declares the variable of the zero
// token (`matchValue` gives no state for a zero).
function styleBefore(row: InspectorRow): EditValue {
  const state = row.state
  if (state?.state === 'empty' && state.token && typeof state.token.value === 'string') {
    return { value: tokenValue(row, state.token.value), token: tokenRef(state.token) }
  }
  // A linked value is the value of its token, in the form of `after`, thus a
  // change back to the token of `before` gives the same value and no edit
  // (the row shows a color with an opacity as `#000000 60%`, and a shadow as
  // the page computes it).
  if (state?.state === 'linked' && typeof state.token.value === 'string') return beforeOf(row, tokenValue(row, state.token.value))
  return beforeOf(row, state?.state === 'linked' ? row.value : observedValue(row))
}

function styleChange(row: InspectorRow, after: EditValue, target: Target, width: number, id: string): Edit {
  return {
    id,
    target,
    width,
    change: {
      kind: 'style',
      properties: [...row.properties],
      before: styleBefore(row),
      after,
      ...(row.media !== undefined ? { media: row.media } : {}),
    },
  }
}

// A style edit that sets the properties of the row to `token`. `before` is the
// value of the row (`styleBefore`). Null when no edit is possible: a row with
// no state or no token group, a token of a different group, a text style (it
// has its own edit), or a negative value (a negative margin: a token gives a
// positive value).
export function styleEdit(
  row: InspectorRow,
  token: Token,
  target: Target,
  width: number,
  id: string = newEditId(),
): Edit | null {
  const state = row.state
  if (state === null || row.group === null || row.group === 'textStyle') return null
  if (token.group !== row.group || typeof token.value !== 'string' || state.negative) return null
  return styleChange(row, { value: tokenValue(row, token.value), token: tokenRef(token) }, target, width, id)
}

// The style edit of the item "None": the properties of the row go to zero,
// `zeroLength` for a length and `none` for a shadow, with no token. `before` is as
// in `styleEdit`. Null for a row whose select has no "None" (`hasNone`) or
// that has no select (`controlOf`). Whether the pick is a change is for
// `pickedToken`: "None" is the current item of a zero row (`currentItem`).
export function noneEdit(row: InspectorRow, target: Target, width: number, id: string = newEditId()): Edit | null {
  if (!hasNone(row) || controlOf(row) === null) return null
  return styleChange(row, { value: row.group === 'shadow' ? 'none' : zeroLength }, target, width, id)
}

function isTextStyle(token: Token): token is Token & { value: TextStyle } {
  return token.group === 'textStyle' && typeof token.value === 'object'
}

// A text style edit that gives the element the style `token`. The values are
// texts of the form of the row (`16px / 24px · 400`). Null for a row that is
// not the text style, a row with no state, or a token that is not a text
// style.
export function textStyleEdit(
  row: InspectorRow,
  token: Token,
  target: Target,
  width: number,
  id: string = newEditId(),
): Edit | null {
  if (row.group !== 'textStyle' || row.state === null || !isTextStyle(token)) return null
  // A linked value is the text of its token, in the form of `after`, as in
  // `styleEdit`: the page can round a length (`26.099999px`), and a pick of
  // the same token then gives no edit.
  const state = row.state
  const value = state.state === 'linked' && isTextStyle(state.token) ? textStyleText(state.token.value) : row.value
  return {
    id,
    target,
    width,
    change: {
      kind: 'textStyle',
      before: beforeOf(row, value),
      after: { value: textStyleText(token.value), token: tokenRef(token) },
    },
  }
}

// The edit that gives `token` to a row: a text style edit for the text style,
// else a style edit.
export function rowEdit(
  row: InspectorRow,
  token: Token,
  target: Target,
  width: number,
  id: string = newEditId(),
): Edit | null {
  return row.group === 'textStyle'
    ? textStyleEdit(row, token, target, width, id)
    : styleEdit(row, token, target, width, id)
}

// The edit of a pick in the select of a row (`pickedToken`): "None" gives
// `noneEdit`, a token `rowEdit`.
export function pickEdit(row: InspectorRow, pick: TokenPick, target: Target, width: number, id: string = newEditId()): Edit | null {
  return pick === 'none' ? noneEdit(row, target, width, id) : rowEdit(row, pick, target, width, id)
}

// The action of a row with no token link: "Link" for a value that is equal to
// a token, "Use nearest" for a value with a nearest token. Null for a linked
// value, a value with no nearest token, a zero value (`empty`: it needs no
// token), a negative value, and a layout value.
export function rowAction(row: InspectorRow): 'link' | 'nearest' | null {
  const state = row.state
  if (state === null || row.group === null || state.state === 'empty' || state.negative) return null
  if (state.state === 'equal') return 'link'
  if (state.state === 'none' && state.nearest !== null) return 'nearest'
  return null
}

// The keyword values that a layout property accepts in the inspector. A
// layout edit takes no free value.
export const layoutKeywords = {
  'flex-direction': ['row', 'column', 'row-reverse', 'column-reverse'],
  'flex-wrap': ['nowrap', 'wrap', 'wrap-reverse'],
  'align-items': ['flex-start', 'center', 'flex-end', 'stretch', 'baseline'],
  'justify-content': ['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'],
} as const satisfies Record<string, readonly string[]>

export type LayoutProperty = keyof typeof layoutKeywords

export function isLayoutProperty(property: string): property is LayoutProperty {
  return Object.hasOwn(layoutKeywords, property)
}

// A style edit that sets a layout property to a keyword. `before` is the
// value of the page (a layout value has no token); `media` is the condition of
// the media rule of the value, when it has one. Null for a property that is
// not in `layoutKeywords`, a value that is not one of its keywords, or an
// equal value.
export function layoutEdit(
  property: string,
  before: string,
  after: string,
  target: Target,
  width: number,
  media?: string,
  id: string = newEditId(),
): Edit | null {
  if (!isLayoutProperty(property) || before === after) return null
  if (!(layoutKeywords[property] as readonly string[]).includes(after)) return null
  return {
    id,
    target,
    width,
    change: {
      kind: 'style',
      properties: [property],
      before: { value: before, observed: true },
      after: { value: after },
      ...(media !== undefined ? { media } : {}),
    },
  }
}

// An order edit that moves the element from `position` to `next` among the
// `count` sibling elements of its parent. `previewed` is false when the parent
// is not a flex or grid container: the edit is saved with no preview. Null
// for a move before the first place or after the last place, a position
// outside the count, or the same place.
//
// The edits store keeps the `before` of an earlier order edit on the same
// target, thus `position` can be the previewed position.
export function orderEdit(
  position: number,
  next: number,
  count: number,
  previewed: boolean,
  target: Target,
  width: number,
  id: string = newEditId(),
): Edit | null {
  const inside = (value: number) => Number.isInteger(value) && value >= 0 && value < count
  if (!inside(position) || !inside(next) || position === next) return null
  return { id, target, width, change: { kind: 'order', before: position, after: next, of: count, previewed } }
}

// The move of an element among the sibling elements of its parent, for the
// Layout section: the position that the frame shows, the count of siblings,
// whether the parent shows a preview, and the ids of the order edits that a
// new move replaces.
export type MovePlan = { position: number; count: number; previewed: boolean; replaced: string[] }

// The move of the element at `loc`; null when a sequence edit is not possible.
// `inParent` tells whether the first node of a place is a child of the same
// parent node.
//
// - The position is the `after` of the live order edit of the element (the
//   previewed position), else its position in the code. An order edit with a
//   reply or `stale` has no preview: the frame shows the code.
// - A new move replaces the order edit of each sibling, also one with a reply
//   or `stale`: the parent has one order edit, thus its positions are always
//   positions in the code.
export function movePlan(
  loc: string,
  siblings: Siblings | null,
  items: readonly Item[],
  inParent: (loc: string) => boolean,
): MovePlan | null {
  if (!siblings?.movable) return null
  // An order edit always has a target (`parseRequest` refuses the target null
  // for each kind but a comment).
  const orders = items.filter(
    (item): item is PlacedItem => item.edit.change.kind === 'order' && isPlaced(item.edit),
  )
  const own = liveItems(orders).find((item) => locOf(item.edit.target) === loc)?.edit.change
  const replaced = orders
    .filter((item) => {
      const place = locOf(item.edit.target)
      return place !== loc && inParent(place)
    })
    .map((item) => item.edit.id)
  return {
    position: own?.kind === 'order' ? own.after : siblings.position,
    count: siblings.count,
    previewed: siblings.container !== null,
    replaced,
  }
}

// A text edit that gives the element a new text. Both texts are trimmed at
// the ends. Null for an equal text and for an empty text: an element with no
// text is a remove edit.
export function textEdit(
  before: string,
  after: string,
  target: Target,
  width: number,
  id: string = newEditId(),
): Edit | null {
  const from = before.trim()
  const to = after.trim()
  if (to === '' || to === from) return null
  return { id, target, width, change: { kind: 'text', before: from, after: to } }
}

// An edit that removes the element.
export function removeEdit(target: Target, width: number, id: string = newEditId()): Edit {
  return { id, target, width, change: { kind: 'remove' } }
}

// The text of a new comment, or of a comment that changes: the input trimmed
// at the ends. Null for an empty text (spaces only count as empty) and for a
// text of more than `commentLimit` characters after the trim.
export function commentText(input: string): string | null {
  const text = input.trim()
  return text === '' || text.length > commentLimit ? null : text
}

// A comment for the agent: on the element of the target, or with the target
// null on the whole screen (`width` is then the width of the frame of the
// screen). `text` is a text that `commentText` gave: the comment box checks
// the input before it sends it.
export function commentEdit(target: Target | null, width: number, text: string, id: string = newEditId()): Edit {
  return { id, target, width, change: { kind: 'comment', text } }
}

// The text of a button of the options box that asks for `count` options.
export function askLabel(count: number): string {
  return `Ask for ${count} ${count === 1 ? 'option' : 'options'}`
}

// A request for `count` options for the agent: of the element of the target,
// or with the target null of the whole screen. `note` is what the user wants
// from the options, trimmed at the ends; it can be empty. Null for a count
// that is not a whole number in the range of `optionCounts`, and for a note of
// more than `commentLimit` characters after the trim.
export function optionsEdit(
  target: Target | null,
  width: number,
  count: number,
  note: string,
  id: string = newEditId(),
): Edit | null {
  const text = note.trim()
  if (!Number.isInteger(count) || count < optionCounts.min || count > optionCounts.max) return null
  if (text.length > commentLimit) return null
  return { id, target, width, change: { kind: 'options', count, note: text } }
}

// A request to write the option with the id into its base. The item goes into
// the edits of the base, with the target null; `width` is the width of the
// frame of the base.
export function keepEdit(width: number, option: string, id: string = newEditId()): Edit {
  return { id, target: null, width, change: { kind: 'keep', option } }
}

// True when the text of a place can change: each copy has exactly one text
// node of its own (null for a copy with none or more than one), and all copies
// have the same text. One place in the code then gives one text.
export function textEditable(texts: readonly (string | null)[]): boolean {
  const first = texts[0]
  return first !== undefined && first !== null && texts.every((text) => text === first)
}
