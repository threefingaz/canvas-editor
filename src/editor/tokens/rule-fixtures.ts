import type { DeclarationsLike, RuleLike } from './declarations.ts'

// The CSS rules of the tests of the readers of the rules (`declarations.ts`,
// `rule-index.ts`, `read-styles.ts`): plain objects, as a frame document
// gives them, with no DOM.

// A plain object in place of a `CSSStyleDeclaration`. A name in `important`
// has the priority `important`.
export function declarations(values: Record<string, string> = {}, important: string[] = []): DeclarationsLike {
  return {
    getPropertyValue: (name) => values[name] ?? '',
    getPropertyPriority: (name) => (important.includes(name) && values[name] ? 'important' : ''),
  }
}

// A plain object whose constructor has the name of a CSS rule class, as a
// rule of a frame document has.
export function cssRule(name: string, fields: RuleLike): RuleLike {
  const named = { [name]: class {} }[name]
  return Object.assign(new named(), fields)
}

export function styleRule(selectorText: string, values: Record<string, string> = {}, important?: string[]): RuleLike {
  return cssRule('CSSStyleRule', { selectorText, style: declarations(values, important) })
}

// A style rule with the nested rules `cssRules` and no declarations.
export function nestingRule(selectorText: string, cssRules: RuleLike[]): RuleLike {
  return cssRule('CSSStyleRule', { selectorText, style: declarations(), cssRules })
}

export function mediaRule(mediaText: string, cssRules: RuleLike[]): RuleLike {
  return cssRule('CSSMediaRule', { media: { mediaText }, cssRules })
}
