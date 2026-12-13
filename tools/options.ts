// The options of the plugin `canvas(…)` in the `vite.config.ts` of an app.
// `optionsOf` is pure: it gives the settings of the tool with the default of
// each option that is not there, or each problem of the options. The plugin
// stops the server or the build with the problems.

import { isRecord } from '../src/tokens/format.ts'
import { flowProblem } from '../src/related/names.ts'
import { guideHome } from './project.ts'

// The name of the preset of `agent` (`vscodeLine` in `tools/agent.ts`).
export type AgentPreset = 'vscode'

// The way of "Send to the agent" (`tools/agent.ts`, `agentOf`):
// - `'auto'`: the preset `vscode` when the dev server runs in a terminal of
//   VS Code, else the clipboard. The default.
// - `'clipboard'`: the toolbar has one button, "Copy for the agent".
// - the name of a preset (`'vscode'`).
// - `{ command, args }`: a command of the user, which the dev server starts
//   on this machine with the fixed sentence as the last argument.
export type AgentSetting = 'auto' | 'clipboard' | AgentPreset | { command: string; args: readonly string[] }

// A screen of an app with its own router: the id (`<flow>/<name>`), the title
// on the canvas, the address in the app, and the width of its frame.
export type ScreenOption = { id: string; title: string; path: string; width?: number }

export type CanvasOptions = {
  // The packages of the component library, and its folders of code: a path
  // from the root of the app that starts with `./` or `../`, or an absolute
  // one. A component from one of them has the origin `library`.
  library?: string | readonly string[]
  // The token entry: a module that exports `tokens()`, from the root of the
  // app. With none, the library is connected with no tokens.
  tokens?: string
  // The keys of the style object of the library, and the props of the same
  // name, whose number is a step of a scale of the theme (`padding`, `gap`).
  // A number under a different key of a size is a count of pixels.
  scaleKeys?: readonly string[]
  // The folder of the screen files, or the screens of an app with its own
  // router.
  screens?: string | readonly ScreenOption[]
  // The widths that a frame can have, in px. The first is the default.
  widths?: readonly number[]
  agent?: AgentSetting
  // The build writes one HTML file with each script, stylesheet and asset in
  // it.
  singleFile?: boolean
}

export type Screens = { kind: 'folder'; folder: string } | { kind: 'list'; list: readonly Required<ScreenOption>[] }

// The options with their defaults. Each path has `/` between its parts;
// `tokens` and the folder of the screens are relative to the root of the app.
export type Settings = {
  library: readonly string[]
  tokens: string | null
  // Null with no list: no number is then read as a count of pixels.
  scaleKeys: readonly string[] | null
  screens: Screens
  widths: readonly number[]
  agent: AgentSetting
  singleFile: boolean
}

export const defaultSettings: Settings = {
  library: [],
  tokens: null,
  scaleKeys: null,
  screens: { kind: 'folder', folder: 'src/screens' },
  widths: [1440, 1024, 390],
  agent: 'auto',
  singleFile: false,
}

// The folder of the screen files, or null for an app with its own router.
export function screensFolder({ screens }: Settings): string | null {
  return screens.kind === 'folder' ? screens.folder : null
}

// The folder of the `flow.json` files (`flow.ts`), one in a sub folder for
// each flow: the folder of the screens. An app with its own router has no
// such folder; its files are next to the copy of the guide.
export function flowsFolder(settings: Settings): string {
  return screensFolder(settings) ?? `${guideHome}/flows`
}

// The names of the options, for the message of an unknown one.
const names = Object.keys(defaultSettings)

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== ''
const isTextList = (value: unknown): value is string[] => Array.isArray(value) && value.every(isText)
const isWidth = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0

// A path from the root of the app, with `/` between the parts and no `./`
// before it, or null for a path that leaves the app.
export function appPath(path: string): string | null {
  const parts: string[] = []
  const text = path.trim().replaceAll('\\', '/')
  if (text.startsWith('/') || /^[A-Za-z]:/.test(text)) return null
  for (const part of text.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') return null
    parts.push(part)
  }
  return parts.length === 0 ? null : parts.join('/')
}

