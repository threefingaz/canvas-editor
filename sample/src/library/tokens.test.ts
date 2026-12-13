import { createTheme } from '@mui/material/styles'
import { describe, expect, test } from 'vitest'
import { formatTokens, parseTokens, tokensFromObject, valueAt, type TextStyle, type Token } from 'canvas-editor/tokens'
import { theme } from './theme.ts'
import { parseColor, parseLength, parseShadow } from '../../../src/editor/tokens/normalize.ts'
import { componentTextStyles, radiusFactors, spacingFactors, themeToTokens, tokens } from './tokens.ts'

const themeTokens = themeToTokens(theme)

function token(id: string): Token {
  const found = themeTokens.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`no token ${id}`)
  return found
}

describe('themeToTokens: colors', () => {
  test('gives a color token with its variable and its code', () => {
    expect(token('palette.primary.main')).toEqual({
      id: 'palette.primary.main',
      group: 'color',
      name: 'primary.main',
      value: '#1f4fd8',
      cssVar: '--mui-palette-primary-main',
      code: 'primary.main',
    })
  })

  test('gives the main colors, the grey scale, text, divider and background', () => {
    for (const id of [
      'palette.success.main',
      'palette.error.main',
      'palette.primary.contrastText',
      'palette.grey.100',
      'palette.grey.900',
      'palette.text.secondary',
      'palette.background.paper',
      'palette.common.white',
    ]) {
      expect(token(id).group, id).toBe('color')
    }
    expect(token('palette.divider')).toMatchObject({ code: 'divider', cssVar: '--mui-palette-divider' })
  })

  test('leaves out the channel values, the opacities and the palettes of single components', () => {
    const ids = themeTokens.map((candidate) => candidate.id)
    expect(ids.some((id) => id.endsWith('Channel'))).toBe(false)
    expect(ids.some((id) => id.endsWith('Opacity'))).toBe(false)
    expect(ids.some((id) => id.startsWith('palette.Button') || id.startsWith('palette.Alert'))).toBe(false)
  })

  test('keeps the opacity of a color with opacity', () => {
    expect(token('palette.text.disabled')).toMatchObject({
      value: 'rgba(0, 0, 0, 0.38)',
      cssVar: '--mui-palette-text-disabled',
      code: 'text.disabled',
    })
  })
})

describe('themeToTokens: spacing, radius and shadows', () => {
  test('gives a spacing token for each factor of the fixed list, with the factor and the px value', () => {
    const spacing = themeTokens.filter((candidate) => candidate.group === 'spacing')
    expect(spacing.map((candidate) => candidate.factor)).toEqual([...spacingFactors])
    expect(token('spacing.2')).toEqual({
      id: 'spacing.2',
      group: 'spacing',
      name: 'spacing.2',
      value: '16px',
      cssVar: '--mui-spacing',
      factor: 2,
      code: 2,
    })
    expect(token('spacing.0.5')).toMatchObject({ value: '4px', factor: 0.5, code: 0.5 })
    expect(token('spacing.1')).toMatchObject({ value: '8px', factor: 1, code: 1 })
  })

  test('gives a radius token for each factor of the fixed list, with its variable', () => {
    const radius = themeTokens.filter((candidate) => candidate.group === 'radius')
    expect(radius.map((candidate) => candidate.factor)).toEqual([...radiusFactors])
    expect(token('radius.1')).toEqual({
      id: 'radius.1',
      group: 'radius',
      name: 'radius.1',
      value: '8px',
      cssVar: '--mui-shape-borderRadius',
      factor: 1,
      code: 1,
    })
    expect(token('radius.2')).toMatchObject({ value: '16px', factor: 2, code: 2 })
  })

  test('gives a shadow token for each elevation level except level 0', () => {
    const shadows = themeTokens.filter((candidate) => candidate.group === 'shadow')
    expect(shadows).toHaveLength(24)
    expect(token('shadows.1')).toEqual({
      id: 'shadows.1',
      group: 'shadow',
      name: 'shadows.1',
      value: theme.shadows[1],
      cssVar: '--mui-shadows-1',
      code: 1,
    })
    expect(themeTokens.some((candidate) => candidate.id === 'shadows.0')).toBe(false)
  })
})

