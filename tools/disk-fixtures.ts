// What the tests of `tools/` that use a disk share.

import { type Disk } from './disk.ts'

// A disk of plain files: the text of each file by its path. A folder is there
// when a file is below it.
export function plainDisk(files: Record<string, string>): Disk {
  const entries = (path: string) => {
    const names = Object.keys(files)
      .filter((file) => file.startsWith(`${path}/`))
      .map((file) => file.slice(path.length + 1).split('/')[0])
    return names.length === 0 ? null : [...new Set(names)]
  }
  return { read: (path) => files[path] ?? null, entries, folder: (path) => entries(path) !== null }
}

// A file or a folder can be closed for this user: not on Windows, and not for
// the administrator.
export const canLock = process.platform !== 'win32' && process.getuid?.() !== 0
