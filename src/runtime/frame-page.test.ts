import { expect, test } from 'vitest'
import { keepStyles, stopReload } from './frame-page.ts'

test('a frame keeps the updates of stylesheets and leaves out each other one', () => {
  const update = (path: string, acceptedPath = path) => ({ path, acceptedPath })
  const payload = { updates: [update('/src/a.css'), update('/src/b.tsx'), update('/src/c.module.css', '/src/C.tsx'), update('/src/d.scss?direct')] }
  keepStyles(payload)
  expect(payload.updates.map((entry) => entry.path)).toEqual(['/src/a.css', '/src/d.scss?direct'])
})

test('a full reload after a change of a file gets a path that no page has', () => {
  const payload = { path: '*', triggeredBy: '/app/src/main.tsx' }
  stopReload(payload)
  expect(payload.path).toBe('/__canvas-no-page.html')
})

test('a full reload that no file caused goes through: the editor does not know of it', () => {
  const payload = { path: '*' }
  stopReload(payload)
  expect(payload).toEqual({ path: '*' })
})
