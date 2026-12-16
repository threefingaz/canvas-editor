// The panel of the prototype on the page of the app: plain DOM in a shadow
// root, thus no style of the app changes it and it changes no style of the
// app. It needs no React, because an app can render its own root late or more
// than one.

import { base, screens } from 'virtual:canvas-prototype'
import type { PanelSource } from './comment/panel-source.ts'
import { element, iconOf, rectOf, sizeOf, viewSize, wholeSize } from './dom.ts'
import { controls } from './page.ts'
import { dark, light } from './palette.ts'
import {
  actionHref,
  commentKey,
  copyTitle,
  escapeKey,
  focusInPanel,
  keyOf,
  panelEscape,
  panelEvents,
  panelModel,
  panelView,
  popoverAfter,
  popoverDrawn,
  pressedOutside,
  type CommentRow,
  type PanelInput,
  type PanelAction,
  type PanelModel,
  type PanelRow,
  type PopoverEvent,
  type PopoverState,
  type PopoverStep,
} from './panel-model.ts'
import {
  dragHandle,
  dragStarts,
  draggedTo,
  firstState,
  onScrollbar,
  parseState,
  placeOf,
  popoverPlace,
  positionOf,
  pressEnd,
  type PanelState,
  type Point,
  type Position,
} from './panel-place.ts'
import { screenAt } from './route.ts'
import { watchAddress } from './watch-address.ts'

const css = `
:host { all: initial; }
.panel {
  position: fixed; left: 0; top: 0; z-index: 2147483647;
  /* Its own width, whatever its place: the place is computed from the size. */
  width: max-content; box-sizing: border-box; font: 13px/1.4 system-ui, sans-serif; color: ${light.text}; background: ${light.surface};
  border: 1px solid ${light.line}; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
  user-select: none; -webkit-user-select: none;
}
.panel[data-form='closed'] { padding: 3px; border-radius: 999px; }
/* A column: the bar in one line, and below it the list of the comments. */
.panel[data-form='open'] {
  display: flex; flex-direction: column; gap: 6px; padding: 6px;
  max-width: min(720px, calc(100vw - 16px)); max-height: calc(100vh - 16px); overflow: auto; border-radius: 12px;
}
.bar { display: flex; flex-wrap: nowrap; align-items: center; gap: 8px; min-width: 0; }
.grip { display: flex; flex: none; align-items: center; justify-content: center; width: 14px; height: 28px; color: ${light.faint}; cursor: grab; touch-action: none; }
.panel[data-dragging], .panel[data-dragging] * { cursor: grabbing; }
/* Only the switchers scroll sideways on a narrow window: the actions keep
   their size and their place at the end. The padding keeps the outline of
   a focus inside the part that scrolls. */
.switchers {
  display: flex; flex: 0 1 auto; align-items: center; gap: 8px; min-width: 0;
  margin: -3px; padding: 3px; overflow-x: auto; overflow-y: hidden; scrollbar-width: thin;
}
.row { display: flex; flex: none; align-items: center; gap: 6px; }
.name { color: ${light.muted}; white-space: nowrap; }
.values, .actions { display: flex; flex: none; flex-wrap: nowrap; gap: 2px; }
.switchers + .actions { padding-left: 8px; border-left: 1px solid ${light.divider}; }
.bar > .icon { flex: none; }
.states { display: inline-flex; flex: none; align-items: center; gap: 6px; padding: 4px 10px 4px 8px; white-space: nowrap; }
/* The popover of the panel: a child of the panel, placed in the window next
   to its button (\`popoverPlace\`), out of the part of the panel that scrolls.
   Its own width, whatever its place: the place is computed from the size. */
.popover {
  position: fixed; left: 0; top: 0; z-index: 1; display: flex; flex-direction: column; gap: 6px;
  width: max-content; max-width: calc(100vw - 16px); max-height: calc(100vh - 16px); box-sizing: border-box; padding: 8px; overflow: auto;
  background: ${light.surface}; border: 1px solid ${light.line}; border-radius: 10px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
}
.popover .row { justify-content: space-between; gap: 12px; }
button, a, select {
  box-sizing: border-box; min-height: 28px; margin: 0; padding: 4px 10px;
  font: inherit; color: inherit; background: ${light.button}; border: 1px solid transparent; border-radius: 8px;
  text-decoration: none; cursor: pointer;
}
.icon { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 28px; padding: 0; }
.panel[data-form='closed'] .icon { width: 36px; height: 36px; border-radius: 999px; touch-action: none; }
svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
button:hover, a:hover { background: ${light.hover}; }
button[aria-pressed='true'] { color: ${light.onStrong}; background: ${light.strong}; }
button:focus-visible, a:focus-visible, select:focus-visible { outline: 2px solid ${light.focus}; outline-offset: 2px; }
@media (prefers-color-scheme: dark) {
  .panel { color: ${dark.text}; background: ${dark.surface}; border-color: ${dark.line}; }
  .name, .grip { color: ${dark.muted}; }
  button, a, select { background: ${dark.button}; }
  button:hover, a:hover { background: ${dark.hover}; }
  button[aria-pressed='true'] { color: ${dark.onStrong}; background: ${dark.strong}; }
  button:focus-visible, a:focus-visible, select:focus-visible { outline-color: ${dark.focus}; }
  .switchers + .actions { border-color: ${dark.divider}; }
  .popover { background: ${dark.surface}; border-color: ${dark.line}; }
}
@media print { .panel { display: none; } }
`

