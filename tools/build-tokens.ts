// Writes the token file of an app from its token entry (the option `tokens`
// of the plugin): `canvas tokens`. The command (`tools/cli.ts`) loads this
// file through the module runner of Vite, which strips the types. The dev
// server runs the command too, at its start and after a change of the library
// (`tokens-plugin.ts`), with the token entry of its option as the argument
// (`tokenEntry`).

import { mkdirSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import { formatTokens, messageOf, parseTokens, type Token } from '../src/tokens/format.ts'
import { appSettings } from './app-config.ts'
import { currentProject, readText, tokensFile } from './project.ts'
import { entryTokens, tokenEntry, unknownField } from './token-state.ts'

// Not `process.exit`: the command sets the exit code, and the module runner
// of the command closes its work first.
async function main(): Promise<number> {
  const root = currentProject()
  const entryFile = await tokenEntry(process.argv.slice(2), () => appSettings(root))
  if (entryFile === null) {
    console.log('the plugin has no option `tokens`: no token file is written')
    return 0
  }

  // A dynamic import has no type: the tokens must pass the check that the
  // editor does when it reads the file. The file keeps the fields in the
  // sequence in which the entry builds each token; the check builds new
  // objects.
  const path = posix.join(root, entryFile)
  const module: unknown = await import(/* @vite-ignore */ pathToFileURL(path).href)
  const entry = await entryTokens(module, entryFile)
  const tokens = parseTokens({ tokens: entry })
  // `parseTokens` leaves out a field that the format does not have; the file
  // gets the entry as it is, thus such a field stops the script.
  const extra = unknownField(entry as unknown[])
  if (extra !== null) {
    console.error(`${entryFile}: ${extra}.`)
    return 1
  }
  const text = formatTokens(entry as Token[])

  // A file with the same content is not written: each write updates the
  // editor, and a change in the library often does not change a token.
  const file = posix.join(root, tokensFile)
  if (readText(file) === text) {
    console.log(`${tokensFile}: ${tokens.length} tokens, no change`)
  } else {
    mkdirSync(posix.dirname(file), { recursive: true })
    writeFileSync(file, text)
    console.log(`${tokensFile}: ${tokens.length} tokens`)
  }
  return 0
}

process.exitCode = await main().catch((error: unknown) => {
  console.error(messageOf(error))
  return 1
})
