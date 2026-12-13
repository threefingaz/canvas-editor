import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { diskOf as realDisk } from './disk.ts'
import { foldsCase, slashes } from './project.ts'
import { contextPresence, handoffDocuments, listed, unreadableFolder, type Disk } from './disk.ts'

// A disk of plain objects: a file is its text (null for one that gives no
// text), a folder is an array of its names.
function diskOf(entries: Record<string, string | null | string[]>): Disk {
  return {
    read: (path) => {
      const value = entries[path]
      return typeof value === 'string' ? value : null
    },
    entries: (path) => {
      const value = entries[path]
      return Array.isArray(value) ? value : null
    },
    folder: (path) => Array.isArray(entries[path]),
  }
}

describe('contextPresence', () => {
  test('a file with text, no file, a folder, and a file that its folder lists and that gives no text', () => {
    expect(contextPresence(diskOf({ '/h': ['context.md'], '/h/context.md': '# Context' }), '/h')).toBe('present')
    expect(contextPresence(diskOf({ '/h': [] }), '/h')).toBe('absent')
    expect(contextPresence(diskOf({ '/h': ['context.md'], '/h/context.md': [] }), '/h')).toBe('folder')
    expect(contextPresence(diskOf({ '/h': ['context.md'], '/h/context.md': null }), '/h')).toBe('unreadable')
  })

  test('a file in a different case that gives no text is unreadable where a name has no case', () => {
    expect(contextPresence(diskOf({ '/h': ['CONTEXT.md'] }), '/h')).toBe(foldsCase ? 'unreadable' : 'absent')
  })
})

describe('listed', () => {
  test('with or without the case of the letters', () => {
    expect(listed(['CONTEXT.md'], 'context.md', true)).toBe(true)
    expect(listed(['CONTEXT.md'], 'context.md', false)).toBe(false)
    expect(listed(['context.md'], 'context.md', false)).toBe(true)
  })
})

describe.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('diskOf: a folder that cannot be read', () => {
  test('is a folder with no names that the disk reads', () => {
    const root = mkdtempSync(join(tmpdir(), 'canvas-disk-'))
    const folder = join(root, 'context.md')
    mkdirSync(folder)
    writeFileSync(join(folder, 'a.md'), 'x')
    chmodSync(folder, 0o000)
    try {
      const disk = realDisk()
      expect(disk.entries(slashes(folder))).toBeNull()
      expect(disk.folder(slashes(folder))).toBe(true)
      expect(unreadableFolder(disk, slashes(folder))).toBe(true)
      expect(unreadableFolder(disk, slashes(root))).toBe(false)
      expect(contextPresence(disk, slashes(root))).toBe('folder')
    } finally {
      chmodSync(folder, 0o755)
      rmSync(root, { recursive: true, force: true })
    }
  })
})

describe('handoffDocuments', () => {
  test('only the files at the top with the name of a handoff document, sorted', () => {
    const disk = diskOf({
      '/h/handoff': ['20261211-2.md', 'notes.md', '20261210.md', '20261212.md', 'old'],
      '/h/handoff/20261212.md': [],
      '/h/handoff/old': ['20261201.md'],
    })
    expect(handoffDocuments(disk, '/h/handoff')).toEqual(['20261210.md', '20261211-2.md'])
    expect(handoffDocuments(disk, '/h/none')).toEqual([])
  })

  test('a folder that cannot be read is not a document', () => {
    const disk = { ...diskOf({ '/h/handoff': ['20261210.md', '20261211.md'] }), folder: (path: string) => path === '/h/handoff/20261211.md' }
    expect(handoffDocuments(disk, '/h/handoff')).toEqual(['20261210.md'])
  })
})
