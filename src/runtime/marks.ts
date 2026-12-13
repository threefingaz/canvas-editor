// The marks of the runtime on the root element of the page, which the editor
// reads in a frame. The functions here are the only ones that write them.

// The error of a screen that cannot be loaded or rendered: its text
// (`RenderError.tsx`). The editor lists it as an issue.
export const renderErrorAttribute = 'data-canvas-error'

// The id of the screen that `<Prototype />` has rendered. The shell of the app
// renders before the module of the screen is there, thus the content of the
// page does not say it. The editor waits for it before it looks for an
// element of the screen.
export const readyAttribute = 'data-canvas-ready'

// The mark of an app whose screens `<Prototype />` shows, from the load of its
// module: the page has a screen with a ready mark to wait for. An app with its
// own router has none.
export const prototypeAttribute = 'data-canvas-prototype'

// The mark of the `iframe` element of a frame in the editor.
export const frameMark = 'data-canvas-app'

type Root = Pick<Element, 'setAttribute' | 'removeAttribute'>

export function markPrototype(root: Root) {
  root.setAttribute(prototypeAttribute, '')
}

// `text` is the error of the screen, or null when there is none.
export function markError(root: Root, text: string | null) {
  if (text === null) root.removeAttribute(renderErrorAttribute)
  else root.setAttribute(renderErrorAttribute, text)
}

type ReadyDocument = {
  documentElement: Root
  body: { append: (node: Comment) => void }
  createComment: (text: string) => Comment
}

// Says that the screen is on the page; the result takes the mark back. The
// comment in the body tells the observers of the editor about it: an attribute
// of the root element alone changes no node.
export function markReady(document: ReadyDocument, screen: string): () => void {
  const node = document.createComment(' canvas ready ')
  document.documentElement.setAttribute(readyAttribute, screen)
  document.body.append(node)
  return () => {
    document.documentElement.removeAttribute(readyAttribute)
    node.remove()
  }
}
