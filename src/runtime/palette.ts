// The colors of the parts of the tool on the page of the prototype, the panel
// (`panel.ts`) and the comment layer (`comment/layer.ts`), thus the two look
// the same. Their styles put them into their rules; `dark` is for
// `prefers-color-scheme: dark`.

export const light = {
  text: '#1c1c1e',
  surface: '#ffffff',
  // The edge of a box and of a field.
  line: '#d4d4d8',
  // A line between two parts of a box.
  divider: '#e4e4e9',
  button: '#f1f1f4',
  hover: '#e4e4e9',
  // A pressed toggle and the main button of a box, with its text.
  strong: '#1c1c1e',
  onStrong: '#ffffff',
  focus: '#1f4fd8',
  muted: '#5c5c66',
  faint: '#8e8e98',
  // A reply of the agent.
  attention: '#c2410c',
} as const

export const dark: Record<keyof typeof light, string> = {
  text: '#ececf0',
  surface: '#1f1f23',
  line: '#3a3a40',
  divider: '#3a3a40',
  button: '#2d2d33',
  hover: '#3a3a42',
  strong: '#ececf0',
  onStrong: '#1c1c1e',
  focus: '#8fb0ff',
  muted: '#a0a0aa',
  faint: '#6a6a74',
  attention: '#ea733a',
}
