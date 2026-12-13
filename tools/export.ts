// The export of the clean tool: a copy of the tracked files with no content of
// a project (the stories, the specifications, the input material, the context,
// the handoff, the archive of a restart, the choice of the agents) and no
// finished plans (`npm run export -- <folder>`, `export-tool.ts`). The sample
// app goes with it: it shows the tool, and the tests read it. `docs/plans/` is
// the history of the work.
//
// The copy takes the content of each tracked file from the working tree, as
// it is on the disk: a change that is not committed goes into the export, and
// a file that Git does not track does not. The report says how many exported
// files have changes that are not committed.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { agentsFile } from './agents.ts'
import { archiveFolder, contextFile, foldsCase, handoffFolder, openspecFolder, sourcesFolder, storiesFolder } from './project.ts'

// The folders whose files are left out, relative to the root of the tool.
export const leftOutFolders = [storiesFolder, archiveFolder, openspecFolder, sourcesFolder, handoffFolder, 'docs/plans']

// The files that are left out, relative to the root of the tool.
export const leftOutFiles = [agentsFile, contextFile]

// The skills that OpenSpec writes, in the folder of each agent: a folder, a
// link to a folder (which Git lists as one file), or its mark
// `.openspec-target`.
function isOpenspecSkill(file: string): boolean {
  return /^\.[^/]+\/skills\/\.?openspec/.test(file)
}

// Pure: the files of the export, from the tracked files (paths relative to the
// root of the tool, with `/`). The sequence is sorted.
export function exportedFiles(tracked: string[]): string[] {
  return tracked
    .filter(
      (file) =>
        !leftOutFiles.includes(file) && !isOpenspecSkill(file) && !leftOutFolders.some((folder) => file.startsWith(`${folder}/`)),
    )
    .sort()
}

// Pure: the list of `git ls-files -z`, whose names end with a NUL character.
export function parseFileList(output: string): string[] {
  return output.split('\0').filter((file) => file !== '')
}

// Why the target folder cannot take the export, or null when it can: it does
// not exist yet, or it is an empty folder, and it is not in the tool
// (`root`), where the lint and the dev server would read it. Where the file
// system has no case in a name (`fold`), `/Work/Tool/x` is in `/work/tool`.
export function targetProblem(target: string, root: string, fold: boolean = foldsCase): string | null {
  // The folders as the disk has them: a link (`/tmp` of macOS) into the
  // project is in it.
  const [to, from] = [realFolder(target), realFolder(root)]
  const path = fold ? relative(from.toLowerCase(), to.toLowerCase()) : relative(from, to)
  const outside = path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path)
  if (!outside) {
    return `${target} is in the project: choose a folder outside ${root}`
  }
  if (!existsSync(target)) {
    // A link to nothing: the copy cannot make the folder there.
    return isLink(target) ? `${target} is a link to a folder that does not exist` : null
  }
  if (!statSync(target).isDirectory()) return `${target} is not a folder`
  if (readdirSync(target).length > 0) return `${target} is not empty: choose a new or an empty folder`
  return null
}

// The real path of a folder, also of one that does not exist yet: the real
// path of the nearest folder above it that exists, with the rest of the path.
function realFolder(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    return parent === path ? path : join(realFolder(parent), basename(path))
  }
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

// Copies each file from `source` to `target` (both folders; `files` relative
// to them, with `/`), with the folders that it needs. `target` does not exist
// or is empty (`targetProblem`). A file that is missing in `source` stops the
// copy before it starts; an error during the copy removes what it wrote, thus
// the target can take the export again.
export function copyFiles(source: string, target: string, files: string[]): void {
  const missing = files.filter((file) => !existsSync(join(source, file)))
  if (missing.length > 0) {
    throw new Error(
      `tracked files are missing on the disk: ${missing.join(', ')}. Restore them or commit their removal, then export again`,
    )
  }
  const existed = existsSync(target)
  try {
    for (const file of files) {
      const to = join(target, file)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(join(source, file), to)
    }
  } catch (error) {
    if (existed) {
      for (const name of readdirSync(target)) rmSync(join(target, name), { recursive: true, force: true })
    } else {
      rmSync(target, { recursive: true, force: true })
    }
    throw error
  }
}

// Pure: what the command prints at the end, with what a person does next in
// the exported folder. `changed` is the count of exported files with changes
// that are not committed.
export function exportReport(target: string, count: number, changed: number): string {
  const lines = [`The clean tool is in ${target}: ${count} files, with the sample app.`]
  if (changed > 0) {
    lines.push(
      `${changed} exported ${changed === 1 ? 'file has' : 'files have'} changes that are not committed; the export has them as they are on the disk.`,
    )
  }
  return [
    ...lines,
    '',
    'Next, in that folder:',
    '  npm install',
    '  npm run dev (the sample app, sample/; its button Canvas opens the canvas)',
    'In an app of yours (a Vite app with React):',
    '  npm install -D <that folder, or the Git address of the tool>',
    '  npx canvas init (it writes the guide, and says what to add to the Vite config)',
  ].join('\n')
}
