// The build of an app as one HTML file (the option `singleFile`): each script,
// stylesheet and asset of the app is in the file, thus a person can open it
// from the disk or send it, with no host.
//
// The build gives one script (no split of the code) and puts each asset into
// the code as a `data:` address; then `inlined` writes the script and the
// stylesheets of the bundle into the HTML. A file that nobody can put into the
// HTML (a file of the folder `public`, a worker) stays a file next to it, and
// the build names it.

import type { Plugin, UserConfig } from 'vite'
import type { CanvasContext } from './plugin.ts'

// A file of the bundle: its name in the output folder and its text (null for
// a file that is not a text).
export type BundleFile = { name: string; text: string | null }

export type Inlined = {
  html: string
  // The files whose text is now in the HTML.
  used: string[]
  // The names of the local files that the HTML still loads, each one time.
  left: string[]
}

// A script ends at the first `</script` of its text, also inside a literal,
// and `<!--` changes how the page reads the rest. Both can only be in a
// literal of code that a build wrote: there `\x3C` is the same character.
export function safeScript(code: string): string {
  return code.replace(/<(?=\/script|!--)/gi, '\\x3C')
}

// In a stylesheet `\/` is the character `/`.
export function safeStyle(css: string): string {
  return css.replace(/<\/(?=style)/gi, '<\\/')
}

const attribute = (tag: string, name: string): string | null => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(tag)
  return found ? (found[1] ?? found[2] ?? found[3]) : null
}

// The name in the output folder of the file of a local address: the address
// after the base of the app, with no parameters.
function fileName(address: string, base: string): string {
  const path = address.replace(/[?#].*$/, '')
  return path.startsWith(base) ? path.slice(base.length) : path.replace(/^(?:\.?\/)+/, '')
}

// True for an address of a file next to the HTML.
const isLocal = (address: string) => address !== '' && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(address)

// The HTML with each script and stylesheet of `files` inside. An address is the
// name of the file after the base of the app (`/`, `/app/`, `./`).
export function inlined(html: string, files: readonly BundleFile[], base: string): Inlined {
  const used = new Set<string>()
  const textOf = (address: string | null) => {
    if (address === null || !isLocal(address)) return null
    const name = fileName(address, base)
    const text = files.find((file) => file.name === name)?.text ?? null
    if (text !== null) used.add(name)
    return text
  }
  const result = html
    .replace(/<script\b([^>]*)>\s*<\/script>/gi, (tag, attributes: string) => {
      const code = textOf(attribute(tag, 'src'))
      if (code === null) return tag
      const rest = attributes.replace(/\s(?:src|crossorigin|integrity)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')
      return `<script${rest}>${safeScript(code)}</script>`
    })
    .replace(/<link\b[^>]*>/gi, (tag) => {
      const rel = attribute(tag, 'rel')?.toLowerCase()
      // The script is in the page: there is nothing to load before it.
      if (rel === 'modulepreload') return files.some((file) => attribute(tag, 'href')?.endsWith(file.name)) ? '' : tag
      if (rel !== 'stylesheet') return tag
      const css = textOf(attribute(tag, 'href'))
      if (css === null) return tag
      const media = attribute(tag, 'media')
      return `<style${media === null ? '' : ` media="${media}"`}>${safeStyle(css)}</style>`
    })
  return { html: result, used: [...used], left: [...new Set(leftAddresses(result).map((address) => fileName(address, base)))] }
}

// The local files that the tags of the page still load. The text of a script
// and of a stylesheet has no tags.
function leftAddresses(html: string): string[] {
  const tags = html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?(?=<\/\2)/gi, '$1')
  const found: string[] = []
  for (const [tag] of tags.matchAll(/<(?:script|link|img|source|video|audio|iframe)\b[^>]*>/gi)) {
    const address = attribute(tag, /^<link/i.test(tag) ? 'href' : 'src')
    if (address !== null && isLocal(address)) found.push(address)
  }
  return found
}

// The config of a build of one file. A base of the app stays; with none, each
// address that is left is relative, thus it works from the disk too. One script
// for the whole app is an option of the bundler: the one of Vite 8 (`rolldown`)
// and the one of an older Vite have a different name for it.
export function singleFileConfig(config: Pick<UserConfig, 'base'>, rolldown: boolean): UserConfig {
  return {
    ...(config.base === undefined ? { base: './' } : {}),
    build: {
      assetsInlineLimit: () => true,
      cssCodeSplit: false,
      modulePreload: false,
      ...(rolldown ? { rolldownOptions: { output: { codeSplitting: false } } } : { rollupOptions: { output: { inlineDynamicImports: true } } }),
    },
  }
}

// What the build says about the files that are not in the HTML, or null.
export function leftText(names: readonly string[]): string | null {
  if (names.length === 0) return null
  return `the page is not one file: ${names.join(', ')} ${names.length === 1 ? 'is a file' : 'are files'} next to it. Import an asset from the code, and the build puts it into the page; a file of the folder \`public\` stays a file.`
}

export function singleFilePlugin(context: CanvasContext): Plugin {
  const on = context.settings.singleFile
  return {
    name: 'canvas-single-file',
    apply: 'build',
    enforce: 'post',
    config(config) {
      // An older Vite gives no version of this bundler, or no context at all.
      const meta = (this as { meta?: { rolldownVersion?: string } } | undefined)?.meta
      return on ? singleFileConfig(config, meta?.rolldownVersion !== undefined) : undefined
    },
    generateBundle: {
      // After the step that writes the HTML.
      order: 'post',
      handler(_options, bundle) {
        if (!on) return
        const files: BundleFile[] = Object.values(bundle).map((file) => ({
          name: file.fileName,
          text: file.type === 'chunk' ? file.code : typeof file.source === 'string' ? file.source : null,
        }))
        const left = new Set<string>()
        const used = new Set<string>()
        let pages = 0
        for (const file of Object.values(bundle)) {
          if (file.type !== 'asset' || !file.fileName.endsWith('.html')) continue
          pages += 1
          const page = inlined(String(file.source), files, context.base)
          file.source = page.html
          for (const name of page.used) used.add(name)
          for (const name of page.left) left.add(name)
        }
        // A library build has no page.
        if (pages === 0) return
        for (const name of used) delete bundle[name]
        for (const name of Object.keys(bundle)) if (!/\.(?:html|map)$/.test(name)) left.add(name)
        const text = leftText([...left])
        if (text !== null) this.warn(text)
      },
    },
  }
}
