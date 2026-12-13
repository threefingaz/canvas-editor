import { describe, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkReport, checkScreens, importedFile, importPath, projectReader, screenArgument, type CheckOptions } from './check.ts'
import { defaultSettings, type Settings } from './options.ts'
import type { ScreenFile } from './screens.ts'

const lib = '@lib/core'

// The check of an app with the library and the other settings.
function check(files: ScreenFile[], options: Partial<CheckOptions> = {}, settings: Partial<Settings> = {}) {
  return checkScreens(files, { root: '/app', settings: { ...defaultSettings, library: [lib], ...settings }, ...options })
}

function file(id: string, body: string, meta = `{ title: '${id}', width: 1440 }`) {
  return {
    file: `src/screens/${id}.tsx`,
    code: `import { Box, Button } from '${lib}'; import { useControl } from 'canvas-editor/runtime'\nexport const meta = ${meta}\nexport default function S() { useControl('c', ['a', 'b'])\n  return ${body}\n}\n`,
  }
}

describe('checkScreens', () => {
  test('finds nothing in a screen of library parts with scale values', () => {
    const result = check([file('a/one', `<Box sx={{ p: 2, minHeight: '100vh' }}><Button href="#/a/one">Go</Button></Box>`)])
    expect(result).toEqual({ screens: 1, findings: [], notes: [] })
  })

  test('finds each deviation of a file, in the order of the code', () => {
    const body = `<Box sx={{ gap: '16px' }}>
      <div style={{ color: '#667085' }}>x</div>
      <Button href="#/a/none">Go</Button>
    </Box>`
    const { findings } = check([file('a/one', body)])
    expect(findings.map((finding) => `${finding.line}:${finding.column} ${finding.kind}`)).toEqual([
      '4:10 raw-value',
      '5:7 not-library',
      '5:7 inline-style',
      '5:7 raw-value',
      '6:7 broken-link',
    ])
    expect(findings[0]).toMatchObject({ screen: 'a/one', file: 'src/screens/a/one.tsx', text: "Box: '16px' in `sx`" })
    expect(findings[4].text).toBe('Button: link to #/a/none, no screen with this id')
  })

  test('finds a file that is not a screen and a broken relation', () => {
    const result = check(
      [
        { file: 'src/screens/a/bad.tsx', code: 'export default () => null' },
        file('a/other', '<Box />', `{ title: 'S', width: 1440, optionOf: 'a/gone' }`),
      ],
    )
    expect(result.findings.map((finding) => finding.kind)).toEqual(['file', 'relation'])
    expect(result.findings[0].line).toBeUndefined()
  })

  test('the marker of a part: no finding in an option, a `part` finding where it breaks a rule', () => {
    const block = `<Box>\n      {/* canvas-part */}\n      <Button>Go</Button>\n    </Box>`
    const option = (id: string, body: string) => file(id, body, `{ title: 'O', width: 1440, optionOf: 'a/one' }`)
    const result = check(
      [
        file('a/one', block),
        option('a/one-option-1', block),
        option('a/one-option-2', block.replace('<Button>', '{/* canvas-part */}<Button>')),
        option('a/one-option-3', `<Box>\n      <Button>Go</Button>\n      {/* canvas-part */}\n    </Box>`),
      ],
    )
    expect(result.findings.map((finding) => `${finding.screen} ${finding.kind}`)).toEqual([
      'a/one part',
      'a/one-option-2 part',
      'a/one-option-3 part',
    ])
    expect(result.findings[0].line).toBeUndefined()
  })

  test('takes the widths of the app: a width that it does not have is an error of the file', () => {
    const files = [file('a/one', '<Box />', `{ title: 'One', width: 1280 }`)]
    expect(check(files).findings.map((finding) => finding.kind)).toEqual(['file'])
    expect(check(files, {}, { widths: [1280, 375] }).findings).toEqual([])
  })

  test('with no library, finds no element that is not from the library and no class name', () => {
    const { findings } = check([file('a/one', `<div className="a"><Box sx={{ p: '3px' }} /></div>`)], {}, { library: [] })
    expect(findings.map((finding) => finding.kind)).toEqual(['raw-value'])
  })

  test('reports only the named screens, and reads the links against the whole list', () => {
    const files = [file('a/one', `<Button href="#/a/two">Go</Button>`), file('a/two', `<i />`)]
    const result = check(files, { only: ['a/one'] })
    expect(result).toEqual({ screens: 1, findings: [], notes: [], named: ['a/one'] })
  })

  test('finds a flow.json that is not valid, as a finding of the kind file', () => {
    const files = [file('a/one', `<Button href="#/b/two">Go</Button>`), file('b/two', `<Box />`)]
    const flows = [
      { flow: 'a', file: 'src/screens/a/flow.json', text: '{ "order": ["one", "one"] }' },
      { flow: 'b', file: 'src/screens/b/flow.json', text: '{ "order": ["two"] }' },
    ]
    expect(check(files, { flows }).findings).toEqual([
      { kind: 'file', screen: 'a', file: 'src/screens/a/flow.json', text: "the sequence of the row: `order` names 'one' two times" },
    ])
    // With named screens, only the file of their flows.
    expect(check(files, { flows, only: ['b/two'] }).findings).toEqual([])
    expect(check(files, { flows, only: ['a/one'] }).findings).toHaveLength(1)
  })

  test('notes the block of each option, and names the screens of the arguments', () => {
    const block = `<Box>\n      {/* canvas-part */}\n      <Button>Go</Button>\n    </Box>`
    const option = (id: string, body: string) => file(id, body, `{ title: 'O', width: 1440, optionOf: 'a/one' }`)
    const files = [file('a/one', '<Box />'), option('a/one-option-1', block), option('a/one-option-2', '<Box />')]
    const result = check(files, { only: ['a/one-option-1', 'a/one-option-2'] })
    expect(result.notes.map((note) => note.text)).toEqual([
      expect.stringMatching(/^src\/screens\/a\/one-option-1\.tsx: an option of a\/one; its block is <Button> at \d+:\d+$/),
      'src/screens/a/one-option-2.tsx: an option of a/one with no marker `canvas-part`: the canvas shows the whole screen',
    ])
    expect(result.named).toEqual(['a/one-option-1', 'a/one-option-2'])
    expect(checkReport(result)).toContain('Checked: a/one-option-1, a/one-option-2.')
  })

  describe('the files of the app that a screen imports', () => {
    const screenWith = (source: string, id = 'a/one') => ({
      file: `src/screens/${id}.tsx`,
      code: `import { Box } from '${lib}'\nimport { Ring } from '${source}'\nexport const meta = { title: 'A', width: 1440 }\nexport default function S() {\n  return <Box><Ring value={3} /></Box>\n}\n`,
    })
    const ring = `export function Ring() {\n  return <svg style={{ color: '#ff0000' }}><circle className="a" /></svg>\n}\n`
    const reader = (files: Record<string, string>) => (path: string) => files[path] ?? null
    const texts = (result: { notes: { text: string }[] }) => result.notes.map((note) => note.text)
    const oneState = 'src/screens/a/one.tsx: no control: it has one state'
    const uses = 'src/screens/a/one.tsx: components of the app, not from the library: Ring'
    const inRing = 'src/components/Ring.tsx: components of the app, with 2 plain elements, 1 `style` attribute, 1 raw value, 1 `className` attribute'

    test('a component of the app is a note with what is in its file, not a finding, with each form of the import', () => {
      for (const source of ['../../components/Ring.tsx', '../../components/Ring', '../../components/Ring.jsx']) {
        const result = check([screenWith(source)], { only: ['a/one'], readFile: reader({ 'src/components/Ring.tsx': ring }) })
        expect(result.findings, source).toEqual([])
        expect(texts(result), source).toEqual([oneState, uses, inRing])
      }
    })

    test('a component of a package that is not the library is a finding', () => {
      const result = check([screenWith('@other/kit')], { only: ['a/one'] })
      expect(result.findings.map((finding) => `${finding.kind} ${finding.text}`)).toEqual(['not-library Ring: a local component, not from the library'])
    })

    test('a folder of the library is the library, also with JSX in it, and gets no note', () => {
      const result = check([screenWith('../../components/Ring.tsx')], { only: ['a/one'], readFile: reader({ 'src/components/Ring.tsx': ring }) }, { library: [lib, './src/components'] })
      expect(result.findings).toEqual([])
      expect(texts(result)).toEqual([oneState])
    })

    test('one note for a file that two screens import, and none for a screen that is not checked', () => {
      const files = [screenWith('../../components/Ring.tsx'), screenWith('../../components/Ring.tsx', 'a/two'), screenWith('../../components/Other.tsx', 'a/three')]
      const result = check(files, { only: ['a/one', 'a/two'], readFile: reader({ 'src/components/Ring.tsx': ring, 'src/components/Other.tsx': ring }) })
      expect(texts(result).filter((text) => text.startsWith('src/components/'))).toEqual([inRing])
      expect(result.notes.at(-1)?.screen).toBeUndefined()
    })

    test('follows the files that a file imports, each one time; a file with no JSX has no note', () => {
      const files = {
        'src/components/index.ts': `export { Ring } from './Ring'\n`,
        'src/components/Ring.tsx': `import { Dot } from './Dot.tsx'\nimport './Ring.css'\nimport { Ring as Self } from './index.ts'\nexport const Ring = () => <Dot />\n`,
        'src/components/Dot.tsx': `export const Dot = () => <i />\n`,
        'src/components/Ring.css': '.a {}',
      }
      const result = check([screenWith('../../components')], { only: ['a/one'], readFile: reader(files) })
      expect(texts(result).slice(2)).toEqual([
        'src/components/Dot.tsx: components of the app, with 1 plain element',
        'src/components/Ring.tsx: components of the app, with no deviation in the code',
      ])
    })

    test('a control in a file that the screen imports is a control of the screen', () => {
      const hook = `import { useControl } from 'canvas-editor/runtime'\nexport function useView() {\n  return useControl('view', ['a', 'b'])\n}\nexport function Ring() {\n  return null\n}\n`
      const result = check([screenWith('../../view')], { only: ['a/one'], readFile: reader({ 'src/view.ts': hook }) })
      expect(texts(result)).toEqual([uses])
    })

    test('a file with a syntax error is a note that says so', () => {
      const result = check([screenWith('../../components/Ring')], { only: ['a/one'], readFile: reader({ 'src/components/Ring.tsx': 'export const x = <' }) })
      expect(texts(result).at(-1)).toContain('src/components/Ring.tsx: a file of the app that is not read')
    })
  })

  test('the screens of an app with its own router are not read, with a note', () => {
    const list = [{ id: 'a/one', title: 'One', path: '/one', width: 1440 }]
    const result = check([], {}, { screens: { kind: 'list', list } })
    expect(result.findings).toEqual([])
    expect(result.screens).toBe(1)
    expect(result.notes.map((note) => note.text)).toContain('1 screen of the router of the app: the check does not read its code')
  })

  test('notes the screens that no link reaches', () => {
    const files = [file('a/one', '<Box />'), file('a/two', '<Box />')]
    expect(check(files).notes).toEqual([
      { screen: 'a/one', text: 'src/screens/a/one.tsx: no link leads to this screen' },
      { screen: 'a/two', text: 'src/screens/a/two.tsx: no link leads to this screen' },
    ])
  })
})

