import type { Theme } from '@mui/material/styles'
import type { TextStyle, Token } from 'canvas-editor/tokens'
import { theme } from './theme.ts'

// The token extraction for MUI 9: theme -> Token[].
//
// How MUI 9 writes the values when CSS variables are on (`cssVariables: true`),
// checked on 2026-11-16 with the sample theme:
//
// - Colors: `theme.vars.palette.primary.main` is
//   `var(--mui-palette-primary-main, #1f4fd8)`. In `sx`, `bgcolor: 'primary.main'`
//   gives the same text. Each palette color has `…Channel` variables too; they
//   are parts of other values, not tokens.
// - Spacing: `theme.spacing(1)` is `var(--mui-spacing, 8px)` and
//   `theme.spacing(2)` is `calc(2 * var(--mui-spacing, 8px))`. In `sx`, `p: 2`
//   gives the same text. Thus a spacing token is `factor * var(--mui-spacing)`.
// - Corner radius: `theme.vars.shape.borderRadius` is
//   `var(--mui-shape-borderRadius, 8px)`. In `sx`, `borderRadius: 1` gives this
//   text and `borderRadius: 2` gives `calc(2 * var(--mui-shape-borderRadius, 8px))`.
// - Shadows: `theme.vars.shadows[1]` is `var(--mui-shadows-1, <shadow>)`; in
//   `sx`, `boxShadow: 1` gives the same text. Level 0 is `none`.
// - Text styles: `theme.vars.font.body1` is the shorthand
//   `var(--mui-font-body1, 400 1rem/1.5 <family>)`, but the Typography
//   component and `sx` `typography: 'body1'` do not use it. They write five
//   separate declarations with fixed values (font family, size, weight, line
//   height, letter spacing). Thus each text style token has a `selector`, the
//   class `.MuiTypography-<variant>`, as evidence of the link. A component
//   that applies a variant itself has no such class; the classes of these
//   components are in `componentTextStyles` and in the selector too.
// - With a font that is not the default font of MUI, MUI leaves out the letter
//   spacing of the variants that the theme does not set (for example
//   subtitle1). The computed value is then `normal`.

// The spacing factors that are tokens. MUI accepts any number; these are the
// steps that the inspector offers.
export const spacingFactors = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12] as const

// The factors of the corner radius that are tokens, as for the spacing.
export const radiusFactors = [0.5, 1, 1.5, 2, 3, 4] as const

// The palette groups that are tokens, in this sequence. The palettes of single
// components (`Button`, `Alert`, …) are internal values of MUI.
const paletteKeys = [
  'primary',
  'secondary',
  'success',
  'warning',
  'error',
  'info',
  'grey',
  'text',
  'divider',
  'background',
  'common',
  'action',
] as const

// The components of MUI 9 that apply a `theme.typography` variant themselves,
// with no Typography class: each spreads `...theme.typography.<variant>` into
// the styles of the slot with this class (found in `@mui/material` on
// 2026-11-18). InputLabel is a FormLabel and has its class. A component that
// changes a part of the variant (the size of a small or large Button, the line
// height of InputBase and FormLabel) shows as not linked, because a link needs
// all five parts equal.
//
// Not in the list: CssBaseline applies body1 to `body`, which is not an
// element of a screen; StepIcon and Chip take only the font size or the family
// of a variant.
export const componentTextStyles: Readonly<Record<string, readonly string[]>> = {
  body1: [
    '.MuiInputBase-root',
    '.MuiFormLabel-root',
    '.MuiMenuItem-root',
    '.MuiAutocomplete-paper',
    '.MuiSpeedDialAction-staticTooltipLabel',
  ],
  body2: [
    '.MuiAlert-root',
    '.MuiSnackbarContent-root',
    '.MuiMenuItem-dense',
    '.MuiPaginationItem-root',
    '.MuiSlider-valueLabel',
    '.MuiSlider-markLabel',
    '.MuiStepLabel-label',
    '.MuiTable-root caption',
    '.MuiTableCell-root',
    '.MuiTablePagination-selectLabel',
    '.MuiTablePagination-displayedRows',
  ],
  caption: ['.MuiFormHelperText-root'],
  button: ['.MuiButton-root', '.MuiFab-root', '.MuiTab-root', '.MuiToggleButton-root'],
}

type Tree = Record<string, unknown>

function fail(problem: string): never {
  throw new Error(`src/library/tokens.ts: ${problem}`)
}

// The variable name in a text `var(--name, fallback)`.
function varName(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  return /^var\((--[^,\s)]+)/.exec(text)?.[1]
}

