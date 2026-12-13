// Checks the screen files: `canvas check`, or `canvas check <screen>…` with ids
// or paths of screens. The command (`tools/cli.ts`) loads this file through the
// module runner of Vite. It prints the findings and exits with 1 when there is
// one. With no library it says so, and has no finding of the kind
// `not-library`. Its decisions are in `check.ts`. The screens and the library
// are the ones of the plugin in the Vite config of the app (`app-config.ts`);
// each path is relative to the root of the app.

import { messageOf } from '../src/tokens/format.ts'
import { appSettings } from './app-config.ts'
import { checkProject, checkReport, screenArgument } from './check.ts'
import type { Settings } from './options.ts'
import { currentProject, diskCase, slashes } from './project.ts'
import { readScreenList } from './screen-files.ts'

const root = currentProject()

let settings: Settings
try {
  settings = await appSettings(root)
} catch (error) {
  console.error(messageOf(error))
  process.exit(1)
}

const screens = readScreenList(root, settings)
const only: string[] = []
for (const argument of process.argv.slice(2)) {
  const id = screenArgument(argument, screens.screens, { cwd: diskCase(slashes(process.cwd())), project: slashes(root), real: diskCase })
  if (id === null) {
    console.error(`No screen has the id or the file '${argument}'.`)
    process.exit(1)
  }
  only.push(id)
}

if (settings.library.length === 0) {
  console.log('No library is connected: the check cannot tell an element of the library from a different one. It has no finding of the kinds not-library and class-name.')
}
const result = checkProject(root, screens, settings, only)
console.log(checkReport(result))
// Not `process.exit`: it can cut a long report that goes through a pipe.
process.exitCode = result.findings.length > 0 ? 1 : 0