// The counts on the actions, the list of the comments of the screen, and
// "Copy for the agent" (the badge of the changes with a reply in the color of
// attention, a button that is off, the short tooltip of a result, the popover
// of a refused copy with the sentence that one click selects, and the status
// for a screen reader): only the dev server has them.
const devCss = `
.count {
  position: absolute; top: -5px; right: -5px; box-sizing: border-box; min-width: 16px; height: 16px; padding: 0 4px;
  font-size: 10px; line-height: 16px; text-align: center; color: #ffffff; background: ${light.focus}; border-radius: 999px;
}
.comments {
  display: flex; flex-direction: column; gap: 2px; max-height: 200px; margin: 0; padding: 6px 0 0;
  overflow: auto; list-style: none; border-top: 1px solid ${light.divider};
}
.comments button { display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 26px; text-align: left; background: transparent; }
.comments button:hover { background: ${light.button}; }
.comment-text { flex: 1; min-width: 0; max-width: 420px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.comment-state { flex: none; font-size: 11px; color: ${light.muted}; white-space: nowrap; }
.comment-replied { flex: none; font-size: 11px; color: ${light.attention}; white-space: nowrap; }
.count.replied { top: auto; bottom: -5px; background: ${light.attention}; }
/* The tooltip of a result of a copy: placed in the window at its button, as
   a popover (\`popoverPlace\`), with no pointer. */
.copy-tip {
  position: fixed; left: 0; top: 0; z-index: 1; padding: 3px 8px; font-size: 12px; white-space: nowrap; pointer-events: none;
  color: ${light.onStrong}; background: ${light.strong}; border-radius: 6px;
}
button[aria-disabled='true'] { color: ${light.faint}; cursor: default; }
button[aria-disabled='true']:hover { background: ${light.button}; }
.failed { max-width: 420px; margin: 0; padding: 2px; user-select: text; -webkit-user-select: text; }
.sentence { user-select: all; -webkit-user-select: all; font-family: ui-monospace, monospace; }
.status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@media (prefers-color-scheme: dark) {
  .comments { border-color: ${dark.divider}; }
  .comments button { background: transparent; }
  .comments button:hover { background: ${dark.button}; }
  .comment-state { color: ${dark.muted}; }
  .comment-replied { color: ${dark.attention}; }
  .count.replied { background: ${dark.attention}; }
  button[aria-disabled='true'] { color: ${dark.faint}; }
  button[aria-disabled='true']:hover { background: ${dark.button}; }
  .copy-tip { color: ${dark.onStrong}; background: ${dark.strong}; }
}
`