function isColor(text: string) {
  return /^(#|rgba?\(|hsla?\(|color\()/i.test(text)
}

function px(value: number) {
  const rounded = Number(value.toFixed(3))
  return `${rounded === 0 ? 0 : rounded}px`
}

// Each token is built with its fields in the sequence of the written file:
// id, group, name, value, cssVar, factor, code, selector.

function colorToken(path: string[], value: string, vars: unknown): Token {
  const code = path.join('.')
  const cssVar = varName(vars)
  return { id: `palette.${code}`, group: 'color', name: code, value, ...(cssVar ? { cssVar } : {}), code }
}

function colorTokens(theme: Theme, vars: Tree): Token[] {
  const palette = theme.palette as unknown as Tree
  const list: Token[] = []
  for (const key of paletteKeys) {
    const value = palette[key]
    const varsValue = vars[key]
    if (typeof value === 'string') {
      if (isColor(value)) list.push(colorToken([key], value, varsValue))
      continue
    }
    if (typeof value !== 'object' || value === null) continue
    for (const [name, color] of Object.entries(value as Tree)) {
      if (name.endsWith('Channel') || typeof color !== 'string' || !isColor(color)) continue
      list.push(colorToken([key, name], color, (varsValue as Tree | undefined)?.[name]))
    }
  }
  return list
}

// Reads `theme.spacing(factor)`: `var(--x, 8px)` or `calc(2 * var(--x, 8px))`.
function spacingToken(theme: Theme, factor: number): Token {
  const text = theme.spacing(factor)
  const multiple = /^calc\(([\d.]+) \* var\((--[\w-]+), ([\d.]+)px\)\)$/.exec(text)
  const single = /^var\((--[\w-]+), ([\d.]+)px\)$/.exec(text)
  const cssVar = multiple?.[2] ?? single?.[1]
  const base = Number(multiple?.[3] ?? single?.[2])
  if (!cssVar || (multiple && Number(multiple[1]) !== factor)) {
    fail(`theme.spacing(${factor}) has the unknown form "${text}"`)
  }
  return {
    id: `spacing.${factor}`,
    group: 'spacing',
    name: `spacing.${factor}`,
    value: px(base * factor),
    cssVar,
    factor,
    code: factor,
  }
}

// `sx` `borderRadius: 2` is `calc(2 * var(--mui-shape-borderRadius, 8px))`,
// thus a radius token is `factor * var(--mui-shape-borderRadius)`.
function radiusToken(theme: Theme, vars: Theme['vars'], factor: number): Token {
  const radius = theme.shape.borderRadius
  if (typeof radius !== 'number') fail(`theme.shape.borderRadius must be a number, not "${String(radius)}"`)
  const cssVar = varName(vars?.shape.borderRadius)
  return {
    id: `radius.${factor}`,
    group: 'radius',
    name: `radius.${factor}`,
    value: px(radius * factor),
    ...(cssVar ? { cssVar } : {}),
    factor,
    code: factor,
  }
}

function shadowTokens(theme: Theme, vars: Theme['vars']): Token[] {
  const list: Token[] = []
  theme.shadows.forEach((shadow, level) => {
    if (shadow === 'none') return
    const cssVar = varName(vars?.shadows[level])
    // The id and the name are the path in the theme, `theme.shadows[level]`.
    list.push({
      id: `shadows.${level}`,
      group: 'shadow',
      name: `shadows.${level}`,
      value: shadow,
      ...(cssVar ? { cssVar } : {}),
      code: level,
    })
  })
  return list
}

// A length in px, or null. `em` and unitless values are relative to `relative`.
function lengthInPx(value: unknown, rootSize: number, relative: number | null): number | null {
  if (typeof value === 'number') return value
  if (typeof value !== 'string') return null
  const match = /^(-?[\d.]+)(px|rem|em)?$/.exec(value.trim())
  if (!match) return null
  const amount = Number(match[1])
  const unit = match[2]
  if (unit === 'px') return amount
  if (unit === 'rem') return amount * rootSize
  return relative === null ? null : amount * relative
}

function textStyle(theme: Theme, variant: string, style: Tree): TextStyle {
  const rootSize = theme.typography.htmlFontSize ?? 16
  const resolve = (part: string, value: unknown, relative: number | null) => {
    const length = lengthInPx(value, rootSize, relative)
    if (length === null) {
      fail(`text style "${variant}" has a ${part} "${String(value)}" that cannot be resolved to px`)
    }
    return length
  }

  const fontSize = resolve('fontSize', style.fontSize, null)
  // A line height with no unit (1.5 or '1.5') is a factor of the font size.
  // A number letter spacing is px.
  const unitless = /^[\d.]+$/.test(String(style.lineHeight))
  const lineHeight =
    style.lineHeight === undefined || style.lineHeight === 'normal'
      ? 'normal'
      : px(unitless ? Number(style.lineHeight) * fontSize : resolve('lineHeight', style.lineHeight, fontSize))
  const letterSpacing =
    style.letterSpacing === undefined || style.letterSpacing === 'normal'
      ? 'normal'
      : px(resolve('letterSpacing', style.letterSpacing, fontSize))

  return {
    fontFamily: String(style.fontFamily ?? theme.typography.fontFamily),
    fontSize: px(fontSize),
    fontWeight: String(style.fontWeight ?? theme.typography.fontWeightRegular ?? 400),
    lineHeight,
    letterSpacing,
  }
}

function textStyleTokens(theme: Theme, vars: Theme['vars']): Token[] {
  const fonts = (vars as unknown as { font?: Tree } | undefined)?.font ?? {}
  const list: Token[] = []
  for (const [variant, style] of Object.entries(theme.typography)) {
    if (variant === 'inherit' || typeof style !== 'object' || style === null) continue
    const cssVar = varName(fonts[variant])
    list.push({
      id: `typography.${variant}`,
      group: 'textStyle',
      name: variant,
      value: textStyle(theme, variant, style as Tree),
      ...(cssVar ? { cssVar } : {}),
      code: variant,
      selector: [`.MuiTypography-${variant}`, ...(componentTextStyles[variant] ?? [])].join(', '),
    })
  }
  return list
}

// The tokens of a MUI theme with CSS variables on, in a stable sequence:
// colors, spacing, radius, shadows, text styles.
export function themeToTokens(theme: Theme): Token[] {
  const vars = theme.vars
  if (!vars) fail('the theme must have CSS variables on (createTheme({ cssVariables: true }))')
  return [
    ...colorTokens(theme, vars.palette as unknown as Tree),
    ...spacingFactors.map((factor) => spacingToken(theme, factor)),
    ...radiusFactors.map((factor) => radiusToken(theme, vars, factor)),
    ...shadowTokens(theme, vars),
    ...textStyleTokens(theme, vars),
  ]
}

// The token entry (the option `tokens` of the plugin): the tokens of the
// theme of this app.
export function tokens(): Token[] {
  return themeToTokens(theme)
}
