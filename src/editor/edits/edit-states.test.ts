import { expect, test } from 'vitest'
import type { Edit, Target } from '../../requests/format.ts'
import { statesOfEdits } from './edit-states.ts'

const target: Target = { file: 'a.tsx', line: 1, column: 1, tag: 'Card', origin: 'library', element: 'div', copies: 1, label: '' }

const comment = (id: string, controls?: Record<string, string>, width = 1440, at: Target | null = target): { edit: Edit } => ({
  edit: { id, target: at, width, ...(controls ? { controls } : {}), change: { kind: 'comment', text: 'x' } },
})

test('each combination and width of the open edits one time', () => {
  expect(
    statesOfEdits({
      one: [comment('e1'), comment('e2', { a: '1', b: '2' }), comment('e3', { b: '2', a: '1' }), comment('e4', { a: '2' })],
      two: [comment('e1'), comment('e2', undefined, 390), comment('e3')],
      three: [],
    }),
  ).toEqual([
    [
      'one',
      [
        { state: {}, width: 1440 },
        { state: { b: '2', a: '1' }, width: 1440 },
        { state: { a: '2' }, width: 1440 },
      ],
    ],
    [
      'two',
      [
        { state: {}, width: 1440 },
        { state: {}, width: 390 },
      ],
    ],
  ])
})

test('a comment on the screen has no element to find: its combination, with no width of its own', () => {
  expect(statesOfEdits({ one: [comment('e1', undefined, 390, null)], two: [comment('e2', { a: '1' }, 390, null)] })).toEqual([
    ['two', [{ state: { a: '1' } }]],
  ])
})
