// Small helpers of lists and maps of the editor. The module imports nothing.

// The entries of a list by their key, in the sequence of the first entry of
// each key; the entries of a key keep their sequence.
export function groupBy<T, K>(list: readonly T[], keyOf: (entry: T) => K): Map<K, T[]> {
  const result = new Map<K, T[]>()
  for (const entry of list) {
    const key = keyOf(entry)
    const entries = result.get(key)
    if (entries) entries.push(entry)
    else result.set(key, [entry])
  }
  return result
}

// The value of a key in a map; `make` gives it one time, for a key that the
// map does not have.
export function cached<K, V>(map: Map<K, V>, key: K, make: () => V): V {
  if (!map.has(key)) map.set(key, make())
  return map.get(key) as V
}
