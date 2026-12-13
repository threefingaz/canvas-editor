import { describe, expect, test } from 'vitest'
import { theme } from './theme.ts'

describe('sample theme', () => {
  test('has CSS variables on', () => {
    expect(theme.vars).toBeDefined()
    expect(theme.vars?.palette.primary.main).toMatch(/^var\(--mui-palette-primary-main/)
  })

  test('has one color mode, light', () => {
    expect(theme.palette.mode).toBe('light')
    // The type `Theme` does not list `colorSchemes`, but the theme has it.
    const { colorSchemes } = theme as unknown as { colorSchemes: Record<string, unknown> }
    expect(Object.keys(colorSchemes)).toEqual(['light'])
  })

  test('uses the system font', () => {
    expect(theme.typography.fontFamily).toMatch(/^system-ui/)
    // Not the default font of the library, which needs a web font download.
    expect(theme.typography.fontFamily).not.toMatch(/^"Roboto"/)
  })

  test('has a palette with primary, success, error and a grey scale', () => {
    for (const color of [theme.palette.primary, theme.palette.success, theme.palette.error]) {
      expect(color.main).toMatch(/^#[0-9a-f]{6}$/)
      expect(color.contrastText).toBeTruthy()
    }
    const shades = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const
    for (const shade of shades) {
      expect(theme.palette.grey[shade]).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(new Set(shades.map((shade) => theme.palette.grey[shade])).size).toBe(shades.length)
  })

  test('has spacing of 8px', () => {
    expect(theme.spacing(1)).toBe('var(--mui-spacing, 8px)')
    expect(theme.spacing(2)).toBe('calc(2 * var(--mui-spacing, 8px))')
  })

  test('has a corner radius', () => {
    expect(theme.shape.borderRadius).toBeGreaterThan(0)
    expect(theme.vars?.shape.borderRadius).toMatch(/^var\(--mui-shape-borderRadius/)
  })

  test('has text styles', () => {
    const variants = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'body1', 'body2', 'caption', 'button'] as const
    for (const variant of variants) {
      const style = theme.typography[variant]
      expect(style.fontSize, variant).toBeTruthy()
      expect(style.fontWeight, variant).toBeTruthy()
      expect(style.lineHeight, variant).toBeTruthy()
    }
  })

  test('has shadows: none at level 0, a distinct shadow at each other level', () => {
    expect(theme.shadows).toHaveLength(25)
    expect(theme.shadows[0]).toBe('none')
    expect(new Set(theme.shadows).size).toBe(25)
    expect(theme.vars?.shadows[1]).toMatch(/^var\(--mui-shadows-1/)
  })
})
