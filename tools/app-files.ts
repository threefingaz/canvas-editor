// The files of the app that the canvas shows and edits (pure): each file with
// JSX of the app itself. The elements of such a file get their place in the
// code (`source-location-plugin.ts`), and a request can name it as the file of
// a target (`requests.ts`).

import { librarySources } from './library-info.ts'
import type { Settings } from './options.ts'
import { archiveFolder, guideHome, isInnerPath, workFolder } from './project.ts'
import { folderPrefix } from './screens.ts'

// The folders at the root of the app that have no code of it: the packages,
// the work files and the guide of the tool, what a restart moved away, and the
// usual folder of the build.
const otherFolders = new Set(['node_modules', workFolder, guideHome, archiveFolder, 'dist'])

// True for a path relative to the root of the app, with `/` between the parts,
// that is a file with JSX of the app. A file of the library in the app (a
// folder of the option `library`) is not one: its elements are the inside of a
// component of the library, not of a screen. `root` is the root of the app,
// with `/` between the parts: the option can name a folder of the app from the
// root of the disk, or with a `..` in it.
export function isAppFile(path: string, settings: Settings, root: string): boolean {
  return /\.[jt]sx$/.test(path) && isAppCode(path, settings, root)
}

// The same for each file of code, with JSX or with none.
export function isAppCode(path: string, settings: Settings, root: string): boolean {
  if (!isInnerPath(path) || !/\.[jt]sx?$/.test(path)) return false
  const parts = path.split('/')
  if (otherFolders.has(parts[0]) || parts.includes('node_modules')) return false
  // A library that is the app itself (`.`) leaves out no file.
  const folders = librarySources(settings, root)?.folders ?? []
  return !folders.some((folder) => path.startsWith(folderPrefix(folder)))
}

// The path relative to the root of the app of a module, or null for a module
// of a different place and for an id with a query (`?import`, `?raw`), which
// is a different module. `id` and `root` are absolute; `\` is read as `/`.
export function moduleFile(id: string, root: string): string | null {
  if (id.includes('?')) return null
  const base = folderPrefix(root.replaceAll('\\', '/'))
  const path = id.replaceAll('\\', '/')
  return path.startsWith(base) ? path.slice(base.length) : null
}
