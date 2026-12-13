// The module of the tool that a token entry imports by its name,
// `canvas-editor/tokens` (`exports` of `package.json`), as an alias for the
// places where Node does not resolve it: the scripts of the command, which run
// the token entry through the module runner of Vite (`cli.ts`), and the tests
// (`vitest.config.ts`). `tsconfig.app.json` has the same in `paths`.

import { posix } from 'node:path'

export const tokensModule = 'canvas-editor/tokens'

// The file of that module, from the folder of the tool.
export const tokensEntryFile = 'src/tokens/index.ts'

// `tool` is the folder of the tool with `/` between the parts.
export function tokensAlias(tool: string): { find: RegExp; replacement: string } {
  return { find: new RegExp(`^${tokensModule}$`), replacement: posix.join(tool, tokensEntryFile) }
}
