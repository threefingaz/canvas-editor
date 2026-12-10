// The index of the style rules of a stylesheet: each rule in a flat list with
// the chain of its group rules, and each part of its selector in a bucket by
// the last compound of the part (its id, a class, its tag, or "any"). For an
// element, only the rules of the buckets of its id, its classes, its tag and
// "any" can match it; `matches` still decides.
//
// A part in a wrong bucket is a rule that is lost for an element, thus the key
// has one strict rule: only a simple selector at the top level of the last
// compound gives a key. Each other part goes to "any".
//
// The rules are those of a frame document: this module reads plain objects
// (`RuleLike`) and uses no class of a window.

import { chainedRules, ruleKind, selectorParts, type ChainedRule, type RuleLike } from './declarations.ts'
import { closeAt, cssSpace, nameEnd, quoteEnd, trimSpace } from './selector-text.ts'

// The bucket of a selector part. The name is in lowercase: a tag is compared
// so, and a class or an id in lowercase gives a bucket that also holds the
// rules that match with no regard to the case (a document in quirks mode).
export type SelectorKey = { kind: 'id' | 'class' | 'tag'; name: string } | { kind: 'any' }

const any: SelectorKey = { kind: 'any' }

// The text of a name with its escapes read (`md\:p-4` is `md:p-4`, `\31 0` is
// `10`).
const nameEscape = new RegExp(`\\\\(?:([0-9a-fA-F]{1,6})${cssSpace}?|([\\s\\S]))`, 'g')

function unescapeName(text: string): string {
  return text.replace(nameEscape, (_, hex: string | undefined, char: string | undefined) => {
    if (hex === undefined) return char ?? ''
    const code = Number.parseInt(hex, 16)
    return code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? '\ufffd' : String.fromCodePoint(code)
  })
}

// A combinator, or the ASCII white space of a descendant combinator
// (`cssSpace`).
const combinator = new RegExp(`${cssSpace}|[>+~]`)

// The index where the last compound of a selector part starts, or -1 when
// the part cannot be read (a quote or a bracket that is not closed).
function lastCompoundStart(part: string): number {
  let start = 0
  let afterCombinator = false
  let index = 0
  while (index < part.length) {
    const char = part[index]
    const column = char === '|' && part[index + 1] === '|'
    if (combinator.test(char) || column) {
      afterCombinator = true
      index += column ? 2 : 1
      continue
    }
    if (afterCombinator) {
      start = index
      afterCombinator = false
    }
    if (char === '\\') {
      index = Math.max(nameEnd(part, index), index + 1)
    } else if (char === '"' || char === "'") {
      const end = quoteEnd(part, index)
      if (end < 0) return -1
      index = end + 1
    } else if (char === '(' || char === '[') {
      const end = closeAt(part, index)
      if (end < 0) return -1
      index = end
    } else {
      index += 1
    }
  }
  // A part that ends with a combinator is not a selector (the part has no
  // white space at its end).
  return afterCombinator ? -1 : start
}

// The bucket of one part of a selector list (a complex selector with no comma
// at its top level): the id of its last compound, else its first class, else
// its tag. A part goes to "any" when the key is not certain: a compound of
// only `*`, attributes or pseudo-classes (`:is(.a)`, `:where()`), a nesting
// selector (`&`), a namespace (`svg|rect`), or a text that cannot be read.
export function selectorKey(part: string): SelectorKey {
  const text = trimSpace(part)
  const start = lastCompoundStart(text)
  if (start < 0) return any
  const compound = trimSpace(text.slice(start))
  let id: string | null = null
  let firstClass: string | null = null
  let tag: string | null = null
  let index = 0
  while (index < compound.length) {
    const char = compound[index]
    if (char === '*') {
      index += 1
    } else if (char === '#' || char === '.') {
      const end = nameEnd(compound, index + 1)
      if (end === index + 1) return any
      const name = unescapeName(compound.slice(index + 1, end)).toLowerCase()
      if (char === '#') id ??= name
      else firstClass ??= name
      index = end
    } else if (char === '[') {
      const end = closeAt(compound, index)
      if (end < 0) return any
      index = end
    } else if (char === ':') {
      const nameStart = index + (compound[index + 1] === ':' ? 2 : 1)
      const end = nameEnd(compound, nameStart)
      if (end === nameStart) return any
      if (compound[end] === '(') {
        const close = closeAt(compound, end)
        if (close < 0) return any
        index = close
      } else {
        index = end
      }
    } else {
      // A tag, or a part that this reader does not know (`&`, `|`).
      const end = index === 0 ? nameEnd(compound, index) : index
      if (end === index || compound[end] === '|') return any
      tag = unescapeName(compound.slice(index, end)).toLowerCase()
      index = end
    }
  }
  if (id !== null) return { kind: 'id', name: id }
  if (firstClass !== null) return { kind: 'class', name: firstClass }
  if (tag !== null) return { kind: 'tag', name: tag }
  return any
}

