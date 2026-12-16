import { counted } from '../../words.ts'
import { copiedText, sentenceCopyLabels, type CopyState } from '../copy-state.ts'

// The texts of the button "Copy for the agent", for each state of the copy,
// with the count of the open changes: the toolbar of the canvas and the panel
// of the page of the prototype (`src/runtime/comment/agent-copy.ts`) say the
// same.

// The short text of the button.
export function copyText(copy: CopyState): string {
  if (copy === 'copied') return `${copiedText}: paste it in the chat of the agent`
  if (copy === 'failed') return 'Not copied'
  return 'Copy for the agent'
}

// The full text of the button. A failure gives the sentence: the user can
// still give it by hand.
export function copyLabel(copy: CopyState, sentence: string): string {
  if (copy === 'copied') return 'The sentence is copied: paste it into the chat of the agent.'
  if (copy === 'failed') return sentenceCopyLabels(sentence).failed
  return 'Copy the sentence for the agent, then paste it into the chat of the agent'
}

// The text that a screen reader announces: only a result.
export function copyStatus(copy: CopyState, sentence: string): string {
  return copy === 'idle' ? '' : copyLabel(copy, sentence)
}

// The count of the open changes for a label, with the count of the items that
// the agent did not apply (with a reply) when there are any: "3 changes, 1
// not applied". Such an item has no preview, thus with no count the toolbar
// would look the same as for a change that is not sent yet.
export function changesText(count: number, replied: number): string {
  const changes = counted(count, 'change')
  return replied > 0 ? `${changes}, ${replied} not applied` : changes
}

// What the badge of the items with a reply says when the pointer is on the
// button.
export function repliedHint(replied: number): string {
  const items = replied === 1 ? 'One change was not applied' : `${replied} changes were not applied`
  return `${items}: the agent replied. The Changes tab of its screen has the reply; on the canvas, an orange dot or the mark of a pin shows its element.`
}

const buttonName = 'Copy for the agent'

// The tooltip (`title`) and the accessible name (`label`) of the button, with
// the counts of the open changes of all screens and of the ones with a reply
// of the agent (null while the counts are not known).
export function copyButtonTexts(counts: { changes: number; replied: number } | null, copy: CopyState, sentence: string): { title: string; label: string } {
  const label = copyLabel(copy, sentence)
  if (counts === null) return { title: label, label: `${buttonName}. ${label}` }
  const changes = changesText(counts.changes, counts.replied)
  // The tooltip names the items with a reply after its own text.
  const hint = counts.replied > 0 ? ` ${repliedHint(counts.replied)}` : ''
  return {
    title: counts.changes === 0 ? `${buttonName}: no changes to apply` : `${changes}. ${label}${hint}`,
    label: `${buttonName}, ${changes}. ${label}`,
  }
}

// The short text next to the icon of a button with no room for the text of
// the toolbar: none at rest, "Copied", "Not copied".
export function copySaid(copy: CopyState): string | null {
  if (copy === 'idle') return null
  return copy === 'copied' ? copiedText : copyText(copy)
}
