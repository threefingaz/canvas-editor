// The part of the plugin in the server and the build of the app:
//
// - `virtual:canvas-prototype`: the screens of the app and the loader of each
//   screen file, for `<Prototype />` and the panel (`src/runtime/`);
// - `virtual:canvas-mount`: the module that adds the panel to the page, which
//   a script in the HTML of the app imports;
// - after a change of a file, what the frames and the editor must do. A frame
//   never takes a hot update: the editor reads the places of the elements from
//   a new document. The runtime leaves the updates out in a frame
//   (`src/runtime/frame-page.ts`), and the editor loads the frames again whose
//   screen changed (`changedScreens`). The page of the prototype keeps the
//   usual hot update of Vite.

import { posix } from 'node:path'
import { normalizePath, type Plugin } from 'vite'
import type { CanvasContext } from './plugin.ts'
import { flowsFolder, screensFolder, type Settings } from './options.ts'
import { toolRoot, workFolder } from './project.ts'
import { readScreenList } from './screen-files.ts'
import { folderPrefix, inFolder, screenIdOf, type GraphNode, type ScreenEntry } from './screens.ts'

export const prototypeModuleId = 'virtual:canvas-prototype'
export const mountModuleId = 'virtual:canvas-mount'
const resolvedId = `\0${prototypeModuleId}`

// The text of `virtual:canvas-prototype`. It goes into the shared build, thus
// it has the titles and the addresses only, nothing of the files. In the dev
// server (`dev`) each screen also has its own width, which a comment of the
// page of the prototype gets: a build has no comments, and its list does not
// grow. A file with an error is in the list: its module shows the error.
// `modules` is built with `Object.fromEntries`, thus each id is an own key,
// also a name such as `__proto__`.
export function prototypeCode(entries: readonly ScreenEntry[], root: string, base: string, dev = false): string {
  const screens = entries.map(({ id, flow, title, path, optionOf, width }) => ({
    id,
    flow,
    title,
    path,
    optionOf,
    ...(dev ? { width } : {}),
  }))
  const loaders = entries
    .filter((entry) => entry.path === undefined)
    .map(({ id, file }) => `  [${JSON.stringify(id)}, () => import(${JSON.stringify(posix.join(root, file))})],`)
  return [
    `export const base = ${JSON.stringify(base)}`,
    `export const screens = ${JSON.stringify(screens, null, 2)}`,
    `export const modules = Object.fromEntries([\n${loaders.join('\n')}\n])`,
    '',
  ].join('\n')
}

// The screens that a change of a file changes: the file itself when it is a
// screen, and each screen that imports it, also through other files. Null for
// each screen: the file reaches the app outside the screens (the shell, the
// theme, a global stylesheet), or the app has no screen files. An empty list
// for a file that no page has loaded. From a screen the walk goes on only to
// the files of the screens folder that import it: what else imports the
// screens (the list of them) is the same for each screen.
export function changedScreens(file: string, modules: Iterable<GraphNode>, folder: string | null): string[] | null {
  const idOf = (path: string | null) => (path === null || folder === null ? null : screenIdOf(path, folder))
  const ids = new Set<string>()
  const changed = idOf(file)
  if (changed !== null) ids.add(changed)
  const seen = new Set<GraphNode>()
  const queue = [...modules]
  while (queue.length > 0) {
    const node = queue.pop()!
    if (seen.has(node)) continue
    seen.add(node)
    const id = idOf(node.file)
    const importers = [...node.importers]
    if (id !== null) {
      ids.add(id)
      queue.push(...importers.filter((importer) => importer.file !== null && inFolder(importer.file, folder!)))
      continue
    }
    if (importers.length === 0) return null
    queue.push(...importers)
  }
  return [...ids]
}

// The entries of the dependency step of Vite: with the screens in them, it
// finds their packages at the start, not when a screen first loads (which
// would reload the page).
export function scanEntries(settings: Settings): string[] {
  const folder = screensFolder(settings)
  return ['index.html', ...(folder === null ? [] : [`${folder}/**/*.tsx`])]
}

export function prototypePlugin(context: CanvasContext): Plugin {
  const { settings } = context
  let lastCode: string | undefined
  // True in the dev server, after the config is resolved.
  let dev = false
  const moduleCode = () => prototypeCode(readScreenList(context.root, settings).screens, context.root, context.base, dev)

  return {
    name: 'canvas-prototype',
    config: () => ({
      // One copy of React in the app, also for the runtime of the tool.
      resolve: { dedupe: ['react', 'react-dom'] },
      // The runtime is code of the app for Vite, not a prepared package: it
      // imports virtual modules.
      optimizeDeps: { entries: scanEntries(settings), exclude: ['canvas-editor'] },
      // The work files of the tool are no change of the app.
      server: { watch: { ignored: [`**/${workFolder}/**`] } },
    }),
    configResolved(config) {
      dev = config.command === 'serve'
    },
    resolveId(id) {
      if (id === prototypeModuleId) return resolvedId
      if (id === mountModuleId) return posix.join(toolRoot, 'src/runtime/mount.ts')
    },
    load(id) {
      if (id !== resolvedId) return
      lastCode = moduleCode()
      return lastCode
    },
    // Before the other steps of the HTML, thus Vite reads the import as each
    // other one.
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'script', attrs: { type: 'module' }, children: `import ${JSON.stringify(mountModuleId)}`, injectTo: 'body' }],
    },
    hotUpdate: {
      // After the other plugins, thus the modules that they add are there too.
      order: 'post',
      handler({ file, modules, timestamp }) {
        if (this.environment.name !== 'client') return
        const path = normalizePath(file)
        if (path.startsWith(folderPrefix(posix.join(context.root, workFolder)))) return []
        const folder = screensFolder(settings)
        // The list is of the screen files and of the `flow.json` files, which an
        // app with its own router has in a folder of their own.
        const inList = inFolder(path, posix.join(context.root, flowsFolder(settings)))
        const ids = changedScreens(path, modules, folder === null ? null : posix.join(context.root, folder))
        const graph = this.environment.moduleGraph
        // The frames load again at once: the old code goes out of the graph
        // before the editor gets the message.
        const seen = new Set<(typeof modules)[number]>()
        for (const module of modules) graph.invalidateModule(module, seen, timestamp, true)

        let result: typeof modules | undefined
        const listModule = graph.getModuleById(resolvedId)
        if (inList && listModule && moduleCode() !== lastCode) {
          graph.invalidateModule(listModule, seen, timestamp, true)
          result = [...modules, listModule]
        }
        context.editor?.appChanged(ids, path, inList)
        return result
      },
    },
  }
}
