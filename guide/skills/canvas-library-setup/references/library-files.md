# The files of the library

What the app has for its library, beyond the package itself. A path here is relative to the root of the app.

| Place | What it holds | Level |
|---|---|---|
| `vite.config.ts`, `canvas({ library, tokens, scaleKeys })` | which imports are the library, the token entry, the keys of its scales | `library` at level 1, the others at level 2 |
| `src/main.tsx` | the providers of the library around `<Prototype />` | 1 |
| `src/library/theme.ts` | the theme, when the app has one (its name and place are the app's) | 1 |
| `src/library/tokens.ts` | the token entry, `export function tokens(): Token[]` | 2 |
| `canvas/library/AGENTS.md` | the instructions for the library, with the link to the library skill | 2 |
| `canvas/library/skills/canvas-library-<name>/` | the library skill, and next to it the copied guidance of the library | 2 |
| `.canvas/tokens.json` | the tokens, written from the token entry; not tracked by Git, never changed by hand | 2 |

## The options of the plugin

- `library`: one package or folder, or a list. A library whose components are in two packages names both. A folder is a path from the root of the app (`./src/design-system`, `../ui/src`).
- `tokens`: the token entry, a path from the root of the app. With none, the library is at the level `connected`.
- `scaleKeys`: the keys of the style object of the library, and the props with the same name, whose **number** is a step of a scale of the theme and not a count of pixels. The tool knows these keys of a size: `fontSize`, `letterSpacing`, `borderRadius` and its four corners, `borderWidth`, `padding` and `margin` with `Top`, `Right`, `Bottom`, `Left`, `Inline`, `Block`, `X`, `Y`, and `gap`, `rowGap`, `columnGap`. For each, find what the library does with a number: read its types and its source, or render one element with that key and a number to a text in Node, with the theme of the app, and read the CSS. Put a key into the list when the number is a step (`padding: 2` gives two steps of the spacing); leave it out when the number is pixels (`fontSize: 14` gives 14 px). Use only the keys of this list, each side by its long name; a short key of the library (`p`, `mx`) is not needed. A library that takes no number as a step gets `[]`. `canvas check` then reports a number under a key that is not in the list as a raw value. With no `scaleKeys` it finds no number of pixels: say so.

The plugin has other options that are not of the library: `screens` (the folder of the screen files, or the list of the screens of an app with its own router), `widths` (the widths of a frame), `agent` (the way of "Send to the agent"), `singleFile` (the build is one HTML file). Do not change them for a library.

## The token entry

- The tool loads it in Node with no bundler of the app: relative imports carry the file extension (`./theme.ts`), and it imports no stylesheet and no alias of the bundler. When the theme needs one, copy the part that the tokens need into a file of its own and name the copy in your report.
- The types and the helpers come from `canvas-editor/tokens`.
- The dev server writes the tokens again after each change of a code file or a stylesheet in the folder of the entry, or in a folder of the option `library`.

## A library with no React package

A stylesheet with classes and CSS variables, with its React form not available: with the user's permission, the app has the components itself. Copy the stylesheet into `src/design-system/`, unchanged, when its licence permits it, with the licence text next to it; record where it came from; leave out the files that it loads which the app does not have (fonts), and say so. Write thin components in `src/design-system/index.tsx` that render the markup of the documentation of the library, with one prop for each token group, each prop value a class that points at the token variable (`gap="xs"` gives a class with `gap: var(--lib-gap-xs)`). Give no `className` and no `style` prop: the editor reads each value from a rule. Name the folder in the option `library`. Tell the user that the screens use this wrapper and not the components of the product. The library skill says in section 2 of the contract that the library has no override at the place of use: an edit that no prop carries gets `needs-library-change`.

## `canvas/library/AGENTS.md`

The guide names no library: the skill `canvas-screen` sends the agent here at step 3, and [Requests](../../../requests.md) when it applies a request. It has:

- **Stack**: the packages and their versions, and what counts as the library (the option `library`).
- **Files**: the theme, the providers, the token entry, one line each.
- **The library skill**: a relative link to `./skills/canvas-library-<name>/SKILL.md`, and when to read it. A skill in this folder does not load by its description; this link is the only way to it.
- **Requests**: the breakpoints and how a `media` condition maps to the form of the code; the examples of the section "Format" of [Requests](../../../requests.md), written with the library; and how an edit is written: the props, then the override of the library, for each change kind. Section 8 of [the contract](./contract.md) lists the cases.
- **Charts**: the plain parts of the library for bars, and how an `svg` element takes a color of the palette.

Mark each answer that was not seen in the editor, as "How to fill it" in [the contract](./contract.md) says.