// A style rule of the index with its place in the flat list.
export type IndexedRule = ChainedRule & { position: number }

// The flat list of the style rules and, for each bucket, the positions of the
// rules that have a part in it, in ascending order.
export type RuleIndex = {
  rules: IndexedRule[]
  ids: Map<string, number[]>
  classes: Map<string, number[]>
  tags: Map<string, number[]>
  any: number[]
}

function addTo(map: Map<string, number[]>, name: string, position: number) {
  const list = map.get(name)
  if (!list) map.set(name, [position])
  // Two parts of one rule in one bucket give the rule one time.
  else if (list[list.length - 1] !== position) list.push(position)
}

// The index of a list of rules (see `chainedRules`): one entry for each part
// of the selector of each style rule, in the bucket of its key.
export function indexRules(rules: ArrayLike<RuleLike>, outer: readonly string[] = []): RuleIndex {
  const index: RuleIndex = { rules: [], ids: new Map(), classes: new Map(), tags: new Map(), any: [] }
  for (const entry of chainedRules(rules, outer)) {
    const position = index.rules.length
    index.rules.push({ ...entry, position })
    const parts = selectorParts(entry.rule.selectorText)
    for (const part of parts.length > 0 ? parts : ['']) {
      const key = selectorKey(part)
      if (key.kind === 'id') addTo(index.ids, key.name, position)
      else if (key.kind === 'class') addTo(index.classes, key.name, position)
      else if (key.kind === 'tag') addTo(index.tags, key.name, position)
      else if (index.any[index.any.length - 1] !== position) index.any.push(position)
    }
  }
  return index
}

// What an element gives the lookup: its id, its classes (from its attribute
// `class`) and its tag (`localName`).
export type ElementKeys = { id?: string | null; classes?: readonly string[]; tag?: string | null }

// The rules of the index that can match an element: the rules of the buckets
// of its id, its classes, its tag and "any", each rule one time, in the
// sequence of their position.
export function candidatesOf(index: RuleIndex, element: ElementKeys): IndexedRule[] {
  const lists: number[][] = []
  if (index.any.length > 0) lists.push(index.any)
  const add = (map: Map<string, number[]>, name: string | null | undefined) => {
    if (!name) return
    const list = map.get(name.toLowerCase())
    if (list) lists.push(list)
  }
  add(index.ids, element.id)
  for (const name of element.classes ?? []) add(index.classes, name)
  add(index.tags, element.tag)
  if (lists.length === 0) return []
  if (lists.length === 1) return lists[0].map((position) => index.rules[position])
  const positions = [...new Set(lists.flat())].sort((a, b) => a - b)
  return positions.map((position) => index.rules[position])
}

// What a stylesheet of a frame document gives the index. A read of
// `cssRules` of a sheet from a different origin throws.
export type SheetLike = { readonly cssRules: ArrayLike<RuleLike>; readonly media?: { mediaText: string } | null }

// The conditions around the rules of a sheet: its own media
// (`<link media="…">`, `<style media="…">`), as a media rule around them;
// `all` holds everywhere, as no condition.
function sheetConditions(mediaText: string | undefined): string[] {
  const media = mediaText?.trim() ?? ''
  return media === '' || media.toLowerCase() === 'all' ? [] : [media]
}

