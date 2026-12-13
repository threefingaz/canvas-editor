// The types of `canvas-editor/runtime`. The code is `src/runtime/index.ts`: it
// reads the list of the screens from a module that only the plugin has, thus
// the type check of an app cannot read it.

import type { ReactElement } from 'react'

// A control of the prototype: a switcher on the panel, and a part of the state
// in the address. The first value is the default. It gives the value now.
export declare function useControl<const T extends string>(name: string, values: readonly [T, ...T[]]): T

// The screen of the address, or the list of the screens.
export declare function Prototype(): ReactElement
