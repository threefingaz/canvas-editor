import { describe, expect, test } from 'vitest'
import { chainedRules, matchingSelector, type DeclarationsLike, type RuleLike } from './declarations.ts'
import { cssRule, mediaRule, nestingRule, styleRule } from './rule-fixtures.ts'
import { candidatesOf, indexRules, selectorKey, sheetIndex, type SheetLike } from './rule-index.ts'

describe('selectorKey', () => {
  test('an id, a class and a tag', () => {
    expect(selectorKey('#main')).toEqual({ kind: 'id', name: 'main' })
    expect(selectorKey('.button')).toEqual({ kind: 'class', name: 'button' })
    expect(selectorKey('button')).toEqual({ kind: 'tag', name: 'button' })
  })

  test('a compound with an id takes the id; with classes, the first class', () => {
    expect(selectorKey('button.primary#send')).toEqual({ kind: 'id', name: 'send' })
    expect(selectorKey('.button.primary.large')).toEqual({ kind: 'class', name: 'button' })
    expect(selectorKey('button.primary')).toEqual({ kind: 'class', name: 'primary' })
  })

  test('the last compound after each combinator decides', () => {
    expect(selectorKey('.card > .title')).toEqual({ kind: 'class', name: 'title' })
    expect(selectorKey('#app .list li')).toEqual({ kind: 'tag', name: 'li' })
    expect(selectorKey('h1 + p')).toEqual({ kind: 'tag', name: 'p' })
    expect(selectorKey('.a ~ .b')).toEqual({ kind: 'class', name: 'b' })
    expect(selectorKey('.a>.b')).toEqual({ kind: 'class', name: 'b' })
    expect(selectorKey('  .a   .b  ')).toEqual({ kind: 'class', name: 'b' })
    expect(selectorKey('.col || td')).toEqual({ kind: 'tag', name: 'td' })
  })

  test('only ASCII white space is a combinator: a no-break space is a part of a name', () => {
    expect(selectorKey('.a\u00a0b')).toEqual({ kind: 'class', name: 'a\u00a0b' })
    expect(selectorKey('.a\u00a0')).toEqual({ kind: 'class', name: 'a\u00a0' })
    expect(selectorKey('\t.a\n.b\f')).toEqual({ kind: 'class', name: 'b' })
    expect(candidatesOf(indexRules([styleRule('.a\u00a0b')]), { classes: ['a\u00a0b'] }).map((entry) => entry.rule.selectorText)).toEqual([
      '.a\u00a0b',
    ])
  })

  test('a pseudo-element or a pseudo-class keeps the key of its compound', () => {
    expect(selectorKey('.a::before')).toEqual({ kind: 'class', name: 'a' })
    expect(selectorKey('p:first-line')).toEqual({ kind: 'tag', name: 'p' })
    expect(selectorKey('.a:hover')).toEqual({ kind: 'class', name: 'a' })
    expect(selectorKey('div:not(.a)')).toEqual({ kind: 'tag', name: 'div' })
    expect(selectorKey('li:nth-child(2n + 1 of .x)')).toEqual({ kind: 'tag', name: 'li' })
  })

  test('a selector in a pseudo-class gives no key', () => {
    expect(selectorKey(':is(.a)')).toEqual({ kind: 'any' })
    expect(selectorKey(':where(.a, .b)')).toEqual({ kind: 'any' })
    expect(selectorKey('.x :is(.a) ')).toEqual({ kind: 'any' })
    expect(selectorKey(':nth-child(2n + 1 of .x)')).toEqual({ kind: 'any' })
    expect(selectorKey(':root')).toEqual({ kind: 'any' })
  })

  test('the spaces in a parenthesis or a bracket are no combinator', () => {
    expect(selectorKey(':is(.a .b).c')).toEqual({ kind: 'class', name: 'c' })
    expect(selectorKey('[data-x="a b"]')).toEqual({ kind: 'any' })
    expect(selectorKey('[data-x="a b"] .c')).toEqual({ kind: 'class', name: 'c' })
    expect(selectorKey('.c[data-x="a > b"]')).toEqual({ kind: 'class', name: 'c' })
  })

  test('an attribute gives no key, but its compound does', () => {
    expect(selectorKey('a[href$=".pdf"]')).toEqual({ kind: 'tag', name: 'a' })
    expect(selectorKey('[hidden]')).toEqual({ kind: 'any' })
  })

  test('a nesting selector, a universal selector and a namespace give no key', () => {
    expect(selectorKey('&')).toEqual({ kind: 'any' })
    expect(selectorKey('&.a')).toEqual({ kind: 'any' })
    expect(selectorKey('.a &')).toEqual({ kind: 'any' })
    expect(selectorKey('*')).toEqual({ kind: 'any' })
    expect(selectorKey('*.a')).toEqual({ kind: 'class', name: 'a' })
    expect(selectorKey('svg|rect')).toEqual({ kind: 'any' })
    expect(selectorKey('*|rect')).toEqual({ kind: 'any' })
    expect(selectorKey('|rect')).toEqual({ kind: 'any' })
  })

  test('a name is read with its escapes', () => {
    expect(selectorKey('.md\\:p-4')).toEqual({ kind: 'class', name: 'md:p-4' })
    expect(selectorKey('.w-1\\/2')).toEqual({ kind: 'class', name: 'w-1/2' })
    expect(selectorKey('#\\31 0')).toEqual({ kind: 'id', name: '10' })
    expect(selectorKey('.a\\ b')).toEqual({ kind: 'class', name: 'a b' })
  })

  test('a name is in lowercase', () => {
    expect(selectorKey('DIV')).toEqual({ kind: 'tag', name: 'div' })
    expect(selectorKey('.Title')).toEqual({ kind: 'class', name: 'title' })
  })

  test('a text that cannot be read gives no key', () => {
    expect(selectorKey('')).toEqual({ kind: 'any' })
    expect(selectorKey('.a >')).toEqual({ kind: 'any' })
    expect(selectorKey('[data-x="a')).toEqual({ kind: 'any' })
    expect(selectorKey('.')).toEqual({ kind: 'any' })
    expect(selectorKey('a:is(.b')).toEqual({ kind: 'any' })
  })
})

