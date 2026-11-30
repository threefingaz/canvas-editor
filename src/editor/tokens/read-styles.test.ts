import { describe, expect, test } from 'vitest'
import type { Token } from '../../tokens/format.ts'
import type { RuleLike } from './declarations.ts'
import { matchValue } from './match.ts'
import { passHolds, readStyles, styleProperties, stylePass } from './read-styles.ts'
import { cssRule, declarations, styleRule } from './rule-fixtures.ts'

type Sheet = { disabled?: boolean; media?: { mediaText: string }; cssRules?: RuleLike[]; unreadable?: boolean }

// The computed values of each node of `frameNode`.
const computedOf = new WeakMap<object, Record<string, string>>()

// A node of a frame document with the members that `readStyles` reads. The
// node has the classes in `classes` (also in its attribute `class`), the id
// `id` and the tag `tag` (`div` when none); it matches `*`, and a selector of
// a tag, ids and classes (`div#a.b.c`) when it has each of them. The frame is 1440px
// wide, or `frame.width`. `children` are its child nodes: a text is a text
// node, `null` an element. A node with a `parent` is in the document of its
// parent (with the sheets and the frame of that document). Each call of
// `matches` adds one to `calls.matches`, and each call of `matchMedia` and
// `CSS.supports` one to `calls.media` and `calls.supports`.
function frameNode(options: {
  classes: string[]
  id?: string
  tag?: string
  frame?: { width: number }
  sheets: Sheet[]
  computed?: Record<string, string>
  inline?: Record<string, string>
  inlineImportant?: string[]
  parent?: Element
  children?: (string | null)[]
  calls?: { matches: number; media?: number; supports?: number }
}) {
  const calls = options.calls
  const window = {
    getComputedStyle: (element: object) => declarations(computedOf.get(element) ?? {}),
    matchMedia: (query: string) => {
      if (calls) calls.media = (calls.media ?? 0) + 1
      const minWidth = /min-width:\s*(\d+)px/.exec(query)
      return { matches: minWidth ? (options.frame?.width ?? 1440) >= Number(minWidth[1]) : query !== 'print' }
    },
    CSS: {
      supports: (condition: string) => {
        if (calls) calls.supports = (calls.supports ?? 0) + 1
        return condition !== '(display: nothing)'
      },
    },
  }
  const styleSheets = options.sheets.map((sheet) => ({
    disabled: sheet.disabled ?? false,
    media: sheet.media ?? { mediaText: '' },
    get cssRules() {
      if (sheet.unreadable) throw new Error('SecurityError')
      return sheet.cssRules ?? []
    },
  }))
  const tag = options.tag ?? 'div'
  const node = {
    ownerDocument: options.parent?.ownerDocument ?? { defaultView: window, styleSheets },
    id: options.id ?? '',
    localName: tag,
    getAttribute: (name: string) => {
      if (name === 'id') return options.id ?? null
      return name === 'class' && options.classes.length > 0 ? options.classes.join(' ') : null
    },
    matches: (selector: string) => {
      if (options.calls) options.calls.matches += 1
      if (selector.includes('::') || selector.includes(',')) throw new Error('SyntaxError')
      if (selector === '*') return true
      // An escaped character is a part of the name (`.md\\:p-4`).
      const compound = /^([a-z]+)?((?:[.#](?:[\w-]|\\.)+)*)$/.exec(selector)
      if (!compound || selector === '') return false
      if (compound[1] !== undefined && compound[1] !== tag) return false
      const names = (compound[2].match(/[.#](?:[\w-]|\\.)+/g) ?? []).map((name) => name.replace(/\\(.)/g, '$1'))
      return names.every((name) => (name[0] === '#' ? name.slice(1) === options.id : options.classes.includes(name.slice(1))))
    },
    style: options.inline ? declarations(options.inline, options.inlineImportant) : undefined,
    parentElement: options.parent ?? null,
    childNodes: (options.children ?? []).map((child) =>
      child === null ? { nodeType: 1, textContent: 'inner' } : { nodeType: 3, textContent: child },
    ),
  }
  computedOf.set(node, options.computed ?? {})
  return node as unknown as Element
}

describe('readStyles', () => {
  test('gives the computed value and the declared values of the matching rules', () => {
    const node = frameNode({
      classes: ['button'],
      computed: { 'background-color': 'rgb(31, 79, 216)' },
      sheets: [
        {
          cssRules: [
            styleRule('.button', { 'background-color': 'var(--mui-palette-primary-main, #1f4fd8)' }),
            styleRule('.other', { 'background-color': '#000' }),
          ],
        },
      ],
    })
    const styles = readStyles(node)
    expect(styles.values['background-color']).toEqual({
      group: 'color',
      computed: 'rgb(31, 79, 216)',
      declared: ['var(--mui-palette-primary-main, #1f4fd8)'],
      source: { inline: false },
    })
  })

  test('gives each property of the inspector', () => {
    const styles = readStyles(frameNode({ classes: [], sheets: [] }))
    expect(Object.keys(styles.values)).toEqual(styleProperties.map((entry) => entry.property))
    expect(styles.values['padding-left'].declared).toEqual([])
    expect(styles.values['padding-left'].source).toBeNull()
    expect(styles.values.display.group).toBeNull()
  })

  test('the rule of a media rule that applies at the width of the frame wins, with its condition', () => {
    const node = frameNode({
      classes: ['stack'],
      sheets: [
        {
          cssRules: [
            styleRule('.stack', { 'padding-left': 'calc(2 * var(--mui-spacing, 8px))' }),
            cssRule('CSSMediaRule', { media: { mediaText: '(min-width: 900px)' }, cssRules: [styleRule('.stack', { 'padding-left': 'calc(8 * var(--mui-spacing, 8px))' })] }),
            cssRule('CSSMediaRule', { media: { mediaText: '(min-width: 1536px)' }, cssRules: [styleRule('.stack', { 'padding-left': '1px' })] }),
          ],
        },
      ],
    })
    expect(readStyles(node).values['padding-left']).toMatchObject({
      declared: ['calc(8 * var(--mui-spacing, 8px))'],
      source: { inline: false, media: '(min-width: 900px)' },
    })
  })

  test('skips a sheet that cannot be read, a disabled sheet, and a sheet for print', () => {
    const rule = styleRule('.box', { color: '#000' })
    const node = frameNode({
      classes: ['box'],
      sheets: [
        { unreadable: true },
        { disabled: true, cssRules: [rule] },
        { media: { mediaText: 'print' }, cssRules: [rule] },
        { cssRules: [styleRule('.box', { color: 'var(--mui-palette-text-primary)' })] },
      ],
    })
    expect(readStyles(node).values.color.declared).toEqual(['var(--mui-palette-text-primary)'])
  })

  test('a supports rule that does not apply is left out', () => {
    const node = frameNode({
      classes: ['box'],
      sheets: [
        {
          cssRules: [
            cssRule('CSSSupportsRule', { conditionText: '(display: nothing)', cssRules: [styleRule('.box', { color: '#111' })] }),
            cssRule('CSSSupportsRule', { conditionText: '(display: grid)', cssRules: [styleRule('.box', { color: '#222' })] }),
          ],
        },
      ],
    })
    expect(readStyles(node).values.color.declared).toEqual(['#222'])
  })

  test('a selector that the node cannot test is no match', () => {
    const node = frameNode({ classes: ['box'], sheets: [{ cssRules: [styleRule('.box::before', { color: '#111' })] }] })
    expect(readStyles(node).values.color.declared).toEqual([])
  })

  test('the inline style wins over the rules', () => {
    const node = frameNode({
      classes: ['footer'],
      sheets: [{ cssRules: [styleRule('.footer', { padding: 'var(--mui-spacing)' })] }],
      inline: { 'padding-left': '64px' },
    })
    expect(readStyles(node).values['padding-left']).toMatchObject({ declared: ['64px'], source: { inline: true } })
    expect(readStyles(node).values['padding-top']).toMatchObject({
      declared: ['var(--mui-spacing)'],
      source: { inline: false },
    })
  })

  test('a rule with !important wins over the inline style and over a rule with a higher specificity', () => {
    const node = frameNode({
      classes: ['chip', 'strong'],
      id: 'main',
      sheets: [
        {
          cssRules: [
            styleRule('.chip', { 'row-gap': 'var(--mui-spacing)' }, ['row-gap']),
            styleRule('#main.strong', { 'row-gap': '13px' }),
          ],
        },
      ],
      inline: { 'row-gap': '20px' },
    })
    expect(readStyles(node).values['row-gap']).toMatchObject({
      declared: ['var(--mui-spacing)'],
      source: { inline: false },
    })
  })

  test('an inline style with !important wins over a rule with !important', () => {
    const node = frameNode({
      classes: ['chip'],
      sheets: [{ cssRules: [styleRule('.chip', { 'row-gap': 'var(--mui-spacing)' }, ['row-gap'])] }],
      inline: { 'row-gap': '20px' },
      inlineImportant: ['row-gap'],
    })
    expect(readStyles(node).values['row-gap']).toMatchObject({ declared: ['20px'], source: { inline: true } })
  })

  test('of a selector list, only the part that matches gives the specificity and the selector', () => {
    // `#main, .a` has the specificity of `#main` only for an element with that id.
    const node = frameNode({
      classes: ['a', 'b'],
      sheets: [{ cssRules: [styleRule('#main, .a', { color: '#111' }), styleRule('.a.b', { color: '#222' })] }],
    })
    expect(readStyles(node).values.color).toMatchObject({ declared: ['#222'], source: { inline: false } })
    const withId = frameNode({
      classes: ['a', 'b'],
      id: 'main',
      sheets: [{ cssRules: [styleRule('#main, .a', { color: '#111' }), styleRule('.a.b', { color: '#222' })] }],
    })
    expect(readStyles(withId).values.color).toMatchObject({ declared: ['#111'], source: { inline: false } })
  })

  test('a losing rule with the token variable does not link an equal fixed value that wins', () => {
    // The open issue of the read-only path: the state was `linked`.
    const white: Token = {
      id: 'palette.common.white',
      group: 'color',
      name: 'common.white',
      value: '#fff',
      cssVar: '--mui-palette-common-white',
      code: 'common.white',
    }
    const node = frameNode({
      classes: ['button', 'contained'],
      computed: { 'background-color': 'rgb(255, 255, 255)' },
      sheets: [
        {
          cssRules: [
            styleRule('.button', { 'background-color': 'var(--mui-palette-common-white)' }),
            styleRule('.button.contained', { 'background-color': '#fff' }),
          ],
        },
      ],
    })
    const value = readStyles(node).values['background-color']
    expect(value.declared).toEqual(['#fff'])
    expect(matchValue('color', value.computed, value.declared, [white])).toEqual({ state: 'equal', token: white })
  })

  test('a variable is resolved through the winner among the sources of the element', () => {
    const node = frameNode({
      classes: ['button', 'primary'],
      sheets: [
        {
          cssRules: [
            styleRule('.button', { 'background-color': 'var(--variant-bg)', '--variant-bg': '#000' }),
            styleRule('.button.primary', { '--variant-bg': 'var(--mui-palette-primary-main)' }),
          ],
        },
      ],
    })
    expect(readStyles(node).values['background-color'].declared).toEqual([
      'var(--variant-bg)',
      'var(--mui-palette-primary-main)',
    ])
  })

  test('the text style has the five computed parts, the font texts, and a selector test', () => {
    const node = frameNode({
      classes: ['MuiTypography-body1'],
      computed: {
        'font-family': 'system-ui',
        'font-size': '16px',
        'font-weight': '400',
        'line-height': '24px',
        'letter-spacing': 'normal',
      },
      sheets: [{ cssRules: [styleRule('.MuiTypography-body1', { 'font-size': '1rem', 'font-weight': '400' })] }],
    })
    const { textStyle } = readStyles(node)
    expect(textStyle.computed).toEqual({
      fontFamily: 'system-ui',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: 'normal',
    })
    expect(textStyle.texts).toEqual(['1rem', '400'])
    expect(textStyle.matches('.MuiTypography-body1')).toBe(true)
    expect(textStyle.matches('.MuiTypography-h6')).toBe(false)
  })

  test('an inherited property with no declaration of its own reads the nearest parent that declares it', () => {
    const sheets = [
      {
        cssRules: [
          styleRule('.body', { color: 'var(--mui-palette-text-primary)', 'font-size': '1rem', 'padding-left': '8px' }),
          styleRule('.title', { color: 'inherit' }),
          styleRule('.card', { 'font-weight': '500' }),
          styleRule('.title', { 'font-weight': '700' }),
        ],
      },
    ]
    const body = frameNode({ classes: ['body', 'MuiTypography-body1'], sheets })
    const card = frameNode({ classes: ['card'], sheets, parent: body })
    const title = frameNode({ classes: ['title'], sheets, parent: card })
    const styles = readStyles(title)
    expect(styles.values.color).toMatchObject({
      declared: ['var(--mui-palette-text-primary)'],
      source: { inline: false },
    })
    expect(styles.textStyle.texts).toEqual(['1rem', '700'])
    // A property that is not inherited reads only the element.
    expect(styles.values['padding-left'].declared).toEqual([])
    // The selector test is true for a parent with the class too.
    expect(styles.textStyle.matches('.MuiTypography-body1')).toBe(true)
    expect(styles.textStyle.matches('.MuiTypography-h6')).toBe(false)
  })

  test('the selector test leaves out a parent that gives no part of the text style', () => {
    const sheets = [
      {
        cssRules: [
          styleRule('.MuiTypography-body1', { 'font-size': '1rem', 'font-weight': '400' }),
          styleRule('.own', {
            'font-family': 'system-ui',
            'font-size': '16px',
            'font-weight': '400',
            'line-height': '24px',
            'letter-spacing': 'normal',
          }),
        ],
      },
    ]
    const body = frameNode({ classes: ['MuiTypography-body1'], sheets })
    const own = frameNode({ classes: ['own'], sheets, parent: body })
    const plain = frameNode({ classes: ['plain'], sheets, parent: body })
    expect(readStyles(own).textStyle.matches('.MuiTypography-body1')).toBe(false)
    expect(readStyles(plain).textStyle.matches('.MuiTypography-body1')).toBe(true)
  })

  test('the mark of a previewed text style counts on its element and on a node that declares no part of its own', () => {
    const mark = '--canvas-preview-text-style'
    const sheets = [
      {
        cssRules: [
          styleRule(
            '.target',
            { 'font-size': '16px', 'font-weight': '400', [mark]: '"typography.plain"' },
            ['font-size', 'font-weight', mark],
          ),
          styleRule('.raw', { 'font-size': '15px' }),
        ],
      },
    ]
    // The mark inherits: each node computes it.
    const computed = { [mark]: '"typography.plain"' }
    const target = frameNode({ classes: ['target'], sheets, computed })
    const plain = frameNode({ classes: ['plain'], sheets, computed, parent: target })
    const raw = frameNode({ classes: ['raw'], sheets, computed, parent: target })
    expect(readStyles(target).textStyle.previewed).toBe('typography.plain')
    expect(readStyles(plain).textStyle.previewed).toBe('typography.plain')
    // A node inside it that declares its own part does not take the mark.
    expect(readStyles(raw).textStyle.previewed).toBeNull()
  })

  test('a value from a parent is inherited, and an inline text style of a parent is not inline', () => {
    const sheets = [{ cssRules: [styleRule('.title', { 'font-weight': '700' })] }]
    const footer = frameNode({ classes: ['footer'], sheets, inline: { color: '#667085', 'font-size': '14px' } })
    const title = frameNode({ classes: ['title'], sheets, parent: footer })
    const styles = readStyles(title)
    expect(styles.values.color).toMatchObject({ declared: ['#667085'], source: { inline: true }, inherited: true })
    expect(styles.textStyle.inline).toBe(false)
    // The footer itself declares them.
    const own = readStyles(footer)
    expect(own.values.color.inherited).toBeUndefined()
    expect(own.textStyle.inline).toBe(true)
  })

  test('an inherited property declared as inherit or currentcolor reads on to the parent', () => {
    const sheets = [
      {
        cssRules: [
          styleRule('.body', { color: 'var(--mui-palette-text-primary)', 'font-size': '1rem' }),
          styleRule('.button-base', { color: 'inherit' }),
          styleRule('.label', { color: 'currentColor' }),
          styleRule('.input', { font: 'inherit' }),
        ],
      },
    ]
    const body = frameNode({ classes: ['body'], sheets })
    const button = frameNode({ classes: ['button-base'], sheets, parent: body })
    const label = frameNode({ classes: ['label'], sheets, parent: button })
    expect(readStyles(button).values.color.declared).toEqual(['var(--mui-palette-text-primary)'])
    expect(readStyles(label).values.color.declared).toEqual(['var(--mui-palette-text-primary)'])
    // `font: inherit` sets the font size of the element to the size of the parent.
    const input = frameNode({ classes: ['input'], sheets, parent: body })
    expect(readStyles(input).textStyle.texts).toContain('1rem')
    expect(readStyles(input).textStyle.texts).not.toContain('inherit')
  })

  test('an inherited property whose winner is inherit reads the parent, also when a losing rule has a value', () => {
    const sheets = [
      {
        cssRules: [
          styleRule('.body', { color: 'var(--mui-palette-text-primary)' }),
          styleRule('.label', { color: '#123456' }),
          styleRule('.label.muted', { color: 'inherit' }),
        ],
      },
    ]
    const body = frameNode({ classes: ['body'], sheets })
    const label = frameNode({ classes: ['label', 'muted'], sheets, parent: body })
    expect(readStyles(label).values.color).toMatchObject({
      declared: ['var(--mui-palette-text-primary)'],
      source: { inline: false },
    })
  })

  test('reads the rules of the tag and of "any" too, and a class from the attribute', () => {
    const node = frameNode({
      classes: ['md:p-4'],
      tag: 'li',
      sheets: [
        {
          cssRules: [
            styleRule('*', { 'padding-top': '1px' }),
            styleRule('li', { 'padding-right': '2px' }),
            styleRule('span', { 'padding-right': '20px' }),
            styleRule('.md\\:p-4', { 'padding-bottom': '3px' }),
            styleRule('div', { 'padding-left': '40px' }),
          ],
        },
      ],
    })
    const values = readStyles(node).values
    expect(values['padding-top'].declared).toEqual(['1px'])
    expect(values['padding-right'].declared).toEqual(['2px'])
    expect(values['padding-bottom'].declared).toEqual(['3px'])
    expect(values['padding-left'].declared).toEqual([])
  })

  test('tests only the rules of the buckets of the element, not each rule of the sheet', () => {
    const others = [
      ...Array.from({ length: 60 }, (_, index) => styleRule(`.other-${index}`, { color: '#000' })),
      ...Array.from({ length: 30 }, (_, index) => styleRule(`#other-${index}`, { color: '#000' })),
      ...Array.from({ length: 30 }, () => styleRule('span', { color: '#000' })),
    ]
    const calls = { matches: 0 }
    const node = frameNode({
      classes: ['card'],
      id: 'main',
      tag: 'li',
      calls,
      sheets: [
        {
          cssRules: [
            ...others,
            styleRule('.card', { 'padding-top': '1px' }),
            styleRule('#main', { 'padding-right': '2px' }),
            styleRule('li', { 'padding-bottom': '3px' }),
            styleRule('*', { 'padding-left': '4px' }),
          ],
        },
      ],
    })
    const values = readStyles(node).values
    expect(['padding-top', 'padding-right', 'padding-bottom', 'padding-left'].map((property) => values[property as 'padding-top'].declared)).toEqual([
      ['1px'],
      ['2px'],
      ['3px'],
      ['4px'],
    ])
    // The buckets of `.card`, `#main`, `li` and "any" hold one rule each.
    expect(calls.matches).toBe(4)
  })

  test('the members of a form that its controls hide are read through the element class of the window', () => {
    const node = frameNode({
      classes: ['form'],
      id: 'signup',
      tag: 'form',
      sheets: [{ cssRules: [styleRule('#signup', { 'padding-top': '8px' }), styleRule('.form', { 'padding-left': '4px' })] }],
    })
    const own = node as unknown as Record<string, unknown>
    const matches = own.matches as (selector: string) => boolean
    const attributes: Record<string, string> = { id: 'signup', class: 'form' }
    class FrameElement {
      get localName() {
        return 'form'
      }
      getAttribute(name: string) {
        return attributes[name] ?? null
      }
      matches(selector: string) {
        return matches(selector)
      }
    }
    const window = (node.ownerDocument as unknown as { defaultView: Record<string, unknown> }).defaultView
    window.Element = FrameElement
    // Controls named `id`, `getAttribute`, `localName` and `matches`.
    const control = { tagName: 'INPUT' }
    Object.assign(own, { id: control, getAttribute: control, localName: control, matches: control })
    const values = readStyles(node).values
    expect(values['padding-top'].declared).toEqual(['8px'])
    expect(values['padding-left'].declared).toEqual(['4px'])
  })

  test('a stylesheet with a new rule gives its rule at the next reading', () => {
    const cssRules = [styleRule('.box', { color: '#111' })]
    const node = frameNode({ classes: ['box'], sheets: [{ cssRules }] })
    expect(readStyles(node).values.color.declared).toEqual(['#111'])
    cssRules.push(styleRule('.box', { color: '#222' }))
    expect(readStyles(node).values.color.declared).toEqual(['#222'])
    cssRules.splice(1, 1)
    expect(readStyles(node).values.color.declared).toEqual(['#111'])
  })

  test('the rules of an import sheet that loads later count at the next reading', () => {
    const imported: RuleLike[] = []
    const importRule = cssRule('CSSImportRule', { media: { mediaText: '' }, styleSheet: { cssRules: imported } })
    const node = frameNode({ classes: ['box'], sheets: [{ cssRules: [importRule, styleRule('.other', { color: '#000' })] }] })
    expect(readStyles(node).values.color.declared).toEqual([])
    imported.push(styleRule('.box', { color: '#333' }))
    expect(readStyles(node).values.color.declared).toEqual(['#333'])
  })

  test('a media rule that does not hold at one reading and holds at the next gives its rules at the next', () => {
    const frame = { width: 600 }
    const node = frameNode({
      classes: ['stack'],
      frame,
      sheets: [
        {
          cssRules: [
            styleRule('.stack', { 'padding-left': '8px' }),
            cssRule('CSSMediaRule', { media: { mediaText: '(min-width: 900px)' }, cssRules: [styleRule('.stack', { 'padding-left': '32px' })] }),
          ],
        },
      ],
    })
    expect(readStyles(node).values['padding-left'].declared).toEqual(['8px'])
    frame.width = 1200
    expect(readStyles(node).values['padding-left']).toMatchObject({ declared: ['32px'], source: { media: '(min-width: 900px)' } })
    frame.width = 600
    expect(readStyles(node).values['padding-left'].declared).toEqual(['8px'])
  })

  test('a pass reads the sources of a shared parent one time', () => {
    const sheets = [
      {
        cssRules: [
          styleRule('.card', { color: '#111', 'font-size': '14px' }),
          styleRule('.title', { 'font-weight': '700' }),
          styleRule('.text', { 'padding-left': '8px' }),
          cssRule('CSSMediaRule', { media: { mediaText: '(min-width: 900px)' }, cssRules: [styleRule('.text', { 'padding-left': '16px' })] }),
        ],
      },
    ]
    const parentCalls = { matches: 0 }
    const card = frameNode({ classes: ['card'], sheets, calls: parentCalls })
    const title = frameNode({ classes: ['title'], parent: card, sheets })
    const text = frameNode({ classes: ['text'], parent: card, sheets })

    // With no pass, each call reads the parent again.
    const alone = [readStyles(title), readStyles(text)]
    const unshared = parentCalls.matches
    expect(unshared).toBeGreaterThan(0)

    parentCalls.matches = 0
    const pass = stylePass(card.ownerDocument)
    const shared = [readStyles(title, pass), readStyles(text, pass)]
    expect(parentCalls.matches).toBe(unshared / 2)
    // A third element of the pass reads the parent no more.
    readStyles(card, pass)
    expect(parentCalls.matches).toBe(unshared / 2)

    // The result is the same with and with no pass.
    const values = (styles: ReturnType<typeof readStyles>) => ({ values: styles.values, textStyle: { ...styles.textStyle, matches: null } })
    expect(shared.map(values)).toEqual(alone.map(values))
    expect(shared[0].values.color).toMatchObject({ declared: ['#111'], inherited: true })
    expect(shared[1].values['padding-left']).toMatchObject({ declared: ['16px'], source: { media: '(min-width: 900px)' } })
  })

  test('a pass is for one document: an element of a different document is an error', () => {
    const first = frameNode({ classes: ['box'], sheets: [{ cssRules: [styleRule('.box', { color: '#111' })] }] })
    const second = frameNode({ classes: ['box'], sheets: [{ cssRules: [styleRule('.box', { color: '#222' })] }] })
    const pass = stylePass(first.ownerDocument)
    expect(readStyles(first, pass).values.color.declared).toEqual(['#111'])
    expect(() => readStyles(second, pass)).toThrow('a different document')
    expect(() => stylePass({ defaultView: null } as unknown as Document)).toThrow('has no window')
  })

  test('a pass tests each media query and each group rule one time', () => {
    const sheets: Sheet[] = [
      {
        cssRules: [
          cssRule('CSSMediaRule', {
            media: { mediaText: '(min-width: 900px)' },
            cssRules: [styleRule('.a', { 'padding-left': '8px' }), styleRule('.b', { 'padding-left': '16px' })],
          }),
          cssRule('CSSSupportsRule', {
            conditionText: '(display: grid)',
            cssRules: [styleRule('.a', { 'padding-top': '1px' }), styleRule('.b', { 'padding-top': '2px' })],
          }),
        ],
      },
    ]
    const calls = { matches: 0, media: 0, supports: 0 }
    const parent = frameNode({ classes: [], sheets, calls })
    const a = frameNode({ classes: ['a'], sheets, parent })
    const b = frameNode({ classes: ['b'], sheets, parent })
    const pass = stylePass(parent.ownerDocument)
    expect(readStyles(a, pass).values['padding-left'].declared).toEqual(['8px'])
    expect(readStyles(b, pass).values['padding-left'].declared).toEqual(['16px'])
    expect(readStyles(b, pass).values['padding-top'].declared).toEqual(['2px'])
    expect(calls.media).toBe(1)
    expect(calls.supports).toBe(1)
    // With no pass, each call tests them again.
    readStyles(a)
    readStyles(b)
    expect(calls.media).toBe(3)
    expect(calls.supports).toBe(3)
  })

  test('a pass holds while its document does not change what it read', () => {
    const rules = [styleRule('.box', { color: '#111' })]
    const frame = { width: 1440 }
    const sheets: Sheet[] = [
      { cssRules: rules },
      { cssRules: [cssRule('CSSMediaRule', { media: { mediaText: '(min-width: 900px)' }, cssRules: [styleRule('.box', { color: '#222' })] })] },
    ]
    const node = frameNode({ classes: ['box'], frame, sheets })
    const pass = stylePass(node.ownerDocument)
    // A pass that read nothing holds.
    expect(passHolds(pass)).toBe(true)
    expect(readStyles(node, pass).values.color.declared).toEqual(['#222'])
    expect(passHolds(pass)).toBe(true)

    // A new rule in a sheet: the pass no longer holds, and a new pass reads it.
    rules.push(styleRule('.box', { 'padding-left': '8px' }))
    expect(passHolds(pass)).toBe(false)
    const next = stylePass(node.ownerDocument)
    expect(readStyles(node, next).values['padding-left'].declared).toEqual(['8px'])
    expect(passHolds(next)).toBe(true)
    // The new pass made the index of the sheet again: the old pass still
    // does not hold, although the sheet is as the new index took it.
    expect(passHolds(pass)).toBe(false)

    // A media query whose result changed (a narrower frame).
    frame.width = 600
    expect(passHolds(next)).toBe(false)
  })

  test('a pass of a disabled sheet, or of a frame that is gone, no longer holds', () => {
    const sheets: Sheet[] = [{ cssRules: [styleRule('.box', { color: '#111' })] }]
    const node = frameNode({ classes: ['box'], sheets })
    const pass = stylePass(node.ownerDocument)
    readStyles(node, pass)
    const document = node.ownerDocument as unknown as { styleSheets: { disabled: boolean }[]; defaultView: unknown }
    document.styleSheets[0].disabled = true
    expect(passHolds(pass)).toBe(false)
    document.styleSheets[0].disabled = false
    expect(passHolds(pass)).toBe(true)
    document.defaultView = null
    expect(passHolds(pass)).toBe(false)
  })

  test('a pass no longer holds when the media list of a stylesheet changes', () => {
    // A sheet for print does not apply at the start of the pass; its media
    // list then changes to one that applies.
    const sheets: Sheet[] = [{ cssRules: [] }, { media: { mediaText: 'print' }, cssRules: [styleRule('.box', { color: '#111' })] }]
    const node = frameNode({ classes: ['box'], sheets })
    const pass = stylePass(node.ownerDocument)
    expect(readStyles(node, pass).values.color.declared).toEqual([])
    expect(passHolds(pass)).toBe(true)
    const document = node.ownerDocument as unknown as { styleSheets: { media: { mediaText: string } }[] }
    document.styleSheets[1].media.mediaText = 'all'
    expect(passHolds(pass)).toBe(false)
  })

  test('a pass no longer holds when a stylesheet is added, removed or replaced', () => {
    const node = frameNode({ classes: ['box'], sheets: [{ cssRules: [styleRule('.box', { color: '#111' })] }, { cssRules: [] }] })
    const document = node.ownerDocument as unknown as { styleSheets: object[] }
    const sheets = document.styleSheets
    const [first, second] = sheets
    const read = () => {
      const pass = stylePass(node.ownerDocument)
      readStyles(node, pass)
      expect(passHolds(pass)).toBe(true)
      return pass
    }
    const added = read()
    sheets.push({ disabled: false, media: { mediaText: '' }, cssRules: [] })
    expect(passHolds(added)).toBe(false)
    sheets.pop()
    const removed = read()
    sheets.splice(1, 1)
    expect(passHolds(removed)).toBe(false)
    sheets.push(second)
    const replaced = read()
    // A new text of a style element gives a new stylesheet object.
    sheets[0] = { ...first }
    expect(passHolds(replaced)).toBe(false)
  })

  test('own text: a text node with more than white space', () => {
    const read = (children: (string | null)[]) => readStyles(frameNode({ classes: [], sheets: [], children })).ownText
    expect(read(['Get started'])).toBe(true)
    expect(read([null, '  \n '])).toBe(false)
    expect(read([null])).toBe(false)
    expect(read([])).toBe(false)
  })

  test('an element with no window is an error', () => {
    const node = { ownerDocument: { defaultView: null, styleSheets: [] } } as unknown as Element
    expect(() => readStyles(node)).toThrow('not in a document with a window')
  })
})
