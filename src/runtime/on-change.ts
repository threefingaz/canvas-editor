// A function that calls `run` when `read` gives a different value than at the
// last call.
export function onChange<T>(read: () => T, run: () => void): () => void {
  let last = read()
  return () => {
    const now = read()
    if (now === last) return
    last = now
    run()
  }
}
