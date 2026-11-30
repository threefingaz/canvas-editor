// The scanners of the text of a selector that the specificity
// (`declarations.ts`) and the index of the rules (`rule-index.ts`) share: the
// white space, a name with its escapes, a quoted text, and a bracket or a
// parenthesis with what is inside it.

// The white space of CSS is ASCII white space only: a character from U+0080
// up (a no-break space) is a part of a name, and the CSS object model writes
// it in `selectorText` as it is. `cssSpace` is the class of these characters
// for a regular expression.
export const cssSpace = '[ \\t\\n\\r\\f]'

const edgeSpace = new RegExp(`^${cssSpace}+|${cssSpace}+$`, 'g')

export function trimSpace(text: string): string {
  return text.replace(edgeSpace, '')
}

function isNameChar(char: string): boolean {
  return /[\w-]/.test(char) || char.charCodeAt(0) >= 0x80
}

// The hex digits of an escape, and the one white space that ends it.
const hexEscape = new RegExp(`^[0-9a-fA-F]{1,6}${cssSpace}?`)

// The index after the name that starts at `start`, with its escapes; `start`
// when there is no name.
export function nameEnd(text: string, start: number): number {
  let index = start
  while (index < text.length) {
    const char = text[index]
    if (char === '\\') {
      if (index + 1 >= text.length) return index
      const hex = hexEscape.exec(text.slice(index + 1))
      index += 1 + (hex ? hex[0].length : 1)
    } else if (isNameChar(char)) {
      index += 1
    } else {
      break
    }
  }
  return index
}

// The index of the quote that ends the quoted text that starts at `start`, with
// each character after a backslash skipped (`"a\"b"`); -1 when it has no end.
export function quoteEnd(text: string, start: number): number {
  const quote = text[start]
  for (let index = start + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1
    else if (text[index] === quote) return index
  }
  return -1
}

// The index after the bracket or the parenthesis that closes the one at
// `open`, with quoted texts skipped; -1 when it is not closed.
export function closeAt(text: string, open: number): number {
  const close = text[open] === '[' ? ']' : ')'
  let depth = 0
  for (let index = open; index < text.length; index += 1) {
    const char = text[index]
    if (char === '\\') {
      index += 1
    } else if (char === '"' || char === "'") {
      const end = quoteEnd(text, index)
      if (end < 0) return -1
      index = end
    } else if (char === text[open]) {
      depth += 1
    } else if (char === close) {
      depth -= 1
      if (depth === 0) return index + 1
    }
  }
  return -1
}
