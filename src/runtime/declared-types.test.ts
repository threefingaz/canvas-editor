import { expectTypeOf, test } from 'vitest'
import type * as declared from '../../runtime.d.ts'
import type * as written from './index.ts'

// The types of `canvas-editor/runtime` are written by hand (`runtime.d.ts`).
// The type check reads this file: nothing of it runs.
test('the types that an app gets are the ones of the code', () => {
  expectTypeOf<(typeof written)['useControl']>().toEqualTypeOf<(typeof declared)['useControl']>()
  expectTypeOf<(typeof written)['Prototype']>().toExtend<(typeof declared)['Prototype']>()
})
