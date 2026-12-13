import { describe, expect, test } from 'vitest'
import type { Change, Target } from '../../requests/format.ts'
import { followPlace, movedPlace, placeAfter, placeByLook, type ScreenElement } from './anchor.ts'
import type { PlacedEdit } from './model.ts'

const file = 'screens/onboarding/welcome.tsx'

const target: Target = {
  file,
  line: 12,
  column: 7,
  tag: 'Typography',
  origin: 'library',
  element: 'h1',
  copies: 1,
  label: 'Welcome',
}

const text: Change = { kind: 'text', before: 'Welcome', after: 'Hello' }

function edit(id: string, at: Partial<Target> = {}, change: Change = text): PlacedEdit {
  return { id, target: { ...target, ...at }, width: 390, change }
}

const element = (line: number, column: number, tag: string, label: string, at = file): ScreenElement => ({
  file: at,
  line,
  column,
  tag,
  label,
})

describe('placeByLook', () => {
  const look = (elements: ScreenElement[], at: Partial<Target> = {}) => placeByLook({ ...target, ...at }, elements)

  test('the one place with the tag and the label, also with a new column; the copies of it are one', () => {
    expect(look([element(12, 7, 'Button', 'Start'), element(14, 9, 'Typography', 'Welcome')])).toEqual({ line: 14, column: 9 })
    expect(look([element(20, 7, 'Typography', 'Welcome'), element(20, 7, 'Typography', 'Welcome')])).toEqual({ line: 20, column: 7 })
  })

  test('no place with none, more than one, or one in a different file', () => {
    expect(look([element(12, 7, 'Typography', 'Hello')])).toBeNull()
    expect(look([element(13, 7, 'Typography', 'Welcome'), element(30, 7, 'Typography', 'Welcome')])).toBeNull()
    expect(look([element(12, 7, 'Typography', 'Welcome', 'screens/other.tsx')])).toBeNull()
  })

  test('no place with no label: the tag alone says nothing', () => {
    expect(look([element(30, 5, 'Box', '')], { tag: 'Box', label: '' })).toBeNull()
  })
})

// Where the element of an edit is after a change; 'stale' when that is not
// certain.
function moved(value: PlacedEdit, elements: ScreenElement[], before: ScreenElement[]) {
  const place = movedPlace(value.target, before, elements)
  if (place === null) return { status: 'stale' }
  const same = place.line === value.target.line && place.column === value.target.column
  return same ? { status: 'ok' } : { status: 'moved', ...place }
}

