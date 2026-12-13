// The one store of the controls of this page (`page-store.ts`). The app, the
// panel and the editor of the tool use the same store.

import { pageStore } from './page-store.ts'

export const controls = pageStore(window)
