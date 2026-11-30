import { textStyleParts, type TextStyle } from '../../tokens/format.ts'
import { frameWindowOf, type FrameWindow } from '../frame-window.ts'
import {
  declaredValue,
  matchingSelector,
  ruleKind,
  type DeclarationsLike,
  type DeclaredValue,
  type RuleLike,
  type StyleSource,
  type ValueSource,
} from './declarations.ts'
import { previewedStyle, previewTextStyle, type TextDeclared, type ValueGroup } from './match.ts'
import { candidatesOf, sheetIndex, type ElementKeys, type RuleIndex, type SheetLike } from './rule-index.ts'
import { cssSpace } from './selector-text.ts'

// Reads the style values of an element of a frame document: for each property
// that the inspector shows, the computed value and the declaration that wins.
//
// The element is in a different document than the editor, thus this module
// gets `getComputedStyle` and `matchMedia` from the window of that document,
// and uses no `instanceof` with the classes of the editor window.

// The properties that the inspector shows, with the token group of each.
// Null: the property has no tokens (layout).
export const styleProperties = [
  { property: 'background-color', group: 'color' },
  { property: 'color', group: 'color' },
  { property: 'border-top-width', group: 'stroke' },
  { property: 'border-right-width', group: 'stroke' },
  { property: 'border-bottom-width', group: 'stroke' },
  { property: 'border-left-width', group: 'stroke' },
  { property: 'border-top-color', group: 'color' },
  { property: 'border-right-color', group: 'color' },
  { property: 'border-bottom-color', group: 'color' },
  { property: 'border-left-color', group: 'color' },
  { property: 'box-shadow', group: 'shadow' },
  { property: 'padding-top', group: 'spacing' },
  { property: 'padding-right', group: 'spacing' },
  { property: 'padding-bottom', group: 'spacing' },
  { property: 'padding-left', group: 'spacing' },
  { property: 'margin-top', group: 'spacing' },
  { property: 'margin-right', group: 'spacing' },
  { property: 'margin-bottom', group: 'spacing' },
  { property: 'margin-left', group: 'spacing' },
  { property: 'row-gap', group: 'spacing' },
  { property: 'column-gap', group: 'spacing' },
  { property: 'border-top-left-radius', group: 'radius' },
  { property: 'border-top-right-radius', group: 'radius' },
  { property: 'border-bottom-right-radius', group: 'radius' },
  { property: 'border-bottom-left-radius', group: 'radius' },
  { property: 'display', group: null },
  { property: 'flex-direction', group: null },
  { property: 'flex-wrap', group: null },
  { property: 'align-items', group: null },
  { property: 'justify-content', group: null },
] as const satisfies readonly { property: string; group: ValueGroup | null }[]

export type StyleProperty = (typeof styleProperties)[number]['property']

export type StyleValue = {
  group: ValueGroup | null
  computed: string
  // The text of the declaration that wins, then the texts of the variables
  // that it follows; see `declaredValue`. Empty when nothing declares the
  // property.
  declared: string[]
  // Where the winning declaration is. Null when nothing declares the
  // property.
  source: ValueSource | null
  // True when the winning declaration is on a parent node: an inherited
  // property that the element does not declare.
  inherited?: true
}

export type ElementStyles = {
  values: Record<StyleProperty, StyleValue>
  // `inline`: a part of the text style has its winning declaration in the
  // inline style of the element itself.
  textStyle: TextDeclared & { computed: TextStyle; inline?: boolean }
  // True when the element has a text node of its own (not only in an inner
  // element).
  ownText: boolean
}

// The properties that an element inherits from its parent. When no source of
// the element declares one, its declared value is that of the nearest parent
// that declares it, because that declaration gives the value.
const inheritedProperties = new Set(['color', 'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing'])

// Declared texts that take the value of the parent (`currentcolor` in `color`
// is the color of the parent). A winning declaration with such a text gives
// no value of its own, thus the reading goes on to the parent. Many library
// components declare `color: inherit` or `font: inherit`.
const parentKeywords = new Set(['inherit', 'unset', 'currentcolor'])

