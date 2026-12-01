import { useState } from 'react'

// The text of a box (a new comment, the note of the options panel) and the
// function that sets it. With `onChange` the caller keeps the text as a
// draft: each new text goes to it, thus `initial` is the own text of the box
// at each other render, and a new `initial` is a draft that changed outside
// the box. When the element of the box moved to a place with a draft of its
// own, the store joined the two (`joinDrafts`), and the box shows that text.
// With no `onChange` (the change of a comment) the box keeps its own text.
export function useDraftText(initial: string, onChange?: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = useState(initial)
  const [kept, setKept] = useState(initial)
  if (onChange && initial !== kept) {
    setKept(initial)
    setText(initial)
  }
  const change = (next: string) => {
    setText(next)
    onChange?.(next)
  }
  return [text, change]
}
