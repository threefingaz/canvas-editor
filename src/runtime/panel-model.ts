// What the panel of the prototype shows (pure): a switcher for each control of
// the page, and in the dev server the two ways into the editor. `panel.ts`
// draws it.

import { declaredState, type Control } from './controls.ts'
import { editorAddress, screenAt, type PagePlace, type PrototypeScreen } from './route.ts'
import { frameParameter, valueOf, type State } from './state.ts'

// - `dev`: the app in the dev server;
// - `build`: the app that a build wrote: the switchers only;
// - `frame`: the app in a frame of the canvas: no panel.
export type PanelMode = 'dev' | 'build' | 'frame'

// `embedded`: the window is a frame of the canvas (`frameMark`). With Preview
// on, a link of the app can load a page there whose address has no mark.
export function panelMode(search: string, dev: boolean, embedded = false): PanelMode {
  if (!dev) return 'build'
  return embedded || new URLSearchParams(search).has(frameParameter) ? 'frame' : 'dev'
}

// A control with more values than this is a list, else a row of buttons.
const buttonLimit = 4
// The same for the length of all its values together, in characters.
const lengthLimit = 32

export type PanelRow = { name: string; kind: 'buttons' | 'list'; values: readonly string[]; value: string }

export type PanelAction = { label: 'Comment' | 'Canvas'; title: string; href: string }

export type PanelModel = { rows: PanelRow[]; actions: PanelAction[] }

// The address of an action now; null when the page does not have the action.
export function actionHref(model: PanelModel | null, label: PanelAction['label']): string | null {
  return model?.actions.find((action) => action.label === label)?.href ?? null
}

export function panelRows(controls: readonly Control[], state: State): PanelRow[] {
  return controls.map(({ name, values }) => {
    const short = values.length <= buttonLimit && values.join('').length <= lengthLimit
    return { name, kind: short ? 'buttons' : 'list', values, value: valueOf(state, name, values) }
  })
}

export type PanelInput = {
  // A frame has no panel (`mount.ts`).
  mode: Exclude<PanelMode, 'frame'>
  controls: readonly Control[]
  // The state of the store, not the one of the address: a router of the app
  // can go to a new address with no state while the controls keep their values.
  state: State
  place: PagePlace
  screens: readonly PrototypeScreen[]
  base: string
}

// Null for no panel: a build with no control.
export function panelModel({ mode, controls, state, place, screens, base }: PanelInput): PanelModel | null {
  const rows = panelRows(controls, state)
  if (mode === 'build') return rows.length === 0 ? null : { rows, actions: [] }
  const screen = screenAt(screens, place, base)?.id ?? null
  // Only the values of this screen go into the editor.
  const shown = declaredState(state, controls)
  // The view of one frame needs a screen.
  const comment: PanelAction[] =
    screen === null
      ? []
      : [{ label: 'Comment', title: 'Comment on this screen for the agent', href: editorAddress({ screen, state: shown, view: 'one' }) }]
  return {
    rows,
    actions: [...comment, { label: 'Canvas', title: 'All screens and their states on the canvas', href: editorAddress({ screen, state: shown, view: 'all' }) }],
  }
}
