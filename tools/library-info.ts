// The component library of an app, from the option `library` of the plugin
// (`options.ts`): its npm packages, and its folders of code in the app.

import { posix } from 'node:path'
import type { LibrarySources } from './jsx.ts'
import type { Settings } from './options.ts'
import { relativePath } from './project.ts'

// True for an absolute folder: `/…`, or a drive of Windows (`C:/…`, `C:\…`).
export function isAbsoluteSource(source: string): boolean {
  return source.startsWith('/') || /^[A-Za-z]:[\\/]/.test(source)
}

// True for a source that is a folder: it starts with `./`, `../` (also `.\`
// and `..\` of Windows), `/` or a drive of Windows. A name of an npm package
// cannot.
export function isFolderSource(source: string): boolean {
  return /^\.\.?[\\/]/.test(source) || isAbsoluteSource(source)
}

// The absolute folder of one folder source, with `/` (also for a `\\` of
// Windows in it) and none at the end: relative to the root of the app, or
// absolute as it is. A drive of Windows stays at the start, also for a path
// that goes above its root.
export function sourceFolder(source: string, root: string): string {
  const path = source.replaceAll('\\', '/')
  const full = isAbsoluteSource(path) ? path : `${root}/${path}`
  const drive = /^[A-Za-z]:(?=\/)/.exec(full)?.[0] ?? ''
  const folder = drive + posix.normalize(full.slice(drive.length))
  return folder.length > 1 && folder.endsWith('/') && !/^[A-Za-z]:\/$/.test(folder) ? folder.slice(0, -1) : folder
}

// The folder sources as absolute folders. `root` is the root of the app, with
// `/` between the parts.
export function libraryFolders({ library }: Settings, root: string): string[] {
  return library.filter(isFolderSource).map((source) => sourceFolder(source, root))
}

// The sources as the element-to-code step and the check read them (`originOf`
// in `jsx.ts`): the packages, and each folder relative to the root of the app
// (a folder on a different drive of Windows stays absolute). Null with no
// library.
export function librarySources(settings: Settings, root: string): LibrarySources | null {
  if (settings.library.length === 0) return null
  return {
    packages: settings.library.filter((source) => !isFolderSource(source)),
    folders: libraryFolders(settings, root).map((folder) => relativePath(root, folder) || '.'),
  }
}

// The level of the library of an app:
//
// - `none`: the option names no library;
// - `connected`: the library is named and its tokens are not set up: there is
//   no token entry, or it gives no token. The editor has no token controls and
//   counts no value as a deviation (level 1 of the setup);
// - `ready`: the tokens are set up (level 2). An app whose token file is not
//   written yet, or not valid, is at this level too: the editor then shows the
//   error of the file.
export type Level = 'none' | 'connected' | 'ready'

// `tokenCount` is the count of the tokens in the token file, or null for no
// file and for a file that is not valid.
export function levelOf({ library, tokens }: Settings, tokenCount: number | null): Level {
  if (library.length === 0) return 'none'
  return tokens === null || tokenCount === 0 ? 'connected' : 'ready'
}

// The library that the editor gets with the list of the screens: its sources
// as a name, and its level; null when none is connected.
export type LibraryInfo = { name: string; level: Exclude<Level, 'none'> } | null

export function libraryInfo(settings: Settings, tokenCount: number | null): LibraryInfo {
  const level = levelOf(settings, tokenCount)
  return level === 'none' ? null : { name: settings.library.join(', '), level }
}
