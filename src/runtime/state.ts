// The state of a prototype in its address: the values of the controls, in one
// search parameter, thus a link opens the same state, also in the single HTML
// file. Pure, with no imports: the runtime, the editor and the tools share it.
//
// The parameter is `state=case:large;progress:none`, with each name and each
// value encoded. The keys are in the sequence of the alphabet, thus one state
// has one text. A value that a control does not have falls to its default when
// the control reads it (`valueOf`); the codec keeps it, because only the
// mounted control knows its values.

// The values of the controls by their names. A control at its default can be
// left out.
export type State = Readonly<Record<string, string>>

const stateParameter = 'state'

// The mark of a frame of the canvas in the address of the app: the runtime
// then shows no panel and reloads in place of a hot update.
export const frameParameter = 'canvas-frame'

function decoded(text: string): string | null {
  try {
    return decodeURIComponent(text)
  } catch {
    return null
  }
}

// The text of a state: '' for an empty one. It is the key of a combination
// too: two states with the same values have the same text.
export function stateText(state: State): string {
  return Object.keys(state)
    .sort()
    .map((name) => `${encodeURIComponent(name)}:${encodeURIComponent(state[name])}`)
    .join(';')
}

// The state of a text. A part that is not `<name>:<value>` is left out, and
// the last one of two values of a name holds.
export function parseState(text: string): State {
  const entries: [string, string][] = []
  for (const part of text.split(';')) {
    const at = part.indexOf(':')
    if (at <= 0) continue
    const name = decoded(part.slice(0, at))
    const value = decoded(part.slice(at + 1))
    if (name !== null && value !== null) entries.push([name, value])
  }
  // A name such as `__proto__` is a usual key here.
  return Object.fromEntries(entries)
}

// The state in the search part of an address (`?a=b&state=…`).
export function stateOf(search: string): State {
  return parseState(new URLSearchParams(search).get(stateParameter) ?? '')
}

// The search part with the state: the other parameters stay, and an empty
// state takes the parameter out. '' when no parameter is left.
export function searchOf(state: State, search = ''): string {
  const parameters = new URLSearchParams(search)
  const text = stateText(state)
  if (text === '') parameters.delete(stateParameter)
  else parameters.set(stateParameter, text)
  const result = parameters.toString()
  return result === '' ? '' : `?${result}`
}

// The value of a control with `values` in a state: its default, the first
// one, when the state has none or one that the control does not have.
export function valueOf<T extends string>(state: State, name: string, values: readonly T[]): T {
  const value = Object.hasOwn(state, name) ? state[name] : undefined
  return values.find((entry) => entry === value) ?? values[0]
}

// The combination in words: 'invites: wrong email, theme: dark'; '' for the
// default one. The canvas and the list of the comments of the panel name a
// combination with it.
export function stateLabel(state: State): string {
  return Object.entries(state)
    .map(([name, value]) => `${name}: ${value}`)
    .join(', ')
}