function ownValue(value: DeclaredValue | null): value is DeclaredValue {
  return value !== null && !parentKeywords.has(value.texts[0].toLowerCase())
}

// The CSS property of a part of a text style: 'fontSize' gives 'font-size'.
function cssProperty(part: keyof TextStyle): string {
  return part.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
}

// True when a group rule or an import rule applies in the frame. A container
// query, a scope and a layer count as applying: this reading does not
// evaluate them. `media` tests a media query.
function ruleApplies(window: FrameWindow, rule: RuleLike, media: (text: string | undefined) => boolean): boolean {
  const kind = ruleKind(rule)
  if (kind === 'media' || kind === 'import') return media(rule.media?.mediaText)
  // `CSS.supports` gives false for a condition that it cannot read.
  if (kind === 'supports' && rule.conditionText) return window.CSS.supports(rule.conditionText)
  return true
}

// How a reading asks an element of the frame document. A form gives its
// controls as its own properties (a control named `id`, `getAttribute` or
// `matches` hides the member of the element), thus a reading takes the
// members of the element class of the frame window, when the window has one.
// A plain object in place of a node (the tests) is asked directly.
type ElementReader = {
  attribute: (node: Element, name: string) => string | null
  tag: (node: Element) => string | null
  matches: (node: Element, selector: string) => boolean
}

function elementReader(window: FrameWindow): ElementReader {
  const element = (window as { Element?: { prototype: Element } }).Element?.prototype
  const localName = element ? Object.getOwnPropertyDescriptor(element, 'localName')?.get : undefined
  const getAttribute = element?.getAttribute
  const matches = element?.matches
  return {
    attribute: (node, name) => {
      if (getAttribute) return getAttribute.call(node, name)
      return typeof node.getAttribute === 'function' ? node.getAttribute(name) : null
    },
    tag: (node) => {
      const tag: unknown = localName ? localName.call(node) : (node as { localName?: unknown }).localName
      return typeof tag === 'string' ? tag : null
    },
    matches: (node, selector) => {
      try {
        return (matches ?? node.matches).call(node, selector)
      } catch {
        return false
      }
    },
  }
}

// What one reading shares for each element that it reads: the index of each
// stylesheet of the frame document that applies, in the sequence of the
// document, whether each group rule applies, and the result of each media
// query. The signature of each sheet is tested one time for a reading.
// `applies` tells whether a group rule applies. `current` tells whether what
// the reading took from the document still holds: the window, the list of the
// stylesheets, the index of each one, and the result of each media query.
type PassState = {
  document: Document
  element: ElementReader
  indexes: () => RuleIndex[]
  applies: (rule: RuleLike) => boolean
  current: () => boolean
}

// A stylesheet as the reading took it: the sheet as the index reads it,
// whether it was disabled, the text of its media list, and its index (null
// for a sheet that does not apply or cannot be read). A new text of the media
// list is a change: the old text is the one whose query the reading tested.
type TakenSheet = { sheet: StyleSheet; like: SheetLike; disabled: boolean; mediaText: string; index: RuleIndex | null }