describe('screenArgument', () => {
  const entries = [{ id: 'a/one', file: 'src/screens/a/one.tsx' }]

  test('takes an id or the path of the file', () => {
    expect(screenArgument('a/one', entries)).toBe('a/one')
    expect(screenArgument('./src/screens/a/one.tsx', entries)).toBe('a/one')
    expect(screenArgument('src\\screens\\a\\one.tsx', entries)).toBe('a/one')
    expect(screenArgument('a/two', entries)).toBeNull()
    // A path from a folder above the app, and an absolute path.
    const place = { cwd: '/h', project: '/h/app' }
    expect(screenArgument('app/src/screens/a/one.tsx', entries, place)).toBe('a/one')
    expect(screenArgument('/h/app/src/screens/a/one.tsx', entries, place)).toBe('a/one')
    expect(screenArgument('app/src/screens/a/two.tsx', entries, place)).toBeNull()
  })

  test('takes an absolute path with a drive of Windows', () => {
    const place = { cwd: 'C:/h', project: 'C:/h/app' }
    expect(screenArgument('C:\\h\\app\\src\\screens\\a\\one.tsx', entries, place)).toBe('a/one')
    expect(screenArgument('app\\src\\screens\\a\\one.tsx', entries, place)).toBe('a/one')
    expect(screenArgument('D:/h/app/src/screens/a/one.tsx', entries, place)).toBeNull()
    // `..` above the root of the drive keeps the drive.
    expect(screenArgument('../../../h/app/src/screens/a/one.tsx', entries, place)).toBe('a/one')
  })

  test('takes a path in a different case of the letters, in the case of the disk', () => {
    const place = { cwd: '/h', project: '/h/app', real: (path: string) => path.replace('/H/App/', '/h/app/') }
    expect(screenArgument('/H/App/src/screens/a/one.tsx', entries, place)).toBe('a/one')
  })
})

