// A copy of a text to the clipboard, and the texts and times of a button that
// shows the result for a short time. Pure, with no React: the editor
// (`copy.ts`) and the panel of the page of the prototype
// (`src/runtime/comment/agent-copy.ts`) share it.

export type CopyState = 'idle' | 'copied' | 'failed'

// The text of a done copy, and the start of the text of a refused copy, which
// the sentence follows.
export const copiedText = 'Copied'
export const failedPrefix = 'Cannot copy to the clipboard. Give the agent:'

// The labels of a button that copies a sentence for the agent, for each state
// of the copy. A failure gives the sentence: the user can still give it by
// hand.
export function sentenceCopyLabels(sentence: string): Record<CopyState, string> {
  return {
    idle: 'Copy the sentence for the agent',
    copied: copiedText,
    failed: `${failedPrefix} ${sentence}`,
  }
}

// How long a button shows the result of a copy, in ms. A failure shows
// longer: its text can tell the user what to copy by hand.
export const copiedDelay = 1500
export const failedDelay = 6000

export function resultDelay(state: Exclude<CopyState, 'idle'>): number {
  return state === 'failed' ? failedDelay : copiedDelay
}

// The part of the clipboard that a copy needs; an argument, thus a test gives
// its own.
export type ClipboardLike = { writeText(text: string): Promise<void> }

// Copies `text`. The clipboard API is missing in a page that is not a secure
// context: that is a failure too, as a refused write is.
export async function writeClipboard(clipboard: ClipboardLike | undefined, text: string): Promise<Exclude<CopyState, 'idle'>> {
  if (clipboard === undefined) return 'failed'
  return clipboard.writeText(text).then(
    () => 'copied' as const,
    () => 'failed' as const,
  )
}
