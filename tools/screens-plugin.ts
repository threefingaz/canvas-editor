// The virtual module `virtual:canvas-screens` of the editor server: the list
// of the screens of the app, the library (its name and its level, or null),
// the `flow.json` files that are not valid, and the settings that the editor
// needs (`project`). It reads each screen file with a parser and never
// imports it.
//
// The server of the app has the one watcher of its files
// (`prototype-plugin.ts`): `refresh` of the plugin then gives the editor a new
// list when the list is different, with no reload of the page.

import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import { parseTokens } from '../src/tokens/format.ts'
import { libraryInfo } from './library-info.ts'
import type { CanvasContext } from './plugin.ts'
import { tokensFile } from './project.ts'
import { readScreenList } from './screen-files.ts'
import { screensModuleCode } from './screens.ts'

const publicId = 'virtual:canvas-screens'
const resolvedId = `\0${publicId}`

// The tokens of the token file, or null when there is no file or a file that
// is not valid (`levelOf` in `library-info.ts`).
export function readTokenList(file: string): unknown[] | null {
  try {
    return parseTokens(JSON.parse(readFileSync(file, 'utf8')))
  } catch {
    return null
  }
}

export type ScreensPlugin = Plugin & { refresh: (server: ViteDevServer) => void }

export function screensPlugin({ root, settings, base }: CanvasContext): ScreensPlugin {
  // The code that the module gave last, to skip an update when a change of a
  // file does not change the list.
  let lastCode: string | undefined
  const moduleCode = () => {
    const { screens, errors } = readScreenList(root, settings)
    const tokens = readTokenList(posix.join(root, tokensFile))
    return screensModuleCode(screens, libraryInfo(settings, tokens?.length ?? null), errors, { widths: settings.widths, base })
  }
  // The load that the reload brings reads the list again: the list keeps
  // each file that did not change (`screenList`), thus that is cheap.
  const refresh = (server: ViteDevServer) => {
    const client = server.environments.client
    const module = client.moduleGraph.getModuleById(resolvedId)
    if (!module || moduleCode() === lastCode) return
    void client.reloadModule(module)
  }

  return {
    name: 'canvas-screens',
    apply: 'serve',
    refresh,
    resolveId(id) {
      if (id === publicId) return resolvedId
    },
    load(id) {
      if (id !== resolvedId) return
      lastCode = moduleCode()
      return lastCode
    },
  }
}