describe('checkReport', () => {
  test('says that there is no finding', () => {
    expect(checkReport({ screens: 2, findings: [], notes: [] })).toBe('No finding in 2 screens.')
  })

  test('lists the findings by file, with the total and the notes', () => {
    const report = checkReport({
      screens: 3,
      findings: [
        { kind: 'relation', screen: 'a/s', file: 'src/screens/a/s.tsx', text: 'broken' },
        { kind: 'raw-value', screen: 'a/s', file: 'src/screens/a/s.tsx', line: 4, column: 10, text: "Box: '16px' in `sx`" },
      ],
      notes: [{ screen: 'a/t', text: 'src/screens/a/t.tsx: no link leads to this screen' }],
    })
    expect(report.split('\n')).toEqual([
      'src/screens/a/s.tsx',
      '          relation     broken',
      "  4:10    raw-value    Box: '16px' in `sx`",
      '',
      '2 findings in 1 of 3 screens.',
      '',
      'Notes (not findings):',
      '  src/screens/a/t.tsx: no link leads to this screen',
    ])
  })

  test('counts a finding of a flow.json apart from the screens', () => {
    const flow = { kind: 'file' as const, screen: 'a', file: 'src/screens/a/flow.json', text: 'not valid' }
    const screen = { kind: 'relation' as const, screen: 'a/s', file: 'src/screens/a/s.tsx', text: 'broken' }
    expect(checkReport({ screens: 1, findings: [flow], notes: [] }).split('\n').at(-1)).toBe('1 finding in 1 flow.json file.')
    expect(checkReport({ screens: 1, findings: [flow, screen], notes: [] }).split('\n').at(-1)).toBe('2 findings in 1 of 1 screen and 1 flow.json file.')
  })
})

