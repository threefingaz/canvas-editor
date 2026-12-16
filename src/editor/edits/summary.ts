import type { Edit, EditValue, Reply } from '../../requests/format.ts'
import { corners, sides } from '../tokens/declarations.ts'
import { counted } from '../../words.ts'

// One line of text for an edit, for the Changes list:
// `Padding: 20px → spacing.2`, `Text: "Welcome" → "Hello"`, `Removed`,
// `Moved from 3 to 2 of 4`, `Comment`, `3 options: Fields in two columns`,
// `Keep option: onboarding/welcome-option-2`.

// The name of the inspector row for a set of properties.
const rowNames = new Map<string, string>()

function name(properties: readonly string[], text: string) {
  rowNames.set([...properties].sort().join(' '), text)
}

for (const [prefix, label] of [
  ['padding', 'Padding'],
  ['margin', 'Margin'],
] as const) {
  name(
    sides.map((side) => `${prefix}-${side}`),
    label,
  )
  for (const side of sides) name([`${prefix}-${side}`], `${label} ${side}`)
}
name(
  sides.map((side) => `border-${side}-width`),
  'Stroke width',
)
name(
  sides.map((side) => `border-${side}-color`),
  'Stroke color',
)
for (const side of sides) {
  name([`border-${side}-width`], `Stroke width ${side}`)
  name([`border-${side}-color`], `Stroke color ${side}`)
}
name(
  corners.map((corner) => `border-${corner}-radius`),
  'Radius',
)
for (const corner of corners) name([`border-${corner}-radius`], `Radius ${corner.replace('-', ' ')}`)
name(['row-gap', 'column-gap'], 'Gap')
name(['row-gap'], 'Row gap')
name(['column-gap'], 'Column gap')
name(['background-color'], 'Fill')
name(['color'], 'Text color')
name(['box-shadow'], 'Shadow')
name(['display'], 'Display')
name(['flex-direction'], 'Direction')
name(['flex-wrap'], 'Wrap')
name(['align-items'], 'Align')
name(['justify-content'], 'Justify')

function rowName(properties: readonly string[]): string {
  return rowNames.get([...properties].sort().join(' ')) ?? properties.join(', ')
}

// The token name of a value, or the value.
function valueText(value: EditValue): string {
  return value.token?.name ?? value.value
}

// The name of the status of a reply of the agent, before its text.
export const replyText: Record<Reply['status'], string> = {
  conflict: 'Conflict',
  'needs-library-change': 'Needs a library change',
  unclear: 'Unclear',
}

// The most characters of a text in a summary.
export const summaryTextLimit = 24

// The text up to the limit, by characters: a pair of UTF-16 units (an emoji)
// is not cut in two.
function cut(text: string): string {
  const characters = [...text]
  return characters.length > summaryTextLimit ? `${characters.slice(0, summaryTextLimit).join('')}…` : text
}

export function summaryOf(edit: Edit): string {
  const change = edit.change
  switch (change.kind) {
    case 'style':
      return `${rowName(change.properties)}: ${valueText(change.before)} → ${valueText(change.after)}`
    case 'textStyle':
      return `Text style: ${valueText(change.before)} → ${valueText(change.after)}`
    case 'text':
      return `Text: "${cut(change.before)}" → "${cut(change.after)}"`
    case 'order':
      return `Moved from ${change.before + 1} to ${change.after + 1} of ${change.of}`
    case 'remove':
      return 'Removed'
    // The kind only: the Changes list shows the whole text of a comment
    // below its summary.
    case 'comment':
      return 'Comment'
    // The count, and the start of the note when it has one.
    case 'options': {
      const note = change.note.replace(/\s+/g, ' ').trim()
      const count = counted(change.count, 'option')
      return note === '' ? count : `${count}: ${cut(note)}`
    }
    case 'keep':
      return `Keep option: ${change.option}`
  }
}

// A quote in quotation marks, as the bubble, the Changes list and the comment
// layer of the page show it.
export function quoted(quote: string): string {
  return `“${quote}”`
}

// The quote of a comment in quotation marks, shown above the text; null for an
// edit with no quote.
export function quoteText(edit: Edit): string | null {
  return edit.change.kind === 'comment' && edit.change.quote !== undefined ? quoted(edit.change.quote) : null
}

// The note of an item that waits for a frame of its combination and its width
// (`waits` of `Item`).
export const waitsText = 'The code changed. The place of this item is checked when a frame of its state and its width shows.'
