import { defineConfig } from 'vitest/config'
import { toolRoot } from './tools/project.ts'
import { tokensAlias } from './tools/tool-aliases.ts'

// The tests of the sample app import the token module of the tool by its name,
// `canvas-editor/tokens` (`tokensAlias`).

export default defineConfig({
  resolve: { alias: [tokensAlias(toolRoot)] },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tools/**/*.test.ts', 'sample/src/**/*.test.ts'],
  },
})
