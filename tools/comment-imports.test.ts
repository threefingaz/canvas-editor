import { readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync, Visitor } from 'vite'
import { describe, expect, test } from 'vitest'

// The comment layer of the page of the prototype (`src/runtime/comment/`)
// runs in the page of the app, with the React of the app, and imports pure
// modules of the editor: an exception of the rule that the runtime imports
// its own folder only (docs/development.md). The modules that it reaches must
// stay pure: no `react`, no `virtual:` module, no component, and no store or
// sync of the editor.

const root = fileURLToPath(new URL('..', import.meta.url))
const entries = ['src/runtime/comment/panel-source.ts', 'src/runtime/comment/index.ts', 'src/runtime/comment/requests-client.ts', 'src/runtime/comment/agent-copy.ts']

// The modules that a file imports for their values: a type import goes away
// in the build.
function valueImports(file: string): string[] {
  const code = readFileSync(file, 'utf8')
  const { program } = parseSync(file, code)
  const found: string[] = []
  const typeOnly = (node: { importKind?: string; exportKind?: string; specifiers?: { importKind?: string; exportKind?: string }[] }) =>
    node.importKind === 'type' ||
    node.exportKind === 'type' ||
    (node.specifiers !== undefined && node.specifiers.length > 0 && node.specifiers.every((entry) => entry.importKind === 'type' || entry.exportKind === 'type'))
  new Visitor({
    ImportDeclaration(node) {
      if (!typeOnly(node as never)) found.push(node.source.value)
    },
    ExportNamedDeclaration(node) {
      if (node.source && !typeOnly(node as never)) found.push(node.source.value)
    },
    ExportAllDeclaration(node) {
      if (node.exportKind !== 'type') found.push(node.source.value)
    },
    ImportExpression(node) {
      if (node.source.type === 'Literal' && typeof node.source.value === 'string') found.push(node.source.value)
    },
  }).visit(program)
  return found
}

// Each `import()` of a text in a file, and whether it is in the block of a
// literal `if (import.meta.env.DEV)`.
function dynamicImports(file: string): { source: string; dev: boolean }[] {
  const code = readFileSync(file, 'utf8')
  const { program } = parseSync(file, code)
  const found: { source: string; dev: boolean }[] = []
  type Node = { type?: string; start?: number; end?: number; [key: string]: unknown }
  const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null && typeof (value as Node).type === 'string'
  const textOf = (node: Node) => code.slice(node.start, node.end)
  const walk = (node: Node, dev: boolean) => {
    if (node.type === 'ImportExpression') {
      const source = node.source as Node
      if (source.type === 'Literal' && typeof source.value === 'string') found.push({ source: source.value, dev })
    }
    for (const [key, value] of Object.entries(node)) {
      // The block of the `if`, not its `else`.
      const inside = dev || (node.type === 'IfStatement' && key === 'consequent' && textOf(node.test as Node) === 'import.meta.env.DEV')
      for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) walk(child, inside)
    }
  }
  walk(program as unknown as Node, false)
  return found
}

function reached(): { files: string[]; bare: string[] } {
  const files = new Set<string>()
  const bare = new Set<string>()
  const queue = entries.map((entry) => resolve(root, entry))
  while (queue.length > 0) {
    const file = queue.pop()!
    if (files.has(file)) continue
    files.add(file)
    for (const source of valueImports(file)) {
      if (source.startsWith('.')) queue.push(resolve(dirname(file), source))
      else bare.add(source)
    }
  }
  return { files: [...files].map((file) => relative(root, file).replaceAll('\\', '/')).sort(), bare: [...bare].sort() }
}

describe('the modules that the comment layer reaches', () => {
  const { files, bare } = reached()

  test('take in the pure modules of the editor that the layer needs', () => {
    for (const file of [
      'src/editor/locate/fiber.ts',
      'src/editor/selection/pick.ts',
      'src/editor/selection/target.ts',
      'src/editor/selection/marquee.ts',
      'src/editor/selection/group.ts',
      'src/editor/selection/geometry.ts',
      'src/editor/selection/move.ts',
      'src/editor/comments/pins.ts',
      'src/editor/edits/anchor.ts',
      'src/editor/edits/model.ts',
      'src/editor/edits/keep.ts',
      'src/editor/edits/summary.ts',
      'src/editor/inspector/edit.ts',
      'src/editor/preview/apply.ts',
      'src/editor/focus.ts',
      'src/editor/canvas/screen-rects.ts',
      'src/editor/copy-state.ts',
      'src/editor/requests/agent-sentence.ts',
      'src/editor/requests/copy-texts.ts',
      'src/editor/requests/client.ts',
      'src/related/pins.ts',
      'src/requests/format.ts',
      'src/requests/api.ts',
      'src/words.ts',
    ]) {
      expect(files).toContain(file)
    }
  })

  test('have no package and no virtual module', () => {
    expect(bare).toEqual([])
  })

  test('have no component, no store and no sync of the editor', () => {
    const impure = files.filter((file) => file.endsWith('.tsx') || /(^|[/-])(store|sync)\.ts$/.test(file) || file.endsWith('.css'))
    expect(impure).toEqual([])
  })

  test('the panel, which is in the build, does not import the layer for its values', () => {
    const panel = valueImports(resolve(root, 'src/runtime/panel.ts'))
    // The part of the dev server, which loads the layer and its client.
    const dynamic = ['./comment/panel-source.ts']
    expect(panel.filter((source) => source.startsWith('./comment/'))).toEqual(dynamic)
    // Only as `import()` in the block of a literal `if (import.meta.env.DEV)`:
    // a build has none of them (`single-file.test.ts` checks the build).
    expect(dynamicImports(resolve(root, 'src/runtime/panel.ts'))).toEqual(dynamic.map((source) => ({ source, dev: true })))
  })
})
