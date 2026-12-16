// The store of the controls of a page: what the mounted components declared
// (`useControl`), and the state (`state.ts`). The panel, the hook and the
// editor of the tool read it. It knows no React and no DOM; `index.ts` joins
// it with the address of the page.

import { stateText, valueOf, type State } from './state.ts'

// One control: its name, and its values, the default first.
export type Control = { name: string; values: readonly string[] }

// The values of a state that `controls` read, without the defaults. The address
// keeps the values of other controls too (a link to a different screen keeps
// the search part): they say nothing about the screen of these controls.
export function declaredState(state: State, controls: readonly Control[]): State {
  return Object.fromEntries(
    controls.flatMap(({ name, values }): [string, string][] => {
      const value = valueOf(state, name, values)
      return value === values[0] ? [] : [[name, value]]
    }),
  )
}

// The store of a page on its window, under this name: the editor reads the
// controls of a frame there (`controls()`), and waits for a change
// (`subscribe`).
export const controlsKey = '__canvasControls'

export type ControlStore = {
  // The controls that a mounted component declares, in the sequence of their
  // first declaration. The same list until a change.
  controls: () => readonly Control[]
  // The state as the address has it, also the values of controls that are not
  // mounted.
  state: () => State
  // The value of a control now. `values` are the ones of the component that
  // asks: a different component can have declared the control first, and its
  // default holds then. A value that the component does not know is its first.
  value: <T extends string>(name: string, values: readonly T[]) => T
  // Sets one value. The default of the mounted control leaves the state.
  set: (name: string, value: string) => void
  // Takes the value of a control out of the state: the control has its
  // default, also one that is not mounted now, whose default the store does
  // not know.
  unset: (name: string) => void
  // Takes a new state from the address (a way back in the history).
  replace: (state: State) => void
  // Adds a control; the result takes it out again. Two components can declare
  // one control: it is there while one of them is mounted, with the values of
  // the two (the ones of the first, then the others).
  declare: (name: string, values: readonly string[]) => () => void
  subscribe: (listener: () => void) => () => void
}

const equal = (a: readonly Control[], b: readonly Control[]) =>
  a.length === b.length &&
  a.every((entry, index) => entry.name === b[index].name && entry.values.join('\0') === b[index].values.join('\0'))

// `write` gets each new state that `set` made: the address of the page.
export function createControls(initial: State, write: (state: State) => void = () => {}): ControlStore {
  let state = initial
  let declarations: Control[] = []
  let list: readonly Control[] = []
  const listeners = new Set<() => void>()
  const notify = () => {
    for (const listener of [...listeners]) listener()
  }

  // The list from the declarations; it stays the same object with no change,
  // thus a component that renders again notifies nobody.
  const collect = () => {
    const found = new Map<string, string[]>()
    for (const { name, values } of declarations) {
      const known = found.get(name)
      if (known) known.push(...values.filter((value) => !known.includes(value)))
      else found.set(name, [...new Set(values)])
    }
    const next = [...found].map(([name, values]) => ({ name, values }))
    if (equal(list, next)) return
    list = next
    notify()
  }

  // A new state from `set` or `unset`, and its address.
  const commit = (next: State) => {
    if (stateText(next) === stateText(state)) return
    state = next
    try {
      write(state)
    } catch {
      // The browser refuses a new address (a page in a sandbox, too many
      // changes in a short time): the value holds in the page only.
    }
    notify()
  }

  return {
    controls: () => list,
    state: () => state,
    value(name, values) {
      const control = list.find((entry) => entry.name === name)
      const value: string = valueOf(state, name, control?.values ?? values)
      return values.find((entry) => entry === value) ?? values[0]
    },
    set(name, value) {
      const { [name]: _, ...rest } = state
      const isDefault = list.find((control) => control.name === name)?.values[0] === value
      commit(isDefault ? rest : { ...rest, [name]: value })
    },
    unset(name) {
      const { [name]: _, ...rest } = state
      commit(rest)
    },
    replace(next) {
      if (stateText(next) === stateText(state)) return
      state = next
      notify()
    },
    declare(name, values) {
      const entry = { name, values }
      declarations = [...declarations, entry]
      collect()
      return () => {
        declarations = declarations.filter((other) => other !== entry)
        collect()
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