describe('themeToTokens: text styles', () => {
  test('gives a text style token with the five parts, the variable and the selector', () => {
    expect(token('typography.body1')).toEqual({
      id: 'typography.body1',
      group: 'textStyle',
      name: 'body1',
      value: {
        fontFamily: theme.typography.fontFamily,
        fontSize: '16px',
        fontWeight: '400',
        lineHeight: '24px',
        letterSpacing: '0px',
      },
      cssVar: '--mui-font-body1',
      code: 'body1',
      selector:
        '.MuiTypography-body1, .MuiInputBase-root, .MuiFormLabel-root, .MuiMenuItem-root, .MuiAutocomplete-paper, .MuiSpeedDialAction-staticTooltipLabel',
    })
  })

  test('the selector of a style has the classes of the components that apply it themselves', () => {
    const parts = (token('typography.button').selector ?? '').split(',').map((part) => part.trim())
    expect(parts[0]).toBe('.MuiTypography-button')
    expect(parts).toContain('.MuiButton-root')
    expect(token('typography.body2').selector).toContain('.MuiMenuItem-dense')
  })

  test('a style that no component applies itself has only the Typography class', () => {
    expect(token('typography.h1').selector).toBe('.MuiTypography-h1')
  })

  test('each selector list has no empty part', () => {
    for (const candidate of themeTokens) {
      if (candidate.group !== 'textStyle') continue
      const parts = (candidate.selector ?? '').split(',')
      expect(parts.every((part) => part.trim() !== ''), candidate.id).toBe(true)
    }
  })

  test('each variant of the component list is a text style of the theme', () => {
    for (const variant of Object.keys(componentTextStyles)) {
      expect(token(`typography.${variant}`).group).toBe('textStyle')
    }
  })

  test('gives a token for each variant, not for "inherit"', () => {
    const names = themeTokens.filter((candidate) => candidate.group === 'textStyle').map((candidate) => candidate.name)
    expect(names).toEqual(expect.arrayContaining(['h1', 'h6', 'body2', 'caption', 'button', 'overline']))
    expect(names).not.toContain('inherit')
  })

  test('gives a rem size in px, and a line height and a letter spacing in px', () => {
    // h1: 3rem, line height 1.2, letter spacing -0.02em.
    expect(token('typography.h1').value).toMatchObject({
      fontSize: '48px',
      fontWeight: '700',
      lineHeight: '57.6px',
      letterSpacing: '-0.96px',
    })
    // body2: 0.875rem with line height 1.45 is 20.3px, not 20.299999999999997px.
    expect((token('typography.body2').value as TextStyle).lineHeight).toBe('20.3px')
  })

  test('gives "normal" for a variant with no letter spacing', () => {
    // With a font that is not the default, the library leaves out the letter
    // spacing of subtitle1.
    expect((token('typography.subtitle1').value as TextStyle).letterSpacing).toBe('normal')
  })

  test('reads px and number sizes, and the base size of the theme for rem', () => {
    const custom = createTheme({
      cssVariables: true,
      typography: {
        htmlFontSize: 10,
        body1: { fontSize: '2rem', lineHeight: '30px', letterSpacing: '1px' },
        body2: { fontSize: 14, lineHeight: 1.5 },
      },
    })
    const byId = new Map(themeToTokens(custom).map((candidate) => [candidate.id, candidate]))
    expect(byId.get('typography.body1')?.value).toMatchObject({
      fontSize: '20px',
      lineHeight: '30px',
      letterSpacing: '1px',
    })
    expect(byId.get('typography.body2')?.value).toMatchObject({ fontSize: '14px', lineHeight: '21px' })
  })

  test('gives an error that names the variant for a size that it cannot resolve', () => {
    const custom = createTheme({ cssVariables: true, typography: { body1: { fontSize: '1.2em' } } })
    expect(() => themeToTokens(custom)).toThrow(/body1.*1\.2em/)
  })
})

