import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import {
  copyFiles,
  exportedFiles,
  exportReport,
  parseFileList,
  targetProblem,
} from './export.ts'

describe('exportedFiles', () => {
  test('leaves out the plans and the choice of the agents; the sample app and the lock file stay', () => {
    const stay = [
      'AGENTS.md',
      'docs/canvas-tool-plan.md',
      'package-lock.json',
      'package.json',
      'sample/canvas/library/AGENTS.md',
      'sample/src/screens/onboarding/welcome.tsx',
      'src/editor/main.tsx',
    ]
    const left = ['agents.json', 'docs/plans/20261120-library-packs.md', 'docs/plans/completed/20261116-canvas-read-only-path.md']
    expect(exportedFiles([...left, ...stay])).toEqual(stay)
    expect(exportedFiles([])).toEqual([])
  })

  test('leaves out the stories, the specifications, the archive and the skills of OpenSpec', () => {
    const left = [
      'stories/onboarding.md',
      'archive/20261211-1405/README.md',
      'openspec/config.yaml',
      'openspec/specs/team/spec.md',
      ...['.agents', '.github', '.claude'].flatMap((folder) => [
        `${folder}/skills/openspec/SKILL.md`,
        `${folder}/skills/openspec-propose/SKILL.md`,
      ]),
      // Git lists a link to a folder as one file.
      '.claude/skills/openspec-explore',
      '.kiro/skills/openspec/SKILL.md',
      '.agents/skills/.openspec-target',
    ]
    const stay = [
      '.agents/skills/canvas-stories/SKILL.md',
      '.claude/skills/my-openspec/SKILL.md',
      'guide/skills/openspec-notes/SKILL.md',
      'guide/stories.md',
      'src/archive/a.ts',
      'tools/openspec.ts',
      'tools/templates/openspec-config.yaml.template',
    ]
    expect(exportedFiles([...left, ...stay])).toEqual(stay)
  })

  test('leaves out the input material, the context and the handoff', () => {
    const left = ['context.md', 'handoff/20261211.md', 'sources/2026-12-11-review.md', 'sources/interviews/anna.txt']
    // Only the names at the root are content of the project: the guide has files with the same names.
    const stay = [
      'docs/handoff/a.md',
      'guide/context.md',
      'guide/skills/canvas-handoff/SKILL.md',
      'guide/sources.md',
      'src/sources/a.ts',
    ]
    expect(exportedFiles([...left, ...stay])).toEqual(stay)
  })

  test('a name that starts as one of them, or is in a different folder, stays', () => {
    const tracked = ['docs/plans.md', 'sample/stories/a.md', 'stories.md', 'tools/agents.json']
    expect(exportedFiles(tracked)).toEqual(tracked)
  })
})

describe('parseFileList', () => {
  test('splits the list at each NUL character', () => {
    expect(parseFileList('a.ts\0docs/b c.md\0')).toEqual(['a.ts', 'docs/b c.md'])
    expect(parseFileList('')).toEqual([])
  })
})

describe('exportReport', () => {
  test('names the folder, the sample app and the commands for an app', () => {
    const text = exportReport('/out/tool', 12, 0)
    expect(text).toContain('/out/tool: 12 files')
    expect(text.indexOf('npm run dev')).toBeGreaterThan(text.indexOf('npm install'))
    expect(text).toContain('npx canvas init')
    expect(text).not.toContain('not committed')
  })

  test('counts the exported files with changes that are not committed', () => {
    expect(exportReport('/out/tool', 12, 1)).toContain('1 exported file has changes that are not committed')
    expect(exportReport('/out/tool', 12, 3)).toContain('3 exported files have changes that are not committed')
  })
})

describe('the copy', () => {
  let folder: string
  let source: string
  let target: string

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'canvas-export-'))
    source = join(folder, 'source')
    target = join(folder, 'target')
    const files: Record<string, string> = {
      'package.json': '{}',
      'src/editor/main.tsx': 'main',
      'stories/a.md': 'story',
    }
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(source, file)), { recursive: true })
      writeFileSync(join(source, file), text)
    }
  })

  afterEach(() => {
    rmSync(folder, { recursive: true, force: true })
  })

  test('copies the exported files with their folders', () => {
    const files = exportedFiles([
      'package.json',
      'src/editor/main.tsx',
      'stories/a.md',
    ])
    expect(targetProblem(target, source)).toBeNull()
    copyFiles(source, target, files)
    expect(readFileSync(join(target, 'package.json'), 'utf8')).toBe('{}')
    expect(readFileSync(join(target, 'src/editor/main.tsx'), 'utf8')).toBe('main')
    expect(existsSync(join(target, 'stories'))).toBe(false)
  })

  test('an empty folder can take the export', () => {
    mkdirSync(target)
    expect(targetProblem(target, source)).toBeNull()
  })

  test('refuses a folder that is not empty', () => {
    mkdirSync(target)
    writeFileSync(join(target, 'old.txt'), 'old')
    expect(targetProblem(target, source)).toBe(`${target} is not empty: choose a new or an empty folder`)
  })

  test('refuses a file in the place of the folder', () => {
    writeFileSync(target, 'file')
    expect(targetProblem(target, source)).toBe(`${target} is not a folder`)
  })

  test('refuses the project folder and a folder in it', () => {
    const problem = `is in the project: choose a folder outside ${source}`
    expect(targetProblem(source, source)).toBe(`${source} ${problem}`)
    expect(targetProblem(join(source, 'out'), source)).toBe(`${join(source, 'out')} ${problem}`)
    expect(targetProblem(join(folder, 'source-2'), source)).toBeNull()
    // A folder of the project whose name starts with two dots is in it.
    expect(targetProblem(join(source, '..export'), source)).toBe(`${join(source, '..export')} ${problem}`)
  })

  test.skipIf(process.platform === 'win32')('a link into the project is in it; a link to nothing is refused', () => {
    const link = join(folder, 'link')
    symlinkSync(source, link)
    expect(targetProblem(join(link, 'out'), source)).toBe(`${join(link, 'out')} is in the project: choose a folder outside ${source}`)
    symlinkSync(join(folder, 'nothing'), target)
    expect(targetProblem(target, source)).toBe(`${target} is a link to a folder that does not exist`)
  })

  test('where a name has no case, a folder of the project in a different case is in it', () => {
    const upper = join(source.toUpperCase(), 'out')
    expect(targetProblem(upper, source, true)).toBe(`${upper} is in the project: choose a folder outside ${source}`)
    expect(targetProblem(upper, source, false)).toBeNull()
  })

  test('a file that is missing in the source stops the copy before it starts', () => {
    expect(() => copyFiles(source, target, ['package.json', 'missing.ts', 'gone/b.ts'])).toThrow(
      'tracked files are missing on the disk: missing.ts, gone/b.ts',
    )
    expect(existsSync(target)).toBe(false)
  })

  test.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'an error during the copy removes what it wrote, and the target can take the export again',
    () => {
      const locked = join(source, 'src/editor/main.tsx')
      chmodSync(locked, 0o000)
      try {
        expect(() => copyFiles(source, target, ['package.json', 'src/editor/main.tsx'])).toThrow()
        expect(existsSync(target)).toBe(false)
        mkdirSync(target)
        expect(() => copyFiles(source, target, ['package.json', 'src/editor/main.tsx'])).toThrow()
        expect(readdirSync(target)).toEqual([])
        expect(targetProblem(target, source)).toBeNull()
      } finally {
        chmodSync(locked, 0o644)
      }
    },
  )
})
