---
name: canvas-library-mui
description: How to write a screen with MUI (`@mui/material`), the sample library of the canvas tool. Read this skill at step 3 of "How to create a screen" in the skill `canvas-screen` (`canvas/library/AGENTS.md` links it), each time you write or change a screen in `src/screens/` or apply a canvas request: which component carries each design decision, how each token is written in code, which defaults of MUI to keep, and what MUI lacks.
---

# The library skill for MUI

This is the library layer for MUI 9 (`@mui/material` 9.5), the sample library. The design skills (`canvas-screen-design`, `canvas-information-display`) decide what a screen needs; this skill says how MUI carries each decision. It has only what the tool needs from MUI.

## 1. The guidance of MUI

No guidance of MUI is copied here: this skill is the whole library layer. For a detail of the API that it does not cover, read the types of `@mui/material` in `node_modules`; the tool works with no network. If guidance of MUI is added later, put it into `canvas/library/skills/` as the skill `canvas-library-setup` says, link it from this section, and record its source and version here.

The rules of the tool in section 2 win over each guide of MUI: without them the editor cannot read a screen.

## 2. The rules of the tool, for a screen

A screen is read by the editor, which links each value to a token. Thus in a file in `src/screens/`:

- **A prop first** (`variant`, `color`, `size`, `elevation`, `spacing`, `direction`), **then `sx` with a theme value.** The guides of MUI offer `sx` for a one-off change; here it is the second step, after a prop.
- **No `styled()`, no change of the theme, no `GlobalStyles`, no `className` with CSS, no inline `style`.** MUI offers these for repeated or global changes; in a screen they are not permitted. If a screen needs one, do not change the theme (`src/library/`): tell the user that the library needs a change.
- **Import from `@mui/material`** or from a path below it (`@mui/material/Button`). The two count as the library; a component from a different module shows as "not from the library".
- **A component that the screen file defines itself** shows in the editor with the marker "not from the library", and its parts cannot take an edit. Write the markup in the screen, from library components.

## 3. Tokens: how each is written in code

The values are in `src/library/theme.ts`; `.canvas/tokens.json` lists them. Write the code of a token, never its value.

| Group | Written as | Example |
|---|---|---|
| color | the palette path in `sx` (`bgcolor`, `color`, `borderColor`), or the `color` prop | `bgcolor: 'primary.main'`, `color="primary"` |
| text color of `Typography` | `color="textSecondary"`, `color="textPrimary"` | `color="text.secondary"` does not apply in MUI 9 |
| spacing | a number in `sx` (`p`, `px`, `pt`, `m`, `gap`) or in `spacing` of `Stack`; one step is 8 px | `sx={{ p: 3 }}`, `spacing={2}` |
| corner radius | a number in `sx` `borderRadius`, a factor of 8 px | `borderRadius: 1` |
| shadow | `elevation` of `Paper`, `Card`, `AppBar`; else a number in `sx` `boxShadow` | `elevation={2}`, `boxShadow: 1` |
| text style | `variant` of `Typography`; on a different component `sx` `typography` | `variant="h3"`, `typography: 'body2'` |

- The steps that are tokens: spacing 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12; radius 0.5, 1, 1.5, 2, 3, 4; shadows 1 to 24.
- The text styles: `h1` to `h6`, `body1`, `body2`, `caption`, `button` (and the defaults of MUI for the others). `variant` gives the style; `component` gives the level of the document (`variant="h4" component="h1"`).
- The breakpoints: `xs` 0, `sm` 600, `md` 900, `lg` 1200, `xl` 1536 px. A value for a range is a responsive object: `{ xs: 'column', md: 'row' }`.
- **`height`, `width`, `minHeight` and the like are not mapped to the spacing scale by `sx`**: `height: 40` is 40 px. For a step of the scale write `(theme) => theme.spacing(5)` (5 × 8 px = 40 px).
- **A drawing element** (`svg`): `sx` has no theme value for `stroke` and `fill`. Set `color` in `sx` to the palette path and `stroke="currentColor"` on the shape.
- How each token shows on the page (the variable, the factor, the class of a text style) is in the comment at the top of `src/library/tokens.ts`.

## 4. Which component carries a decision

