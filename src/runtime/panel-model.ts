// What the panel of the prototype shows (pure): a switcher for each control of
// the page, and in the dev server the button Comment and the way to the
// canvas, in one of two forms (`panelView`). `panel.ts` draws it.

import { counted } from '../words.ts'
import type { CopyAction } from './comment/agent-copy.ts'
import { declaredState, type Control } from './controls.ts'
import type { PanelForm } from './panel-place.ts'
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

// An action of the panel, by its label. `title`: its tooltip; `name`: the
// accessible name, when it says more than `title`; `count`: a number on the
// button (the comments of the screen; the open changes of all screens), none
// while it is not known.
// - `Comment`: a toggle of the page itself, which comments on the page where it
//   is (no `href`); `pressed`: it is on; `busy`: it goes on, and its part is
//   not loaded yet.
// - `Copy`: a button that copies the sentence for the agent (no `href`);
//   `replied`: a second number, in the color of attention, the changes with a
//   reply of the agent; `off`: the button does nothing now (`title` says why);
//   `said`: the text of a short tooltip above the button after a copy
//   ("Copied"); the button itself keeps its size.
// - `Canvas`: a link into the editor.
export type PanelAction =
  | { label: 'Comment'; title: string; href: null; pressed: boolean; busy?: boolean; count?: number; name?: string }
  | { label: 'Copy'; title: string; href: null; name: string; count?: number; replied?: number; off?: boolean; said?: string }
  | { label: 'Canvas'; title: string; href: string }

// `comments`: the list of the comments of the screen while Comment is on, in
// the dev server; none when the screen has none. `copyFailed`: the sentence
// for the agent after a refused copy, for the person to select.
export type PanelModel = { rows: PanelRow[]; actions: PanelAction[]; comments?: CommentRow[]; copyFailed?: NonNullable<CopyAction['failed']> }

// A comment of the screen in the list of the panel: its text, its quote, the
// combination of the controls where it was made, whether the agent replied,
// and its tooltip (`title`), which has all of them. A click sets the controls
// to its combination (`controlChanges` of `comment/session.ts`).
export type CommentRow = { id: string; text: string; quote: string | null; state: State; combination: string; replied: boolean; title: string }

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
  // The comment mode of the page (`CommentMode`), and the rows of the
  // comments of the screen (`commentRows` of `comment/session.ts`; null while they are not known):
  // the button shows their count.
  comment?: { mode: CommentMode; list: readonly CommentRow[] | null }
  // "Copy for the agent" (`copyAction` of `comment/agent-copy.ts`, which only
  // the dev server loads); no button before it is loaded.
  copy?: CopyAction
}

export const commentTitles = {
  off: 'Comment on this screen for the agent (Alt+C)',
  loading: 'Starting to comment… (Alt+C or Esc to cancel)',
  on: 'Stop commenting (Esc)',
} as const

// The comment mode of the page. Its layer is loaded at the first use, which
// takes a moment in the dev server: the mode is `loading` meanwhile, and goes
// `on` only with the layer, which holds the app from its start. Thus the button
// is pressed exactly while the app is held: a click on the app before that is
// a click of the app, as the button says. A toggle during the load cancels it.
export type CommentMode = 'off' | 'loading' | 'on'

// Null for no panel: a build with no control.
export function panelModel({ mode, controls, state, place, screens, base, comment = { mode: 'off', list: null }, copy }: PanelInput): PanelModel | null {
  const rows = panelRows(controls, state)
  // A build is always `build` (`panelMode`): the rest is of the dev server,
  // and the build has no code of it.
  if (!import.meta.env.DEV || mode === 'build') return rows.length === 0 ? null : { rows, actions: [] }
  const screen = screenAt(screens, place, base)?.id ?? null
  // Only the values of this screen go into the editor.
  const shown = declaredState(state, controls)
  // A comment needs a screen.
  const on = comment.mode === 'on'
  const title = commentTitles[comment.mode]
  const commentAction: PanelAction = {
    label: 'Comment',
    title,
    href: null,
    pressed: on,
    ...(comment.mode === 'loading' ? { busy: true } : {}),
    ...(comment.list === null ? {} : { count: comment.list.length, name: `${title}, ${counted(comment.list.length, 'comment')}` }),
  }
  const list = screen !== null && on && comment.list !== null && comment.list.length > 0 ? { comments: [...comment.list] } : {}
  return {
    rows,
    actions: [
      ...(screen === null ? [] : [commentAction]),
      // The changes of all screens: also on a page that is no screen.
      ...(copy === undefined ? [] : [copyButton(copy)]),
      { label: 'Canvas', title: 'All screens and their states on the canvas', href: editorAddress({ screen, state: shown }) },
    ],
    ...list,
    ...(copy?.failed ? { copyFailed: copy.failed } : {}),
  }
}

function copyButton(copy: CopyAction): PanelAction {
  return {
    label: 'Copy',
    title: copy.title,
    href: null,
    name: copy.label,
    ...(copy.count === undefined ? {} : { count: copy.count }),
    ...(copy.replied === undefined ? {} : { replied: copy.replied }),
    ...(copy.off ? { off: true } : {}),
    ...(copy.said === null ? {} : { said: copy.said }),
  }
}