describe('indexRules and candidatesOf', () => {
  const selectors = (rules: { rule: { selectorText: string } }[]) => rules.map((entry) => entry.rule.selectorText)

  test('gives the rules of the buckets of an element in the sequence of the document', () => {
    const index = indexRules([
      styleRule('.b'),
      styleRule('div'),
      styleRule('*'),
      styleRule('#main'),
      styleRule('.a'),
      styleRule('span'),
      styleRule('.c'),
    ])
    expect(selectors(candidatesOf(index, { id: 'main', classes: ['a', 'b'], tag: 'div' }))).toEqual([
      '.b',
      'div',
      '*',
      '#main',
      '.a',
    ])
    expect(selectors(candidatesOf(index, { classes: [], tag: 'p' }))).toEqual(['*'])
  })

  test('a rule with two parts in two buckets is in each, and a candidate one time', () => {
    const index = indexRules([styleRule('.a, .b'), styleRule('.a, .a:hover')])
    expect(index.classes.get('a')).toEqual([0, 1])
    expect(index.classes.get('b')).toEqual([0])
    expect(selectors(candidatesOf(index, { classes: ['a', 'b'] }))).toEqual(['.a, .b', '.a, .a:hover'])
    expect(selectors(candidatesOf(index, { classes: ['b'] }))).toEqual(['.a, .b'])
  })

  test('a rule in a media rule keeps the chain and the condition', () => {
    const media = mediaRule('(min-width: 900px)', [styleRule('.a')])
    const index = indexRules([styleRule('.a'), media], ['print'])
    const candidates = candidatesOf(index, { classes: ['a'] })
    expect(candidates.map((entry) => [entry.position, entry.media, entry.chain])).toEqual([
      [0, 'print', []],
      [1, 'print and (min-width: 900px)', [media]],
    ])
  })

  test('a nested rule is in the bucket of its absolute selector', () => {
    const index = indexRules([nestingRule('.button', [styleRule('&.S'), styleRule('& svg'), styleRule('&')])])
    expect(selectors(index.rules)).toEqual(['.button', ':is(.button).S', ':is(.button) svg', ':is(.button)'])
    expect(index.classes.get('button')).toEqual([0])
    expect(index.classes.get('s')).toEqual([1])
    expect(index.tags.get('svg')).toEqual([2])
    expect(index.any).toEqual([3])
  })

  test('the lookup is in lowercase', () => {
    const index = indexRules([styleRule('DIV'), styleRule('.Title'), styleRule('#Main')])
    expect(selectors(candidatesOf(index, { id: 'MAIN', classes: ['title'], tag: 'div' }))).toEqual([
      'DIV',
      '.Title',
      '#Main',
    ])
  })

  test('an element with no keys gets only the rules of "any"', () => {
    const index = indexRules([styleRule('.a'), styleRule(':root')])
    expect(selectors(candidatesOf(index, {}))).toEqual([':root'])
    expect(candidatesOf(indexRules([styleRule('.a')]), {})).toEqual([])
  })
})

