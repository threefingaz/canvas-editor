import { build } from 'vite'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { screenCode, temporaryApp, type TemporaryApp } from './app-fixtures.ts'
import { defaultSettings } from './options.ts'
import { canvasPlugins } from './plugin.ts'
import { inlined, leftText, safeScript, safeStyle, singleFileConfig, singleFilePlugin, type BundleFile } from './single-file.ts'

const page = (head: string) => `<!doctype html><html><head>${head}</head><body><div id="root"></div></body></html>`
const script: BundleFile = { name: 'assets/index-a1.js', text: 'console.log("app")' }
const style: BundleFile = { name: 'assets/index-b2.css', text: 'body{margin:0}' }

describe('inlined', () => {
  test('puts the script and the stylesheet into the page, with each form of the base', () => {
    for (const base of ['/', './', '/app/']) {
      const head = `<script type="module" crossorigin src="${base}${script.name}"></script><link rel="stylesheet" crossorigin href="${base}${style.name}">`
      expect(inlined(page(head), [script, style], base)).toEqual({
        html: page('<script type="module">console.log("app")</script><style>body{margin:0}</style>'),
        used: [script.name, style.name],
        left: [],
      })
    }
  })

  test('a text with the end of a script stays a text', () => {
    const code = 'const a="</script><b>",b=`</SCRIPT>`,c=/<!--/;'
    const { html } = inlined(page(`<script type="module" src="/${script.name}"></script>`), [{ ...script, text: code }], '/')
    const inside = /<script type="module">([\s\S]*?)<\/script>/i.exec(html)![1]
    expect(inside).toBe(safeScript(code))
    const read = new Function(`${inside} return [a, b, c.test('<!--')]`)
    expect(read()).toEqual(['</script><b>', '</SCRIPT>', true])
  })

  test('a text with a pattern of a replacement stays as it is', () => {
    const code = 'x.replace(/a/,"$&$1$$`")'
    expect(inlined(page(`<script src="/${script.name}"></script>`), [{ ...script, text: code }], '/').html).toContain(code)
  })

  test('a stylesheet with the end of a style, and one with a media condition', () => {
    const css = 'a::after{content:"</style>"}'
    expect(safeStyle(css)).toBe('a::after{content:"<\\/style>"}')
    expect(inlined(`<link rel="stylesheet" media="print" href="/${style.name}">`, [style], '/').html).toBe('<style media="print">body{margin:0}</style>')
  })

  test('names a local file that is left, not an address of a different place and not a text of the script', () => {
    const head = `<link rel="icon" href="/icon.svg"><link rel="stylesheet" href="https://example.com/font.css"><link rel="icon" href="data:,"><script src="/${script.name}"></script><script src="/gone.js"></script>`
    const code = 'const html="<img src=\'/no.png\'>"'
    const result = inlined(page(head), [{ ...script, text: code }], '/')
    expect(result.left).toEqual(['icon.svg', 'gone.js'])
    expect(result.html).toContain('<script src="/gone.js"></script>')
  })

  test('names a file that is left as the bundle does, one time, with each form of the base', () => {
    for (const base of ['/', './', '/app/']) {
      const head = `<link rel="icon" href="${base}assets/icon.svg"><img src="${base}assets/icon.svg?v=1">`
      expect(inlined(page(head), [], base).left, base).toEqual(['assets/icon.svg'])
    }
  })

  test('a load before the script goes out with it', () => {
    const head = `<link rel="modulepreload" crossorigin href="/${script.name}">`
    expect(inlined(page(head), [script], '/').html).toBe(page(''))
  })
})

describe('singleFileConfig', () => {
  test('keeps the base of the app; with none the addresses are relative', () => {
    expect(singleFileConfig({}, true).base).toBe('./')
    expect(singleFileConfig({ base: '/app/' }, true)).not.toHaveProperty('base')
  })

  test('one script, with the option of the bundler that the Vite of the app has', () => {
    expect(singleFileConfig({}, true).build).toMatchObject({ rolldownOptions: { output: { codeSplitting: false } } })
    expect(singleFileConfig({}, true).build).not.toHaveProperty('rollupOptions')
    expect(singleFileConfig({}, false).build).toMatchObject({ rollupOptions: { output: { inlineDynamicImports: true } } })
    expect(singleFileConfig({}, false).build).not.toHaveProperty('rolldownOptions')
  })
})

test('leftText names the files', () => {
  expect(leftText([])).toBeNull()
  expect(leftText(['/icon.svg'])).toContain('/icon.svg is a file next to it')
  expect(leftText(['a.svg', 'b.js'])).toContain('a.svg, b.js are files next to it')
})