// The most controls that the bar shows as rows of their own. With more, the
// bar has one button, "States (N)", in their place, thus it keeps one line
// and its actions stay at their place.
export const statesLimit = 2

// The switchers of the open bar: a row for each control (`rows`), or the one
// button of all of them (`states`; its count is the count of the rows).
export type PanelSwitchers = { kind: 'rows'; rows: PanelRow[] } | { kind: 'states'; rows: PanelRow[] }

export function switchersOf(rows: PanelRow[]): PanelSwitchers {
  return rows.length > statesLimit ? { kind: 'states', rows } : { kind: 'rows', rows }
}

// The popover that a view shows, next to its button, with what it shows:
// `states`, the switchers of the button "States (N)"; `copy-failed`, the
// sentence of a refused copy at the button "Copy for the agent", to select by
// hand.
export type ShownPopover = { kind: 'states' } | { kind: 'copy-failed'; failed: NonNullable<PanelModel['copyFailed']> }

// The one popover of the panel that is open, by its kind.
export type PanelPopover = ShownPopover['kind']

// What shows in a form: closed, only the round button that opens the bar;
// open, the bar in one line (the switchers, the actions and the button that
// closes it), the popover that is open, and below the bar the list of the
// comments. `tip`: the short tooltip of a result of a copy ("Copied"), not
// while the popover of a refused copy says it. `toggle` is the name of the
// button that opens or closes the bar, its label and its tooltip.
export type PanelView =
  | { form: 'closed'; toggle: string }
  | {
      form: 'open'
      switchers: PanelSwitchers
      actions: PanelAction[]
      comments: CommentRow[]
      popover: ShownPopover | null
      tip: string | null
      toggle: string
    }

// `statesOpen`: the person opened the popover of the states. It shows only
// while the bar has the button "States (N)": with fewer controls (a new
// address) it is gone, and so it is in the closed form. The popover of a
// refused copy has one source, `copyFailed` of the model: it shows while the
// copy is refused, and in its place the popover of the states does not, thus
// one popover is open at a time.
export function panelView(model: PanelModel, form: PanelForm, statesOpen = false): PanelView {
  if (form === 'closed') return { form, toggle: model.actions.length === 0 ? 'Show the states' : 'Show the prototype panel' }
  const switchers = switchersOf(model.rows)
  const failed = import.meta.env.DEV ? model.copyFailed : undefined
  const popover: ShownPopover | null =
    failed !== undefined ? { kind: 'copy-failed', failed } : statesOpen && switchers.kind === 'states' ? { kind: 'states' } : null
  const said = !import.meta.env.DEV || failed !== undefined ? undefined : model.actions.find((action) => action.label === 'Copy')?.said
  return { form, switchers, actions: model.actions, comments: model.comments ?? [], popover, tip: said ?? null, toggle: 'Hide the panel' }
}

// The native tooltip of the button "Copy for the agent": only for the copy at
// rest, thus it does not show together with the tooltip of a result.
export function copyTitle(action: Extract<PanelAction, { label: 'Copy' }>): string | null {
  return action.said === undefined ? action.title : null
}

// The popover of the panel across the draws (`panel.ts`): `statesOpen`, the
// person opened the popover of the states; `shown`, the popover that the panel
// shows now.
export type PopoverState = { statesOpen: boolean; shown: PanelPopover | null }

// What changes the popover:
// - `states-button`: a click on "States (N)", which opens or closes it;
// - `escape`: Escape while the focus is in the panel (`panelEscape`);
// - `press-outside`: a press outside the panel (`pressedOutside`);
// - `drag`: the start of a drag of the panel;
// - `panel-toggle`: the panel closes (or opens, with no popover).
export type PopoverEvent = { type: 'states-button' | 'escape' | 'press-outside' | 'drag' | 'panel-toggle' }

// The state after an event, and its effects: `dismissCopy`, the refused copy
// is at rest again (`dismissCopy` of the source: a popover of a refused copy
// has its source in the copy state, thus it does not come back at the next
// draw); `focus`, where the focus goes after the draw: the first control of
// the popover (`popover`), the button "States (N)" (`states`) or the button
// "Copy for the agent" (`copy`).
export type PopoverStep = { state: PopoverState; dismissCopy: boolean; focus: 'popover' | 'states' | 'copy' | null }

const closedPopover: PopoverState = { statesOpen: false, shown: null }

// One popover is open at a time. A click on "States (N)" closes the popover
// of the states, else opens it in the place of a refused copy. Escape closes
// the popover and gives the focus back to its button; a press outside, a drag
// and the close of the panel close it and leave the focus where it is. Null:
// the event changes nothing (no popover is open).
export function popoverAfter(state: PopoverState, event: PopoverEvent): PopoverStep | null {
  const dismissCopy = state.shown === 'copy-failed'
  if (event.type === 'states-button') {
    return state.shown === 'states'
      ? { state: closedPopover, dismissCopy: false, focus: 'states' }
      : { state: { statesOpen: true, shown: state.shown }, dismissCopy, focus: 'popover' }
  }
  if (state.shown === null) return null
  const focus = event.type !== 'escape' ? null : state.shown === 'states' ? 'states' : 'copy'
  return { state: closedPopover, dismissCopy, focus }
}