describe('checkScreens with the scale keys of the app', () => {
  const body = `<Box sx={{ p: 2, padding: 3, fontSize: 14, borderRadius: 1 }} />`

  test('finds a number that stands for pixels', () => {
    const { findings } = check([file('a/one', body)], {}, { scaleKeys: ['padding', 'borderRadius'] })
    expect(findings.map((finding) => `${finding.kind} ${finding.text}`)).toEqual(['raw-value Box: `fontSize: 14` in `sx`, a number of pixels'])
  })

  test('finds no number when the app has no list', () => {
    expect(check([file('a/one', body)]).findings).toEqual([])
  })
})

describe('checkScreens and the code of a screen', () => {
  test('a working screen has handlers, hooks and files of the app; a class name, an import of the tool and a placeholder text are findings', () => {
    const code = `import { Box } from '${lib}'
import { useState } from 'react'
import { useControl } from 'canvas-editor/runtime'
import { tokens } from 'canvas-editor/tokens'
import 'virtual:canvas-screens'
import { rows } from './rows.ts'
export const meta = { title: 'T', width: 1440 }
export default function S() {
  const [on, setOn] = useState(false)
  return <Box className="wide" onClick={() => setOn(!on)}>Lorem ipsum</Box>
}
`
    const { findings } = check([{ file: 'src/screens/a/one.tsx', code }])
    expect(findings.map((finding) => `${finding.line} ${finding.kind}`)).toEqual(['4 import', '5 import', '10 class-name', '10 placeholder'])
  })

  test('finds a note of the author in a text of the screen, and not in a comment of the code', () => {
    const code = `import { Box } from '${lib}'
export const meta = { title: 'T', width: 1440 }
export default function S() {
  return (
    <Box>
      {/* Not drawn: this comment renders nothing */}
      <Box>Not drawn: 142 earlier orders</Box>
      <Box>{'TODO: the text of the error'}</Box>
      <Box aria-label="Not drawn: a photo of the apron" />
      <Box>Show 142 earlier orders</Box>
    </Box>
  )
}
`
    const { findings } = check([{ file: 'src/screens/a/one.tsx', code }])
    expect(findings.map((finding) => `${finding.line} ${finding.kind}`)).toEqual(['7 author-note', '8 author-note', '9 author-note'])
  })
})

