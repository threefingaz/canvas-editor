import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { agentSentence, toolGuidePath } from '../src/editor/requests/agent-sentence.ts'
import { partMarker } from './part.ts'
import { contextFile, handoffDocument, handoffFolder, sourcesFolder, workFolder } from './project.ts'

// The guide for the agent: the short `AGENTS.md`, the references in `guide/`
// and the skills in `guide/skills/`. An agent follows a relative link from one
// file to the next, thus each link must lead to a file. `AGENTS.md` is the
// entry that each agent reads: it stays short and names no one agent.

const root = fileURLToPath(new URL('../', import.meta.url))

function markdownFiles(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name)
    if (statSync(path).isDirectory()) return markdownFiles(path)
    return name.endsWith('.md') ? [path] : []
  })
}

function read(path: string): string {
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
}

// The targets of the Markdown links of a text that point to a file: no web
// address, no anchor in the same file. An anchor after a path is cut.
function relativeLinks(text: string): string[] {
  const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1])
  return links
    .filter((link) => !/^[a-z]+:/i.test(link) && !link.startsWith('#'))
    .map((link) => link.replace(/#.*$/, ''))
}

// The rows of the table under a `##` heading: each line that starts with `|`,
// with no header row and no separator row.
function tableRows(text: string, heading: string): string[] {
  const lines = sectionOf(text, heading).split('\n').filter((line) => line.startsWith('|'))
  return lines.slice(2)
}

// The text under a `##` heading, to the next one.
function sectionOf(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}\n`)
  if (start < 0) return ''
  const rest = text.slice(start + heading.length + 5)
  const end = rest.indexOf('\n## ')
  return end < 0 ? rest : rest.slice(0, end)
}

// The line about a kept option that changes the principle of a story.
function keptStory(text: string): string {
  return text.split('\n').find((line) => line.includes('principle of a story')) ?? ''
}

const agents = join(root, 'AGENTS.md')
const stubFolders = ['.agents/skills', '.github/skills', '.claude/skills']
const files = [agents, ...markdownFiles(join(root, 'guide')), ...stubFolders.flatMap((folder) => markdownFiles(join(root, folder)))]

describe('relativeLinks', () => {
  test('gives the paths of the links and leaves out web addresses and anchors', () => {
    const text = '[a](./a.md) [b](../b/SKILL.md#step-3) [c](https://example.com) [d](#top) `[e](f)`'
    expect(relativeLinks(text)).toEqual(['./a.md', '../b/SKILL.md', 'f'])
  })
})

describe('tableRows', () => {
  test('gives the rows of the table under its heading', () => {
    const text = '# T\n\n## One\n\n| A | B |\n|---|---|\n| x | y |\n| z | w |\n\n## Two\n\n| C |\n|---|\n| v |\n'
    expect(tableRows(text, 'One')).toEqual(['| x | y |', '| z | w |'])
    expect(tableRows(text, 'Two')).toEqual(['| v |'])
    expect(tableRows(text, 'Three')).toEqual([])
  })
})

describe('the guide', () => {
  test.each(files.map((file) => relative(root, file)))('each relative link of %s leads to a file', (name) => {
    const file = join(root, name)
    for (const link of relativeLinks(read(file))) {
      expect(existsSync(join(dirname(file), link)), `${name}: ${link}`).toBe(true)
    }
  })

  test('each row of the table in AGENTS.md links a file that exists', () => {
    const rows = tableRows(read(agents), 'What to read')
    expect(rows.length).toBeGreaterThan(5)
    for (const row of rows) {
      const links = relativeLinks(row)
      expect(links.length, row).toBeGreaterThan(0)
      for (const link of links) expect(existsSync(join(root, link)), link).toBe(true)
    }
  })

  // A pack of an older version points to these names of the guide.
  test.each(['How to create a screen', 'Screen files', 'Requests'])('the table in AGENTS.md has a row named "%s"', (name) => {
    expect(tableRows(read(agents), 'What to read').some((row) => row.includes(`**${name}:**`))).toBe(true)
  })

  test('AGENTS.md has 90 lines or less', () => {
    expect(read(agents).trimEnd().split('\n').length).toBeLessThanOrEqual(90)
  })

  // The fixed sentence names only the guide; the guide names the folder of the
  // request files in the work folder.
  test('the row of the requests in AGENTS.md has the fixed sentence', () => {
    const row = tableRows(read(agents), 'What to read').find((line) => line.includes('**Requests:**'))
    expect(row).toContain(agentSentence(toolGuidePath))
  })

  test.each(['guide/requests.md', 'guide/skills/canvas-apply/SKILL.md'])('%s names the folder of the request files', (name) => {
    expect(read(join(root, name))).toContain(`${workFolder}/requests/<screen id>.json`)
  })

  // A file search of an agent can leave out the ignored work folder.
  test.each(['AGENTS.md', 'guide/requests.md', 'guide/skills/canvas-apply/SKILL.md'])('%s names the command that lists the requests', (name) => {
    expect(read(join(root, name))).toContain('`canvas requests`')
  })

  test('guide/requests.md has the fixed sentence', () => {
    expect(read(join(root, 'guide/requests.md'))).toContain(agentSentence(toolGuidePath))
  })

  // The agent writes the marker of the block of an option as the parser
  // reads it (`part.ts`).
  test.each(['guide/requests.md', 'guide/screen-files.md', 'guide/skills/canvas-apply/SKILL.md'])(
    '%s writes the marker of the block of an option',
    (name) => {
      expect(read(join(root, name))).toContain(`{/* ${partMarker} */}`)
    },
  )

  // The stories of the project are a layer that can be missing.
  test('AGENTS.md has the folder of the stories, the row of their skill and the rule of the layers', () => {
    const text = read(agents)
    expect(tableRows(text, 'The folders').some((row) => row.startsWith('| `stories/'))).toBe(true)
    const row = tableRows(text, 'What to read').find((line) => line.includes('**Stories:**'))
    expect(relativeLinks(row ?? '')).toContain('guide/skills/canvas-stories/SKILL.md')
    expect(text).toContain('do not ask for it and do not invent its content')
  })

  test.each([
    'S-<number>',
    '`confirmed`',
    '`assumed`',
    '`unknown`',
    '**Carrier**',
    '**Situation**',
    '**Way**',
    '**Objects**',
    '**Goal**',
    // A nested flow, the screens with no flow, a story of a different file.
    '`stories/a/b.md`',
    '`stories/_root.md`',
    'takes no number of its own',
    'do not move a story file',
  ])('guide/stories.md has %s', (part) => {
    expect(read(join(root, 'guide/stories.md'))).toContain(part)
  })

  test('each part of the stories in the example of guide/stories.md has a status', () => {
    const example = /```markdown\n([\s\S]*?)```/.exec(read(join(root, 'guide/stories.md')))?.[1] ?? ''
    const parts = example.split('\n').filter((line) => /^- (Carrier|Situation|Way|Objects|Goal): /.test(line))
    expect(parts.length).toBeGreaterThanOrEqual(5)
    for (const part of parts) expect(part).toMatch(/ \[(confirmed|assumed|unknown)\]$/)
  })

  test('the guide names the author of the method in one line', () => {
    const lines = [agents, ...markdownFiles(join(root, 'guide'))].flatMap((file) => read(file).split('\n')).filter((line) => line.includes('Shapiro'))
    expect(lines).toHaveLength(1)
  })

  test('the skill of the stories has the reference, the three jobs and its limits', () => {
    const text = read(join(root, 'guide/skills/canvas-stories/SKILL.md'))
    expect(relativeLinks(text)).toContain('../../stories.md')
    expect(text.match(/^## Job \d: /gm)).toHaveLength(3)
    expect(text).toContain('`confirmed`')
    expect(text).toContain('An option gives no story')
  })

  // The input material and the context of a project: two layers that can be
  // missing, at the root of the app.
  test.each([
    ['guide/sources.md', './context.md'],
    ['guide/sources.md', './stories.md'],
    ['guide/context.md', './sources.md'],
    ['guide/context.md', './stories.md'],
    ['guide/context.md', './specs.md'],
  ])('%s links %s', (name, link) => {
    expect(relativeLinks(read(join(root, name)))).toContain(link)
  })

  test('guide/sources.md gives each of the five kinds of evidence its status', () => {
    const rows = tableRows(read(join(root, 'guide/sources.md')), 'The five kinds of evidence')
    const status = (kind: string) => rows.find((row) => row.startsWith(`| **${kind}`))?.split('|')[3]
    expect(rows).toHaveLength(5)
    for (const kind of ['An observed action', 'A retelling of a participant', 'A rule or a document']) {
      expect(status(kind), kind).toMatch(/^ `confirmed`/)
    }
    expect(status('An assumption')).toBe(' `assumed` ')
  })

  test('guide/context.md has the useful sections, the vocabulary first, in its table and its example', () => {
    const text = read(join(root, 'guide/context.md'))
    const sections = ['Vocabulary', 'Product', 'Roles', 'Limits', 'Open questions']
    expect(tableRows(text, 'The sections').map((row) => /^\| \*\*(.+?)\*\*/.exec(row)?.[1])).toEqual(sections)
    const example = /```markdown\n([\s\S]*?)```/.exec(text)?.[1] ?? ''
    expect([...example.matchAll(/^## (.+)$/gm)].map((match) => match[1])).toEqual(sections)
    // Each statement has its source or the mark of an assumption; a question has neither.
    const statements = example.slice(0, example.indexOf('## Open questions')).split('\n').filter((line) => line.startsWith('- '))
    expect(statements.length).toBeGreaterThan(3)
    for (const line of statements) expect(line).toMatch(/(\(.+\)|\[assumed\])$/)
  })

  test('guide/context.md has the section of the border with a story', () => {
    expect(read(join(root, 'guide/context.md'))).toMatch(/^## The border with a story$/m)
  })

  test('the skill of the context has the two references, the two jobs and the offer of the stories', () => {
    const text = read(join(root, 'guide/skills/canvas-context/SKILL.md'))
    for (const link of ['../../context.md', '../../sources.md', '../canvas-stories/SKILL.md']) expect(relativeLinks(text)).toContain(link)
    expect(text.match(/^## Job \d: /gm)).toHaveLength(2)
  })

  test('the skill of the feedback has the four kinds, each with the skill or the guide of its place', () => {
    const text = read(join(root, 'guide/skills/canvas-feedback/SKILL.md'))
    const rows = tableRows(text, 'The four kinds')
    expect(rows.map((row) => /^\| \*\*(.+?)\*\*/.exec(row)?.[1])).toEqual(['Work', 'Rule', 'Look', 'Nothing yet'])
    const [work, rule, look, nothing] = rows.map(relativeLinks)
    expect(work).toEqual(['../canvas-stories/SKILL.md', '../canvas-context/SKILL.md'])
    expect(rule).toEqual(['../../specs.md'])
    expect(look).toEqual(['../canvas-page/SKILL.md', '../../pages.md', '../canvas-screen/SKILL.md', '../canvas-apply/SKILL.md'])
    expect(nothing).toEqual(['../canvas-context/SKILL.md'])
    // Each row of the example of the report has one of the four kinds.
    const example = tableRows(text, 'The report')
    expect(example.map((row) => row.split('|')[4].trim()).sort()).toEqual(['Look', 'Nothing yet', 'Rule', 'Work'])
  })

  test('the skill of the feedback reads the material and has the sections of its work', () => {
    const text = read(join(root, 'guide/skills/canvas-feedback/SKILL.md'))
    expect(relativeLinks(sectionOf(text, 'What to read'))).toContain('../../sources.md')
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(headings).toEqual(expect.arrayContaining(['What to read', 'The report', 'A remark about a story', 'After the decision']))
  })

  test('AGENTS.md has the row of the skill of the feedback', () => {
    const row = tableRows(read(agents), 'What to read').find((line) => line.includes('**Feedback:**'))
    expect(relativeLinks(row ?? '')).toContain('guide/skills/canvas-feedback/SKILL.md')
  })

  // A page of the application, built from a screen: the name is the only
  // relation of the two, and nothing stores it.
  test('guide/pages.md has the place of each kind of change', () => {
    const rows = tableRows(read(join(root, 'guide/pages.md')), 'Where a change goes').map((row) => row.split('|').slice(1, 3).map((cell) => cell.trim()))
    expect(rows.map((row) => row[0])).toEqual([
      'A small change of the look of a finished page',
      'Options to compare',
      'A rule, a condition, a state',
      'A new screen',
      'The understanding of the work changed',
    ])
    expect(rows[2][1]).toContain('./specs.md')
  })

  test('guide/pages.md has the sections of the name and of the form, and the two results', () => {
    const text = read(join(root, 'guide/pages.md'))
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(headings).toEqual(expect.arrayContaining(['The name of a page', 'Who holds the form', 'The own components']))
    expect(tableRows(text, 'The two results to show')).toHaveLength(2)
  })

  test('the skill of the page has its links and the sections of its work', () => {
    const text = read(join(root, 'guide/skills/canvas-page/SKILL.md'))
    for (const link of ['../../pages.md', '../canvas-screen-design/SKILL.md']) expect(relativeLinks(text)).toContain(link)
    const headings = [...text.matchAll(/^## (.+)$/gm)].map((match) => match[1])
    expect(headings).toEqual(expect.arrayContaining(['Build', 'Check', 'Report']))
  })

  test('AGENTS.md has the row of the skill of the page', () => {
    const row = tableRows(read(agents), 'What to read').find((line) => line.includes('**Pages:**'))
    expect(relativeLinks(row ?? '')).toEqual(['guide/skills/canvas-page/SKILL.md', 'guide/pages.md'])
  })

  test.each(['canvas-screen', 'canvas-apply'])('%s links the guide of the pages where the page holds the form', (skill) => {
    const paragraphs = read(join(root, `guide/skills/${skill}/SKILL.md`)).split(/\n## |\n\d\. /)
    const rule = paragraphs.find((part) => part.includes('the page holds the form')) ?? ''
    expect(relativeLinks(rule)).toContain('../../pages.md')
    expect(rule).toContain('`context.md`')
  })

  test('guide/requests.md says that a request changes no page', () => {
    const line = read(join(root, 'guide/requests.md')).split('\n').find((item) => item.includes('**A request changes no page.**'))
    expect(relativeLinks(line ?? '')).toContain('./pages.md')
  })

  // The handoff: one dated document, collected from the layers that are there.
  test('the skill of the handoff links the reference of each layer that it reads', () => {
    const text = read(join(root, 'guide/skills/canvas-handoff/SKILL.md'))
    const links = relativeLinks(sectionOf(text, 'Read first'))
    for (const link of ['../../context.md', '../../stories.md', '../../specs.md', '../../pages.md', '../canvas-check/SKILL.md']) expect(links).toContain(link)
  })

  test('the skill of the handoff has the sections of the document, each with its source', () => {
    const text = read(join(root, 'guide/skills/canvas-handoff/SKILL.md'))
    const rows = tableRows(text, 'The sections').map((row) => row.split('|').slice(1, 4).map((cell) => cell.trim()))
    expect(rows.map((row) => row[0])).toEqual([
      '**The process**',
      '**The objects**',
      '**The requirements and their reasons**',
      '**The alternatives**',
      '**Open questions, assumptions and risks**',
      '**The prototype**',
      '**The deviations from the library**',
    ])
    for (const [name, , source] of rows) expect(source, name).not.toBe('')
  })

  test('AGENTS.md has the row of the skill of the handoff', () => {
    const row = tableRows(read(agents), 'What to read').find((line) => line.includes('**Handoff:**'))
    expect(relativeLinks(row ?? '')).toEqual(['guide/skills/canvas-handoff/SKILL.md'])
  })

  test('the stories take the material and its kinds of evidence from guide/sources.md', () => {
    const skill = sectionOf(read(join(root, 'guide/skills/canvas-stories/SKILL.md')), 'Job 1: Write stories from a material')
    expect(relativeLinks(skill)).toContain('../../sources.md')
    expect(skill).toContain('`context.md`')
    const reference = read(join(root, 'guide/stories.md'))
    expect(relativeLinks(reference)).toContain('./sources.md')
  })

  test.each([
    ['`sources/`', 'guide/sources.md'],
    ['`context.md`', 'guide/context.md'],
    ['`handoff/<yyyymmdd>.md`', null],
  ])('AGENTS.md has the folder row of %s, at the root of the app', (path, link) => {
    const row = tableRows(read(agents), 'The folders').find((line) => line.startsWith(`| ${path}`))
    expect(row).toBeDefined()
    const links = relativeLinks(row ?? '')
    if (link === null) expect(links).toEqual([])
    else expect(links).toContain(link)
  })

  // The tool reads these places by its constants (`project.ts`): the guide
  // names the same ones.
  test.each([
    ['guide/sources.md', [sourcesFolder]],
    ['guide/context.md', [contextFile]],
    ['guide/pages.md', [contextFile]],
    ['guide/skills/canvas-context/SKILL.md', [contextFile, sourcesFolder]],
    ['guide/skills/canvas-feedback/SKILL.md', [contextFile, sourcesFolder]],
    ['guide/skills/canvas-handoff/SKILL.md', [contextFile, sourcesFolder, handoffFolder]],
    ['guide/skills/canvas-page/SKILL.md', [contextFile]],
  ])('%s names the layers by the places that the tool reads', (file, layers) => {
    const text = read(join(root, file))
    const named = [...text.matchAll(/`((?:sources?|handoffs?)\/[^`]*|contexts?\.md)`/g)].map((match) => match[1])
    for (const layer of layers) expect(named.some((path) => path === layer || path.startsWith(`${layer}/`)), layer).toBe(true)
    for (const path of named) expect([sourcesFolder, handoffFolder].some((folder) => path.startsWith(`${folder}/`)) || path === contextFile, path).toBe(true)
  })

  test('the names of a handoff document in canvas-handoff are the names that the status reads', () => {
    const text = read(join(root, 'guide/skills/canvas-handoff/SKILL.md'))
    const names = [...text.matchAll(new RegExp(`\`${handoffFolder}/([^\`]+)\``, 'g'))].map((match) => match[1]).filter((name) => name !== '')
    expect(names).toEqual(expect.arrayContaining(['<yyyymmdd>.md', '<yyyymmdd>-2.md']))
    for (const name of names) expect(handoffDocument(name.replace('<yyyymmdd>', '20261211')), name).not.toBeNull()
  })

  test('AGENTS.md has the row of the skill of the context, and names each new layer in the rule of the layers', () => {
    const text = read(agents)
    const row = tableRows(text, 'What to read').find((line) => line.includes('**The context:**'))
    expect(relativeLinks(row ?? '')).toContain('guide/skills/canvas-context/SKILL.md')
    const rule = text.split('\n').find((line) => line.includes('do not ask for it and do not invent its content'))
    for (const layer of ['`sources/`', '`context.md`', '`stories/`', '`openspec/`', '`handoff/`']) expect(rule).toContain(layer)
    expect(sectionOf(text, 'What this project is')).toContain('`context.md`')
  })

  test('canvas-screen reads the context first', () => {
    const text = read(join(root, 'guide/skills/canvas-screen/SKILL.md'))
    const items = sectionOf(text, 'What the project knows').split('\n').filter((line) => line.startsWith('- **'))
    expect(items[0]).toContain('`context.md`')
    expect(relativeLinks(items[0])).toContain('../../context.md')
    expect(items[1]).toContain('`stories/<flow>.md`')
    expect(tableRows(text, 'How to create a screen').find((line) => line.startsWith('| 1 |'))).toContain('`context.md`')
  })

  test('guide/specs.md takes the words of a change from the context', () => {
    const section = sectionOf(read(join(root, 'guide/specs.md')), 'The words of a change')
    expect(relativeLinks(section)).toContain('./context.md')
  })

  // The specifications are a layer too, in the hands of OpenSpec.
  test('AGENTS.md has the folder of the specifications, the row of their guide and the commands', () => {
    const text = read(agents)
    expect(tableRows(text, 'The folders').some((row) => row.startsWith('| `openspec/`'))).toBe(true)
    const row = tableRows(text, 'What to read').find((line) => line.includes('**Specifications:**'))
    expect(row).toContain('a change')
    expect(relativeLinks(row ?? '')).toContain('guide/specs.md')
    const commands = sectionOf(text, 'Commands').split('\n')
    for (const name of ['openspec', 'restart']) {
      expect(commands.some((line) => line.startsWith(`- \`canvas ${name}`)), name).toBe(true)
    }
  })

  test.each(['## The border', '## When OpenSpec is not set up', '"Stories and screens"', '`S-<number>`', '`canvas openspec <command>`', '`canvas init`'])(
    'guide/specs.md has %s',
    (part) => {
      expect(read(join(root, 'guide/specs.md'))).toContain(part)
    },
  )

  test('guide/specs.md has no bare call of OpenSpec', () => {
    const calls = read(join(root, 'guide/specs.md')).match(/(?:canvas )?\bopenspec (?=[a-z<-])/g) ?? []
    expect(calls.length).toBeGreaterThan(0)
    expect(calls.filter((call) => !call.startsWith('canvas '))).toEqual([])
  })

  // The config of OpenSpec in a project has the same section as a rule.
  test('the rules of a proposal name the section of guide/specs.md', () => {
    expect(read(join(root, 'tools/templates/openspec-config.yaml.template'))).toContain('"Stories and screens"')
  })

  test('the skill of the stories sends a change of the behavior to guide/specs.md', () => {
    const text = read(join(root, 'guide/skills/canvas-stories/SKILL.md'))
    const line = text.split('\n').find((item) => relativeLinks(item).includes('../../specs.md'))
    expect(line).toContain('OpenSpec')
  })

  // A screen, an option and a kept option use the stories of their flow.
  test('canvas-screen reads the story file of the flow before the task', () => {
    const text = read(join(root, 'guide/skills/canvas-screen/SKILL.md'))
    expect(relativeLinks(text)).toContain('../../stories.md')
    const row = tableRows(text, 'How to create a screen').find((line) => line.startsWith('| 1 |'))
    expect(row).toContain('`stories/<flow>.md`')
    const known = sectionOf(text, 'What the project knows')
    expect(known).toContain('`stories/<flow>.md`')
    expect(known).toContain('`assumed`')
    expect(known).toContain('`unknown`')
    expect(known).toContain('do not ask about stories')
  })

  test('guide/requests.md says how the options and a kept option use the stories', () => {
    const text = read(join(root, 'guide/requests.md'))
    expect(relativeLinks(text)).toContain('./stories.md')
    const lines = text.split('\n')
    const start = lines.indexOf('Options:')
    expect(start).toBeGreaterThan(0)
    const options = lines.slice(start, lines.indexOf('## After the work')).join('\n')
    expect(options).toContain('answer the same story in different ways')
    expect(options).toContain('The note of the item comes first')
    expect(keptStory(options)).toContain('leave the story file as it is')
  })

  test('canvas-apply names the report of a kept option that changes the principle of a story', () => {
    expect(keptStory(read(join(root, 'guide/skills/canvas-apply/SKILL.md')))).toContain('leave the story file as it is')
  })

  test('no text of the guide names the structure before version 0.4.0', () => {
    const older = ['packs/', 'pack.json', 'canvas.config', 'stateOf', 'canvas build', 'canvas dev', 'canvas preview', 'frame.html', 'site.html', 'root of the host', 'picture of one state']
    for (const path of [join(root, 'AGENTS.md'), ...markdownFiles(join(root, 'guide'))]) {
      const text = read(path)
      for (const word of older) expect(text.includes(word), `${relative(root, path)}: ${word}`).toBe(false)
    }
  })

  test('the guide writes a control as the runtime has it, and an item of a request names its state', () => {
    expect(read(join(root, 'guide/screen-files.md'))).toContain("import { useControl } from 'canvas-editor/runtime'")
    expect(read(join(root, 'guide/requests.md'))).toContain('- `controls`:')
    expect(sectionOf(read(join(root, 'AGENTS.md')), 'What stays fixed')).toContain('its states as controls')
  })

  test('AGENTS.md names no agent and no code editor', () => {
    expect(read(agents)).not.toMatch(/copilot|vs ?code|visual studio|claude|code chat/i)
  })

  // A row of the table of a skill names the sections of a reference file
  // after the colon of its link, by their headings, with ` · ` between them
  // (`all` for the whole file). An agent reads only what the row names.
  test.each(['canvas-screen-design', 'canvas-information-display'])('each section that the table of %s names is a heading of its file', (skill) => {
    const folder = join(root, 'guide/skills', skill)
    const text = read(join(folder, 'SKILL.md'))
    const missing: string[] = []
    for (const match of text.matchAll(/\]\((\.\/references\/[^)]+\.md)\):\s*(.+?)(?=<br>|\s\|)/g)) {
      const headings = new Set([...read(join(folder, match[1])).matchAll(/^## (.+)$/gm)].map((heading) => heading[1].trim()))
      for (const name of match[2].split(' · ').map((part) => part.trim())) {
        if (name !== 'all' && !headings.has(name)) missing.push(`${match[1]}: ${name}`)
      }
    }
    expect(missing).toEqual([])
  })
})
