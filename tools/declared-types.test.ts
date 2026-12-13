import { expectTypeOf, test } from 'vitest'
import type * as declared from '../vite-plugin.d.ts'
import type * as written from './options.ts'

// The types of `canvas-editor/vite` are written by hand (`vite-plugin.d.ts`).
// The type check reads this file: nothing of it runs.
test('the options that an app gets are the ones of the code', () => {
  expectTypeOf<declared.CanvasOptions>().toEqualTypeOf<written.CanvasOptions>()
  expectTypeOf<declared.ScreenOption>().toEqualTypeOf<written.ScreenOption>()
  expectTypeOf<declared.AgentSetting>().toEqualTypeOf<written.AgentSetting>()
})
