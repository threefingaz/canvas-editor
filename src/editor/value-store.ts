// A store of one value, for the parts of the editor that share it: the
// listeners are called only when the value is a different one. The module
// imports nothing.

export type ValueStore<T> = { get: () => T; set: (value: T) => void; subscribe: (listener: () => void) => () => void }

export function createValueStore<T>(initial: T): ValueStore<T> {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return
      value = next
      for (const listener of [...listeners]) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
