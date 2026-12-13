// `canvas-editor/runtime`: what an app imports from the tool. It goes into the
// build of the app, thus it imports React (the one of the app) and the modules
// of this folder only.

import { useEffect, useSyncExternalStore } from 'react'
import { controls } from './page.ts'

// A control of the prototype: a switcher on the panel, and a part of the state
// in the address. The first value is the default. It gives the value now.
//
//   const size = useControl('size', ['small', 'large'])
//
// The control is on the panel while a component that declares it is mounted.
export function useControl<const T extends string>(name: string, values: readonly [T, ...T[]]): T {
  // The values as a text: a new array with the same values is no change.
  const key = JSON.stringify(values)
  useEffect(() => controls.declare(name, JSON.parse(key) as string[]), [name, key])
  const read = () => controls.value(name, values)
  return useSyncExternalStore(controls.subscribe, read, () => values[0])
}

export { Prototype } from './Prototype.tsx'
