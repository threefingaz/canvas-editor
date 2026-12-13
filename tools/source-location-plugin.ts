// Development only: adds the place in the code to each JSX element of the app
// (see `source-location.ts`), in each file that `isAppFile` takes: the
// screens, and the other files with JSX, thus the editor selects and edits the
// elements of the shell and of a shared component too. A build has no
// `data-loc-*` attribute. Its place is before the React plugin (`enforce`).

import type { Plugin } from 'vite'
import { isAppFile, moduleFile } from './app-files.ts'
import type { LibrarySources } from './jsx.ts'
import { librarySources } from './library-info.ts'
import type { CanvasContext } from './plugin.ts'
import { addSourceLocations } from './source-location.ts'

export function sourceLocationPlugin(context: CanvasContext): Plugin {
  const { settings } = context
  // The keys of the scales of the library: a number under a different key of a
  // size marks its element as one that sets a value.
  const scale = settings.scaleKeys === null ? null : new Set(settings.scaleKeys)
  let library: LibrarySources | null = null

  return {
    name: 'canvas-source-location',
    apply: 'serve',
    enforce: 'pre',
    configResolved() {
      library = librarySources(settings, context.root)
    },
    transform(code, id) {
      const file = moduleFile(id, context.root)
      return file === null || !isAppFile(file, settings, context.root) ? undefined : addSourceLocations(code, file, library, id, scale)
    },
  }
}