describe('the index and the full walk', () => {
  // The parts that match the element: an `li` with the id `main` and the
  // classes `card`, `Title` and `md:p-4`, in a `ul` with the class `list`.
  const matching = new Set([
    '#main',
    '.card',
    '.Title',
    '.md\\:p-4',
    'li',
    'LI',
    'ul li',
    '.list > li.card',
    '*',
    ':is(.card)',
    ':where(.x, .card)',
    '[data-x]',
    'li:not(.x)',
    ':is(.card):hover',
    ':root li',
  ])
  const rules = [
    styleRule('#main'),
    styleRule('#other'),
    styleRule('.card'),
    styleRule('.title'),
    styleRule('.Title'),
    styleRule('.md\\:p-4'),
    styleRule('li'),
    styleRule('LI'),
    styleRule('div'),
    styleRule('ul li'),
    styleRule('.list > li.card'),
    styleRule('*'),
    styleRule(':is(.card)'),
    styleRule(':where(.x, .card)'),
    styleRule('[data-x]'),
    styleRule('li:not(.x)'),
    styleRule('svg|rect'),
    styleRule('.a, #main'),
    nestingRule('.card', [styleRule('&:hover'), styleRule('& .x')]),
    mediaRule('(min-width: 900px)', [styleRule('.card'), styleRule('span'), styleRule(':root li')]),
  ]
  const matches = (part: string) => matching.has(part)
  const key = (entry: { rule: { selectorText: string; style: DeclarationsLike }; media?: string }) => [
    entry.rule.selectorText,
    entry.media,
  ]

  test('the candidates that match are the rules of the full walk that match, in the same sequence', () => {
    const walked = chainedRules(rules).filter((entry) => matchingSelector(entry.rule.selectorText, matches))
    const indexed = candidatesOf(indexRules(rules), { id: 'main', classes: ['card', 'Title', 'md:p-4'], tag: 'li' }).filter(
      (entry) => matchingSelector(entry.rule.selectorText, matches),
    )
    expect(indexed.map(key)).toEqual(walked.map(key))
    expect(indexed.length).toBe(18)
  })
})

