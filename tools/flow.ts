// The sequence of the screens in a row of the canvas: `screens/<flow>/flow.json`.
//
// The file is plain data that a person can read: `{ "order": ["welcome",
// "workspace"] }`, the base screens of the flow by their file names. The
// base screens that `order` names come first, in its sequence; each other base
// screen comes after them, by name. Thus a flow with no file has the sequence
// by name, and a new screen needs no entry. Options are not in the list: they
// stay with their base. A name that no base screen of the flow has
// does nothing. A file that is not valid is an error of the flow, and the row
// then has the sequence by name.
//
// `pinned` has the frames that the user keeps on the canvas, by the name of
// their screen (an option too): `{ "pinned": { "workspace": [{ "state": {
// "invites": "empty" }, "width": 390 }] } }`.

import { parentOf } from '../src/related/groups.ts'
import { isFrameState, samePin, type FramePin } from '../src/related/pins.ts'
import { isRecord, messageOf } from '../src/tokens/format.ts'

// The file name of the sequence in the folder of a flow.
export const flowFileName = 'flow.json'

// A `flow.json` as the disk has it. `flow` is the folder of the file in the
// screens folder ('' directly in it); `file` is its path relative to the
// root of the app.
export type FlowFile = { flow: string; file: string; text: string }

// The pinned frames of the screens of a flow, by the name of the screen.
export type Pinned = Record<string, FramePin[]>

// The result of `parseFlow`: the names and the pins, or the error text with
// none.
export type FlowOrder = { order: string[]; pinned: Pinned; error?: string }

function invalid(error: string): FlowOrder {
  return { order: [], pinned: {}, error }
}

// Reads the text of a `flow.json`. `order` is a list of names: each a text that
// is not empty and has no `/`, each one time. A file with `pinned` needs no
// `order`. Other keys are left alone.
export function parseFlow(text: string): FlowOrder {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    return invalid(`not valid JSON: ${messageOf(error)}`)
  }
  if (!isRecord(data)) return invalid('must be an object with `order`')
  const { order: named, pinned: pins } = data
  const order = named === undefined && pins !== undefined ? [] : named
  if (!Array.isArray(order)) return invalid('`order` must be a list of screen names')
  const seen = new Set<string>()
  for (const name of order) {
    if (typeof name !== 'string' || name === '' || name.includes('/')) {
      return invalid('each item of `order` must be the file name of a screen with no extension, such as "welcome"')
    }
    if (seen.has(name)) return invalid(`\`order\` names '${name}' two times`)
    seen.add(name)
  }
  const pinned = parsePins(pins)
  return typeof pinned === 'string' ? invalid(pinned) : { order: [...seen], pinned }
}

// The value of `pinned` of a `flow.json`, each pin one time, or the text of the
// problem. The manifest of a deleted screen has the same value
// (`screen-ops.ts`).
export function parsePins(value: unknown): Pinned | string {
  if (value === undefined) return {}
  if (!isRecord(value)) return '`pinned` must be an object with a list for each screen name'
  const entries: [string, FramePin[]][] = []
  for (const [name, list] of Object.entries(value)) {
    if (!Array.isArray(list)) return `\`pinned\`: '${name}' must have a list`
    const pins: FramePin[] = []
    for (const item of list as unknown[]) {
      const { state = {}, width } = isRecord(item) ? item : {}
      if (!isFrameState(state) || typeof width !== 'number' || !Number.isInteger(width) || width < 1) {
        return `\`pinned\`: each item of '${name}' must have \`state\` (the values of the controls as texts) and \`width\` (a whole number)`
      }
      const pin = { state, width }
      if (!pins.some((other) => samePin(other, pin))) pins.push(pin)
    }
    if (pins.length > 0) entries.push([name, pins])
  }
  return Object.fromEntries(entries)
}

// A `flow.json` that is read: its flow, its path and its result.
export type Flow = FlowOrder & Pick<FlowFile, 'flow' | 'file'>

export function readFlows(files: readonly FlowFile[]): Flow[] {
  return files.map(({ flow, file, text }) => ({ flow, file, ...parseFlow(text) }))
}

// The error of a `flow.json` that is not valid: its flow, its path and the
// cause.
export type FlowError = { flow: string; file: string; error: string }

// The errors of the files that are not valid.
export function flowErrors(flows: readonly Flow[]): FlowError[] {
  return flows.flatMap(({ flow, file, error }) => (error === undefined ? [] : [{ flow, file, error }]))
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

// The sequence of the base screens of a row: the names of `order` that are in
// `names`, then the other names, by name.
export function flowSequence(order: readonly string[], names: readonly string[]): string[] {
  const present = new Set(names)
  const named = order.filter((name) => present.has(name))
  const listed = new Set(named)
  return [...named, ...[...new Set(names)].filter((name) => !listed.has(name)).sort(compare)]
}

// The fields of a screen that the sequence reads. An entry of the list has them.
export type OrderedScreen = { id: string; flow: string; name: string; optionOf?: string }

// The list by flow, then by the sequence of the base screens of each flow
// (`flowSequence` with the order of `flows`), then by name. An option
// has the place of its base (`parentOf`), thus it stays with it. A flow with no
// `order` in `flows` has the sequence by name, and so has one whose file is not
// valid.
export function orderScreens<S extends OrderedScreen>(screens: readonly S[], flows: readonly Pick<Flow, 'flow' | 'order'>[]): S[] {
  const orders = new Map(flows.map(({ flow, order }) => [flow, order]))
  const byId = new Map(screens.map((screen) => [screen.id, screen]))
  const roots = new Map(screens.map((screen) => [screen, parentOf(screen, byId) ?? screen]))
  const rank = new Map<string, Map<string, number>>()
  for (const flow of new Set(screens.map((screen) => screen.flow))) {
    const names = screens.filter((screen) => screen.flow === flow && roots.get(screen) === screen).map((screen) => screen.name)
    rank.set(flow, new Map(flowSequence(orders.get(flow) ?? [], names).map((name, index) => [name, index])))
  }
  const place = (screen: S) => rank.get(screen.flow)!.get(roots.get(screen)!.name) ?? Number.MAX_SAFE_INTEGER
  return [...screens].sort((a, b) => compare(a.flow, b.flow) || place(a) - place(b) || compare(a.name, b.name))
}

// The new `order` of a flow after a move: the sequence of its base screens
// (`flowSequence`) with `name` at the position `to` (from 0, kept in the
// range). `names` are the names of the base screens of the flow. A name of
// `order` that no base screen has goes out. An unknown `name` changes nothing.
export function movedOrder(order: readonly string[], names: readonly string[], name: string, to: number): string[] {
  const sequence = flowSequence(order, names)
  const from = sequence.indexOf(name)
  if (from === -1) return sequence
  sequence.splice(from, 1)
  sequence.splice(Math.max(0, Math.min(to, sequence.length)), 0, name)
  return sequence
}
