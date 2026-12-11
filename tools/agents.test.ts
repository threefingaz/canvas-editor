import { describe, expect, test } from 'vitest'
import { agentFolders, agentsText, chosenPlaces, foldersFrom, instructionFilesOf, instructionOf, noAgents, parseAgents, skillFoldersOf } from './agents.ts'
import { diskOf } from './disk.ts'
import { plainDisk } from './disk-fixtures.ts'
import { openspecPackage } from './openspec.ts'
import { toolRoot } from './project.ts'

const names = new Map([
  ['claude', '.claude/skills'],
  ['other', '.agents/skills'],
])

describe('chosenPlaces', () => {
  const places = (...values: string[]) => chosenPlaces(values, () => names).places
  const problems = (...values: string[]) => chosenPlaces(values, () => names).problems

  test('a name, a folder and an instruction file', () => {
    expect(places('claude')).toEqual({ skills: ['.claude/skills'], instructions: ['CLAUDE.md'] })
    expect(places('.bot', './.bot/skills/', 'tools\\bot')).toEqual({ skills: ['.bot/skills', 'tools/bot/skills'], instructions: [] })
    expect(places('BOT.md', 'docs/bot.MD')).toEqual({ skills: [], instructions: ['BOT.md', 'docs/bot.MD'] })
  })

  test('an agent that reads the shared folder needs no folder of its own', () => {
    expect(places('Other', 'AGENTS.md')).toEqual(noAgents)
    expect(problems('Other')).toEqual([])
  })

  test('refuses an unknown name, a path out of the host, and a folder that is for no agent', () => {
    expect(problems('nope')[0]).toContain('The names: claude, other.')
    for (const value of ['../x', '/abs', './', '.', 'a/../b', 'C:/x', '../X.md', '.git', '.GIT', 'Node_Modules/x', '.bot/rules/x.mdc', '.bot.yml', 'a//b', '.x$y']) expect(problems(value), value).toHaveLength(1)
  })

  test('with no list, only a name fails', () => {
    let reads = 0
    const list = () => {
      reads++
      return null
    }
    expect(chosenPlaces(['.bot', 'a/b', 'BOT.md'], list).problems).toEqual([])
    expect(reads).toBe(0)
    expect(chosenPlaces(['claude'], list).problems).toHaveLength(1)
  })
})

describe('parseAgents', () => {
  test('reads what agentsText writes; no file is no choice', () => {
    const places = { skills: ['.bot/skills'], instructions: ['BOT.md'] }
    expect(parseAgents(agentsText(places))).toEqual(places)
    expect(parseAgents(null)).toEqual(noAgents)
    expect(parseAgents('{}')).toEqual(noAgents)
  })

  test('throws for a file that is not valid', () => {
    for (const text of ['x', '[]', '{ "skills": "a" }', '{ "skills": ["../a"] }', '{ "skills": ["A.md"] }', '{ "instructions": ["a.txt"] }']) expect(() => parseAgents(text), text).toThrow('agents.json')
  })
})

describe('the places in a host', () => {
  const disk = plainDisk({ '/h/.github/x': '', '/h/.bot/skills/a/SKILL.md': '', '/h/.git/skills/a': '', '/h/.empty/x': '', '/h/plain/skills/a': '', '/h/CLAUDE.md': '' })

  test('the shared folder, the known ones, each folder of skills that is there, and the chosen ones', () => {
    expect(skillFoldersOf(disk, '/h', { skills: ['.bot/skills', 'x/skills'], instructions: [] })).toEqual(['.agents/skills', '.github/skills', '.bot/skills', 'x/skills'])
  })

  test('the instruction files', () => {
    expect(instructionFilesOf(disk, '/h', { skills: [], instructions: ['BOT.md', 'CLAUDE.md'] })).toEqual(['AGENTS.md', 'CLAUDE.md', 'BOT.md'])
  })
})

describe('the list of agents', () => {
  test('with no package there is no list', () => {
    expect(agentFolders(plainDisk({}), '/nowhere')).toBeNull()
  })

  test('foldersFrom takes only pairs of texts', () => {
    expect(foldersFrom('[["a","x\\\\skills"],["b"],["c",1]]')).toEqual(new Map([['a', 'x/skills']]))
    for (const text of ['', '{}', '[]']) expect(foldersFrom(text)).toBeNull()
  })

  test.runIf(openspecPackage(diskOf(), toolRoot) !== null)('the installed package gives it', () => {
    const list = agentFolders(diskOf(), toolRoot)
    expect(list?.get('claude')).toBe('.claude/skills')
    // One that the installer of OpenSpec does not know, and one that it knows to read the shared folder.
    expect(list?.get('gigacode')).toBe('.gigacode/skills')
    expect(list?.get('cursor')).toBe('.agents/skills')
    expect(list?.get('agents')).toBe('.agents/skills')
    for (const name of Object.keys(instructionOf)) expect(list?.has(name), name).toBe(true)
    for (const [name, folder] of list ?? []) expect(chosenPlaces([`./${folder}`], () => null).problems, name).toEqual([])
  })
})
