import { useCallback, useEffect, useInsertionEffect, useLayoutEffect, useRef, type RefObject } from 'react'

// Small hooks that more than one part of the editor shares.

// The least width of the editor window; a narrower window shows a message
// over the editor (`App.tsx`), and the keys of the editor do nothing behind
// it.
export const minEditorWidth = 1024
export const narrowQuery = `(max-width: ${minEditorWidth - 1}px)`

// A function with the same identity at each render that calls the latest
// `fn`: a handler that a memoized child gets (`memo`), thus a render of the
// parent for a new view does not render the child again. The latest `fn` is
// kept in an insertion effect, not in a layout effect: a child calls some
// handlers in its own effects (the load of a frame at its mount), and the
// layout effects of a child run before those of its parent, while each
// insertion effect of a commit runs before each layout effect. Only for a
// handler that the child calls in an event or an effect, never during its
// render.
export function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn)
  useInsertionEffect(() => {
    latest.current = fn
  })
  return useCallback((...args: A) => latest.current(...args), [])
}

// A listener of the keys of the window that calls the latest `handler`, thus
// it is added once and reads the current state of its caller. In a window
// that is too narrow for the editor it calls nothing: the user does not see
// what a key would do.
export function useWindowKeys(handler: (event: KeyboardEvent) => void) {
  const latest = useRef(handler)
  useLayoutEffect(() => {
    latest.current = handler
  })
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (window.matchMedia(narrowQuery).matches) return
      latest.current(event)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}

// Gives the text area the focus, with the caret after its text, when the box
// opens with `autoFocus`, and again when `autoFocus` turns on.
export function useFocusAtEnd(area: RefObject<HTMLTextAreaElement | null>, autoFocus: boolean | undefined) {
  useEffect(() => {
    const node = area.current
    if (!autoFocus || !node) return
    node.focus()
    node.setSelectionRange(node.value.length, node.value.length)
  }, [area, autoFocus])
}
