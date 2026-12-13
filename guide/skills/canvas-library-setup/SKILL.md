---
name: canvas-library-setup
description: How to connect a component library (a design system) to the prototype and its canvas, in two levels. Read this skill when the canvas says that no library is connected or that the tokens are not set up, when the user says `Connect a library as the skill canvas-library-setup says.` or `Set up the tokens of the library as the skill canvas-library-setup says.`, when the user asks to add, replace or update the library, or when `canvas status` names a step of the setup. Level 1 is the option `library` of the plugin and the providers of the library in the entry of the app; level 2 is the token entry with a helper of the tool, the option `scaleKeys`, the library skill and the guide of the library in `canvas/library/`. The proof is `canvas status` and `canvas check`; the checks on a page are the last part.
---

# The setup of a library

A path in this skill is relative to the root of the app (the folder of its `vite.config.ts`); a Markdown link is relative to this file. `canvas <command>` runs as `AGENTS.md` says.

The prototype is an ordinary app: it uses the library as each app does, from `node_modules` or from a folder of its own code. The canvas needs to know three things more: which imports are the library, where its tokens come from, and what an agent must know about it. The first two are options of the plugin `canvas(…)` in `vite.config.ts`; the third is the folder `canvas/library/`. The setup has two levels:

| Level | What the canvas does | What makes it |
|---|---|---|
| `none` | the screens render; each element counts as not from a library; the canvas says "No library is connected" | |
| `connected` (level 1) | it knows the elements of the library; selection, comments, options and links work; it says "The tokens are not set up", has no token controls and counts no value as a deviation | the option `library`, minutes |
| `ready` (level 2) | links each value to a token, counts the deviations, and the agent has a library skill | you, with this skill |

**Start with `canvas status`.** It prints the plugin, the library, the level, the tokens by group, the library skill, the guide of the library, the screens, the findings of the check, the address of a dev server that runs, and the next step. Do the step that it names, and run it again at the end.

**Ask nothing that you can find or decide.** The package, its version, its theme, its stylesheet, its tokens and its guidance are in `package.json`, in `node_modules` and in the files of the app. Decide each detail as this skill says, and name the decision in your report, thus the user can change it. Ask only when you cannot go on: two candidates for the library and nothing that tells which one the product uses, or a package to install that the user did not name.

## Level 1: connect the library

1. **The plugin and the guide.** With no plugin in `vite.config.ts`, or no `canvas/AGENTS.md`, run `canvas init`: it writes the guide and prints each line that the user's files need. It finds the one dependency of the app that has React as a peer dependency; with more than one, it lists them and stops: run `canvas init --library <package>` with the one that the product uses. `--agent <name, folder or file>` adds the folder of skills and the instruction file of one more coding agent; use it when yours does not read `AGENTS.md` and `.agents/skills/` by itself.
2. **The package.** When the library is not installed, install it as its documentation says (`npm install <package>` and the peer dependencies that it names). Install only a package that the user named or that the library needs as a peer.
3. **The option `library`** in `vite.config.ts`: the packages of the components, and each folder of the app that holds them, as a path from the root of the app.

   ```ts
   canvas({ library: ['@acme/ui', './src/design-system'] })
   ```

   An element counts as "from the library" when it is imported from a package of the list or a path below it, or by a relative import into a folder of the list. An import through an alias (`@/design-system`) is not read: a screen imports such a folder with a relative path.
4. **The providers.** The entry of the app (`src/main.tsx`) has what each screen needs from the library around `<Prototype />`: its theme provider, its base styles, its stylesheet, its fonts. When the product has an application already, take them from its entry: the same providers, in the same sequence, with the same theme. Nothing else of that application goes there (a store, data, a layout).

The dev server starts again by itself after a change of `vite.config.ts`. With level 1 done, the screens can be made (the skill [canvas-screen](../canvas-screen/SKILL.md) says how at this level). When the user asked for a screen, make it now, and do level 2 only when the user asks for it.

`canvas init` also sets up OpenSpec in the root of the app (`openspec/` and its skills): that is expected. Name these files in your report. A note that it is not set up does not stop the setup of the library.

## Level 2: the tokens and the library skill

Do the steps in this sequence. [The files of the library](./references/library-files.md) has the details of each file.

