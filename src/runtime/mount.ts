// What the plugin adds to the page of the app (`virtual:canvas-mount`): the
// panel, or in a frame of the canvas no panel and no hot update.

import { keepStyles, stopReload, type ReloadPayload, type UpdatePayload } from './frame-page.ts'
import { frameMark } from './marks.ts'
import { mountPanel } from './panel.ts'
import { panelMode } from './panel-model.ts'

// The editor is on the same origin; for a page of a different one `frameElement`
// is null.
const embedded = window.frameElement?.hasAttribute(frameMark) ?? false
const mode = panelMode(window.location.search, import.meta.env.DEV, embedded)

if (mode === 'frame') {
  import.meta.hot?.on('vite:beforeUpdate', (payload) => keepStyles(payload as UpdatePayload))
  import.meta.hot?.on('vite:beforeFullReload', (payload) => stopReload(payload as ReloadPayload))
} else {
  mountPanel(mode)
}