// The styles of the panel; a build has only the first part.
const panelCss = import.meta.env.DEV ? css + devCss : css

// The paths of the icons, on a box of 24 by 24.
const icons = {
  open: 'M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
  close: 'M6 12h12',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
} as const

// The icons of the actions, which only the dev server has.
const actionIcons = {
  Comment: 'M4 5h16v11H10l-6 4z',
  Canvas: 'M3 4h7v7H3zM14 4h7v7h-7zM3 14h7v6H3zM14 14h7v6h-7z',
} as const

function icon(name: keyof typeof icons): SVGSVGElement {
  return iconOf(icons[name], name === 'grip')
}

const stateKey = 'canvas-panel'

// The form and the place of the panel. A blocked storage keeps them until the
// page loads again.
function readState(): PanelState {
  try {
    return parseState(localStorage.getItem(stateKey)) ?? firstState
  } catch {
    return firstState
  }
}

function writeState(state: PanelState) {
  try {
    localStorage.setItem(stateKey, JSON.stringify(state))
  } catch {
    // A blocked storage: the state holds until the page loads again.
  }
}

function rowNode(row: PanelRow): HTMLElement {
  const name = element('span', { class: 'name' }, [row.name])
  if (row.kind === 'list') {
    const select = element(
      'select',
      // Its key is an array, as the key of a button of a value: a control
      // named as an action ("Copy") is no action.
      { 'aria-label': row.name, 'data-control': row.name, 'data-key': JSON.stringify([row.name]) },
      row.values.map((value) => element('option', { value, ...(value === row.value ? { selected: '' } : {}) }, [value])),
    )
    select.addEventListener('change', () => controls.set(row.name, select.value))
    return element('div', { class: 'row' }, [name, select])
  }
  const buttons = row.values.map((value) => {
    const button = element(
      'button',
      { type: 'button', 'aria-pressed': String(value === row.value), 'data-control': row.name, 'data-key': JSON.stringify([row.name, value]) },
      [value],
    )
    button.addEventListener('click', () => controls.set(row.name, value))
    return button
  })
  return element('div', { class: 'row' }, [name, element('div', { class: 'values', role: 'group', 'aria-label': row.name }, buttons)])
}

// The buttons of the floating parts of the panel: each popover and the
// tooltip of a copy has `data-anchor` with the selector of its button. The
// key of "States (N)" is its own: the key of a control is an array.
const anchors = { states: '[data-key="states"]', copy: '[data-action="Copy"]' } as const

// The parts of the panel that a draw, a scroll and the focus look for.
const selectors = { popover: '[data-popover]', switchers: '[data-switchers]' } as const

// The popover of the states: its id (the button controls it) and its name.
const statesId = 'canvas-states'
const statesName = 'The states of the screen'

// The one button of the switchers from `statesLimit` controls on, in the
// place of their rows: the bar keeps one line. It opens and closes the
// popover of the states (`onClick`).
function statesNode(count: number, open: boolean, onClick: () => void): HTMLElement {
  const button = element(
    'button',
    {
      type: 'button',
      class: 'states',
      title: statesName,
      'aria-haspopup': 'dialog',
      'aria-expanded': String(open),
      ...(open ? { 'aria-controls': statesId } : {}),
      'data-key': 'states',
    },
    [icon('open'), element('span', {}, [`States (${count})`])],
  )
  button.addEventListener('click', onClick)
  return button
}

// The popover of the states: a row of each control, as the bar has them. A
// press in it is its own (`data-own-press`): it never drags the panel.
function statesPopover(rows: PanelRow[]): HTMLElement {
  return element(
    'div',
    {
      class: 'popover',
      id: statesId,
      role: 'dialog',
      'aria-label': statesName,
      'data-popover': 'states',
      'data-anchor': anchors.states,
      'data-own-press': '',
    },
    rows.map(rowNode),
  )
}

