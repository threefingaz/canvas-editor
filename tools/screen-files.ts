// The list of the screens of an app, read from the disk with its settings
// (`screens.ts` has the pure part). The server of the app, the editor server
// and the commands of the tool read it here.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, sep } from 'node:path'
import { flowErrors, flowFileName, readFlows, type FlowError, type FlowFile } from './flow.ts'
import { flowsFolder, screensFolder, type Settings } from './options.ts'
import { screenExtension, screenList, type ScreenEntry, type ScreenFile } from './screens.ts'

// The files in the folder and its sub folders, as paths in it with `/`
// between the parts. A folder (also one whose name ends with `.tsx`) and a
// path that cannot be read (a link to nothing) are left out.
function filesIn(folder: string): string[] {
  if (!existsSync(folder)) return []
  return readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .filter((name) => {
      try {
        return statSync(join(folder, name)).isFile()
      } catch {
        return false
      }
    })
    .map((name) => name.split(sep).join('/'))
}

// The screen files in the folder, as paths in it with `/` between the parts:
// 'onboarding/welcome.tsx'.
export function screenNames(folder: string): string[] {
  return filesIn(folder).filter((name) => name.endsWith(screenExtension))
}

// The text of a file that the list of the folder named, or null when it is
// gone since (a fast change of the screens folder); each other error throws.
function readListed(path: string): string | null {
  try {
    return readFileSync(path, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export function readScreenFiles(root: string, folder: string): ScreenFile[] {
  return screenNames(folder).flatMap((name) => {
    const path = join(folder, name)
    const code = readListed(path)
    return code === null ? [] : [{ file: relative(root, path).split(sep).join('/'), code }]
  })
}

// The `flow.json` files in the folder, also in a sub folder, with the flow of
// each. `root` is the root of the app.
export function readFlowFiles(root: string, folder: string): FlowFile[] {
  return filesIn(folder)
    .filter((name) => isFlowName(name))
    .flatMap((name) => {
      const path = join(folder, name)
      const text = readListed(path)
      if (text === null) return []
      return [{ flow: name.slice(0, -flowFileName.length).replace(/\/$/, ''), file: relative(root, path).split(sep).join('/'), text }]
    })
}

// True for a path that ends in `flow.json` as a whole file name.
export function isFlowName(path: string): boolean {
  return path === flowFileName || path.endsWith(`/${flowFileName}`)
}

// The screens of an app as the disk has them: the screen files (none for an
// app with its own router), the `flow.json` files, and the list.
export type ScreenList = { files: ScreenFile[]; flows: FlowFile[]; screens: ScreenEntry[]; errors: FlowError[] }

export function readScreenList(root: string, settings: Settings): ScreenList {
  const folder = screensFolder(settings)
  const files = folder === null ? [] : readScreenFiles(root, posix.join(root, folder))
  const flows = readFlowFiles(root, posix.join(root, flowsFolder(settings)))
  const read = readFlows(flows)
  return { files, flows, screens: screenList(files, settings, read), errors: flowErrors(read) }
}

// The ids of the screens, for the file API: the names of the files only.
export function screenIds(root: string, { screens }: Settings): string[] {
  if (screens.kind === 'list') return screens.list.map((screen) => screen.id)
  return screenNames(posix.join(root, screens.folder)).map((name) => name.slice(0, -screenExtension.length))
}
