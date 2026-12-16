import { describe, expect, test } from 'vitest'
import { formatVersion } from '../src/requests/format.ts'
import type { Disk } from './disk.ts'
import { requestFiles, requestsText } from './request-list.ts'

const folder = '/app/.canvas/requests'

// A disk with these files. `locked` has the folders that cannot be read.
function diskWith(files: Record<string, string>, locked: string[] = []): Disk {
  const below = (path: string) => Object.keys(files).filter((file) => file.startsWith(`${path}/`))
  const isFolder = (path: string) => locked.includes(path) || below(path).length > 0
  return {
    read: (path) => files[path] ?? null,
    entries: (path) =>
      locked.includes(path) || !isFolder(path) ? null : [...new Set(below(path).map((file) => file.slice(path.length + 1).split('/')[0]))],
    folder: isFolder,
  }
}

function request(screen: string, replies: (string | null)[]): string {
  const edits = replies.map((reply, index) => ({
    id: `c${index}`,
    target: null,
    width: 1440,
    change: { kind: 'comment', text: 'Shorter' },
    ...(reply === null ? {} : { reply: { status: 'unclear', text: reply } }),
  }))
  return JSON.stringify({ version: formatVersion, screen, file: `src/screens/${screen}.tsx`, edits })
}

describe('canvas requests', () => {
  test('lists the files of the flows with their counts', () => {
    const disk = diskWith({
      [`${folder}/clients/all.json`]: request('clients/all', [null, 'Which one?']),
      [`${folder}/home.json`]: request('home', [null]),
      [`${folder}/clients/.DS_Store`]: '',
    })
    const files = requestFiles(disk, '/app')
    expect(files).toEqual([
      { path: `${folder}/clients/all.json`, changes: 2, replied: 1 },
      { path: `${folder}/home.json`, changes: 1, replied: 0 },
    ])
    expect(requestsText('/app', files)).toBe(
      [
        `3 changes in 2 request files in ${folder}`,
        `${folder}/clients/all.json: 2 changes, 1 with a reply`,
        `${folder}/home.json: 1 change`,
      ].join('\n'),
    )
  })

  test('with no file it names the folder that it read and the other cause', () => {
    const text = requestsText('/app', requestFiles(diskWith({}), '/app'))
    expect(text).toContain(`No request files in ${folder}`)
    expect(text).toContain('worktree')
  })

  test('a file that is not valid is listed with its cause', () => {
    const files = requestFiles(diskWith({ [`${folder}/a.json`]: '{' }), '/app')
    expect(files).toEqual([{ path: `${folder}/a.json`, error: expect.stringContaining('not a valid request') }])
  })

  test('a folder that cannot be read is not an empty one', () => {
    expect(() => requestFiles(diskWith({}, [folder]), '/app')).toThrow('cannot be read')
    const flow = `${folder}/clients`
    expect(requestFiles(diskWith({ [`${flow}/a.json`]: '' }, [flow]), '/app')).toEqual([{ path: flow, error: 'the folder cannot be read' }])
  })
})