describe('movedPlace', () => {
  // Before: a section with a heading, an icon button, a divider and a button.
  const previous = [
    element(10, 5, 'Stack', 'Welcome Start'),
    element(12, 7, 'Typography', 'Welcome'),
    element(14, 7, 'IconButton', ''),
    element(16, 7, 'Divider', ''),
    element(18, 7, 'Button', 'Start'),
  ]
  // After: the agent removed one line above the section, for example an
  // import that is no longer used.
  const shifted = previous.map((before) => ({ ...before, line: before.line - 1 }))
  const icon = edit('e1', { line: 14, tag: 'IconButton', element: 'button', label: '' })
  const removal = edit('e2', { line: 16, tag: 'Divider', element: 'hr', label: '' }, { kind: 'remove' })
  const check = (value: PlacedEdit, elements: ScreenElement[], before = previous) => moved(value, elements, before)

  test('nothing changed: ok', () => {
    expect(check(icon, previous)).toEqual({ status: 'ok' })
    expect(check(removal, previous)).toEqual({ status: 'ok' })
    expect(check(edit('e3'), previous)).toEqual({ status: 'ok' })
  })

  test('an edit with an empty label follows its element after lines change above it', () => {
    expect(check(icon, shifted)).toEqual({ status: 'moved', line: 13, column: 7 })
  })

  test('a remove edit follows its element after lines change above it', () => {
    expect(check(removal, shifted)).toEqual({ status: 'moved', line: 15, column: 7 })
    expect(check(edit('e3', {}, { kind: 'remove' }), shifted)).toEqual({ status: 'moved', line: 11, column: 7 })
  })

  test('a look-alike that the shift brings to the old place is not taken', () => {
    // Before: dividers at lines 16 and 18, with a note between them; the edit
    // is on the first. Two lines above the section are removed: the dividers
    // are at lines 14 and 16 now, and the second one is at the old place of
    // the first.
    const before = [
      ...previous.slice(0, 4),
      element(17, 7, 'Typography', 'Note'),
      element(18, 7, 'Divider', ''),
      element(20, 7, 'Button', 'Start'),
    ]
    const after = before.map((now) => ({ ...now, line: now.line - 2 }))
    expect(check(removal, after, before)).toEqual({ status: 'moved', line: 14, column: 7 })
    // A labeled edit whose label is at two places, likewise.
    const twice = [
      ...previous.slice(0, 4),
      element(18, 7, 'Button', 'Edit'),
      element(19, 7, 'Typography', 'Note'),
      element(20, 7, 'Button', 'Edit'),
    ]
    const twiceUp = twice.map((now) => ({ ...now, line: now.line - 2 }))
    const button = edit('e4', { line: 18, tag: 'Button', element: 'button', label: 'Edit' })
    expect(check(button, twiceUp, twice)).toEqual({ status: 'moved', line: 16, column: 7 })
  })

  test('two elements with the tag of the target between the landmarks give stale', () => {
    // Before: two dividers next to each other; the edit is on the first. They
    // could have changed places: the tags, the columns and the lines are the
    // same either way.
    const before = [...previous.slice(0, 4), element(18, 7, 'Divider', ''), element(20, 7, 'Button', 'Start')]
    const after = before.map((now) => ({ ...now, line: now.line - 2 }))
    expect(check(removal, after, before)).toEqual({ status: 'stale' })
    // A labeled edit whose label is at two places, likewise.
    const twice = [...previous.slice(0, 4), element(18, 7, 'Button', 'Edit'), element(20, 7, 'Button', 'Edit')]
    const button = edit('e4', { line: 18, tag: 'Button', element: 'button', label: 'Edit' })
    expect(check(button, twice.map((now) => ({ ...now, line: now.line - 2 })), twice)).toEqual({ status: 'stale' })
  })

  test('two avatars with no text that change places give stale', () => {
    // <Avatar src="a.png" /> and <Avatar src="b.png" /> trade places: the
    // screen elements are the same lists before and after.
    const before = [
      element(10, 5, 'Stack', 'Welcome Start'),
      element(12, 7, 'Typography', 'Welcome'),
      element(14, 7, 'Avatar', ''),
      element(15, 7, 'Avatar', ''),
      element(17, 7, 'Button', 'Start'),
    ]
    const avatar = edit('e7', { line: 14, tag: 'Avatar', element: 'div', label: '' })
    expect(check(avatar, before, before)).toEqual({ status: 'stale' })
    expect(check(edit('e8', { line: 15, tag: 'Avatar', element: 'div', label: '' }), before, before)).toEqual({
      status: 'stale',
    })
  })

  test('two dividers with a different sx that change places after a change of lines above give stale', () => {
    // <Divider /> and <Divider sx={{ my: 4 }} /> trade places, and one line
    // above the section is removed.
    const before = [
      element(10, 5, 'Stack', 'Welcome Start'),
      element(12, 7, 'Typography', 'Welcome'),
      element(14, 7, 'Divider', ''),
      element(16, 7, 'Divider', ''),
      element(18, 7, 'Button', 'Start'),
    ]
    const after = before.map((now) => ({ ...now, line: now.line - 1 }))
    expect(check(removal, after, before)).toEqual({ status: 'stale' })
    expect(check(edit('e9', { line: 16, tag: 'Divider', element: 'hr', label: '' }), after, before)).toEqual({
      status: 'stale',
    })
  })

  test('an applied removal does not move onto a different element that looks the same', () => {
    // Before: a second divider below the first. The agent removed the first
    // divider and the import line: the second one is now at line 15, one line
    // above the place of the first one.
    const before = [...previous.slice(0, 4), element(17, 7, 'Divider', ''), element(19, 7, 'Button', 'Start')]
    const after = [
      element(9, 5, 'Stack', 'Welcome Start'),
      element(11, 7, 'Typography', 'Welcome'),
      element(13, 7, 'IconButton', ''),
      element(15, 7, 'Divider', ''),
      element(17, 7, 'Button', 'Start'),
    ]
    expect(check(removal, after, before)).toEqual({ status: 'stale' })
    // The icon button between the same two landmarks cannot tell either: it is
    // stale too.
    expect(check(icon, after, before)).toEqual({ status: 'stale' })
  })

  test('an applied removal with no change of lines above does not leave the edit on the next look-alike', () => {
    // The agent removed the first divider (two lines): the second one is at
    // the old place now.
    const before = [...previous.slice(0, 4), element(18, 7, 'Divider', ''), element(20, 7, 'Button', 'Start')]
    const after = [...previous.slice(0, 3), element(16, 7, 'Divider', ''), element(18, 7, 'Button', 'Start')]
    expect(check(removal, after, before)).toEqual({ status: 'stale' })
  })

  test('two elements with no text that change places give stale', () => {
    const before = [
      element(10, 5, 'Stack', 'Welcome Start'),
      element(12, 7, 'IconButton', ''),
      element(12, 19, 'EditIcon', ''),
      element(13, 7, 'IconButton', ''),
      element(13, 19, 'DeleteIcon', ''),
      element(15, 7, 'Button', 'Start'),
    ]
    const after = [
      ...before.slice(0, 2),
      element(12, 19, 'DeleteIcon', ''),
      before[3],
      element(13, 19, 'EditIcon', ''),
      before[5],
    ]
    const first = edit('e5', { tag: 'IconButton', element: 'button', label: '' })
    expect(check(first, after, before)).toEqual({ status: 'stale' })
  })

  test('a removed element with a label does not move onto a copy that looks the same', () => {
    // Before: two buttons with the text Start; the agent removed the first.
    const before = [...previous, element(20, 7, 'Button', 'Start')]
    const after = [...shifted.slice(0, 4), element(17, 7, 'Button', 'Start')]
    const start = edit('e4', { line: 18, tag: 'Button', element: 'button', label: 'Start' }, { kind: 'remove' })
    expect(check(start, after, before)).toEqual({ status: 'stale' })
  })

  test('an applied move gives stale: the look at a new place is not certain', () => {
    // The heading is below the button now. Its look is at one place now, but
    // its neighbors do not confirm the move.
    const after = [
      shifted[0],
      element(11, 7, 'Button', 'Start'),
      element(13, 7, 'IconButton', ''),
      element(15, 7, 'Divider', ''),
      element(17, 7, 'Typography', 'Welcome'),
    ]
    expect(check(edit('e3', {}, { kind: 'remove' }), after)).toEqual({ status: 'stale' })
    expect(check(edit('e3'), after)).toEqual({ status: 'stale' })
  })

  test('a removal does not move onto a different element that gets the same look in the same pass', () => {
    // Before: the action stack of card A has the text Save, the stack of card
    // B has Save and Cancel. The agent removed the stack of card A (three
    // lines) and the Cancel button of card B (one line): the stack of card B
    // is the only stack with the text Save now.
    const before = [
      element(10, 5, 'Card', 'Card ASave'),
      element(11, 7, 'Typography', 'Card A'),
      element(12, 7, 'Stack', 'Save'),
      element(13, 9, 'Button', 'Save'),
      element(16, 5, 'Card', 'Card BSaveCancel'),
      element(17, 7, 'Typography', 'Card B'),
      element(18, 7, 'Stack', 'SaveCancel'),
      element(19, 9, 'Button', 'Save'),
      element(20, 9, 'Button', 'Cancel'),
    ]
    const after = [
      element(10, 5, 'Card', 'Card A'),
      element(11, 7, 'Typography', 'Card A'),
      element(13, 5, 'Card', 'Card BSave'),
      element(14, 7, 'Typography', 'Card B'),
      element(15, 7, 'Stack', 'Save'),
      element(16, 9, 'Button', 'Save'),
    ]
    const stack = edit('r1', { line: 12, tag: 'Stack', element: 'div', label: 'Save' }, { kind: 'remove' })
    expect(check(stack, after, before)).toEqual({ status: 'stale' })
  })

  test('a removal does not stay on a renamed sibling that has its text now', () => {
    // Before: the buttons Save and Submit. The agent removed Save (one line)
    // and changed the text of Submit to Save: that button is at the old place
    // of Save now.
    const before = [
      element(8, 5, 'Typography', 'Profile'),
      element(10, 5, 'Stack', 'SaveSubmit'),
      element(11, 7, 'Button', 'Save'),
      element(12, 7, 'Button', 'Submit'),
      element(14, 5, 'Typography', 'Footer'),
    ]
    const after = [
      element(8, 5, 'Typography', 'Profile'),
      element(10, 5, 'Stack', 'Save'),
      element(11, 7, 'Button', 'Save'),
      element(13, 5, 'Typography', 'Footer'),
    ]
    const save = { line: 11, tag: 'Button', element: 'button', label: 'Save' }
    expect(check(edit('r2', save, { kind: 'remove' }), after, before)).toEqual({ status: 'stale' })
    expect(check(edit('r3', save), after, before)).toEqual({ status: 'stale' })
  })

  test('a landmark whose look goes to a different element in the same pass gives stale', () => {
    // Before: card A has a stack with Save and Cancel and a divider; card B,
    // the last on the page, has a stack with Save and a divider. The user has
    // an open edit on the divider of card B; the agent removed card B and the
    // Cancel button of card A. The stack of card A is the only stack with the
    // text Save now: the look "Stack Save" is at one place in each document,
    // but on a different element, and the elements after it look the same.
    const before = [
      element(5, 5, 'Card', 'ProfileSaveCancel'),
      element(6, 7, 'Typography', 'Profile'),
      element(8, 7, 'Stack', 'SaveCancel'),
      element(9, 9, 'Button', 'Save'),
      element(10, 9, 'Button', 'Cancel'),
      element(12, 7, 'Divider', ''),
      element(14, 5, 'Card', 'Save'),
      element(16, 7, 'Stack', 'Save'),
      element(17, 9, 'Button', 'Save'),
      element(19, 7, 'Divider', ''),
    ]
    const after = [
      element(5, 5, 'Card', 'ProfileSave'),
      element(6, 7, 'Typography', 'Profile'),
      element(8, 7, 'Stack', 'Save'),
      element(9, 9, 'Button', 'Save'),
      element(11, 7, 'Divider', ''),
    ]
    const divider = { line: 19, tag: 'Divider', element: 'hr', label: '' }
    expect(check(edit('r4', divider, { kind: 'remove' }), after, before)).toEqual({ status: 'stale' })
    const color: Change = {
      kind: 'style',
      properties: ['border-color'],
      before: { value: '#e0e0e0', observed: true },
      after: { value: '#1F4FD8', token: { id: 'palette.primary.main', name: 'primary.main', code: 'primary.main' } },
    }
    expect(check(edit('r5', divider, color), after, before)).toEqual({ status: 'stale' })
    // The button of card B, likewise.
    const button = edit('r6', { line: 17, column: 9, tag: 'Button', element: 'button', label: 'Save' })
    expect(check(button, after, before)).toEqual({ status: 'stale' })
  })

  test('a repeated structure with more than one longest alignment gives stale', () => {
    // Three cards with the same elements and their own titles; the agent
    // removed the second card. The tags and columns of the third card could
    // be those of the second one now: the edit on its divider is stale.
    const card = (line: number, title: string) => [
      element(line, 5, 'Card', title),
      element(line + 1, 7, 'Typography', title),
      element(line + 2, 7, 'Divider', ''),
    ]
    const before = [...card(10, 'One'), ...card(14, 'Two'), ...card(18, 'Three')]
    const after = [...card(10, 'One'), ...card(14, 'Three')]
    const divider = edit('r7', { line: 20, tag: 'Divider', element: 'hr', label: '' })
    expect(check(divider, after, before)).toEqual({ status: 'stale' })
    // With no change of the structure, the same edit follows its element.
    const shiftedCards = before.map((now) => ({ ...now, line: now.line - 1 }))
    expect(check(divider, shiftedCards, before)).toEqual({ status: 'moved', line: 19, column: 7 })
  })

  test('two cards that trade places give stale for the elements in them', () => {
    // The titles are landmarks, but the alignment of the tags pairs each card
    // with its old place: the looks and the alignment do not agree.
    const card = (line: number, title: string) => [
      element(line, 5, 'Card', title),
      element(line + 1, 7, 'Typography', title),
      element(line + 2, 7, 'Divider', ''),
    ]
    const before = [element(8, 5, 'Typography', 'Profile'), ...card(10, 'One'), ...card(14, 'Two')]
    const after = [element(8, 5, 'Typography', 'Profile'), ...card(10, 'Two'), ...card(14, 'One')]
    expect(check(edit('r8', { line: 12, tag: 'Divider', element: 'hr', label: '' }), after, before)).toEqual({
      status: 'stale',
    })
  })

  test('a different label at the new place gives stale', () => {
    // The heading has a different text now: as for a target of the current
    // document, the label of the target must be at the new place.
    const after = shifted.map((now) => (now.tag === 'Typography' ? { ...now, label: 'Hello' } : now))
    expect(check(edit('e3'), after)).toEqual({ status: 'stale' })
    // An edit with an empty label needs only the tag.
    expect(check(icon, after)).toEqual({ status: 'moved', line: 13, column: 7 })
  })

  test('with no landmark on one side, the elements up to the end of the file decide', () => {
    const before = previous.slice(0, 4)
    expect(check(removal, shifted.slice(0, 4), before)).toEqual({ status: 'moved', line: 15, column: 7 })
    // An element added at the end of the file: not certain.
    const longer = [...shifted.slice(0, 4), element(18, 7, 'Divider', '')]
    expect(check(removal, longer, before)).toEqual({ status: 'stale' })
  })

  test('a changed text between the landmarks does not stop the move', () => {
    const before = [...previous.slice(0, 3), element(15, 7, 'Typography', 'Note'), ...previous.slice(3)]
    const after = before.map((now) => ({ ...now, line: now.line - 1, label: now.label === 'Note' ? 'Notes' : now.label }))
    expect(check(removal, after, before)).toEqual({ status: 'moved', line: 15, column: 7 })
  })

  test('neighbors that moved by a different number of lines give stale', () => {
    const after = shifted.map((now) => (now.tag === 'Button' ? { ...now, line: now.line + 3 } : now))
    expect(check(icon, after)).toEqual({ status: 'stale' })
  })

  test('neighbors that moved a column give stale', () => {
    const after = shifted.map((now) => ({ ...now, column: now.column + 2 }))
    expect(check(icon, after)).toEqual({ status: 'stale' })
  })

  test('a different element at the new place gives stale', () => {
    const after = shifted.map((now) => (now.tag === 'IconButton' ? { ...now, tag: 'Avatar' } : now))
    expect(check(icon, after)).toEqual({ status: 'stale' })
  })

  test('a target that is not an element of the document before gives stale', () => {
    expect(check(edit('e6', { line: 15, tag: 'Divider', label: '' }), shifted)).toEqual({ status: 'stale' })
  })

  test('a label that is at more than one place is not a landmark', () => {
    // The heading text is also on a second element: the nearest landmark
    // before the icon button is the section, which moved by one line too.
    const before = [...previous, element(22, 7, 'Typography', 'Welcome')]
    const after = [...shifted, element(21, 7, 'Typography', 'Welcome')]
    expect(check(icon, after, before)).toEqual({ status: 'moved', line: 13, column: 7 })
    // The heading itself moves with its neighbors.
    expect(check(edit('e6'), after, before)).toEqual({ status: 'moved', line: 11, column: 7 })
  })
})