| The decision of the design skills | With MUI |
|---|---|
| groups by distance | `Stack` with `spacing`: a small number inside a group, a clearly larger one between groups |
| a main action; weaker actions | `Button variant="contained"`; `variant="outlined"`, `variant="text"` |
| a field with a label that stays visible | `TextField` with `label` (not `placeholder`) |
| a select with a label | `TextField` with `select` and `label`; a bare `Select` puts no label, or puts it on the value |
| an option with its text as one press area | `FormControlLabel` with `Radio` or `Checkbox`; a group in `RadioGroup` with `FormLabel` as its name |
| a message at its thing | `Alert` with the `severity` for its meaning |
| a status, a label or a filter that is not a button | `Chip`, or plain `Typography` |
| the status colors | the palette roles `error`, `success`, `warning` |
| headings | `Typography` with `variant` and `component` |
| a table | `Table`, `TableHead`, `TableBody`, `TableRow`, `TableCell`; a row header is `TableCell component="th" scope="row"` |
| the main menu, tabs | `Tabs` with `Tab`, inside a `nav` element for a menu |
| a link | `Link` |
| a button, a link or a list row that goes to a different screen | `href="#/<screen id>"` on `Button`, on `Link`, or on `ListItemButton` with `component="a"`. Each renders an `a` element with the address, and the Preview switch and the site follow it. (`ListItemButton` with `href` and no `component` also rendered an `a` in MUI 9.5, seen on the site only; write `component="a"`.) |
| a list | `List`, `ListItem`, `ListItemText`; `divider` on a `ListItem` for rows of more than one line |
| a page width | `Container` with `maxWidth`; columns with `Grid` and `size` |
| text only for a screen reader | `sx={visuallyHidden}`, with `visuallyHidden` from `@mui/utils` (a package that comes with MUI) |
| a chart | `Box` and `Stack` for bars; one `svg` element for a line (see `canvas-information-display`) |

## 5. Defaults of MUI to keep

Where a rule of the look in the design skills differs, keep these and name them in your report:

- **The label of a field** sits on its frame and moves when the field has a value.
- **A table** has a line under each row, and the content of a cell is in the middle of its height. To keep a table at its natural width, put it in a container of that width (`width: 'fit-content'` on `TableContainer`); do not stretch or override the table.
- **The selected tab stays a control.**
- **A disabled button is pale.** Keep it, and put the reason next to it.
- **The size of a control**: the default size is the standard one. `size="large"` is permitted for a main button under a thumb. No `size="small"` on a narrow screen. A large `Button` has a text style of its own, thus the editor shows its text with no token; that is expected.

## 6. Rules of MUI that win over `sx`

- **`Stack spacing`** sets the margin of its children with a rule that is stronger than `sx`. A `marginTop` on a child of a `Stack` does not apply. Put the gap into the `Stack`, or use a second `Stack`.
- **`CardContent`** gives its last side a fixed 24 px (`:last-child`). A different bottom padding does not apply there.
- **A shorthand with a longhand after it** loses the token link of the other sides: write `sx={{ py: 4, pr: 4, pl: 3 }}`, not `sx={{ p: 4, pl: 3 }}`.
- **`Stack`** shows in some tools under the name `Grid`; the editor shows the tag as it is written.

## 7. What MUI lacks here

Build each from the simplest parts, and tell the user:

- **Icons**: the icon package of MUI is not installed. Use text.
- **A chart**: no package. Build it as `canvas-information-display` says.
- **Alignment of numbers by the decimal point**: `TableCell` has only `align`. Use the fallback of the design skills (equal decimals, `align="right"`, `fontVariantNumeric: 'tabular-nums'`); no `align="right"` by habit.
- **An undo line, a status that is not a button, a bar for a value**: build from `Stack`, `Typography` and `Button variant="text"`, or `Box`. `LinearProgress` means progress; do not use it for a value.
- **A width scale**: there is none. Use `Container maxWidth`, `Grid size`, or `(theme) => theme.spacing(n)`.

## 8. A canvas request

How to apply an edit from the editor is in `guide/requests.md`, and the forms for MUI are in the section "Requests" of `canvas/library/AGENTS.md`. The rules of sections 2, 3 and 6 of this skill hold there too.
