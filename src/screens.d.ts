// The virtual module of `tools/screens-plugin.ts`: the list of the screen
// files, read with a parser, and the library. The editor imports it in place
// of the screens.
declare module 'virtual:canvas-screens' {
  export type ScreenEntry = import('../tools/screens.ts').ScreenEntry
  export const screens: ScreenEntry[]
  // The name and the level of the library, or null when none is connected.
  export const library: import('../tools/library-info.ts').LibraryInfo
  // The `flow.json` files that are not valid; the row of such a flow is by
  // name.
  export const flowErrors: import('../tools/flow.ts').FlowError[]
  // The widths of a frame, and the base of the app.
  export const project: import('../tools/screens.ts').ProjectInfo
}

// The virtual module of `tools/tokens-plugin.ts` in the editor server: the
// text of the token file of the app, or null when it has none.
declare module 'virtual:canvas-tokens' {
  const text: string | null
  export default text
}