1. **The theme.** Make the library write CSS variables when it has a switch for that ([Finding the tokens](./references/tokens.md), question 2): with no variable on the page, no value is linked. The switch is in the theme of the app, next to the providers.
2. **The token entry,** a module of the app such as `src/library/tokens.ts`, with a helper of the tool from `canvas-editor/tokens`:
   - a theme object: `tokensFromObject(theme, map)`, a map from the paths of the theme to the groups;
   - a stylesheet with custom properties: `tokensFromCss(text, options)`;
   - both, or a file of the documentation: [Finding the tokens](./references/tokens.md), "Write the token entry".

   Name it in the plugin: `canvas({ library: […], tokens: './src/library/tokens.ts' })`. The dev server writes `.canvas/tokens.json` from it; with no dev server, run `canvas tokens`. `canvas status` shows the count of each group: each group that the library has is not empty. A group that the library does not have (shadows, strokes) stays empty; name it.
3. **The option `scaleKeys`**: the keys whose number is a step of a scale of the theme (`padding: 2` gives two steps), not a count of pixels. [The files of the library](./references/library-files.md) says how to find them. With no list the check finds no number of pixels.
4. **The guidance of the library.** Look for a skill or a guide in the package in `node_modules` (`SKILL.md`, `AGENTS.md`, `llms.txt`, a `skills` folder) and in the app. Follow [Existing guidance](./references/existing-guidance.md): keep it whole in `canvas/library/skills/`, or point to it.
5. **The library skill** `canvas/library/skills/canvas-library-<name>/SKILL.md`, from [The contract of a library skill](./references/contract.md): eight sections that answer the questions of the design skills. Answer from the types and the source of the installed package, render a component to a text in Node when you need its CSS, and mark each answer that was not seen on a page.
6. **The guide of the library,** `canvas/library/AGENTS.md`: the packages, the files, the link to the library skill, the section "Requests" (the breakpoints, and each change kind written with the library), and the parts for a chart. [The files of the library](./references/library-files.md) has the list.
7. **The tests of the tokens,** when the app has a test runner: the tokens pass `parseTokens`, the ids are unique, each group of the library is not empty.

`canvas sync` writes the copy of the guide in `canvas/` again, and leaves `canvas/library/` alone: these files are the project's.

## The proof

1. `canvas status`: the level is `ready`, each group of the library has tokens, the library skill and `canvas/library/AGENTS.md` are there, and the next step is "the setup is done". The level is `ready` as soon as the tokens exist: the level alone is not the proof.
2. A sample screen `src/screens/sample/library.tsx` with a heading, a text, a button that links to its own screen (`href="#/sample/library"`), a field, a card or a panel, and a group with spacing, written with the library skill and the rules of [Screen files](../../screen-files.md). `canvas check -- sample/library` finds nothing. It is the check for the next version of the library; tell the user that it can be deleted before the prototype is shown.
3. The type check and the build of the app pass. Run them once before you start, and name the errors that were there in your report.

**The checks on a page** (the last part; with no browser, name them as open in your report). With the dev server of the app and a visible browser, open the canvas (the button "Canvas" of the prototype): the sample renders with its styles; a click selects each element with its place in the code, and no element of the library has the marker "not from the library"; the inspector shows each color, spacing, radius, shadow and text style as **linked to a token** (a value that is only "equal to a token" is a finding: go back to the token entry); one edit of each group, applied as [Requests](../../requests.md) says, links the new token after the reload; with the Preview switch on, a click on the button keeps the canvas at its frame.

## Report

In about ten lines: the library and its level; the source of the tokens and the count of each group; the groups that the library does not have; what is linked and what only matches, or that it was not seen on a page; `scaleKeys`; the guidance that was found and where it is now; the questions of the contract that stay open; each conflict between that guidance and the design skills; each decision that you made in place of a question.

## A change of the library, and an update

- **A new version of the same library**: change the version in `package.json` of the app and run `npm install`. Run `canvas tokens` and the proof again. Copy its guidance again if it has a new version, and record the version.
- **A different library**: the options `library`, `tokens` and `scaleKeys`, the providers and `canvas/library/` are all of the old one. Move `canvas/library/` away only when the user says so, then both levels again. Each screen that imports the old library must be written again; tell the user before you start.