describe('sheetIndex', () => {
  function sheet(cssRules: RuleLike[], mediaText = ''): SheetLike {
    return { cssRules, media: { mediaText } }
  }
  const selectors = (index: ReturnType<typeof sheetIndex>) => index?.rules.map((entry) => entry.rule.selectorText)

  test('keeps the index of a sheet that did not change', () => {
    const stylesheet = sheet([styleRule('.a'), styleRule('.b')])
    const index = sheetIndex(stylesheet)
    expect(sheetIndex(stylesheet)).toBe(index)
    expect(selectors(index)).toEqual(['.a', '.b'])
  })

  test('a new rule, a removed rule and a new last rule give a new index', () => {
    const rules = [styleRule('.a'), styleRule('.b')]
    const stylesheet = sheet(rules)
    const first = sheetIndex(stylesheet)
    rules.push(styleRule('.c'))
    const second = sheetIndex(stylesheet)
    expect(second).not.toBe(first)
    expect(selectors(second)).toEqual(['.a', '.b', '.c'])
    rules.splice(0, 1)
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.b', '.c'])
    rules[1] = styleRule('.d')
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.b', '.d'])
  })

  test('a new first rule at the same count gives a new index', () => {
    const rules = [styleRule('.a'), styleRule('.b')]
    const stylesheet = sheet(rules)
    const first = sheetIndex(stylesheet)
    rules[0] = styleRule('.c')
    const second = sheetIndex(stylesheet)
    expect(second).not.toBe(first)
    expect(selectors(second)).toEqual(['.c', '.b'])
  })

  test('a rule added to or removed from a group rule of the sheet gives a new index', () => {
    const inMedia = [styleRule('.a')]
    const inLayer = [styleRule('.b')]
    const stylesheet = sheet([
      styleRule('.first'),
      mediaRule('(min-width: 900px)', inMedia),
      cssRule('CSSLayerBlockRule', { cssRules: inLayer }),
      styleRule('.last'),
    ])
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.first', '.a', '.b', '.last'])
    inMedia.push(styleRule('.c'))
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.first', '.a', '.c', '.b', '.last'])
    inLayer.splice(0, 1)
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.first', '.a', '.c', '.last'])
  })

  test('not seen, as the signature leaves them out: a rule in the middle at the same count, and a change in a group rule inside a group rule', () => {
    const rules = [styleRule('.a'), styleRule('.b'), styleRule('.c')]
    const inner = [styleRule('.x')]
    rules.push(mediaRule('screen', [mediaRule('(min-width: 900px)', inner)]), styleRule('.last'))
    const stylesheet = sheet(rules)
    const index = sheetIndex(stylesheet)
    rules[1] = styleRule('.d')
    rules[2] = mediaRule('print', [styleRule('.e')])
    inner.push(styleRule('.y'))
    // The index stays old until the sheet object changes (an open issue).
    expect(sheetIndex(stylesheet)).toBe(index)
  })

  test('the check of a kept index reads the ends and the group rules, not each rule', () => {
    const plain = Array.from({ length: 1000 }, (_, position) => styleRule(`.r${position}`))
    const inMedia = [styleRule('.m')]
    const list = [...plain.slice(0, 500), mediaRule('print', inMedia), ...plain.slice(500)]
    const reads = new Set<number>()
    const counted = new Proxy(list, {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads.add(Number(key))
        return Reflect.get(target, key, receiver)
      },
    })
    const stylesheet = sheet(counted)
    const index = sheetIndex(stylesheet)
    reads.clear()
    expect(sheetIndex(stylesheet)).toBe(index)
    expect([...reads].sort((a, b) => a - b)).toEqual([0, 500, 1000])
    inMedia.push(styleRule('.n'))
    expect(sheetIndex(stylesheet)).not.toBe(index)
  })

  test('an import sheet that loads later gives a new index', () => {
    const imported: RuleLike[] = []
    const importRule = cssRule('CSSImportRule', { media: { mediaText: 'print' }, styleSheet: { cssRules: imported } })
    const layers = cssRule('CSSLayerStatementRule', {})
    const stylesheet = sheet([layers, importRule, styleRule('.a')])
    expect(selectors(sheetIndex(stylesheet))).toEqual(['.a'])
    imported.push(styleRule('.b'))
    const index = sheetIndex(stylesheet)
    expect(selectors(index)).toEqual(['.b', '.a'])
    expect(index?.rules[0].media).toBe('print')
    expect(index?.rules[0].chain).toEqual([importRule])
  })

  test('the media of the sheet is the condition of each rule, and a new media gives a new index', () => {
    const media = { mediaText: 'print' }
    const stylesheet: SheetLike = { cssRules: [styleRule('.a')], media }
    expect(sheetIndex(stylesheet)?.rules[0].media).toBe('print')
    media.mediaText = 'all'
    expect(sheetIndex(stylesheet)?.rules[0].media).toBeUndefined()
  })

  test('a sheet whose rules cannot be read has no index', () => {
    const unreadable = {
      get cssRules(): RuleLike[] {
        throw new Error('SecurityError')
      },
    }
    expect(sheetIndex(unreadable)).toBeNull()
  })
})
