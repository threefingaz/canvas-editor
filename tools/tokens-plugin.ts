// Development only: writes the token file at the start and after a change of
// the library, and gives it to the editor.
//
// The tokens come from the token entry of the app (the option `tokens`,
// `build-tokens.ts`). The plugin runs the command `canvas tokens`
// (`bin/canvas.js`) in a new Node process: a new process imports the changed
// files, not the ones that it loaded before. The script writes nothing when
// the tokens are the same.
//
// The changes that start a run are code files and stylesheets in the folder of
// the entry and in the folders of the library in the app, not test files
// (`token-writes.ts`). One run at a time: a change during a run starts one more
// run after it (`run-queue.ts`). An error of the script shows in the output of
// the dev server, and the server keeps running. When the server closes (also
// for a restart), the run stops and no queued run starts.
//
// The plugin gives the editor the text of the token file as
// `virtual:canvas-tokens` and updates that module when the file is written,
// added or removed: the module of the editor that imports it
// (`src/editor/tokens/editor-tokens.ts`) takes the new text with no reload.

import { spawn, type ChildProcess } from 'node:child_process'
import { homedir } from 'node:os'
import { posix } from 'node:path'
import type { Readable } from 'node:stream'
import { normalizePath, type Logger, type Plugin } from 'vite'
import { formatTokens } from '../src/tokens/format.ts'
import type { CanvasContext } from './plugin.ts'
import { diskCase, hostProblem, readText, tokensFile, toolRoot } from './project.ts'
import { createRunQueue } from './run-queue.ts'
import { watchedFolders } from './token-state.ts'
import { writesTokens } from './token-writes.ts'
import { fileEvent } from './watch.ts'

const command = posix.join(toolRoot, 'bin/canvas.js')
const tokensModuleId = 'virtual:canvas-tokens'
const resolvedTokensId = `\0${tokensModuleId}`

function lastLine(text: string): string {
  return text.trim().split('\n').at(-1) ?? ''
}

// The result of one run of the script: an error text for a failure, and the
// output.
type RunResult = { error?: string; output: string }

// The parts of a process that the plugin uses.
type Run = Pick<ChildProcess, 'on' | 'kill'> & { stdout: Readable; stderr: Readable }
export type StartProcess = (file: string, args: string[], options: { cwd: string }) => Run

// `onTokens` runs after a change of the token file: the level of the library
// depends on it (`levelOf`).
export function tokensPlugin(
  { root, settings }: CanvasContext,
  onTokens: () => void = () => {},
  startProcess: StartProcess = spawn,
): Plugin {
  const file = posix.join(root, tokensFile)
  // With no entry the editor has an empty list, whatever an older file says.
  const text = () => (settings.tokens === null ? formatTokens([]) : readText(file))
  let logger: Logger | null = null
  // A closed server (a restart, the end of the command) starts no run, stops
  // the one that runs, and reports nothing: the next server has its own.
  let closed = false
  let current: Run | null = null

  const start = (finish: (result: RunResult) => void) => {
    const entry = settings.tokens
    if (closed || entry === null) return finish({ output: '' })
    let output = ''
    // The entry of the option goes as the argument, thus the script does not
    // load the Vite config of the app again (`tokenEntry`).
    const child = startProcess(process.execPath, [command, 'tokens', '--project', root, '--', entry], { cwd: root })
    current = child
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')))
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')))
    child.on('error', (error) => {
      if (current === child) current = null
      finish({ error: error.message, output })
    })
    child.on('close', (code, signal) => {
      if (current === child) current = null
      if (code === 0) finish({ output })
      else finish({ error: signal ? `signal ${signal}` : `exit code ${code}`, output })
    })
  }

  const report = ({ error, output }: RunResult) => {
    if (closed) return
    if (error === undefined) logger?.info(`canvas tokens: ${lastLine(output)}`, { timestamp: true })
    else logger?.error(`canvas tokens: the script failed (${error})\n${output.trim()}`, { timestamp: true })
  }

  const run = createRunQueue(start, report)

  return {
    name: 'canvas-tokens',
    apply: 'serve',
    resolveId(id) {
      if (id === tokensModuleId) return resolvedTokensId
    },
    load(id) {
      if (id === resolvedTokensId) return `export default ${JSON.stringify(text())}\n`
    },
    closeBundle() {
      closed = true
      current?.kill()
    },
    hotUpdate({ file: changed }) {
      if (this.environment.name !== 'client' || normalizePath(changed) !== file) return
      onTokens()
      const module = this.environment.moduleGraph.getModuleById(resolvedTokensId)
      if (!module) return []
      this.environment.moduleGraph.invalidateModule(module)
      return [module]
    },
    configureServer(server) {
      logger = server.config.logger
      if (settings.tokens === null) return
      // In the case of the disk (`diskCase`), as the watcher gives each path:
      // a folder of the option can be written in a different case. A folder
      // that is the home folder or the root of the file system
      // (`hostProblem`) is not watched: the watcher would read each file there.
      const home = homedir()
      const folders = watchedFolders(settings, root)
        .map(diskCase)
        .filter((folder) => hostProblem(folder, home) === null)
      server.watcher.add(folders)
      server.watcher.on('all', (event, changed) => {
        if (fileEvent(event) && writesTokens(normalizePath(changed), folders)) run()
      })
      run()
    },
  }
}
