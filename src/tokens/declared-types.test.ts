import { expectTypeOf, test } from 'vitest'
import type * as declared from '../../tokens.d.ts'
import type * as written from './index.ts'

// The types of `canvas-editor/tokens` are written by hand (`tokens.d.ts`).
// The type check reads this file: nothing of it runs.
test('the types that a token entry gets are the ones of the code', () => {
  expectTypeOf<keyof typeof declared>().toEqualTypeOf<keyof typeof written>()
  // Each function, by its name.
  type Lists = 'tokenGroups' | 'textStyleParts'
  expectTypeOf<Omit<typeof declared, Lists>>().toEqualTypeOf<Omit<typeof written, Lists>>()
  expectTypeOf<Pick<typeof declared, Lists>>().toExtend<Pick<typeof written, Lists>>()
  expectTypeOf<Pick<typeof written, Lists>>().toExtend<Pick<typeof declared, Lists>>()
  expectTypeOf<declared.Token>().toEqualTypeOf<written.Token>()
  expectTypeOf<declared.TokenGroup>().toEqualTypeOf<written.TokenGroup>()
  expectTypeOf<declared.TokenMediaValue>().toEqualTypeOf<written.TokenMediaValue>()
  expectTypeOf<declared.TextStyle>().toEqualTypeOf<written.TextStyle>()
  expectTypeOf<declared.CssTokenRule>().toEqualTypeOf<written.CssTokenRule>()
  expectTypeOf<declared.CssTokenOptions>().toEqualTypeOf<written.CssTokenOptions>()
  expectTypeOf<declared.CssVariable>().toEqualTypeOf<written.CssVariable>()
  expectTypeOf<declared.CssVariableOptions>().toEqualTypeOf<written.CssVariableOptions>()
  expectTypeOf<declared.ObjectGroup>().toEqualTypeOf<written.ObjectGroup>()
  expectTypeOf<declared.ObjectMap>().toEqualTypeOf<written.ObjectMap>()
})
