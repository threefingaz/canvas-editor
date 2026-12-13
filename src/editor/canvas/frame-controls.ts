// The frames of the canvas (pure): for each screen its main frame (the
// default combination), one frame for each other value of each control (the
// other controls at their default), then the pinned ones, then the
// combinations that the editor shows only for now (an open edit that was made
// in one, the place that the address of the editor names).

import type { ScreenEntry } from 'virtual:canvas-screens'
import { sameState, type FramePin } from '../../related/pins.ts'
import { declaredState, type Control } from '../../runtime/controls.ts'
import type { State } from '../../runtime/state.ts'
import { frameIdOf, framePartsOf } from './frame-id.ts'

// - `main`: the default combination at the width of the screen;
// - `value`: one control has a different value;
// - `pin`: pinned by the user;
// - `visit`: on the canvas only for now;
// - `one`: the one frame of the view of one frame.
export type FrameKind = 'main' | 'value' | 'pin' | 'visit' | 'one'

// An entry of the list of screens as a frame: `id` is the id of the frame, and
// `screenId` the one of the screen. `width` is the width at which the app
// renders in the frame, and the one that an edit made in it gets: there is no
// second one. `pin`: the pin of the file, as it is there: its combination can
// have a value that the screen no longer has.
export type FrameEntry = ScreenEntry & { screenId: string; state: State; kind: FrameKind; pin?: FramePin }

// What the frames of a screen say about its controls. A control can be there
// only in some combination (a switcher of a list that shows only when the list
// is not empty), thus each frame reports its own ones: `reports` has them by
// the combination, the default one first, and `controls` all of them together.
export type ControlsReport = { state: State; controls: readonly Control[] }
export type KnownControls = { controls: readonly Control[]; reports: readonly ControlsReport[] }
export type ScreenControls = ReadonlyMap<string, KnownControls>

// The controls from the reports: the combinations with the fewest values first.
export function knownControls(reports: readonly ControlsReport[]): KnownControls {
  const sorted = reports.toSorted((a, b) => Object.keys(a.state).length - Object.keys(b.state).length)
  const values = new Map<string, Set<string>>()
  for (const { controls } of sorted) {
    for (const control of controls) values.set(control.name, new Set([...(values.get(control.name) ?? []), ...control.values]))
  }
  return { controls: [...values].map(([name, set]) => ({ name, values: [...set] })), reports: sorted }
}

// The controls that the screen has in one combination; undefined while no
// frame showed it.
export function controlsAt(known: KnownControls | undefined, state: State): readonly Control[] | undefined {
  return known?.reports.find((report) => sameState(report.state, state))?.controls
}

// The combination with no control at its default, and with no value that the
// control does not have. A control that no frame declared stays: it can be one
// that is there only in this combination, and no frame showed it yet.
export function cleanState(state: State, known: KnownControls | undefined): State {
  if (known === undefined) return state
  const names = new Set(known.controls.map(({ name }) => name))
  return { ...declaredState(state, known.controls), ...Object.fromEntries(Object.entries(state).filter(([name]) => !names.has(name))) }
}

// What the page in a frame shows now, as its own store of the controls says
// (`watchPage`): the values that are not the default, and the controls that
// it has. `controls` is null while it has none and one can still come.
export type FramePage = { state: State; controls: readonly Control[] | null }

// The combination that a frame shows now: the one of its page, also when the
// person changed it there with Preview on; until the page says it, the one of
// the id of the frame, with only the controls that an earlier page had there.
export function frameState(frameId: string, page: FramePage | undefined, known: KnownControls | undefined): State {
  if (page) return page.state
  const { state } = framePartsOf(frameId)
  const controls = controlsAt(known, state)
  return controls === undefined ? cleanState(state, known) : declaredState(state, controls)
}

// True when the frame shows now the combination in which an edit was made: the
// screen opened at that combination would be this page. A value that the
// screen no longer has counts as the default, and so does a control that the
// screen does not have in that combination. The edits store, the pins and the
// check of the edits read the combination of a frame only here and in
// `frameState`, thus they agree.
export function showsEdit(
  edit: { controls?: State },
  frameId: string,
  page: FramePage | undefined,
  known: KnownControls | undefined,
): boolean {
  const controls = page ? page.controls : controlsAt(known, framePartsOf(frameId).state)
  const state = edit.controls ?? {}
  const own = controls ? declaredState(state, controls) : cleanState(state, known)
  return sameState(own, frameState(frameId, page, known))
}

