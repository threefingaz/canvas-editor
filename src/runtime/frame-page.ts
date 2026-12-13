// The page of the app in a frame of the canvas takes no change of the code by
// itself (pure, over the messages of the dev server): the editor loads the
// frame again (`framesChangedEvent`), thus it reads the places of the elements
// from a new document. An update of a stylesheet changes no element and goes
// through, thus a style tool that writes one stylesheet for each change of the
// code does not load each frame again.

export type UpdatePayload = { updates: { path: string; acceptedPath: string }[] }
export type ReloadPayload = { path?: string; triggeredBy?: string }

const isStyle = (path: string) => /\.(css|scss|sass|less|styl|stylus|pcss|postcss)(\?|$)/.test(path)

// Leaves only the updates of stylesheets in a message of Vite.
export function keepStyles(payload: UpdatePayload): void {
  payload.updates = payload.updates.filter(({ path, acceptedPath }) => isStyle(path) && isStyle(acceptedPath))
}

// Stops the reload after a change of a file (`triggeredBy`), which the editor
// answers. Each other reload goes through, because the editor knows nothing of
// it: after Vite prepared a package that it found late, a page with the old
// modules cannot load the new ones.
//
// Vite reloads a page for a path that ends in `.html` only when it is the one
// of the page: a path that no page has stops the reload.
export function stopReload(payload: ReloadPayload): void {
  if (payload.triggeredBy === undefined) return
  payload.path = '/__canvas-no-page.html'
}
