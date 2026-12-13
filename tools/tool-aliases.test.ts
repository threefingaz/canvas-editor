import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { toolRoot } from './project.ts'
import { tokensAlias, tokensEntryFile, tokensModule } from './tool-aliases.ts'

describe('tokensAlias', () => {
  const alias = tokensAlias('/tool')

  test('the token module goes to its file in the tool, and no longer name does', () => {
    expect(alias.replacement).toBe(`/tool/${tokensEntryFile}`)
    expect(tokensModule.replace(alias.find, alias.replacement)).toBe(`/tool/${tokensEntryFile}`)
    for (const name of [`${tokensModule}/x`, `x/${tokensModule}`, `${tokensModule}-2`]) expect(name.replace(alias.find, alias.replacement)).toBe(name)
  })

  // The type check and the tests read the same module.
  test('the file exists, and the two configs name it', () => {
    expect(existsSync(join(toolRoot, tokensEntryFile))).toBe(true)
    expect(readFileSync(join(toolRoot, 'tsconfig.app.json'), 'utf8')).toContain(`"${tokensModule}": ["./${tokensEntryFile}"]`)
    expect(readFileSync(join(toolRoot, 'vitest.config.ts'), 'utf8')).toContain('tokensAlias(')
  })
})
