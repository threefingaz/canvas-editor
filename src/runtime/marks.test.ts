import { expect, test } from 'vitest'
import { markedPage } from './marks-fixtures.ts'
import { prototypeAttribute, readyAttribute, renderErrorAttribute } from './marks.ts'

test('a screen that is ready has its id on the root element, and a node in the body for the observers', () => {
  const page = markedPage()
  page.prototype()
  expect(page.root.hasAttribute(prototypeAttribute)).toBe(true)
  expect([page.root.getAttribute(readyAttribute), page.added.length]).toEqual([null, 0])
  const stop = page.ready('a/one')
  expect([page.root.getAttribute(readyAttribute), page.added.length]).toEqual(['a/one', 1])
  stop()
  expect([page.root.getAttribute(readyAttribute), page.added.length]).toEqual([null, 0])
  expect(page.root.hasAttribute(prototypeAttribute)).toBe(true)
})

test('an error is on the root element until the screen renders', () => {
  const page = markedPage()
  page.error('Boom')
  expect(page.root.getAttribute(renderErrorAttribute)).toBe('Boom')
  page.error(null)
  expect(page.root.hasAttribute(renderErrorAttribute)).toBe(false)
})