function passStateOf(document: Document, window: FrameWindow): PassState {
  let indexes: RuleIndex[] | null = null
  let taken: TakenSheet[] = []
  const known = new Map<RuleLike, boolean>()
  const queries = new Map<string, boolean>()
  const media = (text: string | undefined) => {
    if (!text) return true
    let value = queries.get(text)
    if (value === undefined) {
      value = window.matchMedia(text).matches
      queries.set(text, value)
    }
    return value
  }
  return {
    document,
    element: elementReader(window),
    indexes: () => {
      if (indexes) return indexes
      indexes = []
      taken = []
      for (const sheet of Array.from(document.styleSheets)) {
        const mediaText = sheet.media?.mediaText ?? ''
        const applies = !sheet.disabled && media(mediaText)
        const like = sheet as unknown as SheetLike
        // A stylesheet that cannot be read (from a different origin) gives no
        // index.
        const index = applies ? sheetIndex(like) : null
        taken.push({ sheet, like, disabled: sheet.disabled, mediaText, index })
        if (index) indexes.push(index)
      }
      return indexes
    },
    applies: (rule) => {
      let value = known.get(rule)
      if (value === undefined) {
        value = ruleApplies(window, rule, media)
        known.set(rule, value)
      }
      return value
    },
    current: () => {
      if (frameWindowOf(document) !== window) return false
      for (const [text, value] of queries) if (window.matchMedia(text).matches !== value) return false
      if (indexes === null) return true
      const sheets = Array.from(document.styleSheets)
      return (
        sheets.length === taken.length &&
        taken.every(
          ({ sheet, like, disabled, mediaText, index }, position) =>
            sheets[position] === sheet &&
            sheet.disabled === disabled &&
            (sheet.media?.mediaText ?? '') === mediaText &&
            (index === null || sheetIndex(like) === index),
        )
      )
    },
  }
}

// A reading pass: what the `readStyles` calls of one reading share, thus a
// parent and the root element are read one time for all the elements of a
// screen, and a sheet, a group rule and a media query are tested one time.
// A pass is for one document, which has its window when the pass is made, and
// for a time in which the document does not change (the steps of
// `issueSteps`, tested with `passHolds` between two tasks); a call with an
// element of a different document is an error.
export type StylePass = { state: PassState; sources: Map<Element, StyleSource[]> }

export function stylePass(document: Document): StylePass {
  const window = frameWindowOf(document)
  if (!window) throw new Error('stylePass: the document has no window')
  return { state: passStateOf(document, window), sources: new Map() }
}

// True while the pass can go on: the document did not change what the pass
// read from it (its stylesheets, their rules, the result of each media
// query), and it still has its window. A pass that read nothing holds while
// its document has its window. A reading in slices tests it before each
// slice (`issues/schedule.ts`); a change of the nodes of the document is for
// the caller to see.
export function passHolds(pass: StylePass): boolean {
  return pass.state.current()
}

// ASCII white space, the separator of the classes in the attribute `class`.
const classSeparator = new RegExp(`${cssSpace}+`)

// The id, the classes and the tag of an element, for the lookup of the
// index. The id and the classes are read from their attributes: the
// `className` of an SVG element is no text.
function keysOf(node: Element, element: ElementReader): ElementKeys {
  const id = element.attribute(node, 'id')
  const classText = element.attribute(node, 'class')
  return {
    id: id !== null && id !== '' ? id : null,
    classes: classText ? classText.split(classSeparator).filter((name) => name !== '') : [],
    tag: element.tag(node),
  }
}

// The sources of the node: each CSS rule of the frame document that matches
// it, in the sequence of the document, then the inline style. Only the rules
// of the buckets of the element are tested (see `candidatesOf`), and of a
// selector list, only the parts that match the node count.
function sourcesOf(node: Element, state: PassState): StyleSource[] {
  const sources: StyleSource[] = []
  const keys = keysOf(node, state.element)
  for (const index of state.indexes()) {
    for (const { rule, media, chain } of candidatesOf(index, keys)) {
      if (!chain.every(state.applies)) continue
      const strength = matchingSelector(rule.selectorText, (part) => state.element.matches(node, part))
      if (!strength) continue
      const source: StyleSource = { style: rule.style, kind: 'rule', specificity: strength, position: sources.length }
      if (media) source.media = media
      sources.push(source)
    }
  }
  const inline = (node as Element & { style?: DeclarationsLike }).style
  if (inline && typeof inline.getPropertyValue === 'function') {
    sources.push({ style: inline, kind: 'inline', specificity: [0, 0, 0], position: sources.length })
  }
  return sources
}

function parentOf(node: Element): Element | null {
  return (node as { parentElement?: Element | null }).parentElement ?? null
}

// `Node.TEXT_NODE`. The global `Node` is missing in the tests, which run in Node.
const textNode = 3

