// The panel of the prototype on the page of the app: plain DOM in a shadow
// root, thus no style of the app changes it and it changes no style of the
// app. It needs no React, because an app can render its own root late or more
// than one.

import { base, screens } from 'virtual:canvas-prototype'
import { controls } from './page.ts'
import { actionHref, panelModel, type PanelInput, type PanelModel, type PanelRow } from './panel-model.ts'
import { watchAddress } from './watch-address.ts'

const css = `
:host { all: initial; }
.panel {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  box-sizing: border-box; max-width: min(360px, calc(100vw - 32px)); max-height: calc(100vh - 32px); overflow: auto;
  display: flex; flex-direction: column; gap: 10px; padding: 10px;
  font: 13px/1.4 system-ui, sans-serif; color: #1c1c1e; background: #ffffff;
  border: 1px solid #d4d4d8; border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.16);
}
.panel[data-closed] { padding: 4px; }
.row { display: flex; flex-direction: column; gap: 4px; }
.name { color: #5c5c66; }
.values, .actions { display: flex; flex-wrap: wrap; gap: 4px; }
button, a, select {
  box-sizing: border-box; min-height: 28px; margin: 0; padding: 4px 10px;
  font: inherit; color: inherit; background: #f1f1f4; border: 1px solid transparent; border-radius: 8px;
  text-decoration: none; cursor: pointer;
}
button:hover, a:hover { background: #e4e4e9; }
button[aria-pressed='true'] { color: #ffffff; background: #1c1c1e; }
button:focus-visible, a:focus-visible, select:focus-visible { outline: 2px solid #1f4fd8; outline-offset: 2px; }
.actions { justify-content: space-between; }
.actions:not(:first-child) { padding-top: 10px; border-top: 1px solid #e4e4e9; }
.ways { display: flex; gap: 4px; }
@media (prefers-color-scheme: dark) {
  .panel { color: #ececf0; background: #1f1f23; border-color: #3a3a40; }
  .name { color: #a0a0aa; }
  button, a, select { background: #2d2d33; }
  button:hover, a:hover { background: #3a3a42; }
  button[aria-pressed='true'] { color: #1c1c1e; background: #ececf0; }
  button:focus-visible, a:focus-visible, select:focus-visible { outline-color: #8fb0ff; }
  .actions:not(:first-child) { border-color: #3a3a40; }
}
@media print { .panel { display: none; } }
`

const closedKey = 'canvas-panel-closed'

function readClosed(): boolean {
  try {
    return localStorage.getItem(closedKey) === '1'
  } catch {
    return false
  }
}

function writeClosed(closed: boolean) {
  try {
    if (closed) localStorage.setItem(closedKey, '1')
    else localStorage.removeItem(closedKey)
  } catch {
    // A blocked storage: the choice holds until the page loads again.
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string>,
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
  node.append(...children)
  return node
}

function rowNode(row: PanelRow): HTMLElement {
  const name = element('span', { class: 'name' }, [row.name])
  if (row.kind === 'list') {
    const select = element(
      'select',
      { 'aria-label': row.name, 'data-control': row.name, 'data-key': row.name },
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

export function mountPanel(mode: PanelInput['mode']) {
  const host = document.createElement('canvas-panel')
  const root = host.attachShadow({ mode: 'open' })
  const read = (): PanelModel | null => panelModel({ mode, controls: controls.controls(), state: controls.state(), place: window.location, screens, base })
  let closed = readClosed()
  // The model that the panel shows, as a text.
  let drawn = ''

  const draw = () => {
    const model = read()
    drawn = JSON.stringify(model)
    // The focus stays on the same control after the panel is drawn again.
    const focused = root.activeElement?.getAttribute('data-key') ?? null
    if (model === null) {
      root.replaceChildren()
      return
    }
    const toggle = element('button', { type: 'button', 'aria-expanded': String(!closed), 'data-key': 'toggle' }, [closed ? 'States' : 'Hide'])
    toggle.addEventListener('click', () => {
      closed = !closed
      writeClosed(closed)
      draw()
    })
    const links = model.actions.map(({ label, title, href }) => {
      const link = element('a', { href, title, 'data-action': label, 'data-key': label }, [label])
      // The link takes the place of the page when the person goes to it: the
      // address can be a new one that the panel does not know yet. On a page
      // that is no screen, Comment leads nowhere, and the panel takes it out.
      const update = () => {
        const now = actionHref(read(), label)
        if (now !== null) link.href = now
        else {
          link.removeAttribute('href')
          plan()
        }
      }
      for (const event of ['pointerdown', 'focus', 'click']) link.addEventListener(event, update)
      return link
    })
    const actions = element('div', { class: 'actions' }, [element('div', { class: 'ways' }, links), toggle])
    const panel = element('div', { class: 'panel', role: 'region', 'aria-label': 'Prototype' }, closed ? [toggle] : [...model.rows.map(rowNode), actions])
    if (closed) panel.setAttribute('data-closed', '')
    root.replaceChildren(element('style', {}, [css]), panel)
    if (focused !== null) {
      for (const node of root.querySelectorAll<HTMLElement>('[data-key]')) if (node.getAttribute('data-key') === focused) node.focus()
    }
  }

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
  controls.subscribe(plan)
  // The ways into the editor name the screen of the address. An address that
  // changes nothing in the panel (an app can write the scroll position there)
  // draws nothing, thus a button stays under the pointer.
  if (mode === 'dev') {
    watchAddress(window, () => {
      if (JSON.stringify(read()) !== drawn) plan()
    })
  }
  draw()
  document.body.append(host)
}