// One combination for each other value of each control, at the first
// combination that has it. None before the main frame is read: it has most of
// the controls, and a combination would change when it comes.
function valueStates(known: KnownControls | undefined): State[] {
  if (known === undefined || controlsAt(known, {}) === undefined) return []
  const seen = new Map<string, Set<string>>()
  const result: State[] = []
  for (const { state, controls } of known.reports) {
    const shown = declaredState(state, controls)
    for (const { name, values } of controls) {
      const there = seen.get(name) ?? new Set([values[0]])
      seen.set(name, there)
      for (const value of values) {
        if (there.has(value)) continue
        there.add(value)
        result.push({ ...shown, [name]: value })
      }
    }
  }
  return result
}

function entryOf(screen: ScreenEntry, state: State, width: number, kind: FrameKind): FrameEntry {
  const ownWidth = width === screen.width
  const id = kind === 'main' ? screen.id : frameIdOf(screen.id, state, { width: ownWidth ? null : width })
  return { ...screen, id, screenId: screen.id, state, width, kind }
}

// The frames of one screen, each combination at a width one time. `visits`
// are the combinations that it shows only for now.
export function framesOf(
  screen: ScreenEntry,
  known: KnownControls | undefined,
  visits: readonly FramePin[] = [],
): FrameEntry[] {
  const frames = [entryOf(screen, {}, screen.width, 'main')]
  if (screen.error !== undefined) return frames
  const add = (state: State, width: number, kind: FrameKind, pin?: FramePin) => {
    const entry = { ...entryOf(screen, state, width, kind), ...(pin && { pin }) }
    if (!frames.some((frame) => frame.id === entry.id)) frames.push(entry)
  }
  // An option is a choice between screens, not a screen of its own: its
  // states are in the panel, and on the canvas only when they are pinned.
  if (screen.optionOf === undefined) for (const state of valueStates(known)) add(state, screen.width, 'value')
  for (const pin of screen.pins ?? []) add(cleanState(pin.state, known), pin.width, 'pin', pin)
  for (const visit of visits) add(cleanState(visit.state, known), visit.width, 'visit')
  return frames
}

export function framesOfScreens(
  screens: readonly ScreenEntry[],
  controls: ScreenControls,
  visits: ReadonlyMap<string, readonly FramePin[]>,
): FrameEntry[] {
  return screens.flatMap((screen) => framesOf(screen, controls.get(screen.id), visits.get(screen.id)))
}

// The frame of the view of one frame: at the width of the screen and not of
// the window (`oneSize` places it there), thus an edit made in it is an edit of
// the frame with the same combination on the canvas, at each size of the
// window.
export function oneFrame(screen: ScreenEntry, state: State): FrameEntry {
  return { ...screen, id: frameIdOf(screen.id, state, { one: true }), screenId: screen.id, state, kind: 'one' }
}

// The entry of a frame from its id, for a part that has the id only; undefined
// when its screen is not in the list. The id does not say why the frame is on
// the canvas, thus there is no `kind` and no `pin`: `shownFrames` has them.
export function frameEntryOf<S extends { id: string; width: number }>(
  screens: readonly S[],
  frameId: string,
): (S & Pick<FrameEntry, 'screenId' | 'state'>) | undefined {
  const { screenId, state, width } = framePartsOf(frameId)
  const screen = screens.find((entry) => entry.id === screenId)
  if (!screen) return undefined
  return { ...screen, id: frameId, screenId, state, width: width ?? screen.width }
}

// The pages of the frames of one screen, by the id of the frame.
export type FramePages = ReadonlyMap<string, FramePage>

// The frame where a comment or another edit of a screen is at home: one that
// shows its combination (`showsEdit`), at its width when there is one, else the
// main frame (`screen.id`). `frames` are the frames that the canvas shows.
export function homeFrame(
  edit: { width: number; controls?: State },
  screenId: string,
  frames: readonly Pick<FrameEntry, 'id' | 'screenId' | 'width'>[],
  pages: FramePages | undefined,
  known: KnownControls | undefined,
): string {
  const same = frames.filter((frame) => frame.screenId === screenId && showsEdit(edit, frame.id, pages?.get(frame.id), known))
  return (same.find((frame) => frame.width === edit.width) ?? same[0])?.id ?? screenId
}