// A number on a button, hidden from a screen reader: the name of the button
// says it.
function badge(count: number | undefined, attributes: Record<string, string> = {}): HTMLElement[] {
  return count === undefined || count === 0 ? [] : [element('span', { class: 'count', 'aria-hidden': 'true', ...attributes }, [String(count)])]
}

type Drag = { pointer: number; from: Point; start: Position; moving: boolean }

// The part of the panel that only the dev server has (`comment/panel-source.ts`:
// the comment session and its layer, the request file of the screen, "Copy for
// the agent"), loaded when the panel mounts. In a build each
// `if (import.meta.env.DEV)` block is gone, thus the build has none of its
// modules (`tools/single-file.test.ts`).
type SourceModule = typeof import('./comment/panel-source.ts')

function loadSource(): Promise<SourceModule> | null {
  if (import.meta.env.DEV) return import('./comment/panel-source.ts')
  return null
}

export function mountPanel(mode: PanelInput['mode']) {
  const host = document.createElement('canvas-panel')
  const root = host.attachShadow({ mode: 'open' })
  // The events of the panel are its own (`panelEvents`).
  for (const type of panelEvents) host.addEventListener(type, (event) => event.stopPropagation())
  const screenNow = () => screenAt(screens, window.location, base)
  // The part of the dev server, once it is loaded. An action of it before
  // then waits for it; after a load that failed (the dev server restarts),
  // the next action loads it again.
  let source: PanelSource | null = null
  let sourceReady: Promise<PanelSource | null> | null = null
  let startSource = () => {}
  const withSource = (act: (loaded: PanelSource) => void) => {
    if (source !== null) {
      act(source)
      return
    }
    startSource()
    void sourceReady?.then((loaded) => {
      if (loaded !== null) act(loaded)
    })
  }
  const read = (): PanelModel | null =>
    panelModel({
      mode,
      controls: controls.controls(),
      state: controls.state(),
      place: window.location,
      screens,
      base,
      ...(import.meta.env.DEV && source !== null ? source.input() : {}),
    })
  let state = readState()
  // The popover of the panel (`popoverAfter`): the popover of the states
  // stays open across the draws, until a click on its button, Escape, a press
  // outside the panel, a drag of the panel, the closed form or fewer controls
  // (`panelView`).
  let popover: PopoverState = { statesOpen: false, shown: null }
  // The model that the panel shows, as a text.
  let drawn = ''
  let panel: HTMLElement | null = null
  // What a screen reader announces after a copy. It stays in the shadow root
  // across the draws: a live region that is new each time says nothing.
  // "Copy for the agent" and its styles are of the dev server only: each part
  // of it is inside a literal `if (import.meta.env.DEV)`, thus a build has
  // none of it.
  const status = import.meta.env.DEV ? element('span', { class: 'status', role: 'status', 'data-copy-status': '' }) : null
  const style = element('style', {}, [panelCss])
  let drag: Drag | null = null
  // A draw that waits for the end of a drag: a new node would lose the pointer.
  let held = false
  // The click of the release of a drag does nothing.
  let dragged = false

  // The controls of a screen mount one after another: one draw for them.
  let planned = false
  const plan = () => {
    if (planned) return
    planned = true
    queueMicrotask(() => {
      planned = false
      draw()
    })
  }

  // The popover and the tooltip of a copy next to their buttons, in the
  // window (`data-anchor`): after the panel is placed, at each step of a drag,
  // and at a scroll of the panel or of its switchers, which moves the button.
  // The size of a part is its whole size (`wholeSize`: also when its room cut
  // it), and its room is its `maxHeight`.
  const placeFloating = (node: HTMLElement) => {
    for (const part of node.querySelectorAll<HTMLElement>('[data-anchor]')) {
      const button = node.querySelector(part.getAttribute('data-anchor') ?? '')
      if (button === null) continue
      const at = popoverPlace(rectOf(button), wholeSize(part), viewSize())
      part.style.left = `${at.left}px`
      part.style.top = `${at.top}px`
      part.style.maxHeight = `${at.maxHeight}px`
    }
  }

  // The panel at its place, after a draw, a new size of it or of the window,
  // and its popover next to its button.
  const place = () => {
    if (panel === null || drag?.moving) return
    const { left, top } = positionOf(state.place, sizeOf(panel), viewSize())
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
    placeFloating(panel)
  }
  const resized = new ResizeObserver(place)
  window.addEventListener('resize', place)

  const setState = (next: PanelState) => {
    state = next
    writeState(state)
  }

  const end = (pointer: number) => {
    if (drag === null || drag.pointer !== pointer) return
    const moved = drag.moving
    drag = null
    panel?.removeAttribute('data-dragging')
    if (moved && panel !== null) {
      const left = parseFloat(panel.style.left) || 0
      const top = parseFloat(panel.style.top) || 0
      setState({ ...state, place: placeOf({ left, top }, sizeOf(panel), viewSize()) })
      dragged = true
      setTimeout(() => {
        dragged = false
      }, 0)
    }
    const after = pressEnd(moved, held)
    held = false
    if (after === 'draw') draw()
    // The click of the press comes in the same task as its release.
    else if (after === 'later') setTimeout(draw, 0)
    else place()
  }

  // A press on the grip, on the round button or on the bar itself moves the
  // panel when it goes `dragThreshold` or more; a part that keeps its own
  // press (`dragHandle`: a switcher, a link, the list of the comments, a
  // popover) does not.
  const listen = (node: HTMLElement) => {
    node.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary || drag !== null) return
      const handle = dragHandle<Element>(event.target instanceof Element ? event.target : null, node)
      if (handle === null) return
      // A press on the scroll bar of the switchers, or of the panel itself on
      // a short window, scrolls them.
      const scrolls = event.target instanceof Element && (event.target === node || event.target.matches(selectors.switchers))
      if (scrolls && onScrollbar({ x: event.offsetX, y: event.offsetY }, event.target)) return
      const { left, top } = node.getBoundingClientRect()
      drag = { pointer: event.pointerId, from: { x: event.clientX, y: event.clientY }, start: { left, top }, moving: false }
      // The capture on the node that was pressed keeps the click of a button.
      handle.setPointerCapture(event.pointerId)
    })
    node.addEventListener('pointermove', (event) => {
      if (drag === null || drag.pointer !== event.pointerId) return
      const to = { x: event.clientX, y: event.clientY }
      if (!drag.moving && !dragStarts(drag.from, to)) return
      if (!drag.moving && change({ type: 'drag' }) !== null) {
        // A drag closes the popover. The panel draws again at its end: a new
        // node now would lose the pointer.
        node.querySelector(selectors.popover)?.remove()
        node.querySelector(anchors.states)?.setAttribute('aria-expanded', 'false')
        held = true
      }
      drag.moving = true
      node.setAttribute('data-dragging', '')
      const { left, top } = draggedTo(drag.start, drag.from, to, sizeOf(node), viewSize())
      node.style.left = `${left}px`
      node.style.top = `${top}px`
      placeFloating(node)
    })
    node.addEventListener('pointerup', (event) => end(event.pointerId))
    node.addEventListener('pointercancel', (event) => end(event.pointerId))
    node.addEventListener('lostpointercapture', (event) => end(event.pointerId))
    node.addEventListener(
      'click',
      (event) => {
        if (!dragged) return
        event.preventDefault()
        event.stopPropagation()
      },
      true,
    )
  }

  // The button Comment, a toggle of the page itself, with the count of the
  // comments of the screen.
  const commentNode = (action: Extract<PanelAction, { label: 'Comment' }>, attributes: Record<string, string>): HTMLElement => {
    const button = element(
      'button',
      {
        type: 'button',
        ...attributes,
        'aria-pressed': String(action.pressed),
        ...(action.busy ? { 'aria-busy': 'true' } : {}),
        ...(action.name === undefined ? {} : { 'aria-label': action.name }),
      },
      [iconOf(actionIcons.Comment), ...badge(action.count)],
    )
    button.addEventListener('click', () => withSource((loaded) => loaded.toggle()))
    return button
  }

  // The button "Copy for the agent": the count of the open changes of all
  // screens, the count of the ones with a reply, and the result of a copy as
  // its icon. It adds no text, thus it keeps its size in each state: the
  // result is a short tooltip (`copyTip`), and its native tooltip is only for
  // the copy at rest, thus the two do not show together: its `attributes`
  // have no title.
  const copyNode = (action: Extract<PanelAction, { label: 'Copy' }>, attributes: Record<string, string>): HTMLElement => {
    const title = copyTitle(action)
    const button = element(
      'button',
      { type: 'button', ...attributes, ...(title === null ? {} : { title }), 'aria-label': action.name, ...(action.off ? { 'aria-disabled': 'true' } : {}) },
      [
        iconOf(source?.copyIcon() ?? ''),
        ...badge(action.count, { 'data-copy-count': '' }),
        ...(action.replied === undefined ? [] : [element('span', { class: 'count replied', 'aria-hidden': 'true', 'data-copy-replied': '' }, [String(action.replied)])]),
      ],
    )
    // Off, it keeps its tooltip, which says why. With the popover of a
    // refused copy open, a click copies again.
    button.addEventListener('click', () => {
      if (!action.off) source?.copy()
    })
    return button
  }

  // The link into the editor. It takes the place of the page when the person
  // goes to it: the address can be a new one that the panel does not know
  // yet. A page with no such link draws the panel again.
  const canvasNode = (action: Extract<PanelAction, { label: 'Canvas' }>, attributes: Record<string, string>): HTMLElement => {
    const link = element('a', { href: action.href, draggable: 'false', ...attributes }, [iconOf(actionIcons.Canvas)])
    const update = () => {
      const now = actionHref(read(), 'Canvas')
      if (now !== null) link.href = now
      else {
        link.removeAttribute('href')
        plan()
      }
    }
    for (const event of ['pointerdown', 'focus', 'click']) link.addEventListener(event, update)
    return link
  }

  // The tooltip of a result of a copy ("Copied"), above its button (below it
  // when the panel is in the top half of the window). A screen reader hears
  // the status line instead.
  const copyTip = (said: string): HTMLElement =>
    element('span', { class: 'copy-tip', 'aria-hidden': 'true', 'data-copy-tip': '', 'data-anchor': anchors.copy }, [said])

  // The popover of a refused copy at its button: the text and the sentence,
  // which one click selects, to give it by hand.
  const copyFailedPopover = (failed: NonNullable<PanelModel['copyFailed']>): HTMLElement =>
    element('div', { class: 'popover', role: 'dialog', 'aria-label': 'Not copied', 'data-popover': 'copy-failed', 'data-anchor': anchors.copy, 'data-copy-failed': '', 'data-own-press': '' }, [
      element('p', { class: 'failed' }, [`${failed.text} `, element('span', { class: 'sentence' }, [failed.sentence])]),
    ])

  // A row of the list of the comments of the screen.
  const rowOfComment = (row: CommentRow): HTMLElement => {
    const parts: Node[] = [element('span', { class: 'comment-text' }, [row.text]), element('span', { class: 'comment-state' }, [row.combination])]
    if (row.replied) parts.push(element('span', { class: 'comment-replied' }, ['Replied']))
    const button = element('button', { type: 'button', title: row.title, 'data-key': `comment:${row.id}`, 'data-comment-row': row.id }, parts)
    button.addEventListener('click', () => source?.openRow(row))
    return element('li', {}, [button])
  }

  const draw = () => {
    if (drag !== null) {
      held = true
      return
    }
    const model = read()
    drawn = JSON.stringify(model)
    // The focus stays on the same control after the panel is drawn again.
    const focused = root.activeElement?.getAttribute('data-key') ?? null
    resized.disconnect()
    if (import.meta.env.DEV && status !== null) {
      const said = source?.status() ?? ''
      if (status.textContent !== said) status.textContent = said
    }
    const view = model === null ? null : panelView(model, state.form, popover.statesOpen)
    popover = popoverDrawn(popover, view?.form === 'open' ? (view.popover?.kind ?? null) : null)
    if (view === null) {
      panel?.remove()
      panel = null
      return
    }
    const toggle = element(
      'button',
      { type: 'button', class: 'icon', title: view.toggle, 'aria-label': view.toggle, 'aria-expanded': String(view.form === 'open'), 'data-key': 'toggle' },
      [icon(view.form === 'open' ? 'close' : 'open')],
    )
    if (view.form === 'closed') toggle.setAttribute('data-drag', '')
    toggle.addEventListener('click', () => {
      // A closed panel closes its popover: a refused copy is at rest again.
      change({ type: 'panel-toggle' })
      setState({ ...state, form: state.form === 'open' ? 'closed' : 'open' })
      draw()
    })
    let children: Node[] = [toggle]
    if (view.form === 'open') {
      // A build has no action (`panelModel`): no code of them goes into it.
      const links = !import.meta.env.DEV
        ? []
        : view.actions.map((action) => {
            const attributes = { class: 'icon', 'aria-label': action.title, 'data-action': action.label, 'data-key': action.label }
            switch (action.label) {
              case 'Comment':
                return commentNode(action, { ...attributes, title: action.title })
              case 'Copy':
                return copyNode(action, attributes)
              case 'Canvas':
                return canvasNode(action, { ...attributes, title: action.title })
            }
          })
      const grip = element('span', { class: 'grip', title: 'Move the panel', 'data-drag': '' }, [icon('grip')])
      const switcherNodes =
        view.switchers.kind === 'states'
          ? [statesNode(view.switchers.rows.length, view.popover?.kind === 'states', () => act({ type: 'states-button' }))]
          : view.switchers.rows.map(rowNode)
      const popoverNodes =
        view.popover?.kind === 'states'
          ? [statesPopover(view.switchers.rows)]
          : import.meta.env.DEV && view.popover?.kind === 'copy-failed'
            ? [copyFailedPopover(view.popover.failed)]
            : []
      const tip = !import.meta.env.DEV || view.tip === null ? [] : [copyTip(view.tip)]
      const scroller = switcherNodes.length === 0 ? [] : [element('div', { class: 'switchers', 'data-switchers': '' }, switcherNodes)]
      const actions = links.length === 0 ? [] : [element('div', { class: 'actions' }, links)]
      const list =
        !import.meta.env.DEV || view.comments.length === 0 ? [] : [element('ul', { class: 'comments', 'aria-label': 'The comments of the screen', 'data-own-press': '' }, view.comments.map(rowOfComment))]
      // The popover right after the bar, thus the keys of the focus go from
      // its button into it and out of it to the list.
      children = [element('div', { class: 'bar' }, [grip, ...scroller, ...actions, toggle]), ...popoverNodes, ...list, ...tip]
    }
    const next = element('div', { class: 'panel', role: 'region', 'aria-label': 'Prototype', 'data-form': view.form }, children)
    listen(next)
    // A scroll of the panel (a short window) or of its switchers moves the
    // buttons of its floating parts. A scroll does not bubble: the capture
    // phase sees the scroll of each part. A scroll in a popover moves none.
    next.addEventListener(
      'scroll',
      (event) => {
        if (event.target instanceof Element && event.target.closest(selectors.popover) !== null) return
        placeFloating(next)
      },
      true,
    )
    // The switchers that scroll sideways, and the popover, keep their scroll
    // across the draws.
    const scrolled = panel?.querySelector(selectors.switchers)?.scrollLeft ?? 0
    const scrolledDown = panel?.querySelector(selectors.popover)?.scrollTop ?? 0
    if (panel === null) root.replaceChildren(style, next, ...(status === null ? [] : [status]))
    else panel.replaceWith(next)
    panel = next
    place()
    const liveSwitchers = panel.querySelector(selectors.switchers)
    if (liveSwitchers !== null) liveSwitchers.scrollLeft = scrolled
    const livePopover = panel.querySelector(selectors.popover)
    if (livePopover !== null) livePopover.scrollTop = scrolledDown
    resized.observe(panel)
    if (livePopover !== null) resized.observe(livePopover)
    if (focused !== null) {
      for (const node of root.querySelectorAll<HTMLElement>('[data-key]')) if (node.getAttribute('data-key') === focused) node.focus()
    }
  }

  // A change of the popover (`popoverAfter`): its state, and a refused copy
  // at rest again. Null when the event changes nothing.
  function change(event: PopoverEvent): PopoverStep | null {
    const step = popoverAfter(popover, event)
    if (step === null) return null
    popover = step.state
    if (step.dismissCopy) source?.dismissCopy()
    return step
  }

  // A change of the popover, drawn, and the focus where it goes: into the
  // popover that opened, or back to the button of the one that closed.
  function act(event: PopoverEvent) {
    const step = change(event)
    if (step === null) return
    draw()
    if (panel === null || step.focus === null) return
    const target = step.focus === 'popover' ? `${selectors.popover} button, ${selectors.popover} select` : anchors[step.focus]
    panel.querySelector<HTMLElement>(target)?.focus()
  }

  // A press outside the panel closes its popover. A listener of the window in
  // the capture phase, made at the mount: it runs before the hold of the
  // comment mode, which stops each press of the app. It never stops the
  // press, thus the press does what it does (with Comment on, it also picks
  // the element under it).
  window.addEventListener(
    'pointerdown',
    (event) => {
      if (popover.shown !== null && pressedOutside(event.composedPath(), host)) act({ type: 'press-outside' })
    },
    true,
  )

  // Escape closes the popover first while the focus is in the panel
  // (`panelEscape`), also in a build; in the dev server it is then a key of
  // the comment mode, with Alt+C. One listener of the window in the capture
  // phase: before a listener of the app, and before the panel keeps the
  // events of its buttons. Alt+C loses its default, outside a field that
  // takes a text (`commentKey`).
  window.addEventListener(
    'keydown',
    (event) => {
      if (escapeKey(event)) {
        const active = import.meta.env.DEV && screenNow() !== null && (source?.active() ?? false)
        const step = panelEscape(popover.shown, active, focusInPanel(root.activeElement, document.activeElement, document.body))
        if (step === null) return
        event.preventDefault()
        event.stopImmediatePropagation()
        if (step === 'popover') act({ type: 'escape' })
        else if (import.meta.env.DEV) withSource((loaded) => loaded.leave())
        return
      }
      if (import.meta.env.DEV) {
        if (commentKey(keyOf(event)) !== 'toggle' || screenNow() === null) return
        event.preventDefault()
        event.stopImmediatePropagation()
        withSource((loaded) => loaded.toggle())
      }
    },
    true,
  )

  controls.subscribe(plan)
  if (import.meta.env.DEV) {
    startSource = () => {
      sourceReady ??=
        loadSource()?.then(
          ({ startPanelSource }) => {
            source = startPanelSource({
              host,
              controls,
              screen: screenNow,
              changed: plan,
              hovered: () => panel?.matches(':hover') ?? false,
              fetch: window.fetch.bind(window),
              clipboard: () => navigator.clipboard as Clipboard | undefined,
            })
            plan()
            return source
          },
          (error: unknown) => {
            sourceReady = null
            console.error('The part of the panel of the dev server did not load', error)
            return null
          },
        ) ?? null
    }
    startSource()
    // The ways into the editor name the screen of the address. An address
    // that changes nothing in the panel (an app can write the scroll position
    // there) draws nothing, thus a button stays under the pointer.
    watchAddress(window, () => {
      source?.addressChanged()
      if (JSON.stringify(read()) !== drawn) plan()
    })
  }

  // The panel is in the document before its first draw, which measures it.
  document.body.append(host)
  draw()
}