// The popover after a draw that showed `shown`. A popover that is gone (fewer
// controls, the closed form, a refused copy in its place) stays closed: it
// does not open again by itself when the controls come back.
export function popoverDrawn(state: PopoverState, shown: PanelPopover | null): PopoverState {
  return { statesOpen: state.statesOpen && shown === 'states', shown }
}

// A press is outside the panel when its path (`composedPath()`) does not
// have the host of the panel.
export function pressedOutside(path: readonly unknown[], host: unknown): boolean {
  return !path.includes(host)
}

// The focus is in the panel: on a node of its shadow root (`shadowActive`,
// the `activeElement` of the root), or on the body or nowhere
// (`documentActive`), as after a click on a text of the panel that takes no
// focus. A focus in the app, or in the comment layer, is not.
export function focusInPanel(shadowActive: unknown, documentActive: unknown, body: unknown): boolean {
  return shadowActive !== null || documentActive === null || documentActive === body
}

// The events that the panel and the comment layer keep to themselves: they
// stop at their hosts, thus a listener of the app on the document or the
// window does not get them (a press in the panel is no press outside of a
// menu of the app, a key on a button of the panel is no key of the app, a
// focus in the box of a comment is no focus that a dialog of the app takes
// back). A listener of the app in the capture phase still gets them: a part
// of the tool cannot stop an event before its own buttons get it.
// A paste, a copy and a cut in the box of a comment are no paste of the app.
export const panelEvents: readonly string[] = [
  'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerover', 'pointerout',
  'mousedown', 'mouseup', 'mousemove', 'mouseover', 'mouseout',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel',
  'keydown', 'keyup', 'keypress', 'focusin', 'focusout', 'input', 'change',
  'paste', 'copy', 'cut',
]

// A key of the comment mode, by the key on the keyboard (`event.code`), thus
// each layout has it: Alt+C turns the mode on and off (`toggle`), Escape
// leaves it (`leave`). The panel takes Escape through `escapeKey` and
// `panelEscape`; `leave` is for the hold of the mode (`comment/block.ts`),
// which lets each key of the mode go on to the panel. A key of a composition
// of a text is none, and so is a held key that repeats (`repeat`): a held
// Alt+C would turn the mode on and off, and a held Escape would leave the
// mode after it closed a box. In a field that takes a text (`editable`)
// Alt+C is no toggle: Option+C types a letter there on a Mac (ç, ć).
export type KeyLike = {
  code: string
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  isComposing?: boolean
  repeat?: boolean
  editable?: boolean
}

export function commentKey(event: KeyLike): 'toggle' | 'leave' | null {
  if (event.isComposing || event.repeat || event.ctrlKey || event.metaKey) return null
  if (event.code === 'KeyC' && event.altKey && !event.shiftKey) return event.editable ? null : 'toggle'
  if (escapeKey(event)) return 'leave'
  return null
}

// Escape with no modifier, not of a composition and not held. The build has
// it too (the popover of the states), with none of the keys of the comment
// mode.
export function escapeKey(event: Omit<KeyLike, 'code'>): boolean {
  return event.key === 'Escape' && !event.isComposing && !event.repeat && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
}

// What Escape does, in this order: it closes the open popover of the panel
// while the focus is in the panel (`popover`, `focusInPanel`: a focus in the
// app, as in a modal that a switcher opened, keeps its Escape), else it is a
// key of the comment mode while the mode is not off (`comment`: the layer
// closes what it has open, else the mode ends), else nothing.
export function panelEscape(popover: PanelPopover | null, commentActive: boolean, inPanel: boolean): 'popover' | 'comment' | null {
  if (popover !== null && inPanel) return 'popover'
  return commentActive ? 'comment' : null
}

// The node of a key event that types a text there: a text field, a text
// area, an element that the person can edit. A plain object in a test.
export type KeyTarget = { tagName?: string; type?: string; isContentEditable?: boolean }

const noTextInputs: ReadonlySet<string> = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'])

export function takesText(node: KeyTarget | null): boolean {
  if (node === null) return false
  if (node.isContentEditable === true) return true
  const tag = node.tagName?.toLowerCase()
  if (tag === 'textarea') return true
  return tag === 'input' && !noTextInputs.has((node.type ?? 'text').toLowerCase())
}

// The fields of a key event that `commentKey` reads, with the node that has
// the focus: the first node of its path, also inside a shadow root.
export function keyOf(event: KeyLike & { composedPath: () => readonly unknown[] }): KeyLike {
  const { code, key, altKey, ctrlKey, metaKey, shiftKey, isComposing, repeat } = event
  const node = (event.composedPath()[0] ?? null) as KeyTarget | null
  return { code, key, altKey, ctrlKey, metaKey, shiftKey, isComposing, repeat, editable: takesText(node) }
}
