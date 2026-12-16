// `canvas requests`: the request files of a project, as the disk has them. An
// agent must not look for them with its own file search: Git ignores the work
// folder, and its name starts with a dot, thus many searches leave it out and
// give an empty result with no sign of it. The command also says which folder
// it read: an agent that works in a second copy of the project (a worktree of
// Git has no ignored files) finds no request there.
//
// `requestFiles` reads the files; `requestsText` (pure) gives the text. The
// Vite config of the app is not read, thus a broken config hides no request.

import { posix } from 'node:path'
import type { RequestCounts } from '../src/requests/api.ts'
import { hasReply, parseRequest } from '../src/requests/format.ts'
import { messageOf } from '../src/tokens/format.ts'
import { counted } from '../src/words.ts'
import { diskOf, filesBelow, unreadableFolder, type Disk } from './disk.ts'
import { workFolder } from './project.ts'

// One request file: its absolute path, with its counts, or why it is no valid
// request.
export type RequestFile = { path: string } & (RequestCounts | { error: string })

// The folder of the request files of a project.
export function requestsFolderOf(project: string): string {
  return posix.join(project, workFolder, 'requests')
}

// The request files of a project, also in the folders of the flows, sorted.
// Throws when the folder is there and cannot be read: that is not "no request".
export function requestFiles(disk: Disk, project: string): RequestFile[] {
  const folder = requestsFolderOf(project)
  for (const path of [posix.join(project, workFolder), folder]) {
    if (unreadableFolder(disk, path)) throw new Error(`${path} cannot be read.`)
  }
  return filesBelow(disk, folder).flatMap((name): RequestFile[] => {
    const path = posix.join(folder, name)
    if (disk.folder(path)) return [{ path, error: 'the folder cannot be read' }]
    if (!name.endsWith('.json')) return []
    const text = disk.read(path)
    if (text === null) return [{ path, error: 'the file cannot be read' }]
    try {
      const { edits } = parseRequest(JSON.parse(text))
      return [{ path, changes: edits.length, replied: edits.filter(hasReply).length }]
    } catch (error) {
      return [{ path, error: `not a valid request: ${messageOf(error)}` }]
    }
  })
}

export function requestsText(project: string, files: readonly RequestFile[]): string {
  const folder = requestsFolderOf(project)
  if (files.length === 0) {
    return [
      `No request files in ${folder}`,
      'When the canvas or the panel of the prototype shows a count of changes, its dev server runs in a different folder (a second copy or a worktree of the project): run this command there, or with --project <folder>.',
    ].join('\n')
  }
  let changes = 0
  const lines = files.map((file) => {
    if ('error' in file) return `${file.path}: ${file.error}`
    changes += file.changes
    const replied = file.replied === 0 ? '' : `, ${file.replied} with a reply`
    return `${file.path}: ${counted(file.changes, 'change')}${replied}`
  })
  return [`${counted(changes, 'change')} in ${counted(files.length, 'request file')} in ${folder}`, ...lines].join('\n')
}

export function requestsCommand(project: string): number {
  const files = requestFiles(diskOf(), project)
  console.log(requestsText(project, files))
  return files.some((file) => 'error' in file) ? 1 : 0
}
