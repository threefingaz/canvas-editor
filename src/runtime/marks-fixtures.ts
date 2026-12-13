// A page of plain objects for the marks of the runtime: the tests of the
// runtime write them, and the tests of the editor read them.

import { markError, markPrototype, markReady } from './marks.ts'

export function markedPage() {
  const attributes = new Map<string, string>()
  const added: Comment[] = []
  const root = {
    getAttribute: (name: string) => attributes.get(name) ?? null,
    hasAttribute: (name: string) => attributes.has(name),
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  }
  const document = {
    documentElement: root,
    body: { append: (node: Comment) => void added.push(node) },
    createComment: (text: string) => {
      const node = { data: text, remove: () => void added.splice(added.indexOf(node), 1) } as Comment
      return node
    },
  }
  return {
    root,
    // The nodes that the marks put into the body.
    added,
    prototype: () => markPrototype(root),
    ready: (screen: string) => markReady(document, screen),
    error: (text: string | null) => markError(root, text),
  }
}