describe('singleFilePlugin', () => {
  type BundleEntry = { type: 'chunk'; fileName: string; code: string } | { type: 'asset'; fileName: string; source: string | Uint8Array }
  const html = (head: string): BundleEntry => ({ type: 'asset', fileName: 'index.html', source: page(head) })
  const chunk: BundleEntry = { type: 'chunk', fileName: script.name, code: script.text! }
  const css: BundleEntry = { type: 'asset', fileName: style.name, source: style.text! }
  const links = `<script type="module" src="/${script.name}"></script><link rel="stylesheet" href="/${style.name}">`

  // The bundle after the step of the plugin, and its warnings.
  function generated(entries: BundleEntry[], singleFile = true) {
    const bundle = Object.fromEntries(entries.map((entry) => [entry.fileName, entry]))
    const warn = vi.fn<(text: string) => void>()
    const plugin = singleFilePlugin({ settings: { ...defaultSettings, singleFile }, root: '/app', base: '/', editor: null })
    const { handler } = plugin.generateBundle as unknown as { handler: (this: unknown, options: unknown, bundle: unknown) => void }
    handler.call({ warn }, {}, bundle)
    const source = bundle['index.html']
    return { names: Object.keys(bundle), html: source?.type === 'asset' ? String(source.source) : null, warnings: warn.mock.calls.map(([text]) => text) }
  }

  test('the files that went into the page leave the bundle, with no warning', () => {
    expect(generated([html(links), chunk, css])).toEqual({
      names: ['index.html'],
      html: page('<script type="module">console.log("app")</script><style>body{margin:0}</style>'),
      warnings: [],
    })
  })

  test('a file that is not a text stays and is named; a source map stays with no word', () => {
    const font: BundleEntry = { type: 'asset', fileName: 'assets/a.woff2', source: new Uint8Array([1, 2]) }
    const map: BundleEntry = { type: 'asset', fileName: `${script.name}.map`, source: '{}' }
    const { names, warnings } = generated([html(links), chunk, css, font, map])
    expect(names).toEqual(['index.html', 'assets/a.woff2', `${script.name}.map`])
    expect(warnings).toEqual([leftText(['assets/a.woff2'])])
  })

  test('a build with no page, and an app with no option, keep their bundle', () => {
    expect(generated([chunk, css])).toEqual({ names: [script.name, style.name], html: null, warnings: [] })
    expect(generated([html(links), chunk, css], false)).toEqual({ names: ['index.html', script.name, style.name], html: page(links), warnings: [] })
  })
})

// A real build of a small app: what a person gets to open from the disk.
describe('the build of an app', () => {
  let app: TemporaryApp | null = null
  afterEach(() => {
    app?.remove()
    app = null
    vi.unstubAllEnvs()
  })

  async function built(singleFile: boolean) {
    vi.stubEnv('NODE_ENV', 'production')
    app = temporaryApp(
      {
        'package.json': '{ "type": "module" }',
        'index.html': page('<title>The app</title>').replace('</body>', '<script type="module" src="/src/main.jsx"></script></body>'),
        'src/main.jsx': `import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { Prototype } from 'canvas-editor/runtime'
import './main.css'

createRoot(document.getElementById('root')).render(createElement(Prototype))
`,
        'src/main.css': 'body { background: url(./dot.svg) }',
        'src/dot.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><!-- ${'dot '.repeat(2000)} --></svg>`,
        'src/screens/a/one.tsx': screenCode('First screen'),
        'src/screens/a/two.tsx': screenCode('Second screen'),
      },
      ['react', 'react-dom', 'canvas-editor'],
    )
    const result = await build({ configFile: false, root: app.root, logLevel: 'silent', plugins: [canvasPlugins({ singleFile })], build: { write: false } })
    if (!('output' in result)) throw new Error('the build gives one output')
    return result.output.map((file) => ({ name: file.fileName, text: String(file.type === 'chunk' ? file.code : file.source) }))
  }

  // The editor and the places in the code are for the dev server. The panel of
  // a build has no button into the editor (`panel-model.test.ts`). The comment
  // layer and its client are loaded only in a literal `if
  // (import.meta.env.DEV)`: a text of each (the tag of the layer, the error of
  // a conflict of the client, the sentence for the agent and the address of
  // the counts of "Copy for the agent"); `data-loc-` is also the text of the
  // locate step of the editor (`fiber.ts`), which the layer imports. The parts
  // of the panel that only the dev server shows are gone too: the titles of
  // Comment and Canvas, the list of the comments and its styles, the keys of
  // the comment mode, the tooltip of a copy and the popover of a refused copy.
  const devOnly = [
    'data-loc-', '/@fs/', '/@vite/', 'src/editor/', 'src/screens/a/one.tsx', 'virtual:canvas',
    'canvas-comment-layer', 'times during the write', 'Apply the canvas requests', '/__canvas/requests',
    'Comment on this screen', 'All screens and their states', 'comment-replied', 'count.replied', 'Default state', 'KeyC',
    'isContentEditable', 'copy-tip', 'Cannot copy to the clipboard', 'Not copied',
  ]

  // What a build must keep of the panel outside the dev server: the popover
  // of the states (its id, its name, its attributes), which is outside each
  // `if (import.meta.env.DEV)` block of `panel.ts`. The dev server has these
  // texts too.
  const buildKeeps = ['canvas-states', 'The states of the screen', 'data-popover', 'data-anchor']

  // And its Escape: the body of `escapeKey`, as the minifier writes it. Not
  // the bare `isComposing`: a library of the app can read it too.
  const escapeBody = /\.key===[`'"]Escape[`'"]&&!\w+\.isComposing&&!\w+\.repeat/

  test('with `singleFile` it is one HTML file, with each screen and nothing of the dev server', async () => {
    const files = await built(true)
    expect(files.map((file) => file.name)).toEqual(['index.html'])
    const [{ text }] = files
    const parts = ['First screen', 'Second screen', 'data:image/svg+xml']
    expect(parts.filter((part) => !text.includes(part))).toEqual([])
    expect(inlined(text, [], './').left).toEqual([])
    expect(devOnly.filter((part) => text.includes(part))).toEqual([])
    expect(buildKeeps.filter((part) => !text.includes(part))).toEqual([])
    expect(text).toMatch(escapeBody)
  }, 60_000)

  test('with no option it is a usual build, with nothing of the dev server either', async () => {
    const files = await built(false)
    expect(files.length).toBeGreaterThan(2)
    expect(devOnly.filter((part) => files.some((file) => file.text.includes(part)))).toEqual([])
    expect(buildKeeps.filter((part) => !files.some((file) => file.text.includes(part)))).toEqual([])
    expect(files.some((file) => escapeBody.test(file.text))).toBe(true)
  }, 60_000)
})
