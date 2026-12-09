import { useRef } from 'react'
import { PanelSection, TextInputControl } from '../ui'

// The text of the element, or of each element of a group. The input saves the
// text on Enter and when it loses the focus; Escape puts back the text. An
// empty text puts back the text too. `placeholder` is what an empty field
// says: the field of a group whose texts differ is empty and says "Mixed".
// The text field commits on Enter and again on the blur that Enter calls, in
// one run of the event, before the panel renders the new text. The second
// commit of the same value in that run does nothing: after a text back to its
// code value, the first one took the edit out, and the second one, with the
// shown (previewed) text of this render, would make a new edit from it back
// to the code. The mark goes away when the run ends.
type Props = { text: string; placeholder?: string; onText: (text: string) => void }

export function ContentSection({ text, placeholder, onText }: Props) {
  const sent = useRef<string | null>(null)
  const commit = (next: string) => {
    if (sent.current === next) return
    sent.current = next
    queueMicrotask(() => {
      sent.current = null
    })
    onText(next)
  }
  return (
    <PanelSection title="Content" spacing="technical" data-section="Content">
      <TextInputControl name="Text" value={text} placeholder={placeholder} commitOnBlur onValueChange={commit} />
    </PanelSection>
  )
}
