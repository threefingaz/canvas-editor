# The library: MUI

This folder has what an agent must know about the component library of this app, MUI. The guide of the tool holds for each library and names none; this file adds what holds for MUI. A path here is relative to the root of the app.

## Stack

MUI 9: `@mui/material` with `@emotion/react` and `@emotion/styled`, dependencies of the app. A component counts as "from the library" when it is imported from `@mui/material` or from a path below it: the option `library` of the plugin in `vite.config.ts`. Its option `scaleKeys` has the keys of `sx` whose number is a step of the theme.

## Files

- `src/main.tsx`: the entry of the app. It renders `<Prototype />` in `LibraryProvider`.
- `src/library/provider.tsx`: `LibraryProvider`, the theme and `CssBaseline`.
- `src/library/theme.ts`: the sample theme, with CSS variables on and one color mode (light).
- `src/library/tokens.ts`: `tokens()`, the token entry (the option `tokens`); it returns `themeToTokens(theme)`. The comment at the top records how MUI writes each token group on the page and in code.
- `src/library/theme.test.ts`, `src/library/tokens.test.ts`: the tests of the theme and the tokens.
- `canvas/library/skills/canvas-library-mui/`: the library skill.

Relative imports in `src/library/` carry the file extension, because the token entry is loaded with no bundler. The dev server writes `.canvas/tokens.json` again after each change of a code file there; with no dev server, run `canvas tokens`.

## The library skill

Read [canvas-library-mui](./skills/canvas-library-mui/SKILL.md) at step 3 of "How to create a screen" in the skill `canvas-screen`, and each time you apply a canvas request. It is not in a folder of skills that an agent scans, thus it does not load by its description: this link is the way to it.

## Requests

The guide of the requests (`guide/requests.md` of the tool) is the reference. This section gives its forms for MUI.

- **The breakpoints** are the defaults of MUI: `xs` 0, `sm` 600, `md` 900, `lg` 1200, `xl` 1536 px. A value for a range of widths is a responsive object such as `{ xs: 'column', md: 'row' }`. A `media` of `(min-width: 900px)` is the `md` key.
- **The examples of "Format"**, written with MUI:
  - a color token: on `<Button sx={{ bgcolor: 'primary.main' }}>`, write `bgcolor: 'secondary.main'`;
  - one side of a spacing: a change of `padding-left` from `spacing.4` (code `4`) to `spacing.3` (code `3`) on `<CardContent sx={{ p: 4 }}>` gives `sx={{ py: 4, pr: 4, pl: 3 }}`, not `sx={{ p: 4, pl: 3 }}`;
  - a layout keyword with `media`: at the width 1440, on `sx={{ alignItems: { md: 'center' } }}`, write `alignItems: { md: 'flex-start' }`;
  - a text style: on `<Typography variant="h2" component="h1">`, write `variant="h3"` and keep `component`.
  - "None" on a gap: on `<Stack spacing={2}>`, take `spacing` away; on a component with a default padding, write `sx={{ p: 0 }}`; no shadow of `Card` is `elevation={0}`. Back from zero, a spacing token on `<Stack>` with no `spacing` gives `spacing={2}`.

How an edit is written with MUI:

- A prop first, when the component has one for the change: `variant` (text style of `Typography`), `color`, `size`, `elevation` (shadow of `Paper`, `Card`, `AppBar`), `spacing` and `direction` of `Stack`.
- Else `sx` with a theme value, the `code` of the token: spacing with `p`, `px`, `pt`, `m`, `gap` and a number (`pl: 3`); color with `bgcolor`, `color`, `borderColor` and the palette path (`'secondary.main'`); corners with `borderRadius` and a number (a factor of the theme radius); shadow with `boxShadow` and a number; a text style on a component that is not `Typography` with `typography: 'body2'`; layout with `flexDirection`, `flexWrap`, `alignItems` and `justifyContent` and the keyword.
- If neither is possible (for example a rule of a component that wins over `sx`, section 6 of the library skill), reply `needs-library-change`.

## Charts

MUI has no chart package here, and none is needed: build bars from `Box` and `Stack`, and a line or a scatter as one `svg` element with colors from the palette (section 3 of the library skill says how an `svg` takes a palette color).
