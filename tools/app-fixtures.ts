// A small app in a temporary folder, for the tests that run a server, a build
// or a command of the tool on it.

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { slashes, toolRoot } from './project.ts'

// Removes a temporary folder. A server that is closed can still write a last
// file of its cache, and the folder is then not empty: it tries again.
export const removeFolder = (root: string) => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })

export type TemporaryApp = { root: string; write: (path: string, text: string) => void; remove: () => void }

// `packages` are the packages of the tool that the app finds in its own
// `node_modules`: one link for each, thus no cache of the app goes into the
// folder of the tool.
export function temporaryApp(files: Readonly<Record<string, string>>, packages: readonly string[] = []): TemporaryApp {
  const root = slashes(realpathSync(mkdtempSync(join(tmpdir(), 'canvas-app-'))))
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  for (const [path, text] of Object.entries(files)) write(path, text)
  if (packages.length > 0) mkdirSync(join(root, 'node_modules'))
  for (const name of packages) {
    symlinkSync(name === 'canvas-editor' ? toolRoot : join(toolRoot, 'node_modules', name), join(root, 'node_modules', name), 'junction')
  }
  return { root, write, remove: () => removeFolder(root) }
}

// The Vite config of an app with the plugin, for a command of the tool. It
// names the plugin by the path of its module: the app has no installed tool.
export const configCode = (options: string) =>
  `import canvas from ${JSON.stringify(pathToFileURL(join(toolRoot, 'vite-plugin.js')).href)}\nexport default { plugins: [canvas(${options})] }\n`

export const screenCode = (title: string) => `export const meta = { title: '${title}', width: 1440 }\nexport default () => <p>${title}</p>\n`

// A token entry with one token.
export const tokensCode = (id: string) => `export const tokens = () => [{ id: '${id}', group: 'spacing', name: '${id}', value: '8px', code: '${id}' }]\n`
