import { useEffect, useState } from 'react'
import { resultDelay, writeClipboard, type CopyState } from './copy-state.ts'

// A copy of a text to the clipboard, for a button that shows the result for a
// short time. The pure part is `copy-state.ts`.

// The result of the last copy, and the function that copies `text`; it gives
// the result when the copy is done. Each result shows for its own time
// (`resultDelay`): a second copy with the same result starts the time again.
export function useCopy(text: string): [CopyState, () => Promise<CopyState>] {
  const [result, setResult] = useState<{ state: CopyState }>({ state: 'idle' })
  const state = result.state

  useEffect(() => {
    if (result.state === 'idle') return
    const timer = setTimeout(() => setResult({ state: 'idle' }), resultDelay(result.state))
    return () => clearTimeout(timer)
  }, [result])

  const copy = async (): Promise<CopyState> => {
    const next = await writeClipboard(navigator.clipboard as Clipboard | undefined, text)
    setResult({ state: next })
    return next
  }

  return [state, copy]
}