function screensOf(value: unknown, width: number, problems: string[]): Screens | null {
  if (isText(value)) {
    const folder = appPath(value)
    if (folder !== null) return { kind: 'folder', folder }
    problems.push(`\`screens\`: '${value}' is not a folder in the app`)
    return null
  }
  if (!Array.isArray(value)) {
    problems.push('`screens` must be a folder of the app, or a list of `{ id, title, path }`')
    return null
  }
  const list: Required<ScreenOption>[] = []
  const ids = new Set<string>()
  value.forEach((entry: unknown, index) => {
    const at = `\`screens[${index}]\``
    if (!isRecord(entry) || !isText(entry.id) || !isText(entry.title) || !isText(entry.path)) {
      problems.push(`${at} must have an \`id\`, a \`title\` and a \`path\`, each a text`)
      return
    }
    const { id, title, path } = entry
    // The id is a path of the request file, as the id of a screen file is.
    const wrong = flowProblem(id)
    if (wrong !== null) problems.push(`${at}: the id ${wrong}`)
    // Two ids that differ only in their case have one request file on some
    // file systems.
    if (ids.has(id.toLowerCase())) problems.push(`${at}: the id '${id}' is there two times`)
    ids.add(id.toLowerCase())
    if (!path.startsWith('/') || path.startsWith('//')) problems.push(`${at}: the path '${path}' must start with one '/'`)
    if (entry.width !== undefined && !isWidth(entry.width)) problems.push(`${at}: \`width\` must be a whole number of px`)
    list.push({ id, title, path, width: isWidth(entry.width) ? entry.width : width })
  })
  return { kind: 'list', list }
}

function agentOf(value: unknown): AgentSetting | null {
  if (value === 'auto' || value === 'clipboard' || value === 'vscode') return value
  if (isRecord(value) && isText(value.command) && Array.isArray(value.args) && value.args.every((arg) => typeof arg === 'string')) {
    return { command: value.command, args: value.args as string[] }
  }
  return null
}

export type OptionsResult = { settings: Settings } | { problems: string[] }

// The settings of the options, or each problem. `undefined` is an option that
// is not there.
export function optionsOf(options: unknown = {}): OptionsResult {
  if (!isRecord(options)) return { problems: ['the options must be an object'] }
  const problems: string[] = []
  const settings = { ...defaultSettings }
  for (const name of Object.keys(options)) {
    if (!names.includes(name)) problems.push(`there is no option \`${name}\`: the options are ${names.join(', ')}`)
  }
  const { library, tokens, scaleKeys, screens, widths, agent, singleFile } = options

  if (library !== undefined) {
    if (isText(library)) settings.library = [library]
    else if (isTextList(library)) settings.library = library
    else problems.push('`library` must be a package or a folder of the library, or a list of them')
  }
  if (tokens !== undefined) {
    const path = isText(tokens) ? appPath(tokens) : null
    if (path === null) problems.push('`tokens` must be the path of a module in the app')
    else settings.tokens = path
  }
  if (scaleKeys !== undefined) {
    if (isTextList(scaleKeys)) settings.scaleKeys = scaleKeys
    else problems.push('`scaleKeys` must be a list of names')
  }
  if (widths !== undefined) {
    if (Array.isArray(widths) && widths.length > 0 && widths.every(isWidth)) settings.widths = widths
    else problems.push('`widths` must be a list of whole numbers of px, with one or more')
  }
  if (screens !== undefined) settings.screens = screensOf(screens, settings.widths[0], problems) ?? settings.screens
  if (agent !== undefined) {
    const setting = agentOf(agent)
    if (setting === null) problems.push("`agent` must be 'auto', 'clipboard', 'vscode', or `{ command, args }` with a text and a list of texts")
    else settings.agent = setting
  }
  if (singleFile !== undefined) {
    if (typeof singleFile === 'boolean') settings.singleFile = singleFile
    else problems.push('`singleFile` must be true or false')
  }
  return problems.length > 0 ? { problems } : { settings }
}

// The text of the problems: the message that stops the server or the build.
export function optionsErrorText(problems: readonly string[]): string {
  return `canvas options in the Vite config: ${problems.join('; ')}`
}