describe('themeToTokens: the whole list', () => {
  test('needs a theme with CSS variables on', () => {
    expect(() => themeToTokens(createTheme())).toThrow(/CSS variables/)
  })

  test('has no duplicate ids', () => {
    const ids = themeTokens.map((candidate) => candidate.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  test('has a stable sequence: groups in a fixed order, the same list on each call', () => {
    expect(themeToTokens(theme)).toEqual(themeTokens)
    const groups = [...new Set(themeTokens.map((candidate) => candidate.group))]
    expect(groups).toEqual(['color', 'spacing', 'radius', 'shadow', 'textStyle'])
  })

  test('passes the check of the token format', () => {
    expect(parseTokens(JSON.parse(formatTokens(themeTokens)))).toEqual(themeTokens)
  })

  test('has the fields of each token in the sequence of the written file', () => {
    const sequence = ['id', 'group', 'name', 'value', 'cssVar', 'factor', 'code', 'selector']
    for (const candidate of themeTokens) {
      const keys = Object.keys(candidate)
      expect(keys).toEqual(sequence.filter((key) => keys.includes(key)))
    }
  })

  // The editor drops a token whose value it cannot read, and a value with no
  // token to compare then shows as having no token.
  test('has values that the editor can read', () => {
    const readers = { color: parseColor, spacing: parseLength, radius: parseLength, stroke: parseLength, shadow: parseShadow }
    for (const candidate of themeTokens) {
      if (candidate.group === 'textStyle') continue
      expect(readers[candidate.group](candidate.value as string), candidate.id).not.toBeNull()
    }
  })
})

describe('tokens: the token entry', () => {
  test('gives the tokens of the theme', () => {
    expect(tokens()).toEqual(themeTokens)
  })

  test('passes the check of the token format', () => {
    const entry = tokens()
    expect(parseTokens(JSON.parse(formatTokens(entry)))).toEqual(entry)
  })
})

// The helper of the tool gives the same colors and spacing as the entry of the
// app, from a map of about twenty lines. The entry itself stays as it is.
describe('tokensFromObject with the theme of the app', () => {
  const paletteKeys = ['primary', 'secondary', 'success', 'warning', 'error', 'info', 'grey', 'text', 'divider', 'background', 'common', 'action']
  const helperTokens = tokensFromObject(
    { ...theme, spacing: Object.fromEntries(spacingFactors.map((factor) => [String(factor), factor * 8])) },
    {
      color: {
        paths: paletteKeys.map((key) => `palette.${key}`),
        code: (path) => path.slice(1).join('.'),
        css: (path) => valueAt(theme.vars, path),
      },
      spacing: {
        paths: spacingFactors.map((factor) => ['spacing', String(factor)]),
        id: (path) => `spacing.${path[1]}`,
        code: (path) => Number(path[1]),
        css: (path) => theme.spacing(Number(path[1])),
      },
    },
  )

  // The entry writes the factor 1 of `spacing.1`; the helper leaves it out,
  // and the format reads no factor as 1.
  const withoutFactorOne = (list: Token[]) =>
    list.map(({ factor, ...rest }) => (factor === undefined || factor === 1 ? rest : { ...rest, factor }))

  test('gives the color tokens of the entry', () => {
    const colors = themeTokens.filter((candidate) => candidate.group === 'color')
    expect(helperTokens.filter((candidate) => candidate.group === 'color')).toEqual(colors)
  })

  test('gives the spacing tokens of the entry', () => {
    const spacing = themeTokens.filter((candidate) => candidate.group === 'spacing')
    expect(withoutFactorOne(helperTokens.filter((candidate) => candidate.group === 'spacing'))).toEqual(withoutFactorOne(spacing))
  })
})
