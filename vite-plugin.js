// The plugin of the tool for the `vite.config.ts` of an app:
//
//   import canvas from 'canvas-editor/vite'
//   export default defineConfig({ plugins: [canvas({ library: ['<package>'] }), react()] })
//
// Plain JavaScript, because Node runs no TypeScript file below
// `node_modules`. It loads `tools/plugin.ts` through the module runner of
// Vite, as `bin/canvas.js` does. The runner closes after the load, thus the
// modules of the tool have no late `import()` of one another.
//
// `vite` is the one of the tool (the folder of this file), which can be a
// different version from the one of the app.

import { fileURLToPath } from 'node:url'
import { runnerImport } from 'vite'

/** @param {import('./vite-plugin.js').CanvasOptions} [options] */
export default async function canvas(options) {
  const file = fileURLToPath(new URL('./tools/plugin.ts', import.meta.url))
  /** @type {{ module: typeof import('./tools/plugin.ts') }} */
  const { module } = await runnerImport(file)
  return module.canvasPlugins(options)
}
