// The editor server: the dev server of the editor below `/__canvas/` of the
// server of the app. One address and one command (`npm run dev` of the app)
// serve the two.
//
// They are two servers of Vite, because the page of the editor must have one
// copy of React, the one of the tool, and the app its own one: the dependency
// step of one server keeps a package by its bare name. The editor server runs
// in middleware mode with the folder of the tool as its root, and the server
// of the app gives it each address below `/__canvas/` and each upgrade of a
// web socket. It takes only the upgrades of its own address.

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { EventEmitter } from 'node:events'
import type { Server as HttpServer } from 'node:http'
import { posix, resolve } from 'node:path'
import { createServer, type InlineConfig, type Plugin, type ServerOptions, type ViteDevServer } from 'vite'
import { editorBase } from '../src/runtime/route.ts'
import { framesChangedEvent, requestChangedEvent } from '../src/requests/api.ts'
import type { CanvasContext, EditorLink } from './plugin.ts'
import { isInside, samePath, slashes, tokensFile, toolRoot, workFolder } from './project.ts'
import { requestsPlugin } from './requests-plugin.ts'
import { screensPlugin } from './screens-plugin.ts'
import { watchedFolders } from './token-state.ts'
import { tokensPlugin } from './tokens-plugin.ts'

// True for an address of the editor server: the editor page, its modules, and
// the file API. `/__canvas` with no slash goes to the page too.
export function isEditorAddress(url: string): boolean {
  return url.startsWith(editorBase)
}

// The address of the page for `/__canvas`, with its parameters; null for each
// other address.
export function editorRedirect(url: string): string | null {
  const bare = editorBase.slice(0, -1)
  return url === bare || url.startsWith(`${bare}?`) ? `${editorBase}${url.slice(bare.length)}` : null
}

// The host names that the editor server answers: the ones of the app, which
// has its own list, its host and its origin there. Vite does not check the host
// of a server with HTTPS; the editor server does not know that it is behind one.
export function editorHosts({ allowedHosts, https }: Pick<ServerOptions, 'allowedHosts' | 'https'>): true | string[] {
  return https || allowedHosts === true ? true : [...(allowedHosts ?? [])]
}

// The files that the watcher of the editor server leaves out: each one that is
// not of the editor. Its root is the folder of the tool, which can have an app
// in it (the sample): Vite reloads each page of a server after a change of any
// `.html` file that it watches, thus a build of the app would reload the editor,
// and the undo history would be lost. The editor has its code (`index.html`,
// `src/`), two parts of the work folder of the app, and the folders of the
// tokens, but not the files that a build of the app writes there. Of the work
// folder, only what a listener reads: the request files (`requests-plugin.ts`)
// and the token file (`tokens-plugin.ts`); the others (the cache of the
// dependency step, `openspec/`, `tmp/`, the issues, the trash) can get many
// writes that no one waits for.
export function ignoresFile({ root, settings }: Pick<CanvasContext, 'root' | 'settings'>, outDir: string): (path: string) => boolean {
  const work = posix.join(root, workFolder)
  const requests = posix.join(work, 'requests')
  const tokenFile = posix.join(root, tokensFile)
  const tokens = watchedFolders(settings, root)
  return (path) => {
    // The work folder itself: the watcher goes into it from there.
    if (samePath(path, work) || isInside(path, requests) || samePath(path, tokenFile)) return false
    if (isInside(path, work)) return true
    if (isInside(path, posix.join(toolRoot, 'src')) || samePath(path, posix.join(toolRoot, 'index.html'))) return false
    // The folder itself: the watcher starts there.
    if (samePath(path, toolRoot)) return false
    return path.endsWith('.html') || isInside(path, outDir) || !tokens.some((folder) => isInside(path, folder))
  }
}

const editorCache = (root: string) => posix.join(root, workFolder, 'vite-editor')

// The config of the editor server. `outDir`: the folder of the build of the
// app. No config file is read: the folder of the
// tool has none, and the one of the app is for the app.
export function editorConfig(
  context: CanvasContext,
  plugins: Plugin[],
  upgrades: EventEmitter,
  outDir: string,
  allowedHosts: true | string[] = [],
): InlineConfig {
  return {
    configFile: false,
    root: toolRoot,
    base: editorBase,
    appType: 'mpa',
    plugins: [react(), tailwindcss(), ...plugins],
    // The React of the tool for the editor and for each package of the
    // editor, also when the app has a React of its own.
    resolve: { dedupe: ['react', 'react-dom'] },
    cacheDir: editorCache(context.root),
    optimizeDeps: { entries: ['index.html'] },
    server: {
      middlewareMode: true,
      allowedHosts,
      ws: { server: upgrades as unknown as HttpServer },
      fs: { allow: [toolRoot, context.root] },
      watch: { ignored: [ignoresFile(context, outDir)] },
    },
  }
}

// What the editor gets after a change of a file of the app: the screens whose
// frames load again, null for each one. Null for a change of no screen.
export function framesChange(ids: string[] | null, file: string): { ids: string[] | null; file: string } | null {
  return ids !== null && ids.length === 0 ? null : { ids, file }
}

// Starts the editor server and joins it with the server of the app. It closes
// with that server, also at a restart.
export async function mountEditor(app: ViteDevServer, context: CanvasContext): Promise<EditorLink> {
  const upgrades = new EventEmitter()
  const screens = screensPlugin(context)
  const refresh = () => screens.refresh(editor)
  const editor = await createServer(
    editorConfig(
      context,
      [
        screens,
        requestsPlugin({
          root: context.root,
          settings: context.settings,
          // The page of the app shows the comments of its screen: it gets the
          // event on the socket of the app server.
          onRequestChanged: (id) => app.environments.client.hot.send(requestChangedEvent, { id }),
        }),
        tokensPlugin(context, refresh),
      ],
      upgrades,
      slashes(resolve(app.config.root, app.config.build.outDir)),
      editorHosts(app.config.server),
    ),
  )
  // The requests and the token file: the folder of the tool is the root of
  // this server, thus its watcher does not know the app.
  editor.watcher.add(posix.join(context.root, workFolder))
  if (app.httpServer) app.httpServer.on('upgrade', (request, socket, head) => upgrades.emit('upgrade', request, socket, head))
  else {
    app.config.logger.warn(
      'canvas: the server of the app runs as a middleware of a different server, thus the editor gets no message about a change of a file: load the editor again after a change.',
    )
  }

  app.middlewares.use((request, response, next) => {
    const url = request.url ?? '/'
    const page = editorRedirect(url)
    if (page !== null) {
      response.statusCode = 302
      response.setHeader('Location', page)
      response.end()
      return
    }
    if (!isEditorAddress(url)) return next()
    // An address below `/__canvas/` that the editor does not serve is not an
    // address of the app either.
    editor.middlewares(request, response, () => {
      response.statusCode = 404
      response.end()
    })
  })

  return {
    appChanged(screenIds, file, inList) {
      // A different file of the app (a component, a style) does not change
      // the list: it is not read for it.
      if (inList) refresh()
      const message = framesChange(screenIds, posix.relative(context.root, file))
      if (message !== null) editor.environments.client.hot.send(framesChangedEvent, message)
    },
    close: () => editor.close(),
  }
}
