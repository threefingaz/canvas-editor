// The disk that the plans of the tool read (`init.ts`, `openspec.ts`), and the
// packages that Node finds on it.

import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { contextFile, foldsCase, handoffDocument, parentOf, readText } from './project.ts'

// The disk as the plans read it. Each path is absolute, with `/` between the
// parts. `read` gives the text of a file, or null (no file, or a folder);
// `entries` gives the names in a folder, or null when it is no folder or
// cannot be read. `folder` (optional) says whether a path is a folder, also
// one that cannot be read; with no `folder`, a folder is what `entries` reads.
export type Disk = {
  read(path: string): string | null
  entries(path: string): string[] | null
  folder?(path: string): boolean
}

// A file that a plan writes: its absolute path and its text.
export type FileWrite = { path: string; text: string }

export function diskOf(): Disk {
  return {
    read: readText,
    entries(path) {
      try {
        return statSync(path).isDirectory() ? readdirSync(path) : null
      } catch {
        return null
      }
    },
    folder(path) {
      try {
        return statSync(path).isDirectory()
      } catch {
        return false
      }
    },
  }
}

// True when a path is a folder, also one that cannot be read (`Disk.folder`).
export function isFolderOn(disk: Disk, path: string): boolean {
  return disk.folder?.(path) ?? disk.entries(path) !== null
}

// True when a path is a folder that cannot be read (no permission): it is
// not an empty folder.
export function unreadableFolder(disk: Disk, path: string): boolean {
  return disk.entries(path) === null && isFolderOn(disk, path)
}

// The files below a folder, also in its sub folders, as paths relative to it,
// sorted.
export function filesBelow(disk: Disk, folder: string): string[] {
  const names = disk.entries(folder)
  if (names === null) return []
  return names
    .flatMap((name) => {
      const path = posix.join(folder, name)
      return disk.entries(path) === null ? [name] : filesBelow(disk, path).map((file) => `${name}/${file}`)
    })
    .sort()
}

// The files that are no content of a folder: they only keep it.
export const emptyNames: readonly string[] = ['.gitkeep', '.DS_Store']

// The content in a folder: each file but the ones of an empty folder.
export function contentOf(disk: Disk, folder: string): string[] {
  return filesBelow(disk, folder).filter((file) => !emptyNames.includes(posix.basename(file)))
}

// True when a folder lists a name, with no regard to the case of the letters
// where the file system has none (`fold`).
export function listed(names: readonly string[], name: string, fold: boolean = foldsCase): boolean {
  return fold ? names.some((item) => item.toLowerCase() === name.toLowerCase()) : names.includes(name)
}

// The context of a host (`contextFile`). The disk decides it, not a list of
// names: where a name has no case, `CONTEXT.md` is the same file. A file that
// its folder lists and that gives no text (no permission, a broken link) is
// `unreadable`.
export function contextPresence(disk: Disk, host: string): 'present' | 'absent' | 'folder' | 'unreadable' {
  const file = posix.join(host, contextFile)
  if (isFolderOn(disk, file)) return 'folder'
  if (disk.read(file) !== null) return 'present'
  return listed(disk.entries(host) ?? [], contextFile) ? 'unreadable' : 'absent'
}

// The handoff documents of a folder (`handoffDocument`): the files at its top
// with such a name, sorted. A different file, a folder, and a file in a sub
// folder is not one.
export function handoffDocuments(disk: Disk, folder: string): string[] {
  return (disk.entries(folder) ?? []).filter((name) => handoffDocument(name) !== null && !isFolderOn(disk, posix.join(folder, name))).sort()
}

// Writes a file, and each missing folder above it.
export function writeWithFolders({ path, text }: FileWrite): void {
  mkdirSync(posix.dirname(path), { recursive: true })
  writeFileSync(path, text)
}

// The value of a JSON text, or null when it is not valid.
export function parseJson(text: string | null): unknown {
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// A package that Node finds from a folder (the host): in `node_modules` of
// that folder or of a folder above it, as when the packages of a repository
// with workspaces are in its root. Its folder and its `package.json`, or null.
export type Installed = { folder: string; packageJson: unknown }

export function findInstalled(disk: Disk, from: string, name: string): Installed | null {
  for (let at: string | null = from; at !== null; at = parentOf(at)) {
    const folder = posix.join(at, 'node_modules', name)
    const packageJson = parseJson(disk.read(posix.join(folder, 'package.json')))
    if (packageJson !== null) return { folder, packageJson }
  }
  return null
}