describe('importedFile', () => {
  const files = new Set(['src/a.tsx', 'src/b/index.tsx', 'src/user.card.tsx', 'src/c.ts', 'src/style.css', 'src/ui/box.tsx'])
  const read = (path: string) => (files.has(path) ? '' : null)
  const of = (source: string) => importedFile('src/screens/x.tsx', source, { packages: [], folders: ['src/ui'] }, read)

  test('finds the file as a bundler does', () => {
    expect(of('../a')).toBe('src/a.tsx')
    expect(of('../a.tsx')).toBe('src/a.tsx')
    expect(of('../b')).toBe('src/b/index.tsx')
    expect(of('../c.js')).toBe('src/c.ts')
    expect(of('../user.card')).toBe('src/user.card.tsx')
  })

  test('is null for a package, the library, a stylesheet, a missing file and a path above the app', () => {
    for (const source of ['react', '../ui/box', '../style.css', '../none', '../../../src/a', '@/a', '../a.tsx?raw']) expect(of(source), source).toBeNull()
  })
})

describe('importPath', () => {
  test('gives the path relative to the root of the app, and `../` for a path that leaves it', () => {
    expect(importPath('src/screens/a/one.tsx', '../../components/Ring.tsx')).toBe('src/components/Ring.tsx')
    expect(importPath('src/screens/a/one.tsx', './data.ts')).toBe('src/screens/a/data.ts')
    expect(importPath('src/screens/a/one.tsx', '../../../../ds/index.tsx')).toBe('../ds/index.tsx')
    expect(importPath('src\\screens\\a\\one.tsx', '..\\..\\components\\Ring.tsx')).toBe('src/components/Ring.tsx')
    expect(importPath('components/Ring.tsx', './Dot.tsx')).toBe('components/Dot.tsx')
  })

  test('reads a path that starts with / from the root, not from the folder of the file', () => {
    expect(importPath('src/screens/a/one.tsx', '/src/editor/copy.ts')).toBe('src/editor/copy.ts')
    expect(importPath('src/screens/a/one.tsx', '/vite.config.ts')).toBe('vite.config.ts')
  })
})

describe('projectReader', () => {
  test('reads a file of the project, and nothing above it, no folder and no missing file', () => {
    const root = mkdtempSync(join(tmpdir(), 'canvas-check-'))
    try {
      const project = join(root, 'project')
      mkdirSync(join(project, 'components', 'Folder.tsx'), { recursive: true })
      writeFileSync(join(project, 'components', 'Ring.tsx'), 'ring')
      writeFileSync(join(root, 'outside.tsx'), 'outside')
      const read = projectReader(project)
      expect(read('components/Ring.tsx')).toBe('ring')
      expect(read('components/Folder.tsx')).toBeNull()
      expect(read('components/Missing.tsx')).toBeNull()
      expect(read('../outside.tsx')).toBeNull()
      expect(read('components/../../outside.tsx')).toBeNull()
      expect(read(join(root, 'outside.tsx'))).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
