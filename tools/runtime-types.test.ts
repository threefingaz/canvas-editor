import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'

// The types of each entry of the package are written by hand: an app has the
// same names as the code gives, and no type of a module of the tool. A `.ts`
// file of a package is a file of the type check of the app, with the options
// of the app (`skipLibCheck` leaves out only a `.d.ts` file): the code of the
// tool fails there with no `allowImportingTsExtensions`, with an older `lib`
// and with no types of Node.

const read = (name: string) => readFileSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), 'utf8')
const entries = {
  './vite': { types: './vite-plugin.d.ts', default: './vite-plugin.js' },
  './runtime': { types: './runtime.d.ts', default: './src/runtime/index.ts' },
  './tokens': { types: './tokens.d.ts', default: './src/tokens/index.ts' },
}

describe('the types of the entries', () => {
  test('each entry has its types, and they are in the package', () => {
    const { exports, files } = JSON.parse(read('package.json')) as { exports: Record<string, unknown>; files: string[] }
    expect(exports).toEqual({ ...entries, './package.json': './package.json' })
    for (const { types } of Object.values(entries)) expect(files).toContain(types.slice(2))
  })

  test('import no module of the tool: only the types of React', () => {
    for (const { types } of Object.values(entries)) {
      const sources = [...read(types).matchAll(/(?:from|import\(|reference \w+=)\s*['"]([^'"]+)['"]/g)].map((match) => match[1])
      expect(sources, types).toEqual(types === './runtime.d.ts' ? ['react'] : [])
    }
  })

  test('runtime.d.ts has each name that the runtime exports', () => {
    const code = read('src/runtime/index.ts')
    const names = [
      ...[...code.matchAll(/^export function (\w+)/gm)].map((match) => match[1]),
      ...[...code.matchAll(/^export \{ ([^}]+) \}/gm)].flatMap((match) => match[1].split(', ')),
    ].sort()
    const types = [...read('runtime.d.ts').matchAll(/^export declare function (\w+)/gm)].map((match) => match[1]).sort()
    expect(names).toEqual(types)
  })
})
