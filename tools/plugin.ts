// The plugin of the tool in the Vite server and the build of an app. The app
// names it in its `vite.config.ts` through `vite-plugin.js`, which loads this
// module with the module runner of Vite and calls `canvasPlugins`. The runner
// closes after the load: each module of the tool is a static import here.

import type { Plugin } from 'vite'
import { devUrl, removeDevRecord, writeDevRecord } from './dev-record.ts'
import { mountEditor } from './editor-server.ts'
import { diskCase, slashes } from './project.ts'
import { optionNotes, optionsErrorText, optionsOf, type CanvasOptions, type Settings } from './options.ts'
import { prototypePlugin } from './prototype-plugin.ts'
import { singleFilePlugin } from './single-file.ts'
import { sourceLocationPlugin } from './source-location-plugin.ts'

// The name of the plugin that carries the settings (`canvasApi`): a command
// of the tool reads them from the resolved config of the app.
export const canvasPluginName = 'canvas'

// What the plugin gives to a command of the tool.
export type CanvasApi = { settings: Settings }

// The settings of the options; a wrong option stops the server or the build.
function settingsOrThrow(options?: CanvasOptions): Settings {
  const result = optionsOf(options)
  if ('problems' in result) throw new Error(optionsErrorText(result.problems))
  return result.settings
}

// The editor server, as the server of the app sees it. `appChanged` tells it
// that a file of the app changed, with the ids of the screens whose frames
// must load again (null for each screen), and whether the file is one of the
// list of the screens (`inList`: a screen file or a `flow.json`), the only
// files that can change the list of the editor.
export type EditorLink = { appChanged: (screenIds: string[] | null, file: string, inList: boolean) => void; close: () => Promise<void> }

// What each part of the plugin reads: the settings, the root of the app and
// its base, and the editor server. The root and the base are known when Vite
// has resolved the config (`configResolved`); the editor is there when the
// dev server runs.
export type CanvasContext = { settings: Settings; root: string; base: string; editor: EditorLink | null }

export function canvasPlugins(options?: CanvasOptions): Plugin[] {
  const settings = settingsOrThrow(options)
  const context: CanvasContext = { settings, root: '', base: '/', editor: null }
  const api: CanvasApi = { settings }
  // The stop of each server of the app that runs, the oldest first: at a restart
  // the new one is there before the old one closes.
  const running: (() => Promise<void>)[] = []
  return [
    {
      name: canvasPluginName,
      enforce: 'pre',
      api,
      configResolved(config) {
        context.root = diskCase(slashes(config.root))
        context.base = config.base
      },
      async configureServer(server) {
        // A test runner starts the server of an app for its modules only.
        if (process.env.VITEST) return
        // An option that is gone: one line, and the server starts.
        for (const note of optionNotes(options)) server.config.logger.warn(note)
        const editor = await mountEditor(server, context)
        context.editor = editor
        // `canvas status` says where the server runs.
        server.httpServer?.once('listening', () => {
          const address = server.httpServer?.address()
          if (typeof address !== 'object' || address === null) return
          const url = devUrl(address.port, server.resolvedUrls?.local)
          writeDevRecord(context.root, { port: address.port, pid: process.pid, url })
        })
        const stop = async () => {
          if (!running.includes(stop)) return
          running.splice(running.indexOf(stop), 1)
          if (context.editor === editor) context.editor = null
          removeDevRecord(context.root, process.pid)
          await editor.close()
        }
        running.push(stop)
        const close = server.close.bind(server)
        server.close = async () => {
          await stop()
          await close()
        }
      },
      // A restart of Vite 8 does not call `close` of the server: without this,
      // the editor server of each older config would live on, with its watcher.
      async closeServer() {
        await running[0]?.()
      },
    },
    sourceLocationPlugin(context),
    prototypePlugin(context),
    singleFilePlugin(context),
  ]
}