// A text node with more than white space.
function hasOwnText(node: Element): boolean {
  const children = (node as { childNodes?: ArrayLike<Node> }).childNodes
  if (!children) return false
  return Array.from(children).some((child) => child.nodeType === textNode && (child.textContent ?? '').trim() !== '')
}

// The style values of an element of a frame document. `pass` is shared by
// the calls of one task (see `StylePass`), and is for the document of the
// element; with none, the call reads with a pass of its own.
export function readStyles(node: Element, pass?: StylePass): ElementStyles {
  const window = frameWindowOf(node.ownerDocument)
  if (!window) throw new Error('readStyles: the element is not in a document with a window')
  const computed = window.getComputedStyle(node)

  const shared = pass ?? stylePass(node.ownerDocument)
  if (shared.state.document !== node.ownerDocument) throw new Error('readStyles: the pass is for a different document')
  const state = shared.state
  const sourcesFor = (element: Element) => {
    let sources = shared.sources.get(element)
    if (!sources) {
      sources = sourcesOf(element, state)
      shared.sources.set(element, sources)
    }
    return sources
  }
  // The sources of the root element, read only when a variable needs them.
  const root = (node.ownerDocument as { documentElement?: Element | null }).documentElement ?? null
  const rootSources = () => (root ? sourcesFor(root) : [])
  // The winning declaration, the element that declares it, and true when it
  // is on a parent node.
  type Found = { declared: DeclaredValue; element: Element; inherited: boolean }
  const declaredFor = (property: string): Found | null => {
    if (!inheritedProperties.has(property)) {
      const declared = declaredValue(property, sourcesFor(node), rootSources)
      return declared && { declared, element: node, inherited: false }
    }
    for (let element: Element | null = node; element; element = parentOf(element)) {
      const declared = declaredValue(property, sourcesFor(element), rootSources)
      if (ownValue(declared)) return { declared, element, inherited: element !== node }
    }
    return null
  }

  const values = {} as Record<StyleProperty, StyleValue>
  for (const { property, group } of styleProperties) {
    const found = declaredFor(property)
    values[property] = {
      group,
      computed: computed.getPropertyValue(property),
      declared: found?.declared.texts ?? [],
      source: found?.declared.source ?? null,
    }
    if (found?.inherited) values[property].inherited = true
  }

  const textComputed = {} as TextStyle
  const texts = new Set<string>()
  const textElements = new Set<Element>()
  let textInline = false
  for (const part of textStyleParts) {
    const property = cssProperty(part)
    textComputed[part] = computed.getPropertyValue(property)
    const found = declaredFor(property)
    for (const text of found?.declared.texts ?? []) texts.add(text)
    if (found) textElements.add(found.element)
    if (found && !found.inherited && found.declared.source.inline) textInline = true
  }
  // The mark of a previewed text style counts only on the nearest element
  // that declares a part of the text style: the mark is a custom property and
  // inherits, thus a node inside a previewed element that declares its own
  // parts does not take the style of that element.
  let previewed: string | null = null
  for (let element: Element | null = node; element; element = parentOf(element)) {
    if (!textElements.has(element)) continue
    const mark = declaredValue(previewTextStyle, sourcesFor(element))
    previewed = mark ? previewedStyle(mark.texts[0]) : null
    break
  }

  return {
    values,
    textStyle: {
      computed: textComputed,
      texts: [...texts],
      inline: textInline,
      previewed,
      // The element or a parent: a text style is inherited too. Only an
      // element that declares a part of the text style counts, as for the
      // mark: a node inside a matched element that declares all its own parts
      // does not have the style of that element. With no declared part found
      // (a rule that cannot be read), each parent counts, as before.
      matches: (selector) => {
        for (let element: Element | null = node; element; element = parentOf(element)) {
          if (textElements.size > 0 && !textElements.has(element)) continue
          if (state.element.matches(element, selector)) return true
        }
        return false
      },
    },
    ownText: hasOwnText(node),
  }
}
