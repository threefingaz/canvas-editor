// Small helpers of the plain DOM of the panel (`panel.ts`) and of the comment
// layer (`comment/`): a node with its attributes and children, and the sizes
// and places of the boxes in the window.

import type { Point, Size } from './panel-place.ts'

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string>,
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value)
  node.append(...children)
  return node
}

// An icon of its path, on a box of 24 by 24; `dots`: a path of dots, with a
// wider stroke. Its stroke and size come from the styles of its shadow root.
export function iconOf(d: string, dots = false): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', d)
  if (dots) path.setAttribute('stroke-width', '3')
  svg.append(path)
  return svg
}

// The size of the window that a fixed box has, with no scroll bar.
export function viewSize(): Size {
  return { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
}

export function sizeOf(node: Element): Size {
  const { width, height } = node.getBoundingClientRect()
  return { width, height }
}

// The whole size of a box that scrolls: its width, and the height of all its
// content with its borders, also when a `maxHeight` cut its box.
export function wholeSize(node: HTMLElement): Size {
  return { width: sizeOf(node).width, height: node.scrollHeight + node.offsetHeight - node.clientHeight }
}

// A rectangle in the window: its corner and its size.
export type Rect = Point & Size

// The rectangle of a node in the window.
export function rectOf(node: Element): Rect {
  const { x, y, width, height } = node.getBoundingClientRect()
  return { x, y, width, height }
}

// A fixed box at a rectangle of the window.
export function setBox(node: HTMLElement, rect: Rect) {
  node.style.left = `${rect.x}px`
  node.style.top = `${rect.y}px`
  node.style.width = `${rect.width}px`
  node.style.height = `${rect.height}px`
}

// One run of `step` in each animation frame at most: `plan` asks for it,
// `stop` drops a run that waits.
export function frameTask(step: () => void): { plan: () => void; stop: () => void } {
  let frame: number | null = null
  return {
    plan: () => {
      if (frame !== null) return
      frame = requestAnimationFrame(() => {
        frame = null
        step()
      })
    },
    stop: () => {
      if (frame !== null) cancelAnimationFrame(frame)
      frame = null
    },
  }
}
