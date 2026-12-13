// The types of `canvas-editor/vite`, written by hand. They name no type of
// Vite: the app can have a different version of it than the tool. They import
// no module of the tool: the type check of an app would read its code, with
// the rules of the app (`skipLibCheck` leaves out only a `.d.ts` file), and
// fail on it. `tools/declared-types.test.ts` compares them with the code
// (`tools/options.ts`).

// What "Send to the agent" does:
// - `'auto'`: as `'vscode'` when the dev server runs in a terminal of VS Code,
//   else as `'clipboard'`. The default.
// - `'clipboard'`: the toolbar has one button, "Copy for the agent".
// - `'vscode'`: opens the chat of VS Code.
// - `{ command, args }`: a command of yours, which the dev server starts on
//   this machine with the fixed sentence as the last argument.
export type AgentSetting = 'auto' | 'clipboard' | 'vscode' | { command: string; args: readonly string[] }

// A screen of an app with its own router: the id (`<flow>/<name>`), the title
// on the canvas, the address in the app, and the width of its frame.
export type ScreenOption = { id: string; title: string; path: string; width?: number }

export type CanvasOptions = {
  // The packages of the component library, and its folders of code: a path
  // from the root of the app that starts with `./` or `../`, or an absolute
  // one.
  library?: string | readonly string[]
  // The token entry: a module that exports `tokens()`, from the root of the
  // app.
  tokens?: string
  // The keys of the style object of the library, and the props of the same
  // name, whose number is a step of a scale of the theme (`padding`, `gap`).
  scaleKeys?: readonly string[]
  // The folder of the screen files (default `src/screens`), or the screens of
  // an app with its own router.
  screens?: string | readonly ScreenOption[]
  // The widths that a frame can have, in px. The first is the default.
  widths?: readonly number[]
  agent?: AgentSetting
  // The build writes one HTML file with each script, stylesheet and asset in
  // it.
  singleFile?: boolean
}

// A list of plugins for `plugins` of the Vite config, as a promise, which Vite
// takes as it is.
export default function canvas(options?: CanvasOptions): Promise<any[]>
