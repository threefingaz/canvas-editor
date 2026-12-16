// The pure parts of the token script (`build-tokens.ts`) and of the token
// plugin (`tokens-plugin.ts`).

import { posix } from 'node:path'
import { isRecord, textStyleParts } from '../src/tokens/format.ts'
import { libraryFolders } from './library-info.ts'
import type { Settings } from './options.ts'

// The folders that the token plugin watches, absolute with `/`: the folder of
// the token entry, and each folder of the library in the app (its stylesheets
// or its theme, which an entry can read). None with no entry. An entry
// directly in the root of the app or in `src` would watch each file of the
// app, thus it is watched by its own path.
export function watchedFolders(settings: Settings, root: string): string[] {
  if (settings.tokens === null) return []
  const folder = posix.dirname(settings.tokens)
  const entry = folder === '.' || folder === 'src' ? settings.tokens : folder
  return [posix.join(root, entry), ...libraryFolders(settings, root)]
}

// The token entry of a run of the script (`build-tokens.ts`), relative to the
// root of the app, null with none. The dev server gives the one of its option
// as the argument (`tokens-plugin.ts`): the script then does not load the Vite
// config of the app a second time, which takes most of a run. With no
// argument (the command by hand), `readSettings` reads it from the config.
export async function tokenEntry(args: readonly string[], readSettings: () => Promise<Pick<Settings, 'tokens'>>): Promise<string | null> {
  if (args.length > 1) throw new Error(`the command tokens takes one token entry at most, not ${args.length}: ${args.join(' ')}`)
  if (args.length === 1) {
    if (args[0] === '') throw new Error('the token entry of the command tokens is empty')
    return args[0]
  }
  return (await readSettings()).tokens
}

// The tokens from the module of a token entry, which a dynamic import gives
// with no type. The function `tokens` may also give a promise of the list. An
// error names the entry when the module has no function `tokens`.
export async function entryTokens(module: unknown, path: string): Promise<unknown> {
  const value = isRecord(module) ? module.tokens : undefined
  if (typeof value !== 'function') throw new Error(`${path} must export a function tokens()`)
  return await value()
}

// The fields of a token and of a media value of the token format
// (`parseTokens` in `src/tokens/format.ts`).
const tokenFields = new Set(['id', 'group', 'name', 'value', 'code', 'cssVar', 'factor', 'selector', 'media'])
const mediaFields = new Set(['query', 'value'])
const styleFields = new Set<string>(textStyleParts)

// The first part of a text style value that the format does not have, or
// undefined (also for a value that is not an object).
const extraPart = (value: unknown) => (isRecord(value) ? Object.keys(value).find((key) => !styleFields.has(key)) : undefined)

// Pure: the first field of the entry that the token format does not have (of
// a token, of a media value, or a part of a text style value), as
// `token <n> "<id>" has the field "<name>"`, or null. The script writes the
// tokens as the entry gives them (the sequence of its fields), thus
// a field that `parseTokens` leaves out would go into the file unchecked.
export function unknownField(entry: readonly unknown[]): string | null {
  for (const [index, token] of entry.entries()) {
    if (!isRecord(token)) continue
    const label = `token ${index + 1}${typeof token.id === 'string' ? ` "${token.id}"` : ''}`
    const field = Object.keys(token).find((key) => !tokenFields.has(key))
    if (field !== undefined) return `${label} has the field "${field}", which the token format does not have`
    const part = extraPart(token.value)
    if (part !== undefined) return `${label} has a text style with the part "${part}", which the token format does not have`
    const media = Array.isArray(token.media) ? token.media : []
    for (const value of media) {
      const extra = isRecord(value) ? Object.keys(value).find((key) => !mediaFields.has(key)) : undefined
      if (extra !== undefined) return `${label} has a media value with the field "${extra}", which the token format does not have`
      const inner = isRecord(value) ? extraPart(value.value) : undefined
      if (inner !== undefined) return `${label} has a media value whose text style has the part "${inner}", which the token format does not have`
    }
  }
  return null
}
