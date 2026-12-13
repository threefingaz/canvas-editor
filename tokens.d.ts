// The types of `canvas-editor/tokens`, for the token entry of an app, written
// by hand. The code is `src/tokens/index.ts`. They import no module of the
// tool, as `vite-plugin.d.ts` says; `src/tokens/declared-types.test.ts`
// compares them with the code.

export declare const tokenGroups: readonly ['color', 'spacing', 'radius', 'textStyle', 'shadow', 'stroke']

export type TokenGroup = (typeof tokenGroups)[number]

// The five parts of a text style, each resolved to the form of a computed
// style: sizes in px, the weight as a number text.
export type TextStyle = {
  fontFamily: string
  fontSize: string
  fontWeight: string
  lineHeight: string
  letterSpacing: string
}

// The parts of a text style, in the order of the format.
export declare const textStyleParts: readonly ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing']

// The value of a token in a range of widths: `query` is a media condition,
// `(width < 767px)`.
export type TokenMediaValue = { query: string; value: string | TextStyle }

export type Token = {
  // A unique id: 'palette.primary.main', 'spacing.2', 'typography.body1'.
  id: string
  group: TokenGroup
  // The name that the inspector shows.
  name: string
  // The resolved value: '#1f4fd8', '16px', or a text style.
  value: string | TextStyle
  // The CSS variable of the token: '--lib-color-primary'.
  cssVar?: string
  // For a token that the library writes as `factor * var(cssVar)`.
  factor?: number
  // How the library writes the token in code: 'primary.main', 2.
  code: string | number
  // For a text style: the class of the elements that use the style.
  selector?: string
  // The values in ranges of widths. The last entry whose condition holds in a
  // frame gives the value there; with none, `value` holds.
  media?: TokenMediaValue[]
}

// Checks the content of `tokens.json` (the value after `JSON.parse`) and gives
// the tokens. An error names the token and the problem.
export declare function parseTokens(json: unknown): Token[]

// The text of `tokens.json`.
export declare function formatTokens(tokens: readonly Token[]): string

export type CssTokenRule = {
  // Tested on the name of the variable, with its `--`.
  match: RegExp
  // The group of each variable that matches; null leaves it out. A text style
  // has five parts and cannot come from one variable.
  group: Exclude<TokenGroup, 'textStyle'> | null
}

export type CssTokenOptions = {
  // The name rules, before the rules of the tool. The first rule that matches
  // decides.
  rules?: readonly CssTokenRule[]
  // How the library writes the token in code. Default: `var(--name)`.
  code?: (name: string) => string | number
  // The root font size of the browser, in px, for the rem lengths. Default 16.
  rootFontSize?: number
  // The selectors of the root rules. Default: `:root`, `html`, `:host`.
  rootSelectors?: readonly string[]
}

// A custom property of the root rules with its resolved value, and its value
// for each media condition of the root rules.
export type CssVariable = { value: string; media: { query: string; value: string }[] }

export type CssVariableOptions = Pick<CssTokenOptions, 'rootFontSize' | 'rootSelectors'>

// The tokens of the custom properties of the root rules of a stylesheet.
export declare function tokensFromCss(css: string, options?: CssTokenOptions): Token[]

// The custom properties of the root rules by their name (with `--`), for a
// value that is not a token by itself, such as the parts of a text style.
export declare function variablesFromCss(css: string, options?: CssVariableOptions): Record<string, CssVariable>

// True for the text of a color.
export declare function isColorText(text: string): boolean

// The tokens of one group in a theme object.
export type ObjectGroup = {
  // The paths of the values: a text with dots (`palette.primary.main`) or a
  // list of keys. `*` stands for each key of one level.
  paths: readonly (string | readonly string[])[]
  // The value of the token at a node, or null for a node that is no token.
  // Default: for `color`, a color text; for `spacing`, `radius` and `stroke`,
  // a number (as px) or a px length; for `shadow`, a text that is not `none`.
  // A `textStyle` group must give it.
  value?: (value: unknown, path: string[]) => string | TextStyle | null | undefined
  // How the library writes the token in code. Default: the path with dots.
  code?: (path: string[], value: unknown) => string | number
  // The CSS text that the library writes for the token: `var(--x)`, or
  // `calc(2 * var(--x))`. It gives `cssVar` and `factor`. Default: none.
  css?: (path: string[], value: unknown) => unknown
  // The id of the token. Default: the path with dots.
  id?: (path: string[]) => string
  // For a text style: the class of the elements that use the style.
  selector?: (path: string[]) => string | undefined
}

export type ObjectMap = Partial<Record<TokenGroup, ObjectGroup>>

// The tokens of a theme object: the map names the paths for each group.
export declare function tokensFromObject(theme: unknown, map: ObjectMap): Token[]

// The value at a path of an object, or undefined.
export declare function valueAt(object: unknown, path: readonly string[]): unknown

// The variable and the factor of a CSS text: `var(--x)`, `calc(2 * var(--x))`.
export declare function cssPartsOf(text: unknown): { cssVar?: string; factor?: number }