describe('placeAfter', () => {
  const before = [
    element(8, 3, 'Stack', 'Welcome Plan your week Start'),
    element(10, 5, 'Typography', 'Welcome'),
    element(12, 7, 'Typography', 'Plan your week'),
    element(14, 7, 'Button', 'Start'),
  ]
  const loc = `${file}:12:7`

  test('gives the new place of an element when the agent added lines above it', () => {
    const after = before.map((entry) => (entry.line > 8 ? { ...entry, line: entry.line + 3 } : entry))
    expect(placeAfter(loc, before, after)).toBe(`${file}:15:7`)
  })

  test('gives the same place when nothing moved', () => {
    expect(placeAfter(loc, before, before)).toBe(loc)
  })

  test('gives null for a place that the document before does not have', () => {
    expect(placeAfter(`${file}:30:7`, before, before)).toBeNull()
  })

  test('gives null when the element is gone', () => {
    const after = before.filter((entry) => entry.line !== 12).map((entry) => (entry.line > 12 ? { ...entry, line: entry.line - 2 } : entry))
    expect(placeAfter(loc, before, after)).toBeNull()
  })
})

describe('followPlace', () => {
  const before = [
    element(8, 3, 'Stack', 'Welcome Plan your week Start'),
    element(10, 5, 'Typography', 'Welcome'),
    element(12, 5, 'Typography', 'Plan your week'),
    element(14, 5, 'Button', 'Start'),
  ]
  const at = (line: number, column = 5) => `${file}:${line}:${column}`
  const shifted = (entries: ScreenElement[], from: number, lines: number) =>
    entries.map((entry) => (entry.line >= from ? { ...entry, line: entry.line + lines } : entry))

  test('gives the new place when the agent added lines above, not the sibling that is at the old place now', () => {
    const after = shifted(before, 8, 2)
    // The Typography "Plan your week" is at 14:5 now, the old place of the Button.
    expect(followPlace(at(14), 0, before, after)).toBe(at(16))
  })

  test('gives the same place when nothing moved', () => {
    expect(followPlace(at(12), 0, before, before)).toBe(at(12))
  })

  test('gives null when the element is gone and a sibling took its place', () => {
    // The Typography "Welcome" is removed; "Plan your week" is at 10:5 now.
    const after = shifted(
      before.filter((entry) => entry.line !== 10),
      12,
      -2,
    )
    expect(followPlace(at(10), 0, before, after)).toBeNull()
    // The Typography "Plan your week" is removed; the Button is at 12:5 now.
    const other = shifted(
      before.filter((entry) => entry.line !== 12),
      14,
      -2,
    )
    expect(followPlace(at(12), 0, before, other)).toBeNull()
  })

  test('the same place when the agent changed only the text of the element (and so the label of its parent)', () => {
    const relabel = (entries: ScreenElement[]) =>
      entries.map((entry) =>
        entry.line === 14 ? { ...entry, label: 'Begin' } : entry.line === 8 ? { ...entry, label: 'Welcome Plan your week Begin' } : entry,
      )
    const after = relabel(before)
    expect(placeAfter(at(14), before, after)).toBeNull()
    expect(followPlace(at(14), 0, before, after)).toBe(at(14))
    expect(followPlace(at(8, 3), 0, before, after)).toBe(at(8, 3))
  })

  test('null when two elements with the same tag traded their texts: the old text is at a different place now', () => {
    const traded = before.map((entry) =>
      entry.line === 10 ? { ...entry, label: 'Plan your week' } : entry.line === 12 ? { ...entry, label: 'Welcome' } : entry,
    )
    expect(followPlace(at(10), 0, before, traded)).toBeNull()
    expect(followPlace(at(12), 0, before, traded)).toBeNull()
  })

  test('null for a new text when the change also moved elements', () => {
    const after = shifted(before, 8, 2).map((entry) => (entry.line === 16 ? { ...entry, label: 'Begin' } : entry))
    expect(followPlace(at(14), 0, before, after)).toBeNull()
  })

  test('the selected copy of a list place: its own text, not the text of the first copy', () => {
    const copies = [
      element(8, 3, 'Stack', 'Welcome A B'),
      element(10, 5, 'Typography', 'Welcome'),
      element(12, 5, 'Button', 'A'),
      element(12, 5, 'Button', 'B'),
    ]
    const after = shifted(copies, 8, 2)
    expect(followPlace(at(12), 1, copies, after)).toBe(at(14))
    // The agent added lines above and replaced the second copy.
    const replaced = after.map((entry, at) => (at === 3 ? { ...entry, label: 'C' } : entry))
    expect(followPlace(at(12), 0, copies, replaced)).toBe(at(14))
    expect(followPlace(at(12), 1, copies, replaced)).toBeNull()
  })

  describe('two siblings with the same tag and no label, where the anchor pass is not certain', () => {
    const lines = [
      element(8, 3, 'Stack', 'Welcome Start'),
      element(9, 5, 'Typography', 'Welcome'),
      element(10, 5, 'Divider', ''),
      element(12, 5, 'Divider', ''),
      element(14, 5, 'Button', 'Start'),
    ]

    test('the old place when the change moved no element', () => {
      expect(placeAfter(at(12), lines, lines)).toBeNull()
      expect(followPlace(at(12), 0, lines, lines)).toBe(at(12))
    })

    test('null when the change moved the elements: the other Divider is at the old place now', () => {
      const after = shifted(lines, 8, 2)
      expect(followPlace(at(12), 0, lines, after)).toBeNull()
    })
  })
})