function readRules(read: () => ArrayLike<RuleLike> | null | undefined): ArrayLike<RuleLike> | null {
  try {
    return read() ?? null
  } catch {
    return null
  }
}

// The parts of a list of rules that change when a rule is added or removed:
// the count of its rules, the first and the last rule; the same for each
// group rule of the list (a `@media`, `@supports` or `@layer` rule that a
// library writes into with `insertRule`); and the same, with the import rule,
// for the sheet of each `@import` rule (a sheet that loads later has no rules
// at first). Not seen: a rule that replaces a rule in the middle of a list at
// the same count (also a group rule that replaces a style rule), and a change
// in a group rule inside a group rule; the index then stays old until the
// sheet object changes (an open issue in `docs/canvas-tool-plan.md`).
//
// The shape keeps the place of each group rule and import rule, thus a check
// of a kept index reads those rules only, not each rule of the sheet: a
// library sheet can have thousands of rules, and each slice of a reading
// checks its sheets (`passHolds`).
type Ends = { count: number; first: RuleLike | null; last: RuleLike | null }

type GroupShape =
  | { index: number; rule: RuleLike; kind: 'import'; inner: ListShape | null }
  | { index: number; rule: RuleLike; kind: 'group'; inner: Ends }

type ListShape = Ends & { groups: GroupShape[] }

function endsOf(rules: ArrayLike<RuleLike>): Ends {
  const count = rules.length
  return { count, first: count > 0 ? rules[0] : null, last: count > 0 ? rules[count - 1] : null }
}

function sameEnds(ends: Ends, rules: ArrayLike<RuleLike>): boolean {
  const count = rules.length
  return (
    ends.count === count &&
    ends.first === (count > 0 ? rules[0] : null) &&
    ends.last === (count > 0 ? rules[count - 1] : null)
  )
}

function importedRules(rule: RuleLike): ArrayLike<RuleLike> | null {
  return readRules(() => rule.styleSheet?.cssRules)
}

// The shape of a list of rules, in one walk of the list (and of each import
// sheet); null for a list that cannot be read.
function shapeOf(rules: ArrayLike<RuleLike> | null): ListShape | null {
  if (!rules) return null
  const groups: GroupShape[] = []
  for (let index = 0; index < rules.length; index += 1) {
    const rule = rules[index]
    const kind = ruleKind(rule)
    if (kind === 'import') {
      groups.push({ index, rule, kind: 'import', inner: shapeOf(importedRules(rule)) })
    } else if ((kind === 'media' || kind === 'supports' || kind === 'group') && rule.cssRules) {
      groups.push({ index, rule, kind: 'group', inner: endsOf(rule.cssRules) })
    }
  }
  return { ...endsOf(rules), groups }
}

// The list has the kept shape: the same ends, the same rule at the place of
// each kept group rule and import rule, and the same ends of its rules.
function sameShape(shape: ListShape | null, rules: ArrayLike<RuleLike> | null): boolean {
  if (!shape || !rules) return shape === rules
  if (!sameEnds(shape, rules)) return false
  return shape.groups.every((group) => {
    if (rules[group.index] !== group.rule) return false
    if (group.kind === 'import') return sameShape(group.inner, importedRules(group.rule))
    return group.rule.cssRules !== undefined && sameEnds(group.inner, group.rule.cssRules)
  })
}

const keptIndexes = new WeakMap<object, { mediaText: string; shape: ListShape; index: RuleIndex }>()

// The index of one stylesheet, kept for the stylesheet object and made again
// when its media or its shape changed; null for a sheet whose rules cannot be
// read. An index that a reading took is still the index of its sheet while
// `sheetIndex` gives the same object.
export function sheetIndex(sheet: SheetLike): RuleIndex | null {
  const rules = readRules(() => sheet.cssRules)
  if (!rules) return null
  const mediaText = sheet.media?.mediaText ?? ''
  const kept = keptIndexes.get(sheet)
  if (kept && kept.mediaText === mediaText && sameShape(kept.shape, rules)) return kept.index
  const shape = shapeOf(rules) as ListShape
  const index = indexRules(rules, sheetConditions(mediaText))
  keptIndexes.set(sheet, { mediaText, shape, index })
  return index
}
