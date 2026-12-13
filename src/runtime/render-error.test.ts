import { afterEach, expect, test, vi } from 'vitest'
import type { ControlStore } from './controls.ts'

afterEach(() => vi.unstubAllGlobals())

// The boundary as React calls it, with the store of the controls of the page.
async function boundary() {
  vi.stubGlobal('window', {
    location: { pathname: '/', search: '', hash: '#/a/one' },
    history: { state: null, replaceState: () => {} },
    addEventListener: () => {},
  })
  vi.stubGlobal('document', { documentElement: { setAttribute: () => {}, removeAttribute: () => {} } })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.resetModules()
  const { RenderError } = await import('./RenderError.tsx')
  const { controls } = (await import('./page.ts')) as { controls: ControlStore }
  const view = new RenderError({ screen: 'a/one', children: null })
  const setState = vi.fn()
  view.setState = setState
  view.componentDidMount()
  return { view, controls, setState }
}

test('a screen that failed renders again at a new value of a control', async () => {
  const { view, controls, setState } = await boundary()
  const gone = controls.declare('list', ['full', 'empty'])
  controls.set('list', 'empty')
  expect(setState).not.toHaveBeenCalled()
  view.componentDidCatch(new Error('Boom'), { componentStack: '' })
  // The controls of the screen go with it: no new value.
  gone()
  expect(setState).not.toHaveBeenCalled()
  controls.replace({})
  expect(setState.mock.calls).toEqual([[{ failed: false }]])
  // The screen works now: a new value is the work of the screen itself.
  controls.replace({ list: 'empty' })
  expect(setState).toHaveBeenCalledTimes(1)
  // It fails again.
  view.componentDidCatch(new Error('Boom'), { componentStack: '' })
  controls.replace({})
  expect(setState).toHaveBeenCalledTimes(2)
  view.componentDidCatch(new Error('Boom'), { componentStack: '' })
  view.componentWillUnmount()
  controls.replace({ list: 'empty' })
  expect(setState).toHaveBeenCalledTimes(2)
})
