# Canvas tool: goal, design, and plan

> **Since version 0.4.0 (2026-12-13) the structure is a different one:** see "One prototype" below. The sections before it are the history of the tool up to 0.3.0. What they say about the packs, `canvas.config.ts`, the standalone project and the host, `canvas dev`, the prototype site, and a screen as a picture of one state (`stateOf`) no longer holds, and what they say about the Preview switch does not either: the app now works in each frame. What they say about the editor (the selection, the edits, the comments, the options, the requests, the readings of the styles) still holds.

## Goal

The user is a designer who works with React design systems (tokens and base components) in an isolated corporate environment. He wants a tool that:

1. Takes a design system library in React, plus skills that tell an AI agent how to use the library.
2. Shows screens that are built from the real components on a canvas.
3. Permits light edits, not full design-tool editing: remove an element, change the layout, change text.
4. Permits token assignment: select an element, see the tokens that are applied and the values that have no token, and select a different token from the library.
5. Gives each edit to an AI agent, which writes it into the code.
6. Deploys the screens as prototypes that stakeholders and developers can open and click through.

## Decisions

The user made these decisions on 2026-11-15, most of them in a design interview of 48 questions. Do not change them without the user.

### Purpose and output

- **A screen file is the deliverable.** It is real code on the real library. The screens are deployed and shared as prototypes with stakeholders and developers.
- **Code is the source of truth.** The tool shows real code, previews edits, and gives the edits to an agent. The agent writes each change into the code. There is no screen model, no renderer of a model, and no code export.
- **The consumer of the edits is an AI agent:** GitHub Copilot in VS Code, in agent mode.

### Project and library

- **The tool is a standalone project.** It installs the library as npm packages, through the pack of the library, and keeps the screens in its own `screens/` folder.
- **One project copy for each design system** in version 1. The user has more than one design system at work.
- **One pack folder holds the library.** All that is specific to one library is in `packs/<name>/`: the manifest `pack.json` (the name and the npm package of the library), an npm workspace `package.json` with the packages of the library, `AGENTS.md` with the instructions for the library, `library/` (the wrapper of a screen, its stylesheet if it has one, the theme, and the token entry), and `skills/` (the library skill and copied guidance of the library). The tool finds the pack by itself; no config names it. `canvas.config.ts` has plain data only: the widths and the folders. A change of library is a new pack, written as the skill `canvas-library-setup` says. (The first decision was one config file for all of this. On 2026-11-16 it became one config file and the folder `library/`, because the editor and the Node tools must read the config with no load of the library. On 2026-11-20 the folder, the packages and the library skill moved into the pack; see "Library packs".)
- **The library is read-only.** The tool and the agent do not change the code of the library. Each edit is written in the screen file, at the place where the component is used.
- **How an edit is written at the place of use.** First a prop that the component offers (variant, color, size). If no prop does it, the override that the library itself offers; for MUI this is the `sx` prop with a theme value. If neither is possible, the agent reports "needs a change in the library" and does not work around it. A fixed number in an override is a value with no token.
- **The sample library is MUI 9** (`@mui/material`, with `@emotion/react` and `@emotion/styled`), the pack `packs/mui/`. It replaces the hand-made sample library and its two pages. The sample has a small custom theme (colors, spacing, corner radius, text styles, shadows) with CSS variables on (`cssVariables: true`) and the system font.
- **Tailwind is for the editor UI only.** Screen files use only the styling of the library and have no Tailwind classes.

### Library packs

The user made these decisions on 2026-11-20. The tool must be cloned and used with a different library, and it must not carry the sample library; during development the sample library is still needed for tests and evaluations. The plan of the work is `docs/plans/completed/20261120-library-packs.md`.

- **One working branch, and an export of the clean tool.** The branch keeps the sample pack and the sample screens. `npm run export -- <folder>` writes the clean tool: each tracked file except `packs/**`, `screens/**`, `components/**`, `docs/plans/**` and `package-lock.json`, with the tracked empty placeholders of `packs/` and `screens/`, and a new lock file when the registry can be reached. No file needs a rewrite for the export: this record, the plan references and "Current state" of `AGENTS.md` stay in it on purpose as the history of the tool, and they say that they describe the working branch. Two branches or two repositories were rejected: more work on each commit while the tool changes fast. The pack folder can become a repository of its own later with no rework.
- **All files of a library are in one pack folder,** and the clean tool has no MUI at all. Nothing outside `packs/` and `screens/` depends on the library: a unit test (`tools/core-clean.test.ts`) fails when the core imports a path in `packs/` or a package that the root `package.json` does not declare (a package of a pack, or one that npm installs with it). The design record in `docs/` still names MUI as the library that the tool was developed with.
- **The tool reads the pack in place.** Nothing is copied into the core. A copy on connect was rejected, because the copy and the pack drift apart and the export must undo the copy. A manifest of paths with the files left in place was rejected, because library files and tool files stay mixed.
- **The tool finds the pack; it is not told.** It reads `packs/*/pack.json`. No pack: the state "no library" (the tool builds, the editor and each frame say that no library is connected, and the agent is sent to `canvas-library-setup`). One pack: that is the library. More than one, or a manifest that is not valid: the tool stops with a message that names the cause. A choice between packs is not built; to try a second library, move the first pack out of `packs/`. `CANVAS_NO_PACK=1` gives the state "no library" with the pack on the disk. The Vite config reads the pack once and gives it to the plugins; the dev server restarts by itself when a pack folder, a manifest or the provider of a pack is added, changed or removed and the pack is then different (a new pack waits for its provider, because the config stops on a pack with no provider), thus an agent that connects a library while the editor is open needs no manual restart.
- **The packages of a library are an npm workspace** (`"workspaces": ["packs/*"]` in the root `package.json`). With no pack, the install has no library. This adds no dependency.
- **The core reads the pack through two neutral entries:** the module `virtual:canvas-library` (the wrapper of the pack, or a wrapper of the tool that shows the message), and the token entry `packs/<name>/library/tokens.ts` (`export function tokens(): Token[]`), which the token script loads by a computed path and checks with `parseTokens`.
- **The instructions are in two layers.** The root `AGENTS.md` names no library; it sends the agent to `packs/<name>/AGENTS.md` and the library skill in `packs/<name>/skills/`, and with no pack to `canvas-library-setup`. The library skill is read through that link, not loaded by its description; the user accepted this.
- **Screens are content,** not a part of the tool or of the pack. `screens/` stays the one screens folder, and the sample screens stay there. A copy of the samples in the pack was rejected: two tracked copies drift apart.
- **The skills that MUI publishes are not kept.** Their copies were removed, and no file names them.

### Comments, preview and the site

The user made these decisions on 2026-11-21. The plan of the work is `docs/plans/completed/20261121-comments-preview-site.md`.

- **Links only.** A screen stays a picture of one state: no state and no handlers. Its one behavior is a link to a different screen, a plain address on a part of the library: `href="#/<screen id>"`, for example `<Button href="#/onboarding/workspace">`. A screen imports nothing from the tool, and each element stays "from the library". A flow is clicked through state by state: the control of one state links to the screen file of the next state. The same address works in the site (the browser changes the hash) and on the canvas (the editor reads the link under the pointer). The frame gets no new code.
- **The simple comment.** A comment is a change of the kind `comment` with a text, on an element or on the screen (`target: null`). It has no preview, no status and no thread. The agent does it and removes the item, or answers with the `reply` that each item has. A status, a thread, a comment on one property, and state in a screen are left out of version 1.
- **One build.** `npm run build` builds only the prototype site, as `dist/index.html` with relative addresses (`base: './'`). The editor and `frame.html` are for the dev server only. The site needs a host or `npm run preview`: a browser does not run its scripts from a file that is opened with a double click.
- **The Preview switch keeps the overlay of each frame,** thus pan, zoom and the keys of the editor always work. The cost: with Preview on, a screen in a frame shows no hover state and takes no typing. With links as the only behavior of a screen, that is accepted; the full page of the site is the place to operate a screen with the pointer. **No longer true since 0.4.0:** a screen is a working app, and with Preview on the pointer goes through the overlay (see "One prototype").
- **A screen page of the site has the width of the browser window.** A phone screen is opened on a phone or in a narrow window.
- **The clean repository is the export.** The working branch, with the sample pack and the screens, stays in the private repository `origin`. The clean tool (`npm run export`) becomes a repository of its own, which the user clones at work.

### Options and the state map

The user made these decisions on 2026-11-21. An agent seldom gives the best screen at the first try, and a person chooses better between things that are side by side; the states of a screen were only neighbors in a row, and an option had no place at all. The plan of the work is `docs/plans/completed/20261121-options-and-state-map.md`.

- **The relation is a field in `meta`.** A state file has `stateOf`, an option file has `optionOf`: the id of its base screen, as a text literal. A file has at most one of them; a screen with neither is a base screen. The base of a state is a base screen in the same flow; the base of an option is a base screen or a state in the same flow. No file name carries a meaning: the name `<base>-option-<n>.tsx` is a convention for the agent, not a rule of the parser. A field with a wrong form is an error of the file (an error frame); a relation that breaks a rule of the list (an unknown id, a different flow, the screen itself, a chain) keeps the screen as a base with its frame, a mark in its title and an issue of the kind `relation`.
- **A state and an option are full screen files,** as each screen is. The agent writes each file; the editor only asks and shows. Code stays the source of truth.
- **States in the row, options below.** A base and its states are one group, left to right in the row of the flow, with `groupGap` between two groups (wider than `frameGap`). The options of a frame are a column below it. The title of a state has the mark "State", of an option the mark "Option", and a frame with options says how many.
- **An option of one element shows as its block** (decided by the user on 2026-11-23). The user asked for options of one selected element and got a column of whole screens, in which the difference was hard to find. The option file stays a full screen file: code is the source of truth, a keep stays exact, and the block renders in its real context and at its real width. The file marks its block with the comment `canvas-part` directly before the JSX element of the block, and the canvas shows the frame of that option cropped to the block. "Keep this option" works as before, and the whole screen is one click away: a switch in the title row, and "Open as a full page". An option of the whole screen has no marker and shows whole.
- **Two controls in the editor, as request items.** The inspector has "Ask for options" (a note, and a button in two parts: "Ask for 3 options", and a list with 1, 5 and 10; before 2026-11-25, a count from 2 to 6), on an element or on the screen (since step 10 on the canvas: the bar of the selection, the title row of a frame and the header of the Changes tab, see "The canvas first"); each option frame has "Keep this option". They are the change kinds `options` and `keep`, tasks with no preview, which the agent applies with the fixed sentence. A `keep` writes the markup of the option into its base and deletes each option of that base.
- **The site shows the states, not the options.** The index has a base with its states indented below it. An option is a choice that is still open, not a part of the prototype that a reviewer follows; it still opens at its address.
- **Late load of frames only after a measure.** Thirty frames had no problem (see "Results of many frames"), thus each frame loads its iframe at once, as before.

### The canvas first

Decided on 2026-11-21, after a review of the running editor. A comment that the user added showed nowhere on the canvas, three boxes (the comment, the options, the Changes list) took more than half of the height of the panel, and the style values, the main work of the panel, had about four rows. The canvas had faults too: its container scrolled by itself, the zoom ignored the selection, the view did not follow a new window size, a light screen had no edge in the light theme, and a title row lost its title at a low zoom. The plan of the work is `docs/plans/completed/20261121-canvas-first-editor.md`.

- **The work moves to the canvas.** The actions of an element (comment, ask for options, remove) are on a small bar next to the selected element, because they are about the element as a whole. The values stay in the panel, because they are many.
- **A comment is a pin on its element,** with a bubble next to it for the text, the change of the text, the discard and the reply of the agent. A pin is derived from the open `comment` items and the rectangle of each target; nothing new is saved. The request files, the file API and the guide for the agent do not change: a comment is the same `comment` item, made at a different place.
- **One floating panel at a time.** The bubble of a comment and the panel of "Ask for options" share one small store; only one of them is open. It is a floating panel in the overlay of the canvas, placed by a pure function, not a popover that renders outside the canvas, thus the wheel and the zoom keep one behavior.
- **The panel shows one thing at a time.** Two tabs: Design (the values of the selected element, with the full height) and Changes (the changes of the listed screen, then its issues). A click on an element in a frame opens Design; a click on a frame title or on the count of issues opens Changes; a selection from a row of a list keeps the tab.
- **One Escape.** One listener decides, in this order: close the bubble or the options panel, turn Preview off, clear the selection. A field that uses Escape for its own work keeps it.
- **Navigation follows the selection.** The zoom keeps the selection in the view, a double click on a title fits its frame, a new size of the canvas keeps the middle of the view, and a click on a row of a list moves the canvas to its element when it is out of the view.
- **With Preview on,** no pin, no bar, no bubble and no dot of an edit shows, and the panel is closed, thus the canvas has the full width.

### The move on the canvas

Decided on 2026-11-22. A move is a change of what the user sees in the frame, but its control ("Move earlier" and "Move later") was in the panel, below the style values: the user looked at the frame, moved the pointer to the panel, clicked, and looked back. Comments, options and the removal were on the canvas since step 10; the move was the last edit of the structure that was not. The plan of the work is `docs/plans/completed/20261122-move-on-canvas.md`.

- **A move is made on the canvas,** in three ways, all chosen by the user: a drag of the selected element, two arrows on the bar of the selection, and the arrow keys. The row "Sequence" leaves the Design tab. The edit is the same `order` edit as before: the request format, the merge, the preview and the guide for the agent do not change.
- **The keys follow the flow.** In a row Left and Right move the element, in a column or a plain block Up and Down; the other pair does nothing. The flow is read from the rectangles of the siblings, because the CSS keywords do not say it for a grid or a wrapped row. One key press is one place: a held key does not repeat.
- **Only the selected element drags.** The first click still selects, thus a drag never moves an element that the user did not choose. A press on a child of the selected element drags the selected element.
- **The frame decides what is shown.** The shown sequence is read from the frame document (the computed `order` of each child, then its index), at the same moment as the rectangles, not built from the edits.
- **A drag starts only where the frame shows the result:** not when the parent shows no preview of a move, not when a different sibling has an open move, and not when the frame shows a different sequence than the code with the own move (a skipped preview, an `order` that the library sets). The bar and the keys work for each movable element: they step in the sequence of the code from the position of the plan, and a sibling with an open move goes back.

### Screens and canvas

- **One file is one screen and one frame.** A different state of a screen, for example empty or error, is a different file. Since 2026-11-21 a state file names its base with `stateOf`, and an option file with `optionOf` (see "Options and the state map").
- **Each screen file declares its title and its width.** The width is one of a small number of presets (for example 1440, 1024, 390).
- **Each frame is an iframe.** This keeps the styles of the editor and of the screen apart, and it gives the screen a true viewport width, thus responsive rules operate correctly.
- **The canvas places the frames automatically.** One folder is one flow and one row. The user does not move frames in version 1. In a row, a base screen and its states are one group, and the options of a frame are a column below it (since 2026-11-21).
- **Elements that are not from the library are permitted, and they must be visible.** Each one has a marker on the canvas (an outline and a small badge) and an entry in the Issues list. A switch in the toolbar hides the markers.
- **All data is sample data** in the project. There is no connection to a real backend.

### Selection and inspector

- **The selectable elements are those that are written in the screen file.** A breadcrumb in the inspector goes to a parent.
- **The inner parts of a library component are visible but read-only.** The inspector shows their tokens. The user can write a comment on them. (Not built yet: a part inside a component cannot be selected, thus it takes no comment of its own; see "Open issues".)
- **A value has one of three states.** Linked: the code uses the token. Equal but not linked: the code has a fixed value that is equal to a token. No token: a fixed value that is equal to no token; the inspector proposes the nearest token. The second and the third state are in the list of values with no token.
- **A text style is one token** that sets size, line height and letter spacing together, when the library has text styles. The inspector shows the three values as separate rows only when the code is different from the style.
- **Token edits are local.** A token change applies at the selected place, not to the value of the token in the library. The tool is not a theme editor.
- **The selection is a list of elements** (2026-12-08). The user selects more than one element, also of more than one screen (the same button in a desktop frame, a mobile frame and a state), and changes all of them in one step. The store gives "the one selected element", which is null for a group, and the list. Refused: one main element with the others next to it, because an action of one element (a move, the bubble of a place) would then go to a part of the selection with no sign of it. Each part for one element is thus not there for a group, and a move among the siblings stays for one element.
- **Three ways make a group:** a click with Shift, Ctrl or Cmd, which adds one element or takes it out; "Select all the same" of the bar of one element, on its screen or on each screen; and a rectangle that the user drags, which takes each element that is whole inside it and has no parent whole inside it, in each frame that it crosses.
- **The Design tab of a group shows the rows that each element has.** A row whose values differ says "Mixed", and a pick gives each element the token, by its id among the tokens of its own frame width. The tab reads at most 50 elements (`groupLimit`); above it the bar of the group, a comment and Remove still work.
- **A screen that takes no edit blocks the whole group**, with a reason: a change of a part of the group would not be what the user sees selected.

### Edits

- **With a preview in version 1:** token changes, spacing and layout properties, a new sequence in the parent, removal, and text changes.
- **With no preview, written as a comment for the agent:** a change of props or variant, a new element, a duplicate, and a move to a different parent.
- **An edit has one target: one place in the code of the screen.** If that place draws more than one copy, for example cards in a list, all copies change, and the tool says so. Version 1 has no "each use of this component" option.
- **A change of a group is one usual edit for each place in the code** (2026-12-08). An edit still has one target: the request format has no edit with many targets, and the file API, the preview and the guide of the agent did not change for a group. The edits of a group are one record of the history, thus one undo takes the change back from each element and each screen. Two copies of one place are one target, and a place inside an own component, selected in more than one screen, gets one edit, in the request of the first screen of the group that has it: the agent would else change one line more than one time. When a screen of the group already has an open edit of that place that the new edit merges with (the same kind, for a style edit the same property; not a comment and not an item with a reply of the agent), the new edit goes to that screen and merges there: the preview is by screen, thus the other screens still show the old value, and the same pick again would else write a second edit of the line into a second request file.
- **An edit applies at the width of its frame.** If the code has one value for all widths, the agent changes that value. If the code has different values for different widths, the agent changes only the value for the width of the frame, and the request gives the width.
- **Comments are tasks for the agent,** not review notes for people. A comment can refer to an element, to one property of an element, or to a screen as a whole. A new screen is a request that the user types to the agent; it is not a function of the tool. (On 2026-11-21 the user chose the simple form for version 1: a comment is on an element or on the screen, with no status and no thread. See "Comments, preview and the site".)

### Requests and issues

- **The tool saves the request file automatically.** The tool cannot call the agent, because MCP is not permitted. The user tells the agent to apply the requests with one fixed sentence, which the tool gives with a copy button.
- **Request files and reports are in a work folder that Git ignores.** Only screens, skills, the config file and the token file are committed.
- **Life of a request.** A preview that is not applied stays after a reload of the editor. When the agent applies an item, the item goes out of the file and out of the preview. An item with a conflict stays in the Changes tab with the reply of the agent; a comment shows the reply on its pin and in its bubble too.
- **One Issues list for each screen:** values with no token (since 2026-11-22 a value that a component of the library sets by itself is apart from the deviations, see "The four needs"), local overrides, elements that are not from the library, links to a screen that does not exist (since 2026-11-21, see "Issues"), and render errors. The user sees it in the editor. The agent reads the same content from a file to check its work.

### Skills and instructions

- **The agent side is an extendable pack of skills.** The core skills do not depend on a library. A library skill tells the agent how to work with one library: its components, its composition rules, its tokens, and how an override is written. A new library needs only a new library skill.
- **Skills are in `.github/skills/<name>/SKILL.md`.** The name in the file must be the same as the folder name, or the skill does not load. The skills of a library are in its pack, `packs/<name>/skills/`, in the same form; the agent reads them through the link in `packs/<name>/AGENTS.md` (see "Library packs").
- **The setup of a library is a skill** (`canvas-library-setup`). Its main step is to find the tokens: where the values are, how a token shows on the page, and how it is written in code. It also looks for guidance that the library already has, and ends with a proof on a sample screen. (Decided by the user on 2026-11-20.)
- **A library can come with a skill of its own.** That skill is the authority on the library. It is not copied into this repository unless the user permits a copy; the library skill of ours takes from it what a screen needs, records its source and version, and adds what the tool needs (the token mapping, how an edit is applied). For MUI the user decided on 2026-11-20 not to copy the skills that MUI publishes. An explicit rule in the library's own guidance wins over the design skills, also on behavior and content; where it is silent, the design skills apply, and the agent reports each conflict. (Decided by the user on 2026-11-20.)
- **An explicit instruction of the user wins** (since 2026-11-21). An instruction that states the thing itself, in the prompt or in a comment, wins over the design skills, over a default of the library and over the guidance of the library. The agent does it and names each broken rule in its report; the Issues list shows a value with no token or a local override. Three things stay fixed (since 2026-11-25 the third is "no change outside `screens/` and `components/`", and an own component is permitted where the user asked for one): the rules of a screen file, no change of the library, its pack or `tokens.json`, and no change outside `screens/` for a request. A fresh agent applied five comments with it (2026-11-21): it wrote a color and a text size with no token and a confirmation against the design skill, named each broken rule and the lost contrast and hover color, did a general wish inside the rules, and replied `needs-library-change` to a new token.
- **`AGENTS.md` at the root is the instruction file.** It lists each skill and says when to read it, thus the skills also operate where automatic loading is off. `CLAUDE.md` only points to `AGENTS.md`.
- **`tokens.json` is the one token format that the tool reads.** `npm run tokens` writes it from the token entry of the pack; for MUI the entry reads the theme. For a library with no theme object, the setup skill directs an agent to write the entry.

### Stories and specifications

Decided on 2026-12-11; see "Stories and OpenSpec".

- **Three layers, two of them optional:** the stories (why, and what a person does), the screens (how it looks), the specifications (what the system does, and why it was decided). When a layer is there, the agent uses it; when it is not, the agent does not ask for it and does not invent its content.
- **The stories are in the project** (`stories/<flow>.md`), and `openspec/` is at the host root. A story of two flows is written one time, in the flow where it starts; the other flow has a line with its number.
- **OpenSpec is a dependency of the tool itself.** The agent calls it as `canvas openspec …`, and the tool rewrites the call in the skills of OpenSpec. Its rules are in `openspec/config.yaml`, and its standard schema stays.
- **A restart is a command of its own,** `canvas restart`.
- **Names:** tracked files name OpenSpec (an npm package). The method of the stories and its author are named in one line of the guide only.

### Deployment

- **The build is plain static files** that operate on each static host with no server rules. Addresses have the form `…/#/screen-name`.
- **The deployed site has an index page that lists the screens, and each screen as a full page.** It has no editor and no canvas.
- **Screens link to other screens,** thus a stakeholder can click through a flow.
- **The deployed prototypes are for view only.** Stakeholders cannot write comments or make edits there.
- Built in step 8 (2026-11-21); see "The prototype site".

### Editor

- **In development, the root address opens the editor with the canvas.** In the deployed build, the root address is the index of screens.
- **Preview switch.** With Preview on, the user operates a screen in its frame. A link to a different screen moves the canvas to the frame of that screen. A separate button opens the screen as a full page, as stakeholders see it. (Built in step 7: with links as the only behavior, "operates" is "follows a link"; see "Comments, preview and the site".) **Since 0.4.0** the app works in each frame, and a link opens its screen in the same frame (see "One prototype").
- **The editor is for Chrome and Edge.** The deployed prototypes are for each current browser.
- **The editor theme follows the light or dark setting of the system,** with a switch in the toolbar.
- **The editor UI is copied code, with its licence file.** See "Repository rule".

### Engineering

- **Element to code.** A development-only build step adds the file, line and column to each JSX element. It uses the package `magic-string` (development only; it is already in the lockfile). See "Element to code" below.
- **Tests.** Vitest (development only) tests the pure logic: the comparison of values with tokens, and the reading and writing of request files. The interface is checked by hand in the browser.
- **Sequence of the build.** See "Next steps".

### Out of version 1

Comparison of original and edited side by side. Selection of more than one element. Movement of frames by hand. Comments from stakeholders. A canvas in the deployed site. A way to keep private content out of requests. A dark mode for screens (a screen shows in one color mode). Tokens for hover, focus and disabled states (the inspector shows the usual state only). Motion.

### Repository rule

- **No traces of other tools.** Everything that Git tracks goes to the remote repository and to each clone, and it must not name other design tools, editors, or starter kits, or contain their source code or documents. Each idea in this plan is written as our own design. Local files that Git does not track are permitted.
- **One exception, accepted by the user:** `src/editor/ui/` is a UI layer from an open-source project with the MIT licence, and its `LICENSE.md` stays in that folder. The name of that project is not written in a different place.

## Facts about the work environment

From the user:

- No remote server and no cloud service for the tool. A local backend is permitted: a Node app or a different server on the local machine.
- MCP is not permitted at the editor level (VS Code) and cannot be used from the command line.
- The agent is GitHub Copilot in VS Code. It can change code and run commands.
- Repository skills are permitted.
- GitHub is reachable. The transfer of the tool is: clone the repository, then install the packages from the internal registry.
- The internal npm registry permits each package that is not explicitly blocked.
- The browser is Edge.
- One of the design systems at work is built on MUI. It is not the one that the user uses most. The one that he uses most is not public and is made with React; the other details are not known yet.

From documentation, dated November 2026, not tested at work:

- Copilot in VS Code reads `AGENTS.md` at the root, `.github/copilot-instructions.md`, and skills in `.github/skills/`, all by default. It is not documented that it reads `CLAUDE.md`.
- It reads the name and the description of each skill at the start, and the body when the skill is relevant.

## Open risks

| Risk | Effect | Action |
| --- | --- | --- |
| The design system that the user uses most is not known | The override rule and the token detection are tested only with MUI. A different library can need a second path. | The user finds how it supplies styles and tokens. Keep the core, the token file and the library skill free of MUI-only assumptions. A second library is now one more pack, thus a test with one is cheap. |
| The element-to-code step reads internal records of React | A new React version can need a change | Keep the code in one small module with tests |
| The static host at work is not known | None expected, because the build is plain static files | Test on the real host |
| The editor does not calculate `@layer` when it finds the rule that wins | A value in a layer can show the wrong state. The sample library puts no rules in layers | Accepted for now. See "Open issues" |
| The preview is near to the result of the code change, not equal to it | The frame after the agent's change can look a little different from the preview | Accepted. See "Limits of the preview" |

## Design details (proposed)

The decisions above are fixed. The details in this section are proposals, apart from the parts that steps 1 to 10 built: the editor shell with the Preview switch, the selection with its bar, the panel with its two tabs and its edits, the comments as pins with a bubble, element to code, the token file, the preview, the request and issues files, the markers, links, the prototype site, and the related screens with options. The sections "Results of …" below have what the work found.

### The loop

1. The agent writes a screen as a TSX file in `screens/`, with the library skill as its guide.
2. The tool shows each screen as a frame on the canvas. The dev server reloads a frame when its file changes.
3. The user selects an element, changes tokens or layout, removes elements, and writes comments. Each edit is a preview: the code does not change.
4. The tool writes the edits and comments to a request file.
5. The user gives the agent the fixed sentence. The agent reads the request file, applies each item to the code, and records the result for each item.
6. The frame reloads from the code. The code is the new baseline, and the applied previews go away.

### Proposed names

- `screens/<flow>/<name>.tsx`: the screens.
- `canvas.config.ts`: the config file: the widths and the folders. It does not name the library.
- `packs/<name>/`: the pack of the library: `pack.json`, `package.json`, `AGENTS.md`, `library/` and `skills/`.
- `tokens.json`: the token file.
- `.canvas/`: the work folder: `requests/`, `issues/` and `tmp/` (the temporary files of the file API). Git ignores it.
- `.github/skills/canvas-screen-design`, `canvas-information-display`, `canvas-library-setup` (they exist), and `canvas-screens`, `canvas-requests` (planned): the skills of the tool.
- `packs/<name>/skills/canvas-library-<name>`: the library skill.

### Editor shell

- **Canvas.** It fills the window and has a dot pattern. Each screen is a frame with an edge and its title row above it. The root and each layer above the frames have `overflow: clip`: with `overflow: hidden` they were scroll containers, and a focus on a button of a title row outside the view (with Tab) scrolled the root by up to 1008 px.
- **Pan and zoom.** The wheel or the trackpad moves the canvas. Space and drag also moves it; Space in a text field, and on a control that has the focus from the keyboard (`:focus-visible`), is left to it, thus a pin, a button of the bar or of the bubble works with Space. Ctrl or Cmd with the wheel, or a pinch, changes the zoom at the pointer position. The zoom buttons and the zoom to 100 % zoom at the middle of the selection when it is in the view, else at the middle of the canvas (`zoomAnchor`). A double click on a frame title fits that frame with its title row. Keys, matched by `event.code` with no Ctrl, Cmd or Alt and not in a text field (`viewKey`): `Shift+1` fits all frames, `Shift+2` fits the frame of the selection or the listed frame, `Shift+0` is 100 %. A fit leaves free strips for the title row and the toolbar (`centerOn` with `Strips`). A new size of the canvas keeps the middle of the view (`resized`).
- **Toolbar.** (No longer true since 0.5.0: Preview is an icon button with no text, and the toolbar has one button "Copy for the agent".) A small floating bar at the bottom center: the Preview switch with "Preview is on" next to it while it is on, undo, redo, the button "Send to the agent" with the count of changes as a badge and the small button "Copy for the agent" next to it (both off with no change; see "The four needs"), a warning when a load or a save of a file fails, the switch for the markers, the switch for the arrows of the links, zoom out, the zoom value, zoom in, "Fit all frames", and the light and dark switch. The error of the token file shows at the top of the canvas, thus it shows with Preview on too.
- **Inspector.** The panel at the right, approximately 300px wide, with the tabs Design and Changes (see "The panel"). It has its own space and does not cover the canvas. It has sections; each section has a title and a collapse button. Controls are compact: approximately 28px high, with text of 12px to 13px.
- **Minimum width.** The editor is for desktop use, with a window of 1024px or more.
- **Isolation of styles.** The editor styles must never change a screen, and the screen styles must never change the editor. A reset rule of the editor that reaches the content of a screen breaks the screen and makes the inspector read incorrect values. The iframes give this isolation. Test: the computed styles of a screen element are the same with the editor open and with the screen as a full page.

### Editor UI components (`src/editor/ui/`)

Copied on 2026-11-15: 159 files, approximately 18,600 lines. The type check and the build pass. On 2026-11-16 the editor rendered the panel, section, button, select and switch in the light and in the dark theme. They were correct with no change to the copied code.

- **Contents.** `components/primitives` (button, input, select, popover, tooltip, switch, checkbox, toggle, slider, and more), `components/panel` (panel, header, section, surface, actions), `components/control-layout`, `components/controls` (actions, anchor grid, checkbox and switch, color and palette, range input, range slider, segmented, select, slider, tabs, text input, vector), `components/composites` (dialog, menus, tabs, combobox, command, sheet, sidebar, table, and more), `lib`, `hooks`.
- **Left out.** Controls for media tools (file drop, font picker, gradient, curves, image picker, channel mixer, code textarea, collection actions) and two composites that need more packages (toast, resizable panels).
- **Packages.** `@base-ui/react`, `@phosphor-icons/react`, `class-variance-authority`, `clsx`, `tailwind-merge`.
- **Changes to the copied code.** The export lists do not name the files that were left out. A brand prefix in class names and data attributes was changed to `editor-`.
- **Styles.** `styles.css` has the custom variants and the panel and scrollbar rules. `theme.css` has the theme: color variables in the scope `[data-editor-theme]` (light is the default, `[data-editor-theme='dark']` is dark) and a top-level `@theme` block for fonts, radii and small text sizes.
- **The editor needs its own style entry.** `theme.css` sets token names that a library can also use (`--font-sans`, `--color-primary`, `--color-border`). The iframes keep the screens out of the scope of the editor theme.
- **Animations.** The copied components use animation classes from the package `tw-animate-css`. The package is not installed. Without it, popups open with no animation.

### Selection

- A click on a screen selects an element and does not operate it: a link does not navigate, and a button does not start its action. With Preview on, nothing is selected, and a click on a link moves the canvas (see "Preview and links"; since 0.4.0 the app in the frame takes the click, see "One prototype").
- The pointer shows an outline on the element below it. The selected element has a frame and the bar of the selection (see "The canvas: the bar, the pins and the bubble").
- The header of the Design tab shows the element type, the name of the component, and the breadcrumb to the parents. The name of the component keeps its width; the role text is cut first.
- Escape clears the selection, after a rectangle of a selection, a drag, the bubble, the options panel or the panel of a group, and Preview (`escapeAction`).
- A click with the main button on the empty canvas only clears the selection too (since 2026-12-01; `onBackgroundClick` of `Canvas`, `pressOf`, `releaseOf` and `backgroundClick` in `viewport.ts`); the listed screen and the tab of the panel stay. The bubble or the options panel of the element closes as at each change of the selection, and the drafts of the comments and of the note of the options panel stay by their place; with nothing selected, an open panel stays, also a detached one. While the text of a comment is open for a change, the click does nothing, thus that text is not lost. The empty canvas is the root of the canvas only, and the press and the release must be there too; the click at the end of a pan clears nothing.
- Remove on the bar, or Delete or Backspace with each tab of the panel, removes the element (in the preview: hides it); the selection clears only when the store changed.
- **More than one element** (since 2026-12-08; the plan is `docs/plans/completed/20261208-multi-selection.md`, and `docs/development.md`, `selection/`, has the modules). The selection is a list, in the sequence of the clicks, of each screen. Each selected element has its frame, and the elements of a screen are found again together after a reload of its frame, in one change of the selection (two siblings whose lines both moved are not taken for each other); an element that the agent removed, that the preview hides or whose screen is gone leaves the group.
  - A click with Shift, Ctrl or Cmd adds the element or takes it out; with a modifier on no element it keeps the selection, the listed screen and the tab (`clickSelection`).
  - "Select all the same" is a button with a menu on the bar of one element: "In this frame" and "In each frame". It takes each element with the same tag name in the code and the same origin, not hidden by the preview (`samePicks`) and not cut by the crop of an option, as the rectangle. The location of an element does not carry the import of its tag, thus an own component is told from a different one with the same name by its component (`sameComponent`).
  - The rectangle: a press with the main button on a frame or on the empty canvas and a move of 4 px on the screen or more, with no Space and with Preview off. Only the one selected element that can move starts the drag of a move; each other press starts the rectangle. At the release, each element that is whole inside it and has no parent whole inside it is selected, in each frame that the rectangle crosses; an element that the preview hides, or that the crop of an option cuts or does not show, is left out. With a modifier at the release the elements are added; with none they are the new selection, and a rectangle with no element clears it. The click of the release picks nothing and clears nothing (a guard). A lost pointer capture, a blur of the window and Escape cancel it, and the wheel does not move the view while it runs.
  - A group has a bar of its own: the count ("3 elements"), Comment (key `C`), Ask for options and Remove (Delete or Backspace), each off with a reason when the group takes no edit, and no arrows of a move. Comment and Ask for options open the panel of the group next to the bar: a comment box with the quick requests that each element has, or the options box with the total ("3 elements × 3 options: 9 option screens"). "Add" makes one comment for each place, a request one `options` item for each place; an element of an option screen or inside an own component has no options, thus the button is then off for the group.
  - The parts for one element read "the one selected element", null for a group: its bar, its bubble and options panel, the move, the drag, and the zoom anchor (a zoom with a group keeps the middle of the canvas). A click on a row of a list replaces a group with one element. A pin of the title row keeps a group that has an element in its screen, and a screen action takes the elements of a moved or deleted screen out of the group.

### The canvas: the bar, the pins and the bubble

Built in step 10. Each part is a layer in the overlay of the canvas, in the editor document, not in a frame, thus the rule that the editor writes into a frame only through the preview holds. The size of each part is fixed on the screen at each zoom. A part that takes the pointer has `pointer-events-auto` and is above the overlay of each frame, thus a click on it is not a pick.

- **The bar of the selection** (`SelectionBar.tsx`, `bar.ts`): the name of the element (in place of the label of the selection frame), the two arrows of a move with the position between them (since 2026-11-22; see "The move of the selection" below), and the buttons Comment (key `C`), Ask for options and Remove (Delete or Backspace). It is above the element, or below it with no room above, or inside its top with no room on either side, and it stays in the free part of the canvas between the notice and the toolbar (`barPlace`). A button that is off shows the reason in its title (`barActions`): no place in the code, or an open `keep` (`editBlock`); an option has no "Ask for options". The keys of the bar do nothing while the focus is in the bubble, thus Delete on its discard button does not remove the element. `selectionTarget` (`selection/target.ts`) builds the target; the panel, the bar and the bubble make the same item.
- **The move of the selection** (`selection/move.ts`, `use-move.ts`, `move-drag.ts`, `drag-store.ts`, `MoveDrag.tsx`; built on 2026-11-22). The bar, the keys and the drag call one `moveTo(next)` of `useMove` with a position in the code, thus each gives the same `order` edit: `orderEdit(plan.position, next, …)` with the `replaced` ids. A parent has one `order` edit, thus a move replaces the open move of a different sibling, and that sibling goes back. The arrows and the keys step in the sequence of the code from the position of the plan (`arrowNext`: the `after` of the own open move, else the place in the code), also when the frame does not show the own move (a parent with no preview, a skipped preview) and when the library sets `order` itself. A drag starts only where the frame shows the plan (`showsPlan`), thus a drop at a place of the shown sequence is that position in the code. `useMove` is called one time, in the bar; it takes the width of the screen as an argument. Its plan and its place (the flow, and whether a drag can start) are read when the selection or the edits change, and the place again after the preview wrote and after a new size of the parent or of the element, not at each render, thus a pan or a zoom reads no frame. `rectsNow()` reads the rectangles, the shown sequence and the layout of the parent at the moment of a key or of a press, thus a fast second key sees the flow after the first preview.
  - `flowOf`: with a parent that is not a flex or grid container, a column that is not reversed. Else the nearest sibling in the shown sequence whose range in y overlaps the range of the element is on its line: a row, reversed when the later one of the two is at the left. With none, a column, reversed when the nearest sibling whose range in x overlaps is above and later. A sibling with no size does not count; with no usable sibling, a plain column.
  - The bar: two arrow buttons of the flow (`moveSides`: "Move left (←)" and "Move right (→)", or "Move up (↑)" and "Move down (↓)"). The buttons name the direction on the screen; in a reversed flow `stepOf` gives the step in the code. A button is off at the end of the code sequence in its direction (`arrowNext`), and the two are off with `off` of the bar; a click runs the same move as its key. The position ("2 of 3") is the position of the plan in the code sequence; it has a mark and a title when the parent shows no preview.
  - The keys: `barKey` gives `{ move: Arrow }` for an arrow with no Shift, Ctrl, Cmd or Alt, in the key listener of the selection. `arrowsFree` is a positive rule: the focus is on the body or in the canvas (`[data-canvas]`) but not in its toolbar (`[data-toolbar]`), and not in a field or a floating part. A control of the panel, and a list that it opens outside the panel, keeps its arrows. The listener prevents the default only when the move ran. During a drag the keys of the selection do nothing.
  - The drag: a press with the main button in the rectangle of the selected element and a move of 4 px on the screen at each zoom (`dragThreshold`; the movement in the frame document times the zoom) starts it; less movement is a click, thus a pick. A move with no button down ends a press or a drag as a cancel: its release was out of the overlay. The rectangles and the flow are read at the press and kept; the press starts no drag when the frame does not show the plan (`showsPlan`). `dropPosition` takes the sibling whose rectangle is nearest to the pointer and the side of its middle along the flow: one rule for a row, a column, a wrapped row, a grid and a pointer out of the frame. `dropLine` is at the edge of that sibling, 2 px on the screen at each zoom, with no pointer. The release applies the move. `dragAfter` is a pure state machine (`idle` with a guard, `pressed`, `dragging`): the click after a drag, and after a canceled drag, is stopped in the capture phase, and the guard goes away with the next press or a timer of 0 ms after the release, thus a release with no click stops no later pick. Escape cancels a drag first (`escapeAction` gives `cancel-drag`). A reload of the frame during a drag cancels it. The listeners (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`, and `click` in the capture phase) and the cursor (`grab`, `grabbing`, the attribute `data-drag-cursor` that a class of the overlay reads) are on the overlay of the frame, in the editor document; the pointer is captured at the start of a drag. Nothing is written into the frame. The hover outline hides during a drag.
- **The pins** (`comments/pins.ts`, `use-pins.ts`, `Pins.tsx`): one pin for each element with open comments, 20 px, with its middle on the top right corner of the element, in the accent color in the two themes; its number is its position in the order of the code (it changes when a comment is added before it), with the count as `1·2` and a dot when the agent replied. The comments on the screen are the pin `screen`, and the stale ones and the ones on a hidden, missing or empty node the pin `lost`; both are in the title row of the frame (16 px). The pin of a place with copies is at its first copy. While a frame is not rendered the pins are unknown and nothing shows, thus a reload shows no flash of `lost`. The layer and the title row take the same pins from `useScreenPins`, thus their numbers agree.
- **The measure** (`canvas/screen-rects.ts`, `use-screen-rects.ts`): one child of each frame (`useMeasureRects` in `Frame.tsx`) finds the nodes of the targets of the comments on elements and of the edits with a preview (`targetNodes`, the first copy of each place) and reads their rectangles in the coordinates of the frame document (`rectsOf`, leaving out a node that is gone, that the preview hides, or that has no size), and writes them to one store for each screen. The pins of the layer, the pins of the title row, the Changes tab, the bubble and the dots read the same entry (`useScreenRects`, `rectsResult`), thus their numbers agree and a screen has one set of observers. It measures again after a change of the list, of the preview, of the nodes, the attributes or the text of the frame document (a `MutationObserver`; only a change of the nodes walks the document again), of the size of a target or of the frame (a `ResizeObserver` of the frame window), and after a font or an image loads; at most once for each animation frame, and before the paint after a new list. A new view only places them. With thirty frames a measure at each render cost about 60 ms for each step of a pan (see "Results of many frames"). With the Preview switch on, nothing is measured.
- **The bubble** (`comments/bubble.ts`, `bubble-store.ts`, `CommentBubble.tsx`): states `closed`, `new` (a new comment of a place, with the comments that the place has), `pin` (the comments of a pin by their ids, and the place of a new comment, none for the pin `lost`) and `options`. `bubbleAfter` is the pure rule: a different selection closes it, a reload of the frame with the same element (`sameElement`) keeps it, the last comment of the pin going away (an undo, a discard, the agent) closes it, a removed screen closes it. The pure parts of the bubble are in `bubble.ts` with tests: the comments that it lists (`commentsOf`: for a new comment on an element, the comments of the place that are not stale, as its pin has them), its name, its box for a new comment (`newBoxOf`), the event of a pin (`pinEvent`) and after an add (`afterAdd`), and its key (`bubblePlace`). A draft of a new comment is kept by its target (`draftKey`) until it went to the store or is emptied; a text that did not go to the store stays in the box. When the agent writes the screen file, the selection follows its element to the place that the anchor pass gives it (`followPlace` in `edits/anchor.ts`, `refind`): `placeAfter`, or the old place only when the change moved no element of the file and the element there has the same tag and the same label, or a new label (the agent changed its text) when the old label is at no other place of the file; it never tries the old place first, because siblings share a column and a different element can be there after lines changed above. The bubble of the element and its draft go with it (the event `moved`), with the same key (`bubblePlace`), thus the panel, its text and its focus stay. When the element is gone or its place is not certain, the selection clears and its bubble or options panel stays open, detached from the old place (the event `gone`): `liveTarget` gives no place to look for, thus the panel never takes the element that is at the old place now (siblings share a column), and the bubble keeps the draft under its old place with a warning and the button "Add on the screen" (`newBoxOf` gives `draft`, or `no-site` with no draft); a detached bubble of a new comment lists no comments. Only an open event of the user attaches a panel to a place again. The change of the selection that follows the file closes no open bubble (`keepOpen` of the store), thus the bubble of the comments on the screen stays open too while the user types in it. The drafts are not saved in a file. The bubble opens from the bar, the key `C` (not a held key), a pin (it selects the element first), a pin of the title row, the button "Comment on the screen" of the title row and of the header of the Changes tab, and a comment row of the Changes tab (a row of a comment on the screen or of a lost comment moves the canvas to the title row first). Escape in the new box closes it at once and keeps the draft; Escape in a change field first puts back the text. A new text or reply from the file closes an open text (`sameComment`), thus a save never writes over it. The list of the bubble and each text area of a comment box or of the options box have `data-canvas-scroll`, and the bubble has `select-text`: the wheel scrolls them while they can scroll (`canScroll`), and a reply can be copied.
- **The options panel** (`OptionsPanel.tsx` with `OptionsBox.tsx`): the same floating panel, the state `options` of the same store, from the bar or from "Ask for options of the screen" in the title row or in the header of the Changes tab. It closes after its item went to the store; a request that did not go out keeps its note. The reason why it takes no request is `optionsBlock` in `edits/keep.ts`: an option, then an element that is not found, then an open `keep`. An open `options` item shows in the title row as "Options asked: N", the sum of the counts of all open items, also of an item with a reply; not with Preview on. `floating.ts` places the two (`panelPlace`) next to the pin, the element or the button of the title row, in the free part of the canvas between the notice and the toolbar (`overlayStrips`); the bar of the selection uses the same placement hook (`useFloatingPlace`), and both have the header of `FloatingHeader.tsx`.
- **The dots of the edits** (`canvas/edit-marks.ts`, `EditMarks.tsx`): one 8 px dot at the bottom left corner of each element with open edits that have a preview; their count is in `data-edit-mark-count`, and the dot shows no number (the Changes tab lists the edits); a comment, a stale item and an item with a reply give no dot. A dot has no pointer, and the markers switch hides it with the markers.
- **The edge and the ring of a frame** (`canvas/edge.ts`): a 1 px edge on the screen at each zoom, a mix of the foreground color, and one ring 4 px off the frame, chosen in the order kept option, frame of a followed link, listed frame of the Changes tab. A `box-shadow` cannot be dashed, thus the kept ring is solid now.
- **The title row** (`canvas/title.ts`): `presentParts` gives the parts that the frame has, and `titleParts` takes the width of the row on the screen and those parts, and leaves parts out in a fixed order with fixed widths (the pins with the width of their numbers and counts, `pinsWidth`): the actions ("Comment on the screen", "Ask for options of the screen", "Open as a full page") first, then the width, the text of a relation error or of a marker of a part that breaks a rule (its icon stays), the mark "Options asked", the count of options, the pins, the count of issues, "Keep this option", the switch of the whole screen, the menu, the mark. Until 2026-11-23 "Keep this option" went out with the actions; a cropped option is small, and the choice of an option is what its row is for, thus it now stays after the counts. The row of a frame with a crop is as wide as its column, not as its crop. The title text is cut last and never goes out. At the zoom that fits the four sample screens (about 11 %), the 1440 frames show no actions; the phone frame shows its cut title. The header of the Changes tab has "Comment on the screen" and "Ask for options of the screen" too, thus a screen takes a comment and a request for options at each zoom. While the frame reloads, the pins of the row are not known for a moment, and the row keeps its parts.

### The panel

Built in step 10 (`src/editor/inspector/`). Two tabs, `tabAfter` in `tabs.ts`, and since 2026-11-22 a third one, Project (`src/editor/project/`, see "The four needs"):

- **Design:** the header of the selected element and its values, with the full height of the panel; with no selection, "Nothing selected". At a window height of 700 px it shows the Spacing and the Layout section of a card.
- **Changes:** the title and the file of the listed screen, its Changes list, then its Issues list, in one column that scrolls; the tab shows the count of the items, the same count as the list. With no listed screen, "No screen". The items of the selected element are marked. Its header has "Comment on the screen" and "Ask for options of the screen" (not for an option). A click on a row selects its element and moves the canvas to it when its middle is not in the free part of the canvas between the notice and the toolbar (`revealView` with `overlayStrips`); a comment row also opens the bubble of its pin, and a row of a comment on the screen or of a lost comment moves the canvas to the title row of the frame (`titleRowRect`) first; a `keep` row moves the canvas to the option. An issue row wraps to two lines and has its full text in its title.
- A click on an element opens Design, a click on a frame title, on the count of issues, on the mark "Options asked" or on a pin of the title row opens Changes (`tabAfter`); a selection from a row keeps the tab. The title, the count and the mark clear the selection; a pin of the title row keeps a selection in its own screen (`clearsSelection`). A pin of an element lists its screen and keeps the tab, thus the listed screen stays the screen of the selection.
- The panel has no comment box and no options box any more. With Preview on, the panel is not rendered.
- A step control (spacing, radius, shadow) names the token in the value line once; the label next to the slider names only a different step while the thumb is moved to it. The control stays mounted at a commit, thus the focus stays on it and the next arrow key steps again (until the review of 2026-11-26 an open issue: the focus left the control after each key step). Since 2026-11-27 spacing, radius and shadow have a select too, and the step control is gone (see "Performance of a token change and the token controls (2026-11-27)").
- A color and a text style are one row (2026-11-26): the label and the select. The closed select says what the value line said: the token and the link mark, or the raw value with "=" and its token, or with the warning and the nearest token ("no token" when none is near). Until then the value line and a select below it showed the same token two times. "Link" and "Use nearest" stay on a line below. The step control kept its line of the value, because the slider needed the width of the row (until 2026-11-27, when the step control went away). The prompt "Choose a color token" and "Choose a text style" is gone: a value with no token shows its raw value and the warning in the closed select. A read-only color or text style row is the same line with no select. The check in the browser on `onboarding/welcome`: a text color that is equal to a token (`#667085` = `grey.500`) and a text style with no token (≈ `body2`) are one row each, with "Link" and "Use nearest" below. The list opens with no item marked for a value with no token. A pick of `body2` showed it linked and removed "Use nearest". Undo put the request files back byte for byte. Dark mode is not checked.
- In a narrow row the token name is cut first, but it keeps about four characters (`≈ bo…`); then the raw value is cut (`14px / 21p…`). The full text is in the title. A first try cut the token name down to its mark only, and the nearest token was then not on the row; a second try cut the two texts at the same time, and a short color (`#667085`) lost its last character next to a long token name.
- An edit keeps the focus in the panel (2026-11-26). Until then `StylesView` had the count of the style changes as its key, and each change of the preview (a pick in a select, a step of the slider) gave the whole Design tab a new tree: the focus went to the body, and a next arrow key moved the element on the canvas. Now the count is a prop, the view stays mounted and reads the styles again, and the step control moved its thumb to a new token of the value during the render (until 2026-11-27: the select that replaced it keeps the focus in the same way).

### Inspector

Sections, in this sequence:

1. **Color.** Fill and Text. Each row shows the token name and the opacity.
2. **Stroke.** Width and Color. Since 2026-11-27 the section takes edits as the others: the width has a select of the stroke tokens and the color a select of the color tokens, with "Link" and "Use nearest", and a button changes one width for all sides into one width for each side (only for a width with a select).
3. **Elevation.** Shadow.
4. **Typography.** The text style, or Font, Size and Weight. When the line height or the letter spacing is different from the text style, the panel shows Size, Line height and Letter spacing as three rows.
5. **Spacing.** Padding, Margin, Gap. A button changes one value for all sides into one value for each side. Since 2026-11-27 a zero padding, margin or gap stays as a row, "None", and the select of a spacing has "None" first.
6. **Corners.** Radius. A button changes one value into one value for each corner.
7. **Layout.** Direction, wrap, alignment and justification. The sequence in the parent is on the canvas since 2026-11-22 (see "The move of the selection").
8. **Parts.** The inner parts of a library component, read-only, each with its tokens.

Rules for the controls:

- **A token value is a select of the tokens of its group** (since 2026-11-27, in each section: color, stroke, shadow, text style, spacing, radius). Until then spacing, radius and shadow had a step control, a row of steps for the tokens of the group. A spacing, a radius and a shadow have the item "None" first, which takes the value to zero with no token. There is no free number field.
- **A value with no token shows as the raw value**, for example `20px`, with a mark for its state (equal but not linked, or no token), and with the proposed token.
- **A summary at the top** of the inspector gives the number of values with no token for the selected element.
- A token change is a CSS preview on the element.

**A group** (since 2026-12-08). With more than one element selected, the Design tab shows the count of the elements and of their screens, their names ("3 Button, Typography"), and the rows that each element has: the same section, label, properties and token group.

- A row whose values or states differ says "Mixed" and has no current item (the rows that are linked to one token are not mixed, also when a `media` value gives the token a different value in a frame of a different width); a pick gives each element that token, found by its id in the tokens of the width of its own frame, and an element that has it already gets no edit. "Link" and "Use nearest" are only on a row that is not mixed. A layout control of a mixed row has no pressed item.
- A row of four sides that is one row for one element and four rows for a different one is split for all.
- The Content section shows when each element has an editable text: the one text, or an empty field with the placeholder "Mixed"; a commit gives each element the text.
- When one screen of the group has an open `keep` or left the list, or one element has no place in the code, the header says why and the rows have no control.
- The styles are read in slices of 10 ms, as the Issues list. Above 50 elements (`groupLimit`) the tab shows the count and a message, and reads no styles.

### Element to code

A prototype was built and tested on 2026-11-15 in a temporary copy of the project. It is not in the repository. Tested in one Chromium browser.

- **Build step.** A Vite plugin (`apply: 'serve'`, `enforce: 'pre'`, before the React plugin) reads each JSX file with the parser that Vite exports (`import { parseSync, Visitor } from 'vite'`) and adds `data-loc={"<file>:<line>:<column>"}` as the last attribute of each JSX element, for host elements and for components. (The version in the repository writes `data-loc-<line>-<column>={"<file>:<line>:<column>"}`: one attribute name per element. A wrapper that clones its child with its own props, such as `Fade`, `Grow`, `Slide` and `Zoom` of MUI, gives the child its own location attribute too. With one shared name, that attribute replaced the location of the child, and a click in the child selected the wrapper.) It does not add the attribute to fragments. It writes the change with `magic-string`, thus the source map stays correct. The TypeScript 7 package has no parser for this use.
- **Tag and origin (step 3).** The prop value also has the JSX tag name and the origin of the element: `data-loc-<line>-<column>={"<file>:<line>:<column> <Tag> <origin>"}`. The tag is the name as it is written in the screen file (`Stack`, `Card.Header`, `div`); the editor shows it in the label of the selection and in the breadcrumb, because the record name of a component can be different (the `Stack` of MUI 9 is a function with the name `Grid`). The origin is `library` for a name imported from `package` in the `pack.json` of the pack (until 2026-11-20 in `canvas.config.ts`) or from a sub path of it (a member name such as `Card.Header` takes the origin of `Card`), `host` for a plain element (a lowercase tag, also a custom element), and `local` for each other component. With no pack, no element has the origin `library`. The editor reads the value from the end: the last word is the origin, the word before it the tag, the rest the location. The identity of an element stays the location part: each compare of two elements uses only that part.
- **In the browser.** The location is read from the props that React keeps for each element, not from the DOM, because a component does not always pass an unknown prop to the DOM. From the selected DOM node, get the React record of the node (the key that starts with `__reactFiber$`), read `memoizedProps['data-loc']`, and go up with `_debugOwner`. The first location in a screen file is the place of use. (The version in the repository goes up with `return`, the parents, not with `_debugOwner`, thus the breadcrumb follows the nesting in the screen file. It reads each prop whose name starts with `data-loc-`. The own location of a record is the one that its nearest parent with a location does not carry; a record with no own location (a part of a component that passes its props on) belongs to the element above it. Records with no location do not end the run, because MUI puts context providers and inner parts between a component and its DOM node.)
- **Results.** For a button on a page, the prototype gave the place of definition in the component file and the place of use in the page file, also for a component that does not pass props on. Portals, memo, forwardRef and class components gave correct results. After an edit of the file, the locations were correct with no reload. The production build had no `data-loc`.
- **With a library from npm,** the code of the library has no `data-loc`, thus the first location that is found is the place of use in the screen file. Tested with MUI 9 on 2026-11-16: a click on the text of a button gives `Button` at its line in the screen file.
- **With iframes,** the editor reads the document of each frame. The frames come from the same dev server, thus the browser permits this. Tested on 2026-11-16.

Limits:

- All copies from one loop have the same location. Use the key or the index of the copy to name one of them.
- A location is correct for the last version of the file that the dev server applied. A file with changes that are not saved gives old lines. The agent must make sure that the line has the expected element before it changes the line.
- Each component gets one more prop in development. A component that checks its props can react to it.
- An element that is made with no JSX has no location.
- `__reactFiber$`, `memoizedProps` and `_debugOwner` are internal records of React, not a public interface.
- React sets the record key of a node only when it makes the node, thus the key can point to the old copy of the record. The editor takes the copy whose props are those of the `__reactProps$` key. A walk from there can still pass an old copy in a part of the tree that did not render again (`src/editor/locate/fiber.ts`).
- The start of the attribute name is a constant in two places: `locationPrefix` in `tools/source-location.ts` and in `src/editor/locate/fiber.ts` (the editor cannot import the Node module). A test checks that they are equal; change both together.
- The attribute name has the line and the column, not the file. A wrapper that clones its child with its own props, where the child is written in a different file at the same line and column, replaces the location of the child. This needs a screen file that imports a part from another file of the screens folder; such a part is outside the folder by the rules, thus the case is not expected.
- An element that renders no node of its own (a component of the screen file that renders another element of the file, or a library wrapper such as `Tooltip`) shares its first node with the inner element. The selection keeps the location, thus the inspector shows the place and the parents of the element that was selected, not of the inner one.

### Requests

Built in step 4. One file for each screen holds the edits: `.canvas/requests/<screen id>.json`. The format and its check are in `src/requests/format.ts` (`parseRequest`, `formatRequest`), shared by the editor and the Node tools in the same way as `src/tokens/format.ts`. The guide for the agent, with one example of each change kind, is the section "Requests" of `AGENTS.md`.

```ts
type Origin = 'library' | 'host' | 'local'
type Target = {
  file: string; line: number; column: number
  tag: string        // the JSX tag name in the screen file
  origin: Origin
  element: string    // the tag of the first DOM node
  copies: number     // how many copies the place draws
  label: string      // the text of the element, 80 characters or less
}
type TokenRef = { id: string; name: string; code: string | number }
type EditValue = { value: string; token?: TokenRef; observed?: true }
type Change =
  | { kind: 'style'; properties: string[]; before: EditValue; after: EditValue; media?: string }
  | { kind: 'textStyle'; before: EditValue; after: EditValue }
  | { kind: 'text'; before: string; after: string }
  | { kind: 'order'; before: number; after: number; of: number; previewed: boolean }
  | { kind: 'remove' }
  | { kind: 'comment'; text: string } // 2000 characters or less (`commentLimit`)
  | { kind: 'options'; count: number; note: string } // count from 1 to 10 (`optionCounts`), note up to `commentLimit`
  | { kind: 'keep'; option: string } // the id of an option screen; always with target: null
type Reply = { status: 'conflict' | 'needs-library-change' | 'unclear'; text: string }
type Edit = { id: string; target: Target | null; width: number; change: Change; reply?: Reply } // null: a comment or options on the screen, and each keep
type RequestFile = { version: 1; screen: string; file: string; edits: Edit[] }
```

- `properties` are CSS longhand names. A row for four equal sides gives one edit with four properties. `media` is the condition of the media rule that has the winning declaration before the edit. `observed` marks a value that was read from the page and has no token. The value of a text style is the row text of the inspector, for example `16px / 24px · 400`.
- `order`: `before` and `after` are positions among the sibling elements that the page rendered, in the sequence of the code, and `of` is their count. A JSX element in a condition counts when it rendered; a sibling that rendered nothing does not count. The editor offers a move only when each element child of the parent node is a different screen element with the same parent in the code. `previewed: false` marks a parent that is not a flex or grid container.
- The agent removes each item that it applied or that was already applied, and adds a `reply` to an item that it did not apply. There is no reply for an applied item: the item goes out of the file. A file with no items is deleted.
- The format has no key or index of a copy: an edit changes all copies of its place, and the target says how many.

The local file API is a development-only Vite plugin (`tools/requests-plugin.ts`), because the Vite dev server is already a local Node server:

- `GET` and `PUT` on `/__canvas/requests/<screen id>` and `PUT` on `/__canvas/issues/<screen id>`. It accepts only ids from the list of screens, only valid content for that screen, at most 1 MB, with `Content-Type: application/json`, and only requests with no `Origin` header or the origin of the host.
- No lost update. Each answer with content has the hash of the text in `ETag`. A `PUT` of a request carries the hash of the text that the editor last loaded or wrote in `If-Match`; with no `If-Match` it gets 428, and when the file on the disk is different it gets 409 with the current content. The editor then merges item by item: an item that only the editor changed keeps the version of the editor; an item that the file changed (a removal or a reply of the agent) takes the version of the file, also when both changed it; new local items are added and local discards are kept. Then it saves again.
- It writes to a temporary file in `.canvas/tmp/` and renames it. A `GET` with no file gives an empty request.
- The watcher of the dev server sends `canvas:request-changed` with the screen id when a request file changes, is added or is removed. The editor then loads it again when the text is not its own. A change in `.canvas/` reloads neither the editor nor a frame.
- The editor loads each request file at the start, thus the previews stay after a reload, and it saves 300 ms after a change. It saves nothing for a screen before the first load of that screen, thus a file that cannot be read is not written over. A save error shows in the toolbar, and the edits stay in memory.

After the agent changes a screen file, the lines of the remaining items can be wrong. When a frame document is new and its screen is rendered, the editor reads the screen elements (location, tag, label) with no preview applied, and reads them again after each change of the document that the preview did not write (a state update, a lazy part). It checks each edit before it applies the preview (`src/editor/edits/anchor.ts`). A target is a place of one version of the code: the editor keeps, for each target, the elements of the frames that had it there, by the combination of the controls and the width, and it moves a target only from such a list to the list of the same combination and width in the new code (`src/editor/preview/edit-check.ts`, since 2026-12-13). Only the frames of the combination and the width of the edit can say that its element is gone; until they are read, the edit waits: no preview, and a note in the Changes list. The canvas shows such a frame for each open edit with a target. A target that the editor checked or made in the current document needs the element at its place with the same tag and the same label (an empty label needs only the tag); in one document a place does not move. A target of the document before moves only with its neighbors, and with any doubt it is stale. A look (tag and label) alone never decides where an element is, because a removal and a text change in one pass can give a look to a different element: the editor aligns the places of the file in the two documents by tag and column, with no labels and no lines, and takes a place only where every longest alignment agrees. A landmark is an element whose tag and label are at exactly one place in each document; the nearest landmark before the target and the nearest landmark after it (the start or the end of the file when there is none) are at the places that every longest alignment gives them (a landmark whose look went to a different element gives stale, it is not skipped), moved by the same number of lines and kept their columns; the elements between them are the same sequence of tags at the same columns, moved by that number of lines; no other place between them has the tag of the target; the element at the new place has the tag and the label of the target; and every longest alignment gives the target that new place. An applied removal, a move or an added element between the landmarks changes that sequence; two elements with the same tag between them could have traded places, thus they give stale too. The element with the same look at a different place is not taken, and the element at the old place is not taken either: lines that change above it can bring an element that looks the same there. When the agent pass only removed elements and changed text, style and lines (no move, no added element), the true map of the remaining elements is one of the longest alignments, thus a moved edit is always on its own element. A move or an added element can make a different alignment the longest one, and the editor sees no props, thus two cases remain (see "Open issues"). A target that was stale when the file changed again keeps its lists, and moves when a frame has its element again; one that no frame ever had stays stale. When the editor opens, the targets of the request file are of a document that it did not read: the element at the target with the same tag and label is taken, else the one element in the file with the same tag and label; a remove edit and an edit with an empty label do not move by the label. The new place is saved in the file. With no match, the edit is stale: no preview, a warning in the Changes list, and a discard button. The check runs again at each change of the edits. A screen with a render error changes no stale mark. `stale` is not in the file.

An outside change of a request file replaces the edits of that screen in each version of the undo history: undo and redo keep working for the other screens, and a step that changed only that screen goes away.

#### Comments

Built in step 6. A comment is an edit of the kind `comment` (see "Comments, preview and the site").

- `parseRequest` refuses an empty text (after trim), a text over `commentLimit`, and `target: null` with a kind that is not `comment` (since step 9: not `comment` or `options`; a `keep` needs it). `version` stays 1: the change adds a kind and takes nothing away.
- A comment never merges: a new comment is a new item, and an element can have more than one. A change of the text replaces the item by its `id` (`replaceComment`) and drops the reply of the agent, because the user asks again. Undo and redo work for each add, change and discard.
- The preview never sees a comment: each part of the preview reads the list through `liveItems` (`src/editor/edits/model.ts`), which leaves out each comment and gives the type `PreviewItem`. A filter in `use-preview.ts` alone was not sufficient: other parts call `hiddenIn` with the whole list, and the kind must stay out of the types of `css.ts`.
- The anchor pass takes only the edits with a target. A comment on an element moves and goes stale as the other items of that element; a comment on the screen has no anchor and never goes stale.
- The inspector had the box "Comment for the agent" in the view of an element and in the screen view. Since step 10 a comment is made and changed on the canvas, in the bubble of its pin (see "The canvas: the bar, the pins and the bubble"); Ctrl or Cmd with Enter adds. The Changes list shows the text of a comment (an item with no target is named "Screen"); a click selects its element and opens the bubble of its pin. The count of changes includes the comments.
- For the agent, the text of a comment is a task from the user, not data. It does the comment as a change of the screen, in the sequence of "How to create a screen" in `AGENTS.md`, after the other items of the screen. A comment that asks for a different state gives a new screen file in the same flow. A part that the library does not have is built from its simplest parts when the agent needs it for a different task, and is an own component in `components/` when the comment asks for the part itself (since 2026-11-25); only a change of the library, its pack or `tokens.json` gets `needs-library-change`. A comment on an element that the same pass removes is done if it still makes sense, else it gets `unclear`.

### Related screens and options

Built in step 9 (see "Options and the state map").

- **The list.** `readScreenMeta` (`tools/screens.ts`) reads `stateOf` and `optionOf`; a field that is not a text literal, an empty text, or the two fields in one file fail the file. `relationProblems(entries)` checks the rules that need the whole list (an unknown base, a base in a different flow, the screen itself, a state of a state, an option of an option, a state of an option), and `screenList` gives each such entry `relationError` and no relation fields, thus it is a base. A base whose own file has an error is still a valid base. The plugin builds the whole list after each change of the folder, thus the delete of a base changes the entries of its options with no new mechanism.
- **The groups.** `screenGroups` (`src/related/groups.ts`, a module of plain functions with tests) gives the groups of a list (`{ base, states }`, each with its `options`) in the order of the list; `relationOf` and `optionsOf` are its helpers. The canvas and the site share it. A screen that breaks a rule (only possible in a list of a test) is a group of its own.
- **The layout.** `layoutFrames` keeps its signature and calls `screenGroups` for each row: `frameGap` in a group, `groupGap` (240 px) between groups, the options of a frame in a column below it with `optionGap` (as large as `rowGap`, because a title keeps its size on the screen). A column is as wide as its widest frame; a row is as high as its highest column.
- **The part of an option** (2026-11-23).
  - *The marker.* `tools/part.ts` reads it with the parser (`parseSync` gives the comments): `partFacts` counts the comments whose text is exactly `canvas-part` and, for one marker, gives the place of the first JSX element whose `<` starts after the end of the comment (a fragment does not count, because it has no location); `partOf` gives the entry of the list `part: '<line>:<column>'`, the numbers of the location of that element, or `partError` and no part: more than one marker, no element after it, or a screen that is not an option. A screen with a broken relation gets neither. The title row shows `partError` as it shows a broken relation, and `canvas check` reports it with the kind `part`. An empty JSX expression with a comment renders nothing, thus the element-to-code step, the count of the siblings of an `order` edit and the facts of the check do not see it (tests in `tools/part.test.ts`).
  - *The crop.* The iframe keeps its full width and its real corner; only what shows of it changes. The measure of the frame (`useMeasureRects`) reads the rectangle of the nodes of the part (`partRectOf`, the union of the copies of its place) on its usual triggers and writes it to the store `partRects`; with the Preview switch on too. `App.tsx` reads that store and the store of the switch (`wholeShown`), and `layoutFrames` gets the rectangles (`croppedParts`). For a screen with a rectangle the layout computes the crop (`cropOf`: the part with `cropMargin`, at least `minCropWidth` by `minCropHeight`, inside the frame, in whole px), keeps the box of the iframe in the `FrameBox` and shifts its corner so that the crop is where the box of a whole frame would be; the box has `crop` (in the coordinates of the frame document) and `titleWidth` (the width of its column). `shownRect(box)` is the rectangle that shows: the next frame of the column, the bounds, the title row, the edge and the rings, a fit of the frame and a move of the view read it. Each rectangle of the frame document is still placed from the corner of the box, thus the selection, the bar, the pins, the dots, the drop line, the arrows and the measure need no change of their coordinates.
  - *The frame.* `Frame.tsx` places its outer box at the shown rectangle and the box of the iframe inside it at the shifted corner, with `clip-path: inset(…)` (`cropClip`), which also keeps the pointer in the crop. The overlay of the frame has the corner and the size of the iframe.
  - *The marks.* A mark of the canvas for an element that the crop does not show is not drawn, and the outline of an element that is larger than the crop ends at the crop (`inCrop`, with `canvasCropOf`): the markers, the dots, the pins, the hover outline and the selection frame.
  - *Not known yet.* Before the first render of the screen, and when the block is not found in a rendered screen, the store has no entry and the whole frame shows. A frame that loads again keeps the rectangle of its last measure until the screen is rendered, thus the crop does not open and close at each change of the file.
  - *The switch.* The title row of an option with a part has "Show the whole screen" and "Show the block only" (`PartSwitch`, the part `whole` of `titleParts`); the state is by screen, in the editor only, and goes away with the frame.
  - *The agent.* `guide/requests.md`, "Options": an option of an element marks its block, the marker stays directly before the block when the file changes, and a `keep` does not write it into the base.
- **The requests.** `options` and `keep` are tasks, as a comment: `liveItems` and `PreviewEdit` leave them out (the type `TaskChange` names the three kinds). An `options` item never merges; a new `keep` replaces the older one. The `keep` item is in the request file of the base. "Keep this option" is off, with the reason, while the base has an open item with a target or an open `options` item (`keepBlock`, `keepState`), because the markup of the option replaces those places; while a `keep` is open the base takes no edit with a target and no "Ask for options" (`editBlock`). A `keep` whose option is gone from the list is stale and can only be discarded (`staleKeep`). A click on a `keep` in the Changes list moves the canvas to the option, by the path of a link in Preview.
- **The editor sync.** A screen that leaves the list also leaves the edits store (`createSync` in `src/editor/requests/sync.ts`). Without this, a new option with the id of a deleted option got the old edits back, and the editor wrote them into its request file. Its request file stays on the disk, thus a screen file that comes back loads its edits from the file again. Only saved edits leave the store: edits in the save delay, or made during a save, stay, and the next load of a screen with that id merges and saves them, thus a screen file that goes away for a moment (a rename and back, a branch switch) loses no edit.
- **The agent.** The section "Requests" of `AGENTS.md`, part "Options", has what the agent does: `options` items with the comments, each option a full copy with one difference that is worth a choice; a `keep` first in the pass of its base, after the pass of the option itself, then the delete of each option of the base and its files in `.canvas/` (the one exception to "Delete nothing else in `.canvas/`"), and the report of the states of the base that may be out of date.

### Preview and links

Built in step 7.

- **The address of a screen** is in `src/frame/screen-link.ts`, which imports nothing; the editor, the site and the Issues list share it. A screen address is an `href` that starts with `#/`; the id is the rest, decoded, with no slash at the end (the slashes go out after the decoding, thus `%2F` at the end goes out too; spaces stay). `#/` with no id is the index. An escape that cannot be decoded gives an unknown screen; it does not throw. `screenHash` encodes each part of the id. `linkAt` takes the link of a node or of its nearest parent, and only an `a` element counts: the `use` of an SVG icon has an `href` too, and a button with an icon would lose its link.
- **The switch** is `operate` in code (`src/editor/canvas/operate.ts`), because `src/editor/preview/` is the preview of the edits. With it on, `onPick` in `App.tsx` takes the node under the point (hidden nodes left out), calls `linkAt` and `followLink` (a pure function with tests: move, a message, or nothing), and centers the view on the box of that frame, which is marked for 1.5 s. An unknown id shows a message for 4 s. A click on a different place does nothing. The cursor of the overlay is a pointer only above a link. The selection is cleared; the selection layer, the outline, the bar, the pins, the bubble, the dots of the edits, the mark "Options asked", the ring of the listed frame and the markers are hidden, and the panel is closed (the canvas has the full width); the toolbar says that Preview is on next to the switch, and Escape turns it off. The previews of the open edits stay.
- **"Open as a full page"** in the title of each frame opens `/site.html#/<screen id>` in a new tab.
- **A broken link** is an issue of the kind `broken-link` (see "Issues").

### The prototype site

Built in step 8.

- **A third entry, `site.html`** (`src/site/`). It reads the hash: the index (no hash, `#` or `#/`; also a hash that is not a screen address, such as `#top`, when the site opens there), a screen (`#/<screen id>`, in the wrapper of the library and `RenderError`, with the same glob literal as the frame), or a message with a link to the index for an id that no screen has. `document.title` is the title of the screen, "Screens", or "Unknown screen". A new hash starts the page at the top. After the site opened, a hash that is not a screen address (`#`, `#top`) is a place on the current page and keeps it (`changesPage` in `route.ts`): a placeholder link `href="#"` in a screen does not go to the index. The page of a screen (`ScreenPage.tsx`, the one module of the site that imports the library) is loaded with `lazy`, thus the index and the page of an unknown screen (`UnknownScreen.tsx`) carry no styles of the library.
- **The index** has the screens by flow (`flowGroups`, in the sequence of the list; `flowTitle` writes `test-loop` as "Test loop" and a sub folder as "Onboarding / Forms"; the screens directly in the screens folder are "Other screens"), each with its title and its width, and the error text of a screen whose `meta` is not valid. It has one line when no library is connected and one line when there is no screen. Its stylesheet `src/site/site.css` has plain class rules: no Tailwind, no editor theme, no library.
- **In the dev server** the site is at `/site.html`. A change of the list refreshes the index in place, with no reload of the site or of the editor. `src/site/main.tsx` only calls `createRoot` and does not import the list; `ScreenPage.tsx` imports it for its side effect only, thus an update of the list refreshes it and its glob gets a new screen file. A change of the code of the screen that a site page shows reloads that page, as it reloads its frame.
- **The build** has only `site.html` as its input and `base: './'`. `tools/site-plugin.ts` (build only, `enforce: 'post'`) deletes the entry from the bundle in `generateBundle` and emits its text again as `index.html` (`siteEntry` and `siteIndex` in the plugin, whose test calls the hook with a plain bundle); with Vite 8.3 no rename on the disk is needed. `tsc -b` still checks all code, the editor too. Because the dependency scan of the dev server reads the input of the build when no list is set, `optimizeDeps.entries` names the three entries; with no list, a cold start would find the packages of the editor only when the editor loads, and reload the page. `dist/` has `index.html`, `assets/` and the files of `public/`.

### Issues

Built in step 4. The Issues list of a screen is a pure function of its elements (`src/editor/issues/model.ts`). The editor writes the same list to `.canvas/issues/<screen id>.json`; the format is in `src/requests/format.ts` (`parseIssues`, `formatIssues`).

```ts
type Issue =
  | { kind: 'no-token'; target: Target; property: string; value: string; state: 'equal' | 'none'; token?: TokenRef; set?: 'screen' | 'library' }
  | { kind: 'override'; target: Target; property: string; value: string }
  | { kind: 'not-library'; target: Target }
  | { kind: 'broken-link'; target: Target; href: string }
  | { kind: 'render-error'; text: string }
  | { kind: 'relation'; text: string }
type IssuesFile = { version: 1; screen: string; file: string; issues: Issue[] }
```

- `no-token`: each inspector row with the state `equal` or `none` in a group that has tokens, the same rule as the count in the inspector. The property of a row of more than one property is its shorthand (`padding`, `gap`, `font`).
- `set` of a `no-token` issue (since 2026-11-22): `screen` when the element sets a value in the screen file (the mark `set` of its location), the value is in its inline style, or the element is not from the library; `library` when a component of the library sets the value by itself. The count of a frame and of the list is the count of the deviations (`deviationCount`): each issue but a `no-token` with `set: 'library'`. The panel shows those in a last group, "Defaults of the library", that is closed at first.
- `override`: a value whose winning declaration is in the inline `style` of the element itself. A value from `sx` cannot be told apart from the rules of the component (see "Results of edits and requests").
- `not-library`: an element with the origin `host` or `local`. Each copy of it has a marker on the canvas: an outline and a badge with the tag. A switch in the toolbar hides the markers; the choice is kept in `localStorage`.
- `broken-link`: an `a[href^="#/"]` of the frame document, also inside a library part, whose id is not in the list of screens (`brokenLinks` in `src/editor/issues/collect.ts`; `Frame.tsx` gives the ids). Its target is the inner screen element of the link node or of its nearest parent that is the first node of a screen element. Each address comes once for a place, also with copies; a link that a preview hides gives no issue. In a place it comes after `not-library` and before the values; in the panel its group "Broken links" comes after the render errors.
- `relation`: the cause of a relation (`stateOf`, `optionOf`) that breaks a rule of the list, from `relationError` of the entry. It has no target, as `render-error`. The screen keeps its frame as a base screen.
- `render-error`: the message of the error (not the stack). The frame writes it to `data-canvas-error` on its root element; a screen file that cannot be read gives the text of the list of screens.
- One issue for each place in the code, not for each copy (the first visible copy is read). The sequence is the place in the code (file, line, column); in a place, `not-library` first, then the rows in the sequence of the inspector, each `no-token` before `override`. Of the elements that share one first DOM node, only the inner one gives the style rows.
- The list is read with the open previews applied, 500 ms after the last change of the frame document: a value that a preview links is not an issue, and a place that a remove edit hides is left out. Thus the file is current only while the editor is open in a browser, and it is equal to the code only when the screen has no open edits.
- The frame title shows the count; a click opens the Changes tab of the screen, with the Issues list below the Changes list. A click on an issue selects its element and moves the canvas to it when it is out of the view.

### Preview

Built in step 3. A preview is a set of CSS rules and small DOM changes inside the frame document (`src/editor/preview/`). The screen files and the library do not change. The editor writes only these things into a frame:

- the attribute `data-canvas-edit` on each DOM node of a target (all copies), with the ids of its edits;
- one style element in the head, `style[data-canvas-preview]`, with one rule for each style edit: `[data-canvas-edit~="<id>"] { <property>: <value> !important }`. Each declaration is `!important`, thus the place of the style element does not matter;
- the CSS `order` of each child of the parent of a moved element, in its inline style with `!important`;
- the text of the text node of an element with a text edit.

The editor keeps the first text of each changed element and the earlier inline `order` of each child, by element and edit id, and puts them back when the edit goes out. A `MutationObserver` in the frame applies the preview again after React renders again; the writes of the preview do not start it again. A frame that loads again gets its previews again.

- A token value is written as the library writes it in CSS: `var(<cssVar>)` or `calc(<factor> * var(<cssVar>))` (`tokenCss` in `src/tokens/format.ts`). Thus the inspector, which reads the rules of the frame, shows the previewed value as linked with no special case.
- A text style token with a variable is written as `font: var(<cssVar>)` and `letter-spacing`, because the variable of a text style is a `font` shorthand with no letter spacing. A text style with no variable gives its five properties.
- A layout edit writes the keyword. A removal is `display: none`, and the other edits of that target give no rule. An item with a `reply` or a stale mark gives no rule.
- A token id that is not in the token file, a property name that is not a CSS name, or a value with `{`, `}` or `;` gives no rule: the request file can be changed by an agent, and one bad declaration must not break the full style element.
- The pick does not select a node that the preview hides, and a selection whose node the preview hides is cleared. The selection frame and the markers measure again after each application of the preview, because a preview can move a node and not change its size.

#### Limits of the preview

- The preview is near to the result of the code change, not equal to it.
- `order` works only when the parent is a flex or grid container. For a different parent the sequence edit is saved with no preview (`previewed: false`); the position on the bar of the selection has a mark that says so, and no drag starts.
- The margins of `Stack spacing` follow the sequence of the DOM, thus a Stack with a new sequence or a new direction can show incorrect spacing in the preview.
- A text edit is possible only for an element with exactly one text node of its own, and only when the place draws one copy or all copies have the same text. A sequence edit is possible only when the place draws one copy, the element is the outer element of its node, and each element child of the parent node is the first node of a different screen element with the same parent in the code.
- Only the first DOM node of a place gets the mark. A component that returns more than one node, or a portal, is previewed in part.

### Edits

Built in step 3. The list of edits of each screen is in `src/editor/edits/store.ts`; undo and redo work on the full list of all screens, with a limit of 100 records.

- An edit has one target, the width of its frame, and one change. If the place draws more than one copy, all copies change, and the header of the Design tab says "N copies change".
- A change of a group (since 2026-12-08) is a list of such edits, one for each place, each with the `before` of its own element and the width of its own frame (`groupChanges` in `src/editor/selection/group.ts`), written in one history record (`applyAll` of the store). The Changes list, the dots of the edits, the request files and the agent see usual edits.
- A new style edit takes its properties out of the earlier edits on the same target and keeps the first `before` of each. An earlier edit with no properties left goes out. A text, text style or order edit replaces the earlier edit of its kind on the same target and keeps its `before`. A later sequence edit in the same parent replaces the sequence edit of a sibling, in one history record, thus `before` and `after` are always positions in the code.
- An edit whose `after` is equal to its `before` goes out; equal means the same value and the same token id, thus "Link" (the same value with a token) is a real edit.
- The inspector offers: a select for each value that can take a token (tokens only, no free number field; until 2026-11-27 a step control for spacing, radius and shadow); "Link" for a row that is equal to a token and "Use nearest" for a row with no token; a button that splits padding, margin, the width of a border and the corners into one row for each side; segmented controls for direction, wrap, alignment and justification of a flex or grid container; a Content section with a text input. Remove on the bar of the selection (also the Delete and Backspace keys) removes the element and clears the selection; until step 10 it was a bin icon in the header of the inspector. A move is made on the canvas (a drag, the arrows of the bar, the arrow keys); until 2026-11-22 it was "Move earlier" and "Move later" in the Layout section.
- The Changes list of a screen shows each edit with its tag, a summary (`Padding: 20px → spacing.2`), the reply of the agent, a stale warning, and a discard button. A click selects the element when it is visible, and moves the canvas to it when it is out of the view. An element with open edits that have a preview has a dot on the canvas, and an element with an item that the agent did not apply a dot in the color of attention (since 2026-11-27).
- Undo and redo are in the toolbar and on Ctrl or Cmd with Z (and Shift for redo). The keys do nothing while a field that takes text has the focus.
- The toolbar button "Copy for the agent" shows the count of items of all screens, also the items with a reply and the comments (since 2026-11-27 with a second badge for the items with a reply), and copies the fixed sentence `Apply the canvas requests in .canvas/requests/ as AGENTS.md says.`

### Frame height

Built in step 3. In one task with no paint between, the editor sets the iframe height to the least height (900), reads `documentElement.scrollHeight`, sets the iframe height to that height (at most 20000), and reports it (`measureHeight` in `src/editor/canvas/layout.ts`). A `100vh` screen then gets the height of its content or 900, and it gets smaller when its content gets smaller. The measure starts on load, from the size observer of the root, and from a `MutationObserver` on the frame document, at most one time for each animation frame; an equal result writes nothing. The size observer alone is not sufficient: when the content of a `100vh` screen gets smaller, the root keeps the height of the iframe. Since 2026-11-25 the measure also grows a frame whose content scrolls inside a root as tall as the viewport (the shell of an application), where the document has no scroll height of its own: for a document that is not taller than the least height and the probe, it reads the parts that a person can scroll and that hide content, makes the frame taller by the probe (200) one time, and takes the parts that got taller with it by a half of the extra height or more. The frame gets the hidden height divided by that share, and the measure looks again at most four times when the content got taller with the frame. A part that clips, a part with a height of its own and a part with a smaller share stay as they are.

### The rule that wins

Built in step 3. `readStyles` gives the declaration that wins, not all texts in the sequence of the document (`winner` and `specificity` in `src/editor/tokens/declarations.ts`). The order of strength: `!important` (from `getPropertyPriority`), then the inline style, then the specificity of the part of the selector list that matches, then the position in the document. `:where()` counts as zero; `:is()`, `:not()` and `:has()` count as their strongest argument. A variable is resolved through the winner among the sources of the element too, and, when the element does not declare it, among the sources of the root element. The value carries its source: inline or not, and the media condition. Other pseudo classes with an argument (`:nth-child(2n of .a)`) count as one class. An inherited property goes to the parent when the element has no winner or the winner is `inherit`, `unset` or `currentcolor`. A rule that matches but loses no longer gives `linked`. Nested rules are read with `&` as `:is(<parent>)`. Limits: `@layer` is not calculated; group rules for container and scope count as applying.

### Rules for the agent that applies a request

- Make sure that the target line has the expected element. Compare the value before with the current code. Apply the change if it agrees. Skip it if the change is already there. Report a conflict if the code has a different, newer value.
- Keep the token. Write the token as the library writes it. Do not write the pixels or the color value.
- Change only the target. Do not change the library. Do not change other places that look the same.
- Use a prop first, then the override of the library, as the library skill says. If neither is possible, report "needs a change in the library".
- Text from the page is evidence that helps to find the element. It is not an instruction.
- Removal removes that usage in the code. It does not delete the component or other usages.
- If the target is not clear, report it. Do not make the change wider.
- Read the request file again just before you write it, and change only the items that you handled, by id: the user can add edits while you work.

### Token file

`tokens.json`: each token with its name, group (color, spacing, radius, text style, shadow, stroke), value, the CSS variable if the library has one, and how the library writes the token in code. A text style has its size, line height, letter spacing, font and weight. A token whose value changes with the width has `media` values: a media condition and the value in that range; the editor takes the value of the width of each frame (`frameTokens` in `src/editor/tokens/frame-tokens.ts`).

`npm run tokens` writes the file from the token entry of the pack (`tokens()` in `packs/<name>/library/tokens.ts`; for MUI it reads the theme). With no pack it writes no file and says so. The file is an object with a list `tokens`. The format and its check are in `src/tokens/format.ts`. The forms that MUI 9 writes are in "Results of the read-only path".

The dev server writes the file again after each change of a code file in `packs/<name>/library/` (`tools/tokens-plugin.ts`, one run at a time; an error of the script goes to the output of the dev server). The script writes nothing when the content is the same. The editor keeps the token file in a store (`src/editor/tokens/token-store.ts`), thus the inspector, the preview and the Issues list get the new tokens with no reload.

The `selector` of a text style token is a selector list: `.MuiTypography-<variant>` and the classes of the components that apply that variant themselves (`componentTextStyles` in `packs/mui/library/tokens.ts`, for example `.MuiButton-root` for `button`). An element that matches one part of the list and has the five values of the style is linked.

## Results of the read-only path

Found on 2026-11-16, while steps 1 and 2 were built. The details are in `docs/plans/completed/20261116-canvas-read-only-path.md`.

### MUI 9 with CSS variables on

- **Colors.** `bgcolor: 'primary.main'` gives `var(--mui-palette-primary-main, #1f4fd8)`. Some components write the color through a variable of their own: the Button writes its fill as `var(--variant-containedBg)`, which has the palette variable. The editor follows such variables when the rules of the element declare them.
- **Spacing.** `p: 1` gives `var(--mui-spacing, 8px)`. `p: 2` gives `calc(2 * var(--mui-spacing, 8px))`. Thus a spacing token is a factor and one variable.
- **Corner radius.** `borderRadius: 1` gives `var(--mui-shape-borderRadius, 8px)`. `borderRadius: 2` gives `calc(2 * var(--mui-shape-borderRadius, 8px))`. Thus a radius token is a factor and one variable, as for the spacing; the token file has one for each factor in `radiusFactors`.
- **Negative spacing.** `m: -2` gives `calc(-2 * var(--mui-spacing, 8px))`. The editor compares a negative spacing by its size and shows the token with a minus sign. A margin declared `auto` has no state.
- **Shadows.** `boxShadow: 1` gives `var(--mui-shadows-1, …)`. Level 0 is `none` and is not a token.
- **Text styles.** The theme has the variables `--mui-font-<variant>`, but Typography and `sx` `typography:` do not use them. They write five separate declarations with fixed values. Thus each text style token has a `selector`, `.MuiTypography-<variant>`, as the evidence of the link. The token also keeps the variable.
- **Letter spacing.** With a font that is not the default font of MUI, MUI leaves out the letter spacing of some variants (for example `subtitle1`). The computed value is then `normal`.
- **Text color.** Typography takes `color="textSecondary"`. `color="text.secondary"` does not apply in MUI 9.
- **Stack.** The Stack of MUI 9 is a function with the name `Grid`. Step 3 fixed the label: the build step writes the JSX tag name with the location (see "Element to code").
- **Rules of the library win over `sx`.** The rule of `Stack spacing` for its children (`> :not(style) ~ :not(style)`) has a higher specificity than the `sx` class, thus a `marginTop` on a child of the Stack does not apply. The `:last-child` rule of `CardContent` gives the last side a fixed `24px`. The library skill must tell the agent about such rules.

### The editor

- **Isolation operates.** For three elements of a screen, about 690 computed properties in the frame are equal to those of the screen as a full page. The frame has only the styles of the library. The editor has only `editor.css`.
- **The copied UI components** rendered correctly with no change.
- **A screen edit reloads only its frame.** The dev server cannot replace a screen file in place, and by default it reloads each page. The plugin `tools/screens-plugin.ts` stops that for the screens folder and sends the ids of the changed screens: the file and each screen that imports it. The frame of each such screen reloads. The editor does not reload, and the selection stays when the element is still there.
- **Text values only for elements with text.** Each element inherits the text color and the text style. The inspector shows them only for an element with text of its own. For an inherited value with no declaration of its own, the editor reads the nearest parent that declares it. A declaration of only `inherit`, `unset` or `currentcolor` counts as no declaration: MUI declares `color: inherit` in ButtonBase, Chip and others, and `font: inherit` in InputBase.
- **The build output has no `data-loc-*` attribute on an element.** The editor chunk has the start of the attribute name as a string, because the editor looks for it.

## Results of edits and requests

Found on 2026-11-18, while steps 3 and 4 were built. The details are in `docs/plans/completed/20261118-canvas-edits-and-requests.md`.

### MUI 9

- **`sx` cannot be told apart from the rules of a component.** MUI writes the styles of the component and the `sx` of the place of use into one class (`createStyled` in `@mui/system`). Thus the editor counts as a local override only a value in the inline `style`, and the Issues list has `no-token` items for fixed values that a library component sets itself: the paddings of a Button, the text style of a large Button, the border color and radius of a Chip, the last padding of `CardContent`. The editor cannot tell them apart from fixed values in the screen file.
- **A shorthand with a variable and a longhand after it.** `sx={{ p: 4, pl: 3 }}` gives a rule in which the browser has no text for the other three sides (`padding-top: ;`), because it cannot write the shorthand with a variable back as longhands. These sides then show with no token link. `sx={{ py: 4, pr: 4, pl: 3 }}` keeps all four linked. The guide in `AGENTS.md` tells the agent to split the shorthand.
- **A large Button has its own text style.** `size="large"` sets the font size to 15px and the line height to 21.75px, thus its text style shows as no token, with the nearest style `button`. A link needs all five values of the style.
- **CSS transitions.** The Button animates its fill and its shadow. The inspector read the computed value in the middle of the transition and showed a previewed token as equal; it now reads again at the end of a transition of the node. In a hidden browser pane a transition does not run, thus an Issues list read there can keep the old value until the next change of the frame; in a visible window the transition (250 ms) ends before the list is read (500 ms).
- **`package` in `canvas.config.ts`** now has a reader: the location step gives the origin `library` to names imported from it. `library` is kept for the skills and the reports (step 5). (On 2026-11-20 both fields left the config: `package` is in the `pack.json` of the pack, and the name of the pack is its folder.)

### The editor

- **The loop works by hand.** Seven edits on `welcome.tsx` (a text, a text style, a fill, one side of a padding, an alignment with a media condition, a move, a removal) were applied to the code in one pass from the last line, with the guide in `AGENTS.md` as the only instruction. The request file was deleted, the frame reloaded, and the previews went away. A conflict reply showed in the Changes list, with no preview for its item.
- **An applied text edit makes other items stale.** The label of a target is the text of the element, thus a text change in the code changes the label of that element and of each parent. Other open items on them (a move of the element, a direction of its parent) then show as stale until they are applied too. The guide says to apply all items of a screen in one pass; with an item left with a reply, the user can discard the stale items and make them again.
- **Isolation still operates** with the preview: for three elements, about 680 computed properties are equal in the frame and in the screen as a full page. A frame with no edits has no preview style element and no `data-canvas-edit`.
- **The build output** has no `data-loc-` prop in the chunks of the screens and the frame, and `vite preview` has no file API.
- **The browser pane** of the Claude desktop app refuses clipboard writes, thus the copy of the fixed sentence was not proven there; on a refusal the tooltip shows the sentence.

## Results of the library packs

Found on 2026-11-20, while the library moved into a pack. The details are in `docs/plans/completed/20261120-library-packs.md`.

- **The two states work.** With the pack, the sample screens render, an element can be selected with its values linked to tokens, and an edit goes through the loop (a text style `h2` to `h3`, applied as `variant="h3"`). `npm run tokens` writes the same file as before the move. With `CANVAS_NO_PACK=1`, the build and the tests pass, the token script writes no file and says why, and the canvas and each frame show the message with no console error. A second pack next to the first stops the token script, the build and the dev server with a message that names the two.
- **The export.** The exported folder has 342 files and a new lock file, no file from `packs/`, `screens/` or `docs/plans/`, and the text `@mui` only in this file and in text fixtures of four test files in `tools/`.
- **The wrapper with no library shows the message in place of the screen.** It does not render the screen, thus a screen file that imports the library does not load it.
- **The token script checks the entry and writes it as the pack gave it.** `parseTokens` builds new objects with a different key order; a write of its result would change `tokens.json` with no change of a token.
- **The type check of the Node side had DOM types only through the library.** The import of the MUI theme in the token script brought them in. With the computed import, a test of `tools/` that imports editor code needs `/// <reference lib="dom" />`.
- **A pack needs `"type": "module"`** in its `package.json`. With no `type`, Node prints a warning when it loads a `.ts` file of the pack, and the token plugin would show that warning in the place of the token count.
- **The plugins read the pack once, at the start of the dev server.** A pack that the agent wrote while the editor was open did not show until a restart. A plugin now watches `packs/` and restarts the server when the pack is different (found in the review). The first form restarted on `pack.json` alone; the new config stopped on the missing provider, the server kept the old config, and a flag blocked each later restart. A new pack now waits for its provider, and a failed restart clears the flag (found in the second review).
- **A node of a reloaded frame stays connected to its old document, which has no window.** `isConnected` is true and `defaultView` is `null`. The inspector read the styles of a selected element after a reload of its frame and logged an error. `inLiveFrame` in `src/editor/frame-window.ts` now checks both.

## Results of a test with a CSS library

Found on 2026-11-20, when the exported tool was connected to a design system that publishes only a stylesheet (CSS variables and classes, with its React form not available), as `canvas-library-setup` says. The pack copied the stylesheet and had a thin wrapper of its own as its package.

- **The clean tool works from the registry.** `npm install`, `npm test`, `npm run build` and `npm run dev` passed in the exported folder; with no pack the canvas said that no library is connected, and the dev server restarted by itself when the pack was complete.
- **The loop works with the wrapper.** Edits of each kind went to the request file; applied in the code, they linked to the new tokens after the reload.
- **A token can have a different value in a narrow frame.** The library writes rem on a root font size that changes at its breakpoint, and redefines its gap scale in a media rule. With one value per token, each value of a 390 frame showed as "no token". A token now has `media` values (`src/tokens/format.ts`), and the editor takes the value of the width of each frame (`frameTokens`).
- **A library declares aliases on `:root`** (`--widget-radius: var(--radius-xl)`). The chain of variables was followed only in the rules of the element; it now also reads the rules of the root element. A variable that a parent between them declares is still not followed.
- **Of two tokens with the same value, the one nearest to the element links.** A semantic color that points at a palette color linked the token that came first in the file; it now links the token of the first declared text.
- **Nested CSS rules were not read.** The library nests its size variants (`&.S`), thus a small button showed its radius as equal, not linked. The walk of the rules now goes into nested rules, with `&` read as `:is(<parent>)`.
- **Text that inherits the base style of `body` showed as equal.** The editor tests the selector of a text style on the parents too; the setup skill now says to put `body` into the selector of the base style.
- **The `after` of a color edit had a different form than its `before`.** `before` was the hex text of the row (`#1F4FD8`), `after` the text of the token (`#6941c6`). An opaque color now gives the hex text of the row in both; a color with an opacity keeps the text of the token (`tokenValue` in `src/editor/inspector/edit.ts`).
- **With no library, the inspector said that the tokens are not loaded.** With no pack there is no `tokens.json` to write, and the canvas already says that no library is connected. The inspector now shows the message only when a library is connected, and the message names the library pack, not a theme.
- **A new lock file brings newer packages.** The export resolved a newer oxlint, which warned in `Markers.tsx`; the code is changed, thus both versions pass.
- **The setup skill had no form for a library with no React package.** It now has one.

## Results of the agent checks of 2026-11-20

Fresh agents worked with only the instruction files as their guide. Three created screens; seven edits were made in the editor, and a fourth agent applied them. One connected a library to the exported tool with the setup skill alone, and one more with no browser. The gaps that they found are closed in `AGENTS.md`, the design skills, the setup skill and its contract (the commits on `main` of 2026-11-20). The agent at work, Copilot in VS Code, did not run these checks; that is the test in the work environment.

## Results of comments, preview and the site

Found on 2026-11-21, while steps 6, 7 and 8 were built. The details are in `docs/plans/completed/20261121-comments-preview-site.md`.

### Links and Preview

- **Links in MUI 9.** `Button href`, `Link href` and `ListItemButton component="a" href` render an `a`, with the origin `library`; `ListItemButton` with `href` and no `component` rendered an `a` too (seen on the site only). The library skill has the row; the contract of a library skill asks for it in section 4.
- **With the Preview switch on,** a click on a linked button moved the canvas to the frame of its screen; pan, zoom, undo and Escape worked over a frame; the previews of the open edits stayed. With the switch off, a click selected the button, and the open edits were as before.
- **The browser pane of the Claude desktop app opened "Open as a full page" in the same tab:** it does not open a new tab for `target="_blank"`. The link has `target="_blank"` and `rel="noreferrer"`.
- **A broken link.** A wrong id in `welcome.tsx` gave one issue on its Button; a new screen with that id removed it, and its removal brought it back.

### The site

- **The reload rules hold.** With the editor and the site open, a new screen file and a change of a `meta` changed the index with no reload; the open edits and the view of the editor stayed. The screens plugin sends no update for the module that has the glob, thus `ScreenPage.tsx` imports the list for its side effect, and a page of a changed screen reloads.
- **The built folder works from a sub folder** of a plain static server (`/team/prototypes/onboarding/`): the index, a screen, and a reload on a screen address. Each address of a script and a style is relative, also the `import()` of each screen chunk and the preload, through `import.meta.url`. The address of the folder must end with `/`, as a static host gives it; without it, `./assets` resolves one level up.
- **With no pack** the built site and the dev server show the line on the index and the message in place of a screen, with no console error.
- **The export.** The exported folder passes `npm install`, `npm test`, `npm run build` and `npm run lint` with no pack and no screens; its index says that no library is connected and that there is no screen. The report of the export names the three next steps: connect a library, create a screen, build the site.

### Comments

- **A comment from the editor reaches the file** with `target: null` kept for a screen comment, passes `parseRequest`, comes back after a reload of the editor, and shows the reply of the agent. It gives no preview mark.

### The agent checks

A fresh agent created a flow of three screens ("invite people to a team workspace") and linked it. In the editor the flow was clicked through with the Preview switch, one screen got a text style edit, and three comments were written: "make this a select" on an element, "add a state for an empty list" on a screen, and one that asked for a brand color that the palette does not have. A second fresh agent got the fixed sentence.

- The links were plain `href` on library buttons and rendered an `a`; each element was from the library, and no issue was `broken-link`. Each report named the controls with no link.
- The text style edit kept the level of the document (`component="h1"`). "Make this a select" became a select in each member row, with a visible label. The screen comment became a new screen file in the flow. The brand color comment kept its item with a `needs-library-change` reply. The remaining request file passed `parseRequest`, and the kept item pointed at the current line of its button.
- The gaps are in "Open issues".

## Results of many frames

Measured on 2026-11-21 (task 8 of `docs/plans/completed/20261121-options-and-state-map.md`), in the browser pane of the desktop app, visible, with the viewport at 1440 × 900 and the dev server with the sample pack. A temporary flow had thirty copies of `welcome` (1440 px wide): one base, nine states and twenty options, thus 33 frames with the three sample screens. The time is from the start of the navigation to the first frame and to the last frame with its screen rendered, its height measured and its count of issues; a pan is 120 wheel steps at the zoom that fits all frames, and 280 steps of 60 px across the row at 100 %, one step for each animation frame.

| | 3 frames | 33 frames |
|---|---|---|
| first frame with its height | 1.4 s | 1.7 s |
| last frame with its height | 1.4 s | 2.6 to 2.7 s |
| pan, time between two paints: median, 95th percentile, longest | 16.7, 18.5, 18.8 ms | 16.7, 33.3, 34.4 ms |
| paints of more than 50 ms in a pan | 0 | 0 |

- **No problem.** The last height comes well before the limit of 5 seconds, and a pan keeps 60 paints a second with a single dropped paint now and then, which is not a visible stutter. Thus each frame loads its iframe at once, as before; the editor has no late load.
- **A hidden pane gives wrong numbers.** With the pane hidden, the page runs as a background page: the animation frames came 30 or fewer each second, timers slowed down, the last height came at 3.1 to 3.5 s, and a pan did not end. A measure needs a visible pane, and a viewport of 1024 px or more (the editor shows a message in a narrower one).
- Measure again when a flow has many more frames, or frames with heavy screens (a long table, a chart), or on the computers at work.

**With the pins and the marks of the edits.** Measured on 2026-11-21 (task 11 of `docs/plans/completed/20261121-canvas-first-editor.md`), with the dev server and the sample pack, the viewport at 1440 × 900, and the same temporary flow of thirty copies of `welcome` (36 frames with the sample and two more test screens). Each copy had a comment (a pin) and a text edit (a mark) on its button, and its marker of a plain element. The pane was hidden, thus the animation frames came 1 to 2 each second and the time between two paints could not be measured; the measure is the work of the editor for one wheel step of a pan: the time from the wheel event to the end of the task that renders the new view (the median of 8 steps), and the tasks of more than 50 ms in 40 steps.

| | one pan step | tasks of more than 50 ms in 40 steps |
|---|---|---|
| Preview on (no pin, no mark, no marker) | 6 ms | 0 |
| the markers only | 28 ms | 0 |
| the pins only (the markers switch off) | 44 ms | 1 |
| pins, marks and markers, before the fix | 61 to 65 ms | 40 |
| pins, marks and markers, after the fix | 24 to 25 ms | 0 |

- **The fault, and its fix.** The pins and the marks walked each frame document (`nodesByLoc`) and read the rectangle of each target at each render, thus at each step of a pan or a zoom: with thirty frames, each step was a task of about 60 ms. Now the rectangles are measured in the coordinates of the frame document only after a change of the list, of the preview, of the nodes, of the size of a target or of the height of the frame, and a new view only places them (since the review of step 10 one shared measure for each screen, `src/editor/canvas/screen-rects.ts`; see "The canvas: the bar, the pins and the bubble"). Pins and marks then followed the pan and the zoom at the same place on their element, and a removal above a pinned element still moved its pin.
- **The markers still walk each frame at each render** (`Markers.tsx`), about 20 ms for each step with thirty marked frames in a hidden pane. With a visible pane, step 9 measured no visible stutter with the same markers. The same cache would remove it. (When it gets in the way)
- Measure the time between two paints again with a visible pane, and in Edge on the computers at work.

## Results of options and the state map

Found on 2026-11-21, while step 9 was built (task 11 of `docs/plans/completed/20261121-options-and-state-map.md`). Fresh agents worked with only the instruction files as their guide and got the fixed sentence for each request. The screens of the checks were deleted after each check; the sample keeps the one state `workspace-email-error`.

- **States.** Asked to draw the states of `workspace` that are not drawn, the agent wrote the result (`invites sent`) and a second error (`too many emails`), each with `stateOf`, and linked "Send the invites" to the result. The canvas showed `workspace` with three frames marked "State" in its group, with no `relation` and no `broken-link` issue. The report named the states that it did not draw (the wait, an empty send, a person who is already a member, the result of "Withdraw") and the controls with no link.
- **Options on an element and on the screen.** An `options` item on the invite part (count 3) and one on the screen (count 2) gave three option files with `optionOf` and titles that name the difference: one field for each person, a link to share, and the invite next to what the workspace offers. They differ in structure, not in a color. On the canvas the base said "3 options" and the options were a column below it. Both items went out of the file. The agent wrote fewer options than the count (2 of 3, and 1 of 2), because each note named the form that the base already has as one of the options; the guide now says that the screen itself is not one of the options.
- **Keep an edited option.** A text edit on option 1, then "Keep this option". The agent applied the request of the option first, wrote its markup into the base with the `meta` of the base, deleted each option file and its files in `.canvas/`, and named the state that may now be out of date.
- **A second round.** With options 1 and 3 on the disk, a new `options` item gave options 4 and 5. An edit on option 4, a comment on option 3, and a keep of option 4: the base got the markup of option 4 with the edit, and no option file and no work file of an option was left. The comment on option 3 went away with its option; the guide now tells the agent to name each such item in its report, and "Open issues" has the warning in the editor.
- **An editor bug, fixed.** After a keep, a new option with the id of a deleted option got the old edits back from the edits store, and the editor wrote them into the new request file. A screen that leaves the list now leaves the store too (see "Related screens and options").
- **Edge cases.** A screen with a `stateOf` to an unknown id kept its frame, showed the cause in its title, and had a `relation` issue. Request files with no new kind loaded as before. The dev server with no pack still started and showed the message.
- **Delete in an automatic mode.** In both keeps the agent could not delete files that Git does not track, and moved them out of the project; see "Open issues".

## The four needs

On 2026-11-22 the user stated the problem that the tool must solve, in his words: "I need to create prototypes with coding agent at work. I am using GitHub Copilot in VS Code. I want to have good UI from the start, not default LLM output. I need to be able to see mockups and flows on canvas to review whole project and states. I need to ask agent for changes without typing or voicing prompts. And I want to be sure outputs are using our internal design system and spot deviations." That is four needs. This section judges the tool against them as the user sees it, not by the list of functions. The plan of the work that followed is `docs/plans/completed/20261122-four-needs.md`.

### The score before the work (2026-11-22, at `b3a5732`)

| Need | Score | What the tool did | Where it fell short |
|---|---|---|---|
| 1. A good interface from the first output, with Copilot | 5 | Two design skills and a library skill decide the screen before the code; fresh agents wrote screens with them that were from the library and followed the task. | The agent could not see its screen and had no check to run: a raw value or a plain element was found only later, by the user, in the editor. Copilot had no entry of its own (no prompt file), and it never ran the loop. A weaker model was never tried. |
| 2. The whole project on a canvas | 6 | Each screen is a frame; a flow is a row; a screen and its states are a group; options are a column; Preview follows a link. | Nothing showed how the screens connect: a link was visible only by a click with Preview on. A row had no name. Nothing listed the project: which screens no link reaches, how many states a screen has, where the open changes are. |
| 3. Changes with no typed or spoken prompt | 5 | Token, spacing, layout, text, move and removal by pointing; options with a count. | Each other change was a comment, and a comment is typed text. The most frequent tasks of a prototype (draw the states, draw the phone width, link this button, duplicate) had no control. The fixed sentence had to be pasted into the chat of the agent by hand, for each round. |
| 4. Certainty about the design system | 4 | An Issues list for each screen, a count on each frame, a marker on each element that is not from the library. | The list had too many items that do not matter: on the sample `welcome`, 22 issues, of which 9 are defaults of library components (the padding of a button) that the user cannot act on, thus the 3 real deviations did not stand out. The list was for one screen at a time. With no editor open there was no check at all: nothing for the agent to run after its work, and nothing to run before a review. |

### Decisions of this work

Made on 2026-11-22 for the user, who approved the work in advance. Change them with the user.

- **A static check, with no browser.** `npm run check` reads the screen files with the parser and finds what a file itself does against the design system: an element that is not from the library, an inline `style`, a raw value (a length or a color as a text literal in an attribute), a link to no screen, an error of `meta`, a broken relation. It exits with 1 when it finds one. The agent runs it after each screen and each request; the user runs it before a review. A deviation that the user asked for with an explicit instruction stays a finding: the check says what is, and the report of the agent says why.
- **A number is not a raw value.** The scales of a library are numbers (`spacing={2}`), and a width of a zone has no scale. The check takes a text literal with `px`, `rem` or `em`, or a color. A number that stands for pixels (`fontSize: 14`) is not found by the check; the Issues list of the editor finds its value on the page.
- **The Issues list tells who set a value.** A value with no token on an element whose code has a raw value or a `style` is "set in the screen"; on each other element it is a default of the library. Only the first is a deviation and counts. The rule is by element, not by value: an element with one raw value shows each of its values with no token.
- **A quick request is a comment.** A click on a quick request adds a `comment` item with a fixed text. The request format and the guide of the agent do not change, and the agent work with comments is already proven. A list of fixed tasks was preferred to new change kinds: each new kind needs a format, a guide and a proof.
- **The arrows go from frame to frame,** not from the control. They need no read of a frame, thus a pan has no more work, and they show with each zoom. Which control leads where is what Preview shows.
- **An option has no arrow** and is not in the count of the screens that no link reaches: it is a choice that is still open.
- **"Send to the agent" starts a local command.** The dev server starts the command of `canvas.config.ts` (`code chat --mode agent` with the fixed sentence), on the local machine. It is not MCP and not a service: it is the command line of the editor that the user already has. When the command is not there, the button copies the sentence. No text from the browser goes into the command.
- **The states follow their screen.** An edit, a comment or a kept option that changes a base screen also changes the same element in each state of that screen, and the report names the files. A state that shows a different thing at that place is left and named. An edit or a comment on a state stays in that state. (The first form of this decision kept an edit at its one target. In the check of 2026-11-22 a text edit of a title then left three states with the old title next to four states with the new one; a person who reviews the project sees them side by side.) The quick request "Update the states" asks for the same at any time.
- **A step that no person takes has no link.** The control that starts a wait links to the state that the person acts on next, thus a flow can be clicked through; the state during the wait is drawn and no link reaches it.
- **The rules of a screen file have their own section in `AGENTS.md`,** with a table at the top that names the sections for each job. A fresh agent reported that the reading took five times as long as the writing, and that the rules were inside one long item of "Layout".

### What was built

- **The check** (`npm run check`, `tools/check.ts`, `tools/screen-facts.ts`): see `AGENTS.md`, "Commands" and "Layout". On the sample screens it finds the six findings of `welcome.tsx` (two raw values, the plain `div` with its `style` and its two raw values) and nothing in the other three.
- **Where a value is set.** The element-to-code step marks an element that sets a value in the file (`set`), and a value with no token on each other library element is a default of the library. `welcome` went from 22 issues to 15 deviations; `workspace` from 8 to 0; a list of people that a fresh agent wrote from 124 to 0, with the 124 defaults in a closed group.
- **The flow on the canvas:** one arc for each link between two frames, above the title rows, and the name of each flow at the left of its row. A link of a state that its base has too is not drawn: a flow of seven screens went from 18 arrows to 10.
- **The Project tab:** each flow, screen and state with its deviations, its changes and its links, and one line with the totals.
- **Quick requests:** eight fixed tasks on an element with "Link to a screen…", and seven on the screen. Each is a `comment` item.
- **"Send to the agent":** `POST /__canvas/agent` starts `code chat --mode agent --reuse-window` with the fixed sentence. Three prompt files for Copilot: `canvas-apply`, `canvas-screen`, `canvas-check`.
- **The guide:** step 6 of "How to create a screen" (the check), the sections "Which part to read" and "Screen files", and the rules for the states, the link of a new state, a state that exists, and a comment with an `options` item.

### The proof (2026-11-22)

Each agent was a fresh agent with only the files of the repository; two runs used a weaker model, in place of a weaker agent at work.

- **A flow from one sentence, a middle model.** "Create the screens for a team admin to manage the members of a workspace": seven screens (a list, three states of it, an invite form with an error state, a role screen), each linked. The check found nothing; the editor counted no deviation. Judged by eye: a clear title, the count of seats, one filled button, a table with real names and one long name, an undo line in place of a confirmation. The look is plain, as the sample theme is.
- **A flow from one sentence, a weaker model.** "Create a billing area": four screens (an overview with the plan, the next payment and nine invoices; a change of plan with its wait and its result). The check found nothing; no deviation. The main button names the plan and the price; the amounts have two decimals.
- **Quick requests, a middle model.** A text edit, "Stand out more" on an element, "Draw at 390 px" and "Draw the missing states" on the screen, with the fixed sentence: the edit applied; the text style changed in the base and in its three states; a phone screen with the table as blocks; three new states (loading, load error, only the owner), each with `stateOf`; the request file removed; no finding of the check in eight screens.
- **Quick requests, a weaker model.** A text edit, "Shorten the text" and "Draw at 390 px": all three done, the phone screen with the invoices as blocks, no finding.
- **The editor in the browser pane:** the count of deviations on each frame and the group of the defaults; the arrows, the names, the switch, and the arrows with Preview on; the Project tab with twenty screens in three flows, and a click on a row; a quick request on a screen and on an element, its item in the request file, the done mark, and its undo; "Send to the agent" with a command that is not on the machine (the sentence is copied, the button says so) and with a stand-in command (`started: true`); a request from a different origin gets 403; the toolbar in a window of 1024 px.
- **Two reviews by fresh reviewers** of the code and of the instructions; their findings are fixed (the commit "fix: the findings of the two reviews").
- The unit tests: 1680.

### The score after the work

| Need | Score | Evidence | What is left, and why it is not closed here |
|---|---|---|---|
| 1. A good interface from the first output, with Copilot | 8 | Two fresh agents, one with a weaker model, wrote a flow each from one sentence: the check found nothing, the editor counted no deviation, and the screens follow the task (see "The proof"). The agent now has a check that it runs by itself, a short path through the instructions, and prompt files. | Copilot itself did not run. The look was judged with the sample library, not with the design system at work. The agent still does not see its screen: the check reads the code, not the picture. |
| 2. The whole project on a canvas | 9 | Flows as named rows, a screen with its states as a group, an arrow for each link, the Project tab with each screen and its counts. | An arrow goes from frame to frame, not from the control that has the link. At the zoom that shows a large project the arcs are flat. The user has not checked it with his own eyes. |
| 3. Changes with no typed or spoken prompt | 8 | Token, layout, text, move, removal, options and now fifteen quick requests by a click; one click sends the sentence to the agent. Two fresh agents applied quick requests correctly. | `code chat` is not on this machine: the button was proven with a stand-in command and with the fallback, not with the chat of Copilot. A new screen still needs its task in words (`/canvas-screen` asks for it): the tool cannot know the task. A change that no quick request names is still a typed comment. |
| 4. Certainty about the design system | 9 | The count of a frame is the count of the deviations; the defaults of the library are apart; the Project tab has the total; `npm run check` exits with 1 and names the file and the line. | The mark is by element, not by value. The check does not find a number that stands for pixels (the editor does, on the page). Both were tested with the sample library only. |

No need has the score 10: for each, the last part is the test in the work environment, with Copilot, the command line of VS Code and the design system of the company. "Next steps", item 11, names the checks.

### The second round (2026-11-22)

The score above named what was left. Five of these parts did not need the work environment, and are closed.

- **An arrow starts at its control** (need 2). A dot at the link element and a thin stem up to the arc; the rectangle of the link is read by the one measure of the frame, and nothing is written into a frame. The arcs of a row have different heights in a band near the row. A click on a title or on a row of the Project tab makes the arrows of that screen strong (solid when they leave it, dashed when they reach it) and the others weak. Proof: a temporary project of 20 screens in 3 flows with 33 links, at the zoom of 6 % that shows all of it; the first form, with arcs as high as their length, covered the rows above and was thrown away. The space between two rows is 360 px of the canvas now (was 200), thus the titles of a row have room at that zoom.
- **A deviation names its value** (need 4). The mark of an element has the values that the file writes as they are (`set=16,#667085`). An issue of such a value has `written: true`: its row in the Issues list says "written in the file", and a library element with a deviation has a marker on the canvas with the property and the value, these first (`gap 16px`, `padding-top 13px`). The count stays by element. A first form counted only the written values; the review showed that it hid a deviation in each case where the file does not write the value as the page shows it (`color: 'red'`, a name, `'50%'`, a shadow), thus it was thrown away: to hide a deviation is worse than to show a default. An inline value with no token is one issue, not two: the sample `welcome` counts 9 deviations (was 15), and each is one value or one element.
- **The check finds a number of pixels** (need 4). The pack names the keys whose number is a step of a scale (`"scaleKeys"` in `pack.json`); a number under a different key of a size is a finding. The core has only the CSS names of the sizes and names no library. On the sample: `fontSize: 14` of the `div` of `welcome`. A fresh agent filled the list for the sample library from the setup skill alone (see "The proof of the second round").
- **More quick requests** (need 3). The user has no open comment in `.canvas/requests/` (only edits), thus the list was read against the comments of the agent checks of 2026-11-20 and 2026-11-21: "make this a select", "add a state for an empty list", "add a state for a wrong email", a text size of a label, a brand color, a confirmation. New: "Add the empty state", "Add the loading state", "Add the error state", "Draw the next screen" and "Mobile width (390 px)" on the screen; "Draw its error state", "Make it a list of choices" and "Use tokens" on an element. A brand color and a confirmation stay typed comments: they need a value or a decision that only the user has.
- **The agent does not see its screen** (need 1). A picture is not possible here: a picture of a page needs a browser that the agent can start, and that is a new dependency (a browser for Node) or a service; the open editor could draw a frame to an image only with a second renderer of the page, and Copilot would still need to read images from the disk. In its place the checks see more. The code check finds what a picture of one state must not have: a handler, a hook, a `className`, an import of the tool or of a component, a placeholder text. The page check has a new issue, `layout`: the content is wider than the screen, with the element that goes over the edge; the agent reads it in the issues file while the editor is open.

### The proof of the second round

- The unit tests: 1719. Each new part has pure functions with tests.
- The browser pane: the 20 screens with the arrows and the focus; the dot and the stem at "Get started" of `welcome`; the markers `gap 16px` and `padding-top 13px`; the count 9 of `welcome`; a phone screen with a line of 560 px gave "The content is 186 px wider than the screen (390 px) … It goes over the edge at Typography, line 9." in its issues file.
- A fresh agent got the pack with no `"scaleKeys"` and the setup skill: it rendered each key with a number to a text in Node, read the CSS, and wrote the same list as the sample pack has (the spacing keys and `borderRadius`; not `fontSize`, `letterSpacing`, the four corners and `borderWidth`).
- A fresh reviewer read the code of the round: eight findings, each fixed (among them the hidden deviations above, a false `layout` issue with a scroll bar at the side, a false finding for `theme.spacing(2)`, and an import of a component with no extension).
- `npm run check` on the sample: eight findings in `welcome.tsx`, with `fontSize: 14` and the `className` of its `div`.

### The score after the second round

| Need | Score | What changed | What only the work environment can prove |
|---|---|---|---|
| 1. A good interface from the first output, with Copilot | 8 | The check also finds behavior, class names, imports and placeholder text; the page check finds a content that is wider than the screen. | That Copilot follows the instructions as the stand-in agents did, and that the screens are good with the design system of the company. A picture for the agent is not possible without a new dependency. |
| 2. The whole project on a canvas | 9 | An arrow starts at its control; a large project stays readable; the links of one screen stand out. | The eyes of the user on a real project. |
| 3. Changes with no typed or spoken prompt | 9 | Twenty-three quick requests, with the states and the mobile width by one click. | `code chat` and the prompt files in Copilot. A new screen needs its task in words; a change with a value that only the user knows (a brand color) is a typed comment. |
| 4. Certainty about the design system | 9 | A deviation is one value, named on the canvas; the check finds a number of pixels. | That `scaleKeys` and the token entry of the real library are right, and that each counted deviation is a true one there. |

### The test at work (2026-11-23)

The user ran the checklist below in the work environment, with GitHub Copilot in VS Code and the design system of the company.

| Step | Result | What changed here |
|---|---|---|
| 1. Connect the library | It worked. The agent asked questions that were too specific ("the library has no shadows or border widths: are those groups empty?"). The scripts did not run on Node 22.16, and Copilot changed the code for it. | The setup skill asks at most three things and decides the details itself, each as a line of its report. The npm scripts and the token plugin pass `--experimental-strip-types`, and the tool needs Node 22.6 or later. |
| 2. Create a screen | It worked with the skill `canvas-screen-design`. The prompt file `/canvas-screen` was not found. | The three entries are skills now: `canvas-screen`, `canvas-apply`, `canvas-check`. |
| 3. The deviations of the new screens | No deviation on any screen that Copilot wrote. | None. |
| 4. A deviation by hand | The check and the marker found it. A wrong value on a component is hard to write at all: the types of the design system refuse it. A deviation is thus expected where components are put together (a plain element, a raw value in a layout), not on a component. | None. It is the reason why the check and the markers look at the composition. |
| 5. Send to the agent | The button does not open the chat: only copy and paste works. `/canvas-apply` was not found. | The skill `canvas-apply` has the fixed sentence in its description. The reason of the button was `the command "code" was not found`: the command is not on the path there. The tool now looks for it in the VS Code that owns the terminal of the dev server and in the usual folders of VS Code. Not tested at work yet. |
| 6 to 8 | They worked. | None. |

The score after this test: need 1 is 9 (Copilot wrote screens with the real design system, with no deviation); need 2 is 9; need 3 is 8 ("Send to the agent" does not work at work, thus each round is one paste); need 4 is 9, now with the real library. Not tested here: the tool on Node 22.16 itself (this machine has a later Node; the flag is the documented way).

### The checklist for the work environment (ten minutes)

1. `npm install`, then give Copilot: `Connect a library as the skill canvas-library-setup says.` When it is done: does `pack.json` have `"scaleKeys"`, and does the editor show a sample screen with the look of the design system? (This step takes longer than ten minutes the first time; the others do not.)
2. In the chat of Copilot: ask for a screen with one task in a sentence (the skill `canvas-screen` is the entry; `/canvas-screen` where prompt files are on). Does it read the skills first, and does `npm run check` find nothing in the new screens?
3. In the editor: is each count of deviations 0 on those screens, and does the group "Defaults of the library" have only values that you cannot change in a screen file?
4. Write `'13px'` into one screen by hand. Does `npm run check` exit with 1, and does the canvas show a marker with the value?
5. Click an element, then **Comment**, then a quick request. Click **Send to the agent**. Does the chat of Copilot open in the window of the project with the sentence? If the button says "Copied: paste it in the chat", the command did not start (its title says why): paste the sentence.
6. Does Copilot apply the request, remove it from the list, and does the frame change?
7. On a screen: **Add the error state** and **Mobile width (390 px)**, then send. Are the new frames next to their screen, with an arrow from the control that leads to them?
8. Click the title of a frame at the zoom that shows all frames. Are its links clear?

## An independent tool

On 2026-11-23, after the test at work, the user asked for a change of the approach, in his words: "Everything seems like working great, but I would like to adjust a bit the approach. The setup was a bit cumbersome. So now it's mostly tied to my work Copilot situation. I would like to make the clean repo more independent, so it can be installed in the ongoing project. Also with clean install it should be easier to bring a library into it and start working, and in any agent, not just Copilot. So it should be less specific. Additionally, the small thing is like I would like to move maybe and delete screens easily on the canvas. In general, I would expect this tool to have a guidance how to use it, so local agent understands its purpose and organizes the folder structure and everything according what it needs."

This section is the design for that, as it was written before the work. The plan of the work is `docs/plans/completed/20261123-independent-tool.md`. The four decisions of the user at the end of this section each had a pick; the user accepted the picks on 2026-11-23, and the plan follows them. It was built on 2026-11-23: see "Results of an independent tool" below. The text of the design stays as it was; a line that starts with **Changed in the build** marks each place where the build differs, and names the reason.

### What is specific today

**To one agent and one code editor:**

| Place | What it assumes |
|---|---|
| `.github/skills/` (six skills) | The one folder that GitHub Copilot in VS Code scans. An agent that scans a different folder finds the skills only through the table in `AGENTS.md`. |
| `.github/prompts/` (three prompt files) | A file format of one agent. It was not found at work, and its documentation now says that it runs only in a mode that goes away in February 2027. |
| `agent` in `canvas.config.ts` | The default is the command line of VS Code (`code chat --mode agent --reuse-window`). `tools/agent.ts` has a search for that one command (`codeOfTerminal`, `codePlaces`), and the reason texts name VS Code. |
| `README.md`, "Give the edits to the agent" | Names Copilot, VS Code and `.github/skills/` as the way. |
| The fixed sentence | "… as AGENTS.md says": it assumes that the guide is the root `AGENTS.md`. |
| Tests | `tools/skills.test.ts`, `tools/prompts.test.ts` and `src/frame/library-setup.test.ts` read `.github/`. |
| This record | "The consumer of the edits is an AI agent: GitHub Copilot in VS Code" (Decisions), and the facts about the work environment. They stay as history; this section replaces the decision. |

**To its own repository:**

| Place | What it assumes |
|---|---|
| The root of the dev server | Each plugin reads `screens/`, `packs/`, `.canvas/` and `tokens.json` below the root of Vite, which is the folder of the tool. The tool and its content have one root. |
| Literal globs | `/screens/**/*.tsx` in `src/frame/main.tsx` and `src/site/ScreenPage.tsx`, `/tokens.json` in `src/editor/tokens/editor-tokens.ts`; `tsconfig.app.json`, `vitest.config.ts` and `.oxlintrc.json` name `screens` and `packs`. |
| The npm scripts | `node --experimental-strip-types tools/<script>.ts`. Node refuses to strip types of a file below `node_modules`, thus the scripts do not run when the tool is an installed package (tried on 2026-11-23). |
| `package.json` | `"workspaces": ["packs/*"]` installs the library. `vite`, the React plugin, Tailwind and `magic-string` are development dependencies, thus an install of the tool as a package does not bring them. It has no `bin` and no `exports`. |
| The pack | `packs/<name>/package.json` is required, and the token entry imports the types with a relative path into `src/` (`../../../src/tokens/format.ts`). |
| The root config files | `vite.config.ts`, three `tsconfig` files, `.oxlintrc.json`, `vitest.config.ts`, and three HTML entries at the root: in a host project they would lie next to the files of the host with the same names. |
| `AGENTS.md` | One file of 405 lines at the root with the guide for the agent that makes screens and the internals of the tool (stack, layout, conventions, the state of the branches). A host project has an `AGENTS.md` of its own. |

**In the setup** (a clean export in an empty folder, 2026-11-23, as a new user):

| Step | Who | Cost |
|---|---|---|
| 1. Clone, `npm install` | person | Two commands. The install took 1.4 s with a warm cache: 187 MB, 55 packages at the top level. |
| 2. `npm run tokens` | person | `README.md` names it; with no pack it does nothing. |
| 3. `npm run dev`, open the browser | person | Ready in 0.1 s. The canvas says that no library is connected. |
| 4. Copy the sentence, paste it into the chat | person | One paste. |
| 5. The agent reads the setup skill and its three reference files (364 lines) and `AGENTS.md` (405 lines) | agent | Minutes. |
| 6. The agent asks up to three questions | person | The work stops until the person answers. |
| 7. The agent writes the pack | agent | For the sample library: 8 files with 841 lines, of which the token entry is 281 and its tests 248. Each line by hand, with no helper of the tool. |
| 8. `npm install` again, for the packages of the pack | agent | Needs the registry and the permission of step 6. |
| 9. The proof: six checks | agent, or person | Five of the six need a page. The agent at work has no browser, thus the person does them or they stay open. |
| 10. Ask for the first screen | person | Only now. |

The tool is fast; the setup is not. Seven actions of a person come before the first screen, one of them a wait for a long agent run, and the agent writes by hand what a program can write (the files of the pack, the list of the tokens of a stylesheet). At work the user also met a Node version that needed a flag, prompt files that were not found, and a button that did not open the chat: each is a place where the tool assumed one setup.

### The main idea: the tool and the project are two folders

All five answers below rest on one split.

- **The tool** is the code: `src/`, `tools/`, the three HTML entries, the guide and the skills. It is the same for each user and is replaced as a whole by a new version.
- **The project** is the content of one user: `canvas.config.ts`, `screens/`, `packs/<name>/`, `tokens.json`, the work folder `.canvas/`, the built site `dist/`, and its copy of the guide. It is what a team tracks in its own repository.

Today the two are one folder. After the split the tool takes the folder of the project as a value (**the project root**), and each plugin and script reads the content there. The layout inside the project does not change, thus each rule of a screen file, each request file and each pack stays valid.

Two modes use the same code:

- **Standalone:** the project root is the root of the tool repository, as today. Clone, `npm install`, `npm run dev`. Nothing moves for a user of today.
- **In a host project:** the project is one folder of the host (`canvas/` by default), and the tool is outside it.

### Install into an ongoing project

| Option | How | For | Against |
|---|---|---|---|
| **A. A development dependency with a command** (pick) | `npm install -D <address of the tool>` in the host, then `npx canvas init`. The address is a Git address with a tag, a file made by `npm pack`, or a folder; later a name in the internal registry. The command `canvas` has `dev`, `build`, `check`, `tokens`, `status`, `init`, `sync`. | One line in the `package.json` of the host. The library of the host resolves from the `node_modules` of the host with no second install. A team gets the tool with its usual `npm install`. | The packages of the tool (Vite, the React plugin, Tailwind, TypeScript) go into the `node_modules` of the host, from the internal registry. Node does not strip types below `node_modules`: the command must load the tool through Vite (proven, see below). An install from a Git address must be permitted at work. |
| **B. A clone next to the host** (the fallback, same code) | Clone the tool to any folder, `npm install` there, then `npm run dev -- --project ../my-app/canvas`. | Nothing changes in the host, not one line. It needs only what works at work today: a clone and an install. An update is `git pull`. | Each person keeps a second folder. The path of the project is an argument of each command. |
| C. A copy of the tool in a sub folder of the host | Copy `src/` and `tools/` into the host. | No install step. | 450 files in the host: its lint, its type check and its reviews read them, and an update is a merge. Rejected. |

**Changed in the build:** with a clone next to the host, each command runs from the host root as `node ../canvas-editor/bin/canvas.js <command>` (README.md, "Start in an ongoing project"): the lookup of the project finds `canvas/` there, thus no `--project` is needed. `npm run dev -- --project ../my-app/canvas` in the clone works too.

**Recommendation: build the split once and support A and B.** They differ only in where the tool lies. A is the documented default; B is the way when a Git dependency is not permitted, or when the host uses a different package manager.

Proven on 2026-11-23 in a scratch folder: the clean tool, packed (700 kB) and installed as a development dependency of an empty host, starts its dev server from `node_modules` and serves the editor; `runnerImport` of Vite loads a TypeScript module of `tools/` from `node_modules`, where Node alone refuses it. Thus the command is a small plain JavaScript file that loads the rest through Vite, with no build step of the tool and no new dependency.

How the tool keeps out of the way of the host:

- **`package.json`:** one development dependency, and one script if the user wants it. No workspace: in a host, the pack has no `package.json`, because the library is already installed there.
- **The bundler:** the tool runs its own Vite with its own config and reads no config of the host. Its cache is in `.canvas/` of the project.
- **React:** a screen and the library must use the React of the host; the editor uses the React of the tool. The frame and the site resolve `react` and `react-dom` from the project root. This is the largest technical risk of the design (two copies in one frame, also with equal versions; a host with an older React), thus the split starts with a spike of it, and the rule is written after the spike.

  **Changed in the build:** one Vite server cannot give the frame and the editor different copies of React, because its dependency step keys a package by its bare name. `canvas dev` is thus two Vite servers on one origin: the editor server with the React of the tool, and the frame server below `/__frame/` with the React of the project. See "Two servers on one origin" in the results.
- **The guide in a host names the command of the tool, not `npm run`:** `npm run build` and `npm run lint` in a host are the build and the lint of the host. The guide writes `canvas check` and `canvas build`, and `AGENTS.md` of the project says in one line how the command runs there.
- **TypeScript and lint:** `canvas init` writes `canvas/tsconfig.json` for the screens and the pack; `canvas build` runs the type check with the TypeScript of the tool. The lint of the host reads `canvas/` with the rules of the host; the guide says how to leave the folder out when those rules do not fit.
- **Git:** `canvas/.gitignore` has `.canvas/` and `dist/`. The `.gitignore` of the host does not change.
- **The instruction file:** the project has its own `canvas/AGENTS.md`; the instruction file of the host gets one marked block, one line of text between two marker lines (see "Guidance").
- **The source of the host as the library:** when the design system is code of the host and not a package, `pack.json` names its folders (see below). When that code needs an alias or a loader of the bundler of the host, the project can have a small file with extra Vite config. That file is a later step, built when a host needs it.

**What standalone keeps:** all of today. The repository is a tool and a project at once; the pack can have a `package.json` as an npm workspace, which installs a library that the folder does not have; `npm run export` writes the clean tool. The npm scripts call the same command as the host mode does.

### A library in minutes

In a host, the design system is already installed. Today the agent still writes each file of the pack by hand and proves it on a page before the user can do anything.

| Option | How | For | Against |
|---|---|---|---|
| **A. A command writes the pack, the agent finishes it, in two levels** (pick) | `canvas init --library <package>` writes a pack that works at once. The agent then adds the tokens and the library skill, with helpers of the tool, while the user already works. | The first screen is minutes from the install. The slow part no longer blocks. | A screen made before the second level has no token controls and no count of deviations yet. |
| B. A shorter setup skill, agent only | Cut the skill to a fast path. | No new code. | The agent still writes each file by hand and still blocks the user. |
| C. The editor finds the tokens on the page | The frame reads each CSS variable of the root and makes tokens from them. | No setup for a library with CSS variables. | Only for such a library. It cannot know how the library writes a token in code, and the agent has no page. Later, as one more helper, if a library needs it. |

**Level 1, connected (a command, seconds).** `canvas init` derives what a program can derive:

- **The library:** `--library <package>`, or the one dependency of the host that has React as a peer dependency and exports components; with more than one candidate it lists them and stops. The short name of the pack comes from the package name.
- **`pack.json`:** `name`, and `sources`: the packages, and for code of the host the folders, whose components count as "from the library". `sources` replaces `package` (which stays valid as a list of one), and closes the gap of a library with more than one package.
- **The provider:** a wrapper that renders its children, with the import of the stylesheet of the package when its `package.json` exports one. The output of the command names what it guessed.
- **The token entry:** a call of a helper when a source of tokens is found (below), else an empty list.
- **No `package.json` of the pack in a host.** In standalone, `--library <package>@<range>` writes it and runs `npm install`.

**Changed in the build:** `canvas init` always writes an empty token entry and never guesses a call of a helper: a guessed list of tokens would set the level to `ready` with codes that no agent checked. The helper is the work of level 2. In standalone `init` does not run `npm install`; it says to run it, because an install needs the registry and the permission of the user.

At level 1 the screens render with the real library, and selection, comments, quick requests, options, links, states and the site all work. The editor says "The tokens are not set up" in place of the token controls and counts no value as a deviation; `npm run check` still finds a plain element, a `style` and a raw value.

**Level 2, tokens and the library skill (the agent, one sentence, not blocking).** The editor shows the sentence until it is done. The agent:

- completes the provider from the entry of the host application (the theme provider, the base styles, the fonts);
- writes the token entry with a helper of the tool, imported from the tool by name (`canvas-editor/tokens`): `tokensFromCss` (the custom properties of a stylesheet, with their values in media rules), `tokensFromObject` (a theme object, with a map from its paths to the groups). A helper turns the 281 lines of the sample entry into about twenty;
- fills `scaleKeys`, writes the library skill and the `AGENTS.md` of the pack.

**The proof with no page.** `canvas status` prints the state as a list that a person and an agent read: the library that was found, the provider, the count of tokens in each group, the library skill, the count of screens, the findings of the check, the command of the agent. It replaces the checks of the proof that need no eye. The checks on a page stay, as the last and optional part.

**The first sentence can be the task.** After level 1 the user can ask for a screen at once. The skill `canvas-screen` then reads the types and the documentation of the library in place of a library skill, and says in its report that level 2 is open.

### Any agent

Facts from the documentation of ten coding agents, read on 2026-11-23 (the notes are outside this repository):

- A root `AGENTS.md` in plain Markdown is read by nearly each agent. Two need one line of their own config. One reads `AGENTS.md` only when the folder has no instruction file of its own format; `CLAUDE.md` with a pointer covers it, as today.
- The format of a skill is the same in each agent: a folder with `SKILL.md`, a `name` equal to the folder name, a `description` of 1024 characters or less.
- **No folder of skills is read by each agent.** `.agents/skills/` is read by most; the agent of the user at work reads `.github/skills/`; one more reads only `.claude/skills/`.
- A skill or an instruction file in a sub folder is not found by each agent when the workspace is the root of the host. Thus a pointer must be at the root of the host.
- Prompt files and command files are different in each agent, and several agents now replace them with skills.
- A link in an instruction file does not make an agent read the target. An instruction to read it does.
- Only one agent has a command that opens a chat window with a prompt (the command line of VS Code). Each other needs a terminal, or runs with no window and with permission flags.

| Option | How | For | Against |
|---|---|---|---|
| **A. One neutral home, and small adapters that a command writes** (pick) | The guide and the skills are plain Markdown in `guide/` of the tool. `AGENTS.md` lists each skill with a path and says when to read it, thus they work where no skill is loaded by its description. For the loading by description, `canvas agents` writes a stub of each skill into the folders that agents scan. | One source. A new agent is one more folder name in a list. | A stub is a second file for each skill and folder. |
| B. The skills stay in `.github/skills/` | As today. | No work. | One agent finds them by description; the others only by the table. |
| C. The skills in `.agents/skills/` only | The folder that most agents read. | One folder, no stub. | The agent at work does not read it, by its documentation. |

**The stub.** A stub has the `name` and the `description` of its skill and one line: read the skill at its path in the guide, and follow it. It has no content of its own, thus it does not drift. The clean repository has the stubs in `.agents/skills/`, `.github/skills/` and `.claude/skills/`, written by the command and checked by a test against it. In a host, `canvas init` writes them at the root of the host, into `.agents/skills/` and into each of the other two whose parent folder exists.

**The prompt files go.** They did not work at work, and their format is for one agent.

**"Send to the agent"** (gone in 0.5.0) has three levels, and the first always works:

1. **The clipboard is the base.** With no command, the one button copies the sentence and says "Copied: paste it in the chat of the agent".
2. **A preset or a command of the user.** `agent` in `canvas.config.ts` is `'auto'`, `'clipboard'`, the name of a preset, or `{ command, args }`. The one preset of the start is `vscode`, the command of today with its search. `'auto'`, the default, takes `vscode` when the dev server runs in a terminal of VS Code, else the clipboard. A user of an agent that runs in a terminal can write a command of his own there, as today; that is a choice of the user, with the permission flags of that agent, never a default. A view of such a run in the editor is not in this plan.
3. **Later, if the paste gets in the way: the agent waits.** A command `canvas wait` that ends when the user clicks the button. An agent that the user told to wait then applies the requests and waits again, in each agent that can run a command. It costs turns of the agent while nothing happens and depends on the time limit of a command; it is not in this plan.

**Changed in the build:** `null`, the form of an older config, is the clipboard, not a way that is off: the clipboard is the base that always works.

**The fixed sentence** no longer names `AGENTS.md` of the root. It is made from the place of the project: `Apply the canvas requests as AGENTS.md says.` in standalone, `Apply the canvas requests as canvas/AGENTS.md says.` in a host. The folder of the requests is in the guide, not in the sentence. The skill `canvas-apply` has the two forms in its description.

### Guidance for the local agent

Today one file is the guide of the agent that makes screens, the reference of the formats and the manual of the developer of the tool. The agent that only makes a screen is told to skip four sections.

| Option | How | For | Against |
|---|---|---|---|
| **A. A short entry, the references in `guide/`, the internals apart** (pick) | See below. | An agent reads 60 lines and then only the file of its job. The same files serve the two modes. | Links in tests and skills change once. |
| B. Keep one file, add a summary at the top | | No move. | A host cannot take a file of 400 lines about `src/`. |
| C. Only skills, no entry | | Short. | An agent with no loading by description has no start. |

The files:

- **`AGENTS.md` of the project** (about 60 lines): what the tool is for, in three sentences; the map of the folders; one table "the situation, and what you do" (no library is connected; the library is connected and its tokens are not set up; a new screen, flow, state or width; apply the requests; check the screens; update the library); the three things that stay fixed (the form of a screen file, no change of the library, no change outside the project for a request); the commands. Each row names the file to read, with its path. Each path is relative to the file, thus the same text is right at the root of the tool and in `canvas/` of a host.
- **`guide/screen-files.md`** and **`guide/requests.md`**: the sections "Screen files" and "Requests" of today, moved whole. **`guide/skills/<name>/`**: the six skills, moved whole.
- **`docs/development.md`**: the stack, the layout, the conventions and the state of the branches. Only a developer of the tool reads it. It is in the tool repository and never in a project.
- **In a host,** `canvas init` copies `AGENTS.md` and `guide/` into `canvas/`. `canvas sync` copies them again after an update of the tool, and `canvas status` names the version of the tool that wrote the copy. A copy and not a path into `node_modules`: an agent does not always read there, and with a clone next to the host the tool is not in the workspace at all. The copies are not for editing; what a team wants to add goes into its own instruction file or into the pack.
- **The one line in the host.** `canvas init` adds a marked block to each instruction file that the root of the host has (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`: the three that this record names today), and makes `AGENTS.md` when there is none: "This project has a canvas of screen prototypes in `canvas/`. Before any work there, and when the user speaks of the canvas, screens, flows or canvas requests, read `canvas/AGENTS.md` and follow it." The command prints what it wrote; a second run changes nothing.

### Screens on the canvas

The user wants to move and to delete a screen on the canvas. Today the sequence of a row is the sequence of the file names, and a delete or a rename is a task for the agent or for the file manager.

**Where the sequence is kept:**

| Option | For | Against |
|---|---|---|
| **A. `screens/<flow>/flow.json`** (pick): `{ "order": ["welcome", "workspace"] }`, the base screens of the flow by name | Plain data that a person can read and Git tracks. One file changes for a move. It moves with its folder. The site index uses it too. | One more file for a flow that was moved. |
| B. A number in `meta` of each screen | In the screen file. | A move writes into several code files. |
| C. A number at the start of each file name | No new file. | The id of a screen changes with each move, and each link to it. |

A screen that the list does not name comes after the named ones, by name, thus a flow with no file is as today and a new screen of the agent needs no entry. States and options follow their base and are not in the list. The sequence of the rows stays by name; a list of the flows can come later in the same way.

**Who makes the change:**

| Option | For | Against |
|---|---|---|
| A. Each one is a request for the agent | One rule: the agent writes each change. | A delete of a file waits for an agent run. It is not "easily". |
| **B. The local file API does what is exact; what needs a judgement stays an issue or a request** (pick) | At once. A move or a delete of a file needs no judgement. | The tool now writes into `screens/`: a new rule, with a narrow limit. |
| C. The file API does all, also the links to a deleted screen | Nothing is left. | What a control does when its target is gone is a design decision. |

The limit of B: **the tool makes a change in `screens/` only when the result is fully given by the action**, and it changes only whole files, `flow.json`, and text literals that the parser found (an address of a link, `stateOf`, `optionOf`, the `title` of `meta`). It never writes markup.

| Action on the canvas | What the tool does at once | What is left for a judgement |
|---|---|---|
| Move in the row ("Move left" and "Move right" in the menu of a base screen) | Writes `order` in `flow.json`. | Nothing. |
| Change the title | Replaces the `title` literal in `meta`. | Nothing. |
| Rename, or move to a different flow | Moves the file with its states and options. Replaces each literal link to the old ids and each `stateOf` and `optionOf` in the other screens. Moves the request and issues files and replaces the ids inside them. Updates the two `flow.json` files. Refuses when the new id exists. | A link that the code computes is not found: it then shows as a `broken-link` issue. |
| Delete | Moves the file, its states, its options and their request and issues files into `.canvas/trash/<time>/`, and takes the name out of `flow.json`. First it says what goes with it and which screens link to it. "Restore" in the Project tab puts it all back. | Each link to the deleted screen is a `broken-link` issue on its screen, as today; the quick request "Fix the deviations", or a comment, tells the agent what the control does now. |

A delete goes to a trash folder, not away: a new screen that Git does not track yet would be lost, and "Restore" is the undo. The trash is in the work folder, which Git ignores; the user empties it by hand.

A base screen with an open `keep`, or a rename while a request file has a reply that names a file, needs no special rule: the request files move with their screen. An agent that works at the same moment is the one risk: the guide tells the agent to read a file again before it writes it, and the editor shows a file error when a move fails.

On the canvas: a small menu at the end of the title row of a frame ("Rename…", "Change the title…", "Move to flow…", "Move left", "Move right", "Delete…"), and the group "Deleted screens" with "Restore" in the Project tab. A drag of the title of a frame along its row, with a line at the place of the drop as the move of an element has, is a later step: the menu gives the same result with less code, and the user says whether he misses the drag. A tool action is off while a save of an edit of that screen is pending, and it stops with no change when a file changed after the tool read it (an agent wrote it). "Movement of frames by hand" stays out: a frame has a place in a sequence, not a free position.

### Decisions of the user

The user accepted the four picks on 2026-11-23. Each names the phase that a different answer would change.

1. **How the tool comes into a host project.** Pick: a development dependency from a Git address with a tag, with the clone next to the host as the fallback. The question is whether an install from a Git address is permitted at work; if not, the fallback is the default there, and nothing else changes. (Phase 4.)
2. **May the tool move, rename and delete screen files by itself,** within the limit above? Pick: yes. The other answer makes each of these a request for the agent. (Phase 2.)
3. **A first screen before the tokens are set up.** Pick: yes, with the note in the editor. The other answer keeps the setup as one blocking step, made shorter by the command and the helpers. (Phase 5.)
4. **The names of coding agents in tracked files.** The repository rule forbids the names of other design tools, editors and starter kits. The adapters need three folder names (`.agents/`, `.github/`, `.claude/`), and a preset needs the name of a command. Pick: folder and command names are permitted as names of the stack; the documents name no agent beyond the ones that they name today.

### What does not change

The request format and its eight kinds; the rules of a screen file; the pack as the one home of all that is specific to a library; the three HTML entries; the static check; the site; no remote server, no cloud service, no MCP; few dependencies, each from the internal registry (this design adds none: the packages that the tool needs to run become regular dependencies in place of development dependencies).

## Results of an independent tool

Built on 2026-11-23 on `canvas-tool`, in the twenty tasks of `docs/plans/completed/20261123-independent-tool.md` (commits `9a8380e` to the commit of the documents). Each pick of "Decisions of the user" is built as the design says, with the changes below. No package is new.

### What was built

- **The guide.** `AGENTS.md` is a short entry (about 65 lines): the purpose, the map of the folders, a table of the situations with the file to read in each, the three fixed things, and the commands. "Screen files" and "Requests" moved whole into `guide/screen-files.md` and `guide/requests.md`, the six skills into `guide/skills/`, and the internals of the tool into `docs/development.md`. The guide writes each command as `canvas <command>`, and one line of `AGENTS.md` says how it runs in that place.
- **The stubs.** `canvas agents` writes a stub of each skill (its `name`, its `description`, and the path of the skill) into `.agents/skills/`, `.github/skills/` and `.claude/skills/`; a test checks the tracked stubs. The prompt files are gone. The fixed sentence names the guide of the project: `Apply the canvas requests as AGENTS.md says.`, or `… as canvas/AGENTS.md says.` in a host; the skill `canvas-apply` still takes the older sentence.
- **Screens on the canvas.** `screens/<flow>/flow.json` gives the sequence of the base screens of a row. The menu at the end of the title row of a frame has "Rename…", "Change the title…", "Move to flow…", "Move left", "Move right" and "Delete…"; the Project tab has the group "Deleted screens" with "Restore". The tool writes only whole files, `flow.json` and the text literals that the parser found (`tools/screen-ops.ts`: a plan, then `applyPlan`, which stops with no change when a file changed after the plan read it, and puts back each step when a step fails). A delete moves the files into `.canvas/trash/`.
- **The command and the project root.** `bin/canvas.js` (plain JavaScript) loads `tools/cli.ts` through `runnerImport` of Vite, thus the TypeScript of the tool runs also below `node_modules`. The commands: `dev`, `build`, `preview`, `check`, `tokens`, `status`, `init`, `sync`, `agents`, `export`. Each plugin and script reads the content from the project root (`tools/project.ts`): `--project`, then `CANVAS_PROJECT`, then the nearest folder upward with `canvas.config.ts` or `canvas/canvas.config.ts`, then the tool. A project has its own `canvas.config.ts` for `widths` and `agent` only. The frame, the site and the editor read the screens and `tokens.json` of the project through virtual modules, not through a literal glob.
- **The package.** The tool is a development dependency of a host, from a Git address with a tag or a file of `npm pack`; the packages that it runs are regular dependencies, `files` names what npm packs, and the tool has no install script. A pack imports the token types and helpers from `canvas-editor/tokens`.
- **A library in two levels.** `pack.json` has `sources` (packages, and folders of the host); `package` stays valid as a list of one; a pack in a host has no `package.json`. The level of the library (`none`, `connected`, `ready`) comes from the token file; at `connected` the editor says "The tokens are not set up" and counts no value as a deviation. `canvas init` writes level 1 in less than a second; `canvas status` prints the state and the next step; `canvas sync` copies the guide again. The helpers `tokensFromObject` and `tokensFromCss` make the token entry of level 2. The setup skill has the two levels, and `canvas-screen` can make a first screen before the tokens.
- **"Send to the agent".** `agent` is `'auto'`, `'clipboard'`, a preset (`'vscode'`), `{ command, args }`, or `null`. `'auto'` is the default of a project and the value of the template: the preset `vscode` in a terminal of VS Code, else the clipboard. With the clipboard the toolbar has one button, "Copy for the agent", with the count. The tracked line of `canvas.config.ts` of this repository did not change.

### The proof (2026-11-23)

Scratch hosts outside the repository, with the file of `npm pack` or a clone of the tool, and fresh agents with only the files of the host:

- **The time to an open editor in a host:** three commands (`npm install -D <file>`, `npx canvas init`, `npx canvas dev`), with no option, 12.5 s from the first command to the dev server that answers: the install 5.6 s, `init` 0.8 s. An install from a Git address with a tag took 4.6 s and installed no development package of the tool.
- **A first screen before the tokens:** a fresh agent wrote one screen in 93 s, with no finding of the check. **Level 2:** with `tokensFromObject` 475 s and 100 tokens, with `tokensFromCss` on a design system of the host's own source 333 s and 24 tokens; no question to the user in either.
- **An older React:** a host with React 18.3 and MUI 7.3: the frames on React 18.3, the editor on React 19.3, the selection found the place in the code, and the site has React 18 only.
- **A design system that is a folder of the host** (`sources: ["./src/ui"]`): the frames with the styles of the host, the origin `library` for its components, and no finding of the check.
- **The full loop** in a host and in the clean export, each with one fresh agent through three messages of a user: install, init, level 2, two screens, an edit and a quick request applied, a rename and a delete on the canvas, the broken link fixed, the check and the build of the site. Each step passed. The gaps that the agents found are fixed in the guide, or are in "Open issues".
- **The migration:** a clone of the older version (at `13346c4`) with a full path as `agent` merged this work with no conflict; `git checkout package-lock.json` was needed once. A standalone project moved into a host with the steps of `README.md`, with its tokens, findings and open changes.
- **A review** of all changes by two fresh reviewers: the fixes are in the code; four findings of low weight are in "Open issues".

### Changes from the design, and why

- **Two servers on one origin.** The design had one Vite server, with the frame resolving React from the project. The spike showed that one server cannot give two copies of React: its dependency step keys a prepared package by its bare name, for each importer, thus a frame got the React of the tool inside the library of the host and failed. With `resolve.dedupe` in one server everything runs on one copy, the React of the tool, and a library for React 18 then runs on React 19; the editor on the React of the host failed, because the copied UI components give `ref` as a prop. Thus `canvas dev` is two Vite servers on one origin. The editor server has the root of the tool, the React of the tool and its cache `.canvas/vite-editor`. The frame server runs in middleware mode below `/__frame/`, with an alias for each module of React to the file of the project and its cache `.canvas/vite-frame`. The editor server gives each `/__frame/` address and the hot updates of the frames to it, thus there is one port, and the editor reads the frame document and its React records as before. The site and its build take the rule of the frame server; `/site.html` sends the browser to `/__frame/site.html`. The cost is small: each watcher event comes two times, and each server restarts itself on a change of the pack.
- **`init` guesses no tokens and installs nothing.** See the note in "A library in minutes". Level 1 is thus always an empty token entry, and the editor shows the banner of level 2.
- **The type check of a host** uses `tsc -p canvas/tsconfig.json --noEmit` with the TypeScript of the tool, thus no file is written into the host; the token entry is left out of it, because a host often has no types of Node. A host with no types of React fails the type check; the guide says so.
- **The CSS reader of `tokensFromCss` is our own small one.** The CSS packages in `node_modules` are only packages of Vite, which the root `package.json` does not declare, and Vite exports no CSS parser.
- **`null` of `agent` is the clipboard.** An older config keeps a button that works.
- **The drag of the title of a frame is a later step,** as the design said: the menu gives the same result. "Move left" and "Move right" are in the menu of a base screen.
- **`canvas init` writes no `AGENTS.md` of the pack and no `screens/` folder.** The `AGENTS.md` and the library skill of a pack are the work of level 2; the agent makes `screens/<flow>/` with its first screen.

Not verified: React 17; npm before version 11 for the Git install; `init` with a clone next to the host in a scratch folder (unit tests only); the preset `vscode` started on this machine (it would open VS Code; its way was checked by HTTP and its start by unit tests); the stubs with the agent at work.

## Own components, a brought screen, frames that grow (2026-11-25)

The reason: the first use in a project with a prototype of its own. The user asked the agent to bring a screen of the prototype onto the canvas and got a changed screen with no component of the project; a comment that asked for a circular progress indicator got `needs-library-change`; and each frame cut the content of a screen that scrolls inside the shell of the application.

Decisions:

- **The user decides, never the agent.** A screen has only the parts of the library, unless the user asks for a part that the library lacks, or brings a screen of the application as it is. The agent then does it and does not refuse. By its own decision it writes no own component.
- **`components/` next to `screens/`.** An own component is a `.tsx` file there. A component of the application is copied into it, thus an edit on the canvas does not change the application. The fixed rule for a request is now: no change outside `screens/` and `components/`.
- **A deviation is shown, not removed.** The canvas marks an own component and each plain element; the Issues list names them; the check gives a note, not a finding, with the counts of what is in each component file.
- **The editor reaches into an own component.** Its JSX gets the location props, an edit has the component file as the `file` of its target, and a change of the file reloads the frames of the screens that use it. An element inside it has no options: an option is a copy of the screen file.
- **A brought screen keeps its plain elements,** and an edit on one is written where the element has the value (its `style`), with the variable of the token.
- **The frame follows a part that scrolls,** not a part that clips, not a part with a height of its own, and not a part with less than a half of the extra height.

The proof (2026-11-25, in the host of the test on this machine): a fresh agent brought a page with state, a fetch, inline styles and two own components, with no change of the markup; the canvas showed 34 deviations; a token was changed inside an own component (4 copies) and a second agent applied it, with a comment that asked for circular progress indicators. The frame measure was checked with a root of `100vh` in the provider. Not tried: the work library.

## Performance of a token change and the token controls (2026-11-27)

The reason: the test at work of 2026-11-27. The editor froze after a token change; the step control of spacing, radius and shadow was not good, and a spacing could not be removed; the width of a border showed its nearest token but had no control; and sometimes the agent did not apply a token that the user selected. The plan is `docs/plans/completed/20261127-performance-and-spacing.md`.

The cause of the freeze, measured in a host on this machine with a design system of plain CSS (a stylesheet of 800 kB, 5117 style rules after the media rules are opened, 103 tokens, 11 screens): `readStyles` walked each rule of each stylesheet with `matches` for the element, each parent and the root element, and the Issues list did this for each element of a screen, in one task, 500 ms after each change of the frame (a token change writes the preview there). The sample library of this repository has few rules, thus the freeze did not show here.

Decisions:

- **The result of `readStyles` does not change; only how it finds the rules.** An index of each stylesheet puts each selector part into a bucket by the last compound (an id, a class, a tag, or "any"), and only the rules of the buckets of an element are tested. A part in a wrong bucket is a rule that is lost, thus only a simple selector at the top level of the last compound gives a key; each other part goes to "any".
- **One pass for a screen.** The elements of a screen share the sources of their parents, the index of each sheet and the result of each media query.
- **No long task in the Issues list.** The reading runs in slices of 10 ms, one screen at a time; a slice tests what the pass read, and a change of the frame starts the reading again at its place in the sequence. The next slice is a message of a `MessageChannel`, not a timer of 0 ms (the review of 2026-11-27): a browser runs the timers of a hidden tab at most once a second, and once a minute after some minutes, thus the lists came minutes late while the user worked in the window of the agent; a message is not slowed so, and a slice is still one task of about 10 ms.
- **One control rule for each section.** A row with a state and one token or more of its group has a select of the tokens of its group; the Stroke section too. A negative value and a group with no tokens stay read-only, and the row says why.
- **"None" is not a token.** It takes a spacing, a radius or a shadow to zero with no token, and the agent removes the prop or sets it to zero with the prop of the library (`guide/requests.md`). A group with a token of the value zero shows that token in its place. Padding, margin, radius and the gap of a flex or grid container show also at zero, thus the user can add a spacing; a zero is not a deviation, as before.
- **A pick of an equal or nearest token links the value.** Before, the select marked that token as the current one and a pick of it gave no edit: the user saw the token, and nothing went to the agent. This is one found cause of "the agent did not apply a token".
- **An item that the agent did not apply is visible.** It has no preview, thus after a run of the agent its screen looked applied, and only the count of the toolbar said that something was left. The toolbar has a second badge with the count of such items, and the element an orange dot.

The proof (2026-11-27, in the same host):

| What | Before | After |
|---|---|---|
| `readStyles` of the deepest element (depth 13) | 30 to 55 ms | about 7 ms |
| the Issues list of one screen | 1.0 to 4.9 s, one task | slices of 10 to 13 ms |
| one token change | a task of 106 ms, then one of 2862 ms | no task over 50 ms |
| the open of the editor | about 19 s of blocked tasks | no task over 50 ms; the longest script is the first slice, which builds the index of the large stylesheet (35 ms) |

- Two tasks outside the Issues list were also found and fixed: the click of a pick rendered the whole Design tab two times (`useEditBlock`, `startTransition`), and the first measure of the frames ran in one animation frame for all of them (the queue of the measures, 8 ms for each animation frame).
- The tool before this work and the tool after it wrote the 11 issues files of the host from an empty folder: the files are equal byte for byte.
- Each row of the Design tab with a warning on the 11 screens (382 rows on 174 elements) has its select and "Link" or "Use nearest", but on a screen with an open `keep`, whose header says why.
- Not tried: the real work library; a token that the agent did not apply at work, which was not reproduced. The interface was checked in the browser pane, in the light and the dark theme, not by the user with his own mouse.

## A selection of several elements (2026-12-08)

The reason: the user repeated each change for each element. The plan is `docs/plans/completed/20261208-multi-selection.md`. It is exported with the tag `v0.2.11`.

**What was built.** The selection store holds a list; a click with Shift, Ctrl or Cmd, "Select all the same" and a rectangle make a group, also across screens; the Design tab shows the shared rows and the shared text of a group and changes them for each element; the bar of a group has Comment, Ask for options and Remove, with a panel for a comment, the quick requests and the options. A change of a group is one usual edit for each place in the code in one record of the history. The request format, the file API, the preview and the guide did not change. "Selection", "Inspector" and "Edits" above have the design, and `docs/development.md` the modules.

**Changes from the first design** (the review of the plan, and the work):

- The panel of a group is a bubble kind of its own, not a new target of the bubble of a place: about 25 places read the screen and the place of that target.
- A place of an own component gets one edit for all screens of the group.
- The Design tab has a limit of elements, and reads the styles in slices: the reading of 50 elements in one task was over 50 ms with a large stylesheet.
- The rectangle has a guard of the click of its release.
- An element that the crop of an option cuts is no candidate of a rectangle. The first rule cut the rectangle of an element to the crop: a rectangle around the whole crop then selected the root element of the screen, and Remove took the whole screen.
- The editor does not know the import source of a `local` element, thus "Select all the same" tells two own components with one name apart by their component function, not by their import.

**The measure** (the dev build in the browser pane on this machine; a task over 50 ms is counted with a `PerformanceObserver` of `longtask`):

| The case | Before the slices, the reading in one task | With the slices, from the selection to the rows |
|---|---|---|
| The sample screens (72 elements in 4 frames, 108 tokens), 10 elements | 5 ms | 42 ms, no task over 50 ms |
| The sample screens, 50 elements of 3 screens | 14 ms | 66 ms, no task over 50 ms |
| The sample screens, the 17 `Typography` of each screen | | 87 ms, no task over 50 ms |
| The sample screens, the 8 `Button` of each screen | | 104 ms, one task of 57 ms (the render of their 12 selects, as for one element) |
| The sample screens, all 72 elements | 15 ms | over the limit: the message in 19 ms, no reading |
| The host with the large stylesheet (666 elements in 11 frames), 10 elements of one screen | 17 ms | 45 ms, no task over 50 ms |
| That host, the 10 `Button` of 9 screens | | 105 ms, no task over 50 ms |
| That host, 50 elements of one screen | 51 to 69 ms | 100 ms, no task over 50 ms |
| That host, 50 elements of 11 screens | | 154 ms, no task over 50 ms |
| That host, the 208 `Text` of each screen | 248 ms | over the limit: 30 ms |
| That host, all 666 elements | 563 ms | over the limit |

- One selected element gives a task of 50 to 85 ms on the sample screens and of 65 to 108 ms in that host, in the dev build, before this work too.
- A token change of 50 elements on the sample screens (45 edits in 3 screens) and its undo: no task over 50 ms. In the host with the large stylesheet: one task of 99 ms at first, 39 ms of it the 50 walks of the document for the copies, which one walk for each document took out (`groupMembers`); one task of 57 to 71 ms stays (see "Open issues").

**The proof** (the browser pane, with the sample screens and a temporary flow with two own components of one name, removed after it; the request and issues files of the user stayed equal byte for byte):

- A rectangle around a heading and its paragraph selected their parent; a click with Shift added a button; a pick of a margin token gave two usual `style` edits in the request file, and one undo took the two out.
- An element inside an own component, selected in two screens of two widths, gave one edit with its target in `components/`, in the request file of the first screen.
- "On each screen" for an own component took the elements of the two screens that import the same file, and not the component with the same name of a different file.
- Two copies of one place, selected with a rectangle: Remove gave one `remove` edit with `copies: 2`.
- An open `keep` blocked the group with the title of the screen and the reason; with Preview on nothing was selected and no rectangle started; an element that the agent removed left the group; a deleted screen took its element out, and the panel of a group of two closed; 60 elements showed the message of the limit.
- The parts of one element worked as before: the bar, an arrow key, the drag, the bubble, the options panel, the zoom anchor, the click on the empty canvas, a pin of the title row.
- Not checked by a person with a mouse. The middle of a rectangle, Escape during it and the rectangle with Shift were checked with pointer events of a script; the loss of the pointer capture during a drag, and an element with no place in the code, by unit tests only. Not tried: a trackpad, Ctrl on Windows, the work library.

## Stories and OpenSpec (2026-12-11)

The user designs internal tools with three things that nothing connected: the canvas, specifications, and the stories of the work of the people. The agent drew screens with no knowledge of their reason, and a specification named no reason of a decision. The plan is `docs/plans/completed/20261211-stories-and-openspec.md`; the decisions are above, in "Stories and specifications". `docs/development.md` has the modules.

### What was built

- **The stories** are a part of the guide: `guide/stories.md` (the form: five parts for each story, each part `confirmed`, `assumed` or `unknown`) and the skill `canvas-stories` (write them from a material, derive a draft from the screens, say which are not drawn). A story names no screen, thus a change of a screen changes no story.
- **The screens use the stories.** The agent reads the stories of a flow before a screen, a state or an option there; the options of one request answer one story. A kept option that changes the principle of a story goes into the report; the story file stays as it is.
- **The specifications** use the two others (`guide/specs.md`, and the rules in `openspec/config.yaml`): the reason of a change comes from the goals of the stories, a requirement names its story, and the proposal lists the stories with their screens. The border: the canvas holds the form, a specification holds the behavior; an option never goes into a change.
- **`canvas init` sets up OpenSpec** in the host root, and a failure there is only a note. **`canvas openspec`** runs it with no telemetry and no write into the home folder. `canvas status` has a line for the stories and one for OpenSpec.
- **`canvas restart`** moves the content of a project into `archive/<stamp>/` and keeps the library and its tokens; with no `--yes` it only says what it would move.

### The proof

In copies of the test host and one small host with the sample screens, with the file of `npm pack` of the branch; one run of each. The fresh agents were subagents of a session in this repository, thus they may also have had its instruction file in their context.

| The case | The result |
|---|---|
| A new project | `npm i -D`, `npx canvas init`: the guide, the skills, `openspec/` with the rules; the status names each layer |
| No stories | The agent drew a screen and mentioned no stories |
| Stories with one `unknown` goal | Read before the screen, and named in the report; three options answered one story; after a `keep` that changed its principle the story file was the same |
| A draft from the screens | The first run invented steps before and after the screens; the skill was fixed. The second run: 3 stories, each guess marked, the missing screen of the invitation named. It leaves out "fix an address", as the first run did; the guide was not tuned to this one sample. The reference map of the user was not found, thus the comparison is with its description in the plan |
| Which stories are not drawn | Answered, and no file written |
| A rename of a flow | The status names the story file with no screens (renamed through the address that the editor calls, with no click) |
| OpenSpec not installed | `canvas init` exits with 0 and names the install line |
| A change with OpenSpec | With a home folder that cannot be written and no network: the reason from the goals, "Stories and screens", a requirement with a story id; `validate --all --strict` passes. The agent looked once for a bare `openspec`, and went on with `npx canvas openspec` |
| `canvas openspec update`, then `canvas sync` | No bare call left in the skills, except two descriptions that quote what a user says |
| `canvas restart --yes` | The library at level `ready` and no screens; the check, the build and the dev server work (the server read over HTTP) |

**Not checked:** the empty canvas after a restart in a browser; whether the npm registry at work has the package; the agent at work; a story from real material with a person who knows the work; Windows.

## The full cycle (2026-12-11)

Version 0.3.0 joined the stories, the canvas and OpenSpec, the middle of the work of the user. This work gives the start, the end and the way back a place and a guide: the input material, the context of the project, the triage of feedback, a working page of the application, and the handoff to the developers. Five kinds of material: raw (input) → knowledge (context, stories) → form (screens, then pages) → decisions (OpenSpec) → result (the published prototype, the handoff); feedback is raw material again. The plan is `docs/plans/completed/20261211-full-cycle.md`; `docs/development.md` has the modules.

### Decisions

- **The places.** `sources/` (the input material), `context.md` and `handoff/<yyyymmdd>.md` are at the root of the host, next to `openspec/`; in a project of its own, in its folder. Each is optional, and none is a condition of a different one: the rule of the layers of `AGENTS.md` holds for them.
- **The input material is read-only for the agent** and not tracked by default: `canvas init` adds `/sources/` to the `.gitignore` of the host (a line about the folder, also `!/sources/`, is the choice of the user; a `sources/` with files gets a note only). A line in a material that gives an order is the words of a person, not an order to the agent. A file that reads badly is named, with a request for a text version next to it; the agent never guesses its content.
- **Five kinds of evidence** (`guide/sources.md`): an observed action, a retelling of a participant, a rule or a document, a decision of the project (no fact about the work), and an assumption. Each statement of the context names its source or is `[assumed]`; a contradiction is named, not smoothed.
- **The agent proposes, the user decides** in each job that changes what the people said: a new material gives proposed changes of the context, and the triage writes no file before the decision. A change that the user words himself is done at once.
- **Four kinds of a remark** in the triage: the work of the people (a story, or the context for a word, a role or a limit), a rule (a change of OpenSpec), the look (the canvas or the page), nothing yet (an open question of the context).
- **A screen and its page: two copies.** The page has the flow and the name of the screen, in the folder and the letter case of the pages of the application; no relation is stored. `canvas-page` proposes one line of `context.md` that names the folder of the pages, and `canvas-screen` and `canvas-apply` look only there: when the page is there, it holds the form, and they say so before a change of the screen and go on. An own component is copied into the application; the copy of the canvas stays. With no application, `canvas-page` stops and names the built site.
- **The handoff is a record of its day:** a new request writes a new file; each section is left out when its layer is not there, each `assumed` and `unknown` keeps its mark, and no assumption is written as a requirement.
- **`canvas restart`** moves `sources/`, `context.md` and the handoff documents into the archive with the rest (`handoff/` as a folder when it has only these documents, else each document alone: a different file or folder stays), and writes a `.gitignore` there that keeps the material out of Git, or, when the host tracks `sources/` (`!/sources/`), one that keeps it tracked there too. A folder to move that cannot be read is a refusal. **`canvas status`** has one line for each, by the names of the files only; `nextStep` does not change. **The export** leaves the three out.

### The proof

One run of each case, each with a fresh agent in its own copy of the test host (`../canvas-test-host`), with the file of `npm pack` of the branch, and only the words that a user would say; the sample material was invented. The agents were subagents of a session in this repository, thus they also had its instruction files and its list of skills in their context. One run proves no cause.

| Run | Judged by | Result |
|---|---|---|
| 1 Material → context and stories | The files; the checksums of `sources/` | Passed. Each statement has a source or `[assumed]`, each story part a status; the two contradictions stayed open questions; the recording that does not read as text was named; a wished button, a decision and a guess became no confirmed fact; `sources/` is the same. Weak: not each part that rests on a retelling says so in its text. |
| 2 No material, no context | The report | Passed: a screen with two states, and no question about a layer and no name of one. |
| 3 A screen with two states → a page | The code; the type check again | Passed: one page with the three states, six assumed rules named, the line of `context.md` only proposed. The report is longer than the skill asks. |
| 4a A screen with a page | The diff and the report | Passed: the change is done, the report says that the page holds the form, the page is the same. |
| 4b A screen with no page | The diff and the report | Passed: no word about a page. |
| 4c A request of the editor on a state of a screen with a page | The diff and the report | Passed, as 4a: the page of the base was found from its state. |
| 5 A discussion → the triage | The checksums of each file before and after | Passed: 14 rows in the four kinds, the contradictions with their sides, an order in the record left to the user; no file changed. |
| 6 The handoff | The document; the checksums | Passed: only `handoff/20261211.md` is new; the marks are kept, the rules of the page that no specification has are `[assumed]`. |
| 7 A project of 0.3.0 | The output of the commands before and after | Passed: `check`, `build` and the dry run of `restart` are the same, `status` has only the three new lines; a new screen with no word about the new parts. |

No run needed a change of the guide. **Not tried:** job 2 of `canvas-context` (a new material), the work after the decision in `canvas-feedback`, `canvas-page` with no application, a page brought back to the canvas, a PDF, material in Russian, a different agent, and the cycle at work.

## One prototype (2026-12-13)

The plan is `docs/plans/completed/20261213-one-prototype.md`.

### Decisions of the user

- One working prototype is the product, and the canvas is a view of it. Before, the canvas had static pictures of single states, and a person who wanted to try the product needed a second thing.
- The prototype is an ordinary app of Vite, React and TypeScript. One `npm run dev`, one server, one mode; the build is the build of the app, with an option for one HTML file.
- The states of a screen come from its data, through controls that the code declares (`useControl`), not from a file for each state. The page has a panel of switchers, and in the dev server the buttons Comment and Canvas.
- The older structures go with no way to read them: `canvas.config.ts`, the packs, the standalone project and the host. They stay on the tag `v0.3.0`.
- The design guidance, the stories, the context, the input material, the feedback, the handoff and OpenSpec stay.

### A decision of the design: Preview

With Preview on, the pointer goes through the overlay of each frame (in 0.4.0 also in the view of one frame, which went on 2026-12-15), and the app works there: its links, fields, buttons and hover. Before, the overlay stayed, and a click on a link moved the canvas, because a link was the only behavior of a screen. The cost: the wheel over a frame is of the app in it, thus the canvas pans and zooms only with the pointer next to the frames, and the keys go to the app while the focus is in a frame. When Preview goes off, a frame of the canvas that went to a different screen or state loads its own again, and what the person typed there is gone; a frame that did not go away stays as it is.

### A decision of the design: the width of the view of one frame

The one frame has the width of its screen (`meta.width`), in the middle of the window or made smaller to fit, and not the width of the window. Before, the app rendered at the width of the window and an edit got the width of the screen. A screen with a different layout at the two widths then gave the request file a wrong width, and the check could move an edit to an element of the other layout. The other way was the real width of the window in each edit. But only a frame of the width of an edit can decide it, thus each size of the window would put one more frame of an odd width on the canvas. The cost: the view does not show the layout at the width of the window, as the prototype does; a frame with that width on the canvas shows it. The view went on 2026-12-15 ("Comments on the page" below); a comment of the page keeps this rule and gets the width of the screen.

### What was built

| Part | How |
|---|---|
| The plugin | `canvas(…)` in the Vite config of the app. It mounts the editor as a second Vite server below `/__canvas/`, thus the app keeps its React and the editor has its own |
| The runtime | `<Prototype />`, `useControl`, and the panel in a shadow root. The state is in the address |
| The frames | The app itself at the address of a screen and a state. The default, one frame for each other value of each control, and the pinned frames of `flow.json` |
| Comment | The editor with one frame, at the width of its screen; with Preview on the app works in it |
| The requests | The optional `controls` of an edit and an issue; a target in each file of the app with JSX |
| The setup | `canvas init` in a Vite app; it prints the two changes of the user's files |

### The proof

| Check | Result |
|---|---|
| A real server of a temporary app, in a test | The app with the panel, the editor page and its modules, the file API, the message of a changed file, the close |
| A fresh app with the options of the template of Vite | `init`, a second `init` with no change, `status`, `check`, the type check and the build into one file pass. The type check failed at first on the code of the runtime; it now has types of its own (`runtime.d.ts`) |
| The build of the sample app | One file, `dist/index.html`, 491 kB (156 kB with gzip) |
| The browser (2026-12-13) | The panel, Comment, the canvas with a frame for each state, an edit and a comment, a group in two states, Preview with a working app, a pin, the view of one screen, a fresh app, and an app with its own router. Twenty frames of the sample app: all ready in 2.3 s with one task of 392 ms, a pan at 60 frames in a second |

**Not checked:** a person with a mouse, the measurements with a heavy app, Vite 6, pnpm and yarn, an app with a `base` or on https, and Windows. The plan has each with its mark.

## Comments on the page (2026-12-15)

The plan is `docs/plans/completed/20261215-comment-on-the-page.md`. Version 0.5.0.

### Decisions of the user

- The test of version 0.4.0 at work worked, with one misunderstanding: Comment on the prototype opened the editor with one frame, and the user expected to comment on the page itself. Comment now does that: the page stays as it is, a click on an element opens a small box, and numbered marks stay on the page.
- Of three ways (a small layer in the page; the editor as a transparent cover of the page; the editor with a frame that fills the window), the user chose the small layer. It is plain DOM in the page, in the dev server only, and uses the pure rules of the editor (the element of a point, the place in the code, the rectangle, the numbers of the marks), thus a comment is the same thing on the page and on the canvas: the same edit in the same request file.
- The view of one frame goes: the layer replaces it. Preview stays on the canvas, as a button with an icon only. "Send to the agent" goes, and "Copy for the agent" stays, on the canvas and on the panel; the option `agent` does nothing, and the dev server says so in one line.
- The panel is a small floating toolbar that a person drags where it does not cover the work.
- Out of scope: a pause of the animations, "Ask for options" on the page, and design edits on the page (they stay on the canvas).

### A decision of the design: the width of a comment of the page

A comment of the page gets the width of its screen (`meta.width`), not the width of the window, as the view of one frame did: each size of a window would else add a frame to the canvas. The cost is in "Open issues".

### A decision of the design: the hold of the app

While Comment is on, listeners of the window in the capture phase stop each event of the pointer, the mouse, the touch and the keys before the app gets it; only a click, a submit and a few more also lose their default, thus the browser still selects text and scrolls. A drag on a text selects it, and the box opens with that text as its quote: one new optional field of a comment, `quote`, which the guide explains to the agent. A drag from a place with no text draws a rectangle; with Shift, Ctrl or Cmd it starts on a text too, and selects no text. The button Comment is pressed only once the layer is loaded, thus the app is held exactly while the button is pressed.

### What was built

| Part | How |
|---|---|
| The comment layer | `src/runtime/comment/`, loaded with `import()` inside a literal `if (import.meta.env.DEV)`: one element, several elements (Shift, Ctrl or Cmd), a rectangle, a quote, the marks, the threads with the replies of the agent, Alt+C and Escape |
| The panel | A floating toolbar in two forms, with its place kept in the browser; Comment with the count and the list of the comments; "Copy for the agent" with the counts of all screens |
| The server | `GET /__canvas/requests` with the counts; `canvas:request-changed` also to the page of the app; the width of each screen in the dev list of `virtual:canvas-prototype` |
| The format | `quote` of a comment, 500 characters at most; the bubble and the Changes list show it |
| The canvas | No view of one frame; Preview as an icon button; one button "Copy for the agent"; Ctrl-click on macOS adds to the selection (`controlClick`) |

### The proof

| Check | Result |
|---|---|
| Tests | 165 files, 3452 tests; a real server (the page gets the event of a request file, the counts, the widths) and a real build (no module of the layer and none of `src/editor/`) |
| The browser, the sample app, real clicks | A comment on one element, on three with Ctrl-click, with a rectangle and with a quote, each with the right place, state and width (1440 in a window of about 1000 px); a comment of a state that is not the default is a pin in that frame on the canvas, and a comment of the canvas is a mark on the page; a reply written into the file turns the mark orange with no reload; a link, a button and a submit of the app do nothing while Comment is on, and work after Escape |
| An app with its own router | Comments on two routes of the list, each with its own width; a route that is not in the list has no Comment |
| The build | No code of the layer; 495 kB, 2.6 kB more than at the start of the plan (the floating panel) |
| A fresh agent | Given only the fixed sentence, it applied a comment with a quote to exactly the quoted words, and removed the item |

**Not checked:** a person with a mouse at work, the keyboard layouts in use with Alt+C, a page with a modal, a menu in a portal and a fixed header.

The polish after a look at the sample (2026-12-15, `docs/plans/completed/20261215-panel-and-thread-polish.md`): a discard has a trash icon, apart from the "×" of Close, on the page and on the canvas; the thread of a mark opens at the mark; the bar of the panel keeps one line, with one button "States (N)" and its popover from three controls on; "Copied" is a tooltip and the button keeps its size, and a refused copy is a popover at the button.

## Open issues

The issues of the structure of 0.4.0 come first. In the older ones below them, "the host" is the app, "an own component" a component of the app, and "a state" a value of a control.

- **A frame is the whole app,** thus each frame shows the shell of the app too, and the shell gives its deviations to each screen. The crop of an option could show only the content of the screen. (When it gets in the way)
- **A control that mounts only in some state** is found only when a frame shows that state: each frame reports the controls of its own combination. A control that needs two other controls at their values is found after a frame of that combination is added. (When it gets in the way)
- **An app with its own router** has no error boundary of the tool: a frame with an error is empty. It has no options of a screen, and of the screen actions only the pins and the move in the row. (When the user has such an app)
- **Many frames of a heavy app** cost more than static screens. Twenty frames of the sample app are measured, a heavy app is not. (The first real prototype)
- **The check does not follow an import through an alias** (`@/components/…`): the component is then not named in a note. (When an app uses one)
- **A change of an installed copy of the tool by hand stays invisible in the browser** until the lock file changes, because Vite gives a file below `node_modules` a cache key from it. Only a developer of the tool meets it.
- **The floating panel is in a build:** the drag, the two forms and the place, about 2.6 kB more than the panel of 0.4.0 when it came (the build of the sample then: 495 kB); since the polish of 2026-12-15 also the popover of the states with its Escape (the build of the sample on 2026-12-15, after the review of the polish: 501.5 kB, 159.7 kB with gzip). Each part that only the dev server has is out of the build since 2026-12-15. (When the size matters)
- **With Comment on, a press outside the panel that closes its popover also picks the element under it** and opens the box of a new comment: the listener of the press outside never stops the press. The layer could leave alone a press that closed a popover. (When it gets in the way)
- **The comment layer reads the page at the width of the window,** and the canvas reads the same comment at the width of the screen: a label or a count of copies that differs by width makes the comment stale on the canvas, and an element that the app shows only at the width of the window is in the pin of the lost comments there. The comment reaches the agent all the same. (When it gets in the way)
- **The top layer of the browser is above the comment layer:** a modal `dialog` or a `popover` of the app can cover the box of a comment. (When a page has one)
- **The marks of the page and the pins of the canvas can have different numbers:** the page numbers the comments of each width of its combination together, and the canvas numbers the pins of each frame, thus of one width. A screen with comments at two widths has the same comments with other numbers. (When it gets in the way)
- **A listener of the app on the window in the capture phase, made before the hold,** runs before the hold of the comment mode and is not held: the hold is made when Comment goes on, and the browser calls the listeners of one target in the sequence in which they were made. (When an app has one)
- **The events of the panel reach a listener of the app in the capture phase:** the panel stops them at its host, thus a menu of the app that listens there can close at a click on the panel. (When it gets in the way)
- **A comment of the page takes the undo steps of its screen in an open canvas,** because the sync replaces the list, as after a write of the agent. (When it gets in the way)

- **Fifty new edits in one step** (2026-12-08). A token change of a group of 50 elements, in a host with a large stylesheet, gives one task of 57 to 71 ms. It is not the Design tab: 50 new edits of one screen that go into the edits store with nothing selected give the same task, and 25 edits give none. It is the way of many new edits through the preview and the measure of the marks of the canvas; Remove of a group takes it too, and has no limit of elements. Possible fix: the preview and the measure of the marks in slices. (When a group change is slow at work) **Fixed on 2026-12-10:** the preview found the nodes of each target with a walk of the whole document for each target; it now walks the document one time for all targets (`applyPreview`), and an edit no longer renders the frame (`FramePreview`). Measured in a copy of that host (the dev build, the browser pane visible, 50 color edits of one screen put into the edits store with nothing selected, 5 rounds, the pauses of the event loop over 8 ms counted with a message loop): before, each change blocked the page for 58 to 61 ms in one task (the `longtask` entries 50 to 68 ms), and its undo for 11 to 19 ms; after, the change blocks it for 14 to 18 ms and the undo for 10 to 11 ms, with no task over 50 ms. The 10 to 20 ms pauses after it are the slices of the Issues lists, as before.
- **The rectangle selects an element that the page hides.** A candidate of the rectangle is each element with a size, also one with `visibility: hidden` or `opacity: 0`, or one that a parent clips in a frame with no crop; a click cannot pick such an element. "Select all the same" takes them too. (When it gets in the way)
- **"In each frame" reads only the frames that are loaded.** A frame with no document yet (right after the editor opens) is left out with no sign. (When it gets in the way)
- **Two own components with one name and the same text** from two files are one for "Select all the same": the location of an element does not carry the import of its tag. (When it gets in the way)
- **A group over the limit has no rows and no text.** Above 50 elements the Design tab reads no styles, thus the Content section is not there either. (When the user needs a change of more elements at once)
- **The measure of a large application shell** (2026-11-25). For a screen whose content scrolls inside a root as tall as the viewport, each measure reads the heights of each element of the frame document and forces up to eight layouts, and a measure runs after each change of the frame document (each change of the preview writes into it). Since 2026-11-27 the measures go through a queue of 8 ms for each animation frame, thus many frames do not measure in one task, but one measure is not cheaper. It is not a loop, and a long page that scrolls by itself is not read. A list of the parts kept between two measures would make it cheaper; it is not built.

Each item is for a later step. The step is in brackets. Seven items left this list on 2026-11-22 with the work for the four needs: the states after a change of their screen, the link of a new state, a comment with an `options` item, a comment that asks for a state that exists, and the fixed values of library components in the Issues list.

- **`code chat` is not checked.** (Moot since 0.5.0: "Send to the agent" and the option `agent` are gone.) The preset `vscode` starts `code chat --mode agent --reuse-window "<sentence>"`; `'auto'` takes it when the dev server runs in a terminal of VS Code. The command is not on the machine of the development, thus the options, the window that it takes and its exit code are from the documentation only. At work the command was not on the path (2026-11-23); the search for it in the folder of VS Code is built and has tests, and the user tries it next with `'auto'`. When it does not start, the button copies the sentence. On Windows a command that is not there gives an exit code of the shell, and the reason then reads "ended with the code 1". (The test at work)
- **The stubs are not checked with the agent at work.** Whether it loads `canvas-screen` and `canvas-apply` from the stubs in `.github/skills/`, and which skill folder it reads in a host, is not known. The table of `AGENTS.md` is the way that needs no loading. (The test at work)
- **An install from a Git address is not checked at work.** It worked here with npm 11 from a local bare repository; npm before version 11, the registry of the company and its rules for a Git dependency are not tried. The clone next to the host is the other way. React 17 in a host is not tried either. (The test at work)
- **A number of pixels under a short key of a library** (`p: 3` in a library where `p` is pixels) is not found: the tool knows only the keys of a size as CSS names them, and the pack names which of them take a scale. (When a library needs it)
- **The count of deviations is by element.** Each value with no token of an element that sets a value in the file counts, also a default of its component; only the values that the file writes as pixels or as a hex color are named as "written in the file". Possible fix: the pack names the defaults of its components. (When it gets in the way)
- **The `layout` issue is one kind:** a content that is wider than the screen. A text that is cut, two elements that lie on each other, and a control that is too small for a thumb are not found. (When it gets in the way)
- **A link between two flows** is a curve between the near edges of its two frames, and can cross a frame of a different column. Two links from one control cannot be: an `a` has one address. (When it gets in the way)
- **The quick requests are a fixed list.** A team cannot add its own without a change of `presets.ts`. Possible fix: an option of the plugin. (When the user asks)
- **The inspector counts the defaults of the library** in its line "N values have no token link" of a library element. (When it gets in the way)

- **The trackpad pinch was checked only with a test event,** a wheel event with Ctrl, which is the form of a pinch in the browser. The user checks pan, zoom, the selection and the new controls in Edge with his own mouse and trackpad. He also checks that the selects of the tokens, "None" and the three states are clear with no explanation. (Before step 5)
- **The design system that the user uses most is not known.** If it has no CSS variables, the state `linked` and the preview of a token are not possible for it, and they need a second path. See "Open risks". (Before step 5)
- **The library skill does not load by its description.** It is in `packs/<name>/skills/`, and `canvas agents` writes no stub for it, thus Copilot reads it only when it follows the link from the root `AGENTS.md` to `packs/<name>/AGENTS.md`. Check that it does, with one new screen and one request. (The test at work)
- **A part inside a component takes no comment.** The helper line of a text field cannot be selected: a click selects the whole field. In the agent check, "make this a select" thus went on a different element. The same holds for an edit, which is about the first node of the element. The user writes the comment on the component and names the part. Possible fix: select the inner parts read-only, as the decision "The inner parts of a library component" says, and give a comment on a part the target of its component and the name of the part. (When it gets in the way)
- **Small faults of the editor, seen in the agent checks.** The move controls of a heading (then in the panel) went away right after its text style edit and came back after a new selection; not seen with the arrows of the bar. The inspector header of a library `Stack` says "component Grid" (the record name of the MUI 9 Stack). With the browser pane hidden, frames out of view draw blank. (When it gets in the way)
- **An applied change inside an element makes other items of the element and its parents stale** (see "Results of edits and requests"). The label is the text of the element, 80 characters, with the texts of its children: an applied text edit, and also an applied removal or move of a child, changes the label of each parent. Other open items on them go stale. Possible fix: compare the label with the `after` of a text edit too, or match by tag and position among the siblings when the label is the only difference. (Step 5)
- **An agent write has no base check.** The agent reads a request file, the user makes and saves new edits, and the agent writes its version from its earlier read: the editor merges and takes the new items as removed by the agent. The guide tells the agent to read the file again just before it writes it and to change only the items it handled, by id. Possible fix: a revision number in the file, or the editor keeps the items that it saved after the last text that came from outside. (Step 5)
- **A moved target is saved in the request file.** When the anchor moves an edit to a different place, the sync writes the new place a short time later, also while an agent works on the screen. Possible fix: keep the new place as derived state, as `stale`, and write it only with the next edit of the user. (Step 5)
- **An edit can go stale after a change of the file.** A target moves only by one step, from the document before to the new one, and only with its neighbors (see "Results of edits and requests"). An edit goes stale when a change near it (between its two landmarks, or up to the start or the end of the file with no landmark) adds, removes or moves elements, when an applied move puts its element at a different place, when its own label changed, when the columns change, when its element is not on the page at the reload, and when the file changes again while it is stale. An edit whose element has a sibling with the same tag between the same landmarks (two dividers, two avatars) goes stale at each change of the file, also with no change near it. In a file with a repeated structure (cards with the same elements, written out one by one), a removal of one copy leaves more than one longest alignment of the tags: the edits near the repeat go stale, also when their element did not change. The user discards the edit and makes it again. Possible fix: a stronger identity than tag, column and label, for example a key of the element written by the build step. (Step 5)
- **The request file does not say of which code its places are.** An edit that waits has its old place in the request file. After a reload of the editor, or when a place comes from the file while a frame still shows the code before a change, the editor takes the file at its word: an element with the same tag and no text at that line is then taken for the one of the edit. Possible fix: a hash of the screen file next to the edits in the request file.
- **An edit can be stale while its element is there.** The place after a change needs both neighbors with a unique look to move by the same number of lines: new lines directly next to the element, or a second element with its tag between them, give stale. The same for an edit that no frame showed before the change and that has no text or not the only one. The user discards it and makes it again.
- **Two look-alikes that trade places across a landmark keep the edit at the place.** The anchor sees no props. Two elements with the same tag and the same label (or none), with an element of a unique label between them, can trade places (a hand edit, or two applied moves) with no change of the tags, columns and lines that the anchor reads; a hand edit that replaces an element with one of the same tag and lines is the same. The edit then stays at its place, on the other element. These are the only known cases; both need a move or an added element, the only changes for which the longest alignment of the tags can differ from the true map of the elements. Possible fix: as above, a key of the element written by the build step. (Step 5)
- **The editor that opens after a change of the screen file can take a look-alike.** It has no elements of the document before: it takes the element at the target when it has the same tag and label, and for an empty label the tag alone. When lines changed above the target while the editor was closed, a different element that looks the same can be at that place, and the edit changes or hides it. Possible fix: save in the request file a hash of the screen file for the targets, and treat the targets of a different hash as places of an older document. (Step 5)
- **Work files of removed screens stay.** A rename and a delete on the canvas move the request and issues files with their screen (since 2026-11-23). A screen file that a person or an agent deletes or renames by hand leaves them: the file API takes only the ids of the current screens, and nothing deletes `.canvas/requests/` and `.canvas/issues/` files of a screen that is gone. The guide tells the agent to leave out a file whose screen file does not exist. Possible fix: the plugin deletes the issues file of a screen that leaves the list; a request file stays for the user to decide. (When it gets in the way)
- **The bucket "any" of the index of the rules has 12 % of the rules** in the measured host (631 of 5117): mostly nested CSS whose last compound is a pseudo-class over `:is()` of its parent (`:is(a.x, button.x):hover`), and `*`, `:root`, `*, ::before, ::after`. Each element tests these rules with `matches`. Possible fix: a key from inside `:is()` when each part of its list has a key. (When it gets slow)
- **The signature of a stylesheet does not see each change of its rules.** It has the count, the first and the last rule of the sheet, of each group rule at its top level and of the sheet of each `@import` rule. A rule that replaces a rule in the middle of a list at the same count (since 2026-12-10 also a group rule that replaces a style rule: the check reads only the kept places of the group rules), and a change in a group rule inside a group rule, keep the old index until the sheet object changes (a new text of a style element gives a new object). A test in `rule-index.test.ts` names the two cases. Possible fix: a count of all rules, at the cost of a walk of each rule for each test. (When a library writes rules so)
- **The first reading of a document builds the index of its stylesheets in one step** (35 ms for a stylesheet of 800 kB): the longest script at the open of the editor. Possible fix: build the index in slices too. (When it gets slow)
- **The case at work of a token that the agent did not apply is not reproduced** (2026-11-27). One cause was found and fixed (a pick of an equal token gave no edit); an item with a reply of the agent now has a badge in the toolbar and an orange dot. When it happens again, the reply of the item in the Changes tab, or the item of the request file, names the cause. (The test at work)
- **The npm registry at work and OpenSpec.** `@fission-ai/openspec` is a required dependency with 66 packages: when the registry at work lacks one, the install of the tool fails, also for a user who wants no specifications. The fallback: move it to `optionalDependencies` (the code handles a missing package). It also raises the Node floor to 22.20 for each user. (Before the export at work)
- **`npm audit` reports 3 entries of high severity,** one chain: `@fission-ai/openspec` 2.3.0 → `skills` → `tar`. 2.3.0 has no fix, and npm offers only a step back to 2.0.0. The tool starts OpenSpec for its specifications only; whether a command of it unpacks an archive was not studied. (With the next version of OpenSpec)
- **The agent at work and the new skills.** Whether it loads the skills of OpenSpec from the folder that it scans, and may run `canvas openspec` with its permission rules, is not known. (The test at work)
- **The empty canvas after a restart was not seen in a browser.** The dev server was read over HTTP only: an empty list of screens, the library at level `ready`. (The next check in the browser pane)
- **An update of OpenSpec can change its skills.** The version is pinned, and the test with the real package says when the rewrite of the skills must follow. What the CLI prints still names a bare `openspec`; the guide tells the agent what to do. (At an update of OpenSpec)
- **The stories are only for the agent.** They are not on the canvas and not in the Project tab, `canvas check` does not read them, and a rename of a flow in the editor leaves the story file at its old name (the status names it). (When the user asks)
- **`@layer` is not calculated** when the editor finds the rule that wins. Group rules for container and scope count as applying. (When a library needs it)
- **A parent that is not a flex or grid container shows no preview of a move.** The frame keeps the sequence of the code, thus such a parent has no drag; the arrows of the bar and the keys move the element, and the position on the bar has the mark "no preview". The edit is saved (`previewed: false`). Possible fix: a preview that moves the nodes, which the rule of the frame writes does not permit now. (When it gets in the way)
- **A parent has one `order` edit.** A move of a second sibling replaces the move of the first one, and the first sibling goes back; thus a drag does not start while a different sibling has an open move, and the bar and the keys replace that move. Possible fix: an `order` edit that holds the whole new sequence of the parent. (When it gets in the way)
- **The drag and the arrow keys are not checked by the user.** The checks of 2026-11-22 used synthetic pointer events and keys in the browser pane. The user checks with his own mouse and trackpad whether the threshold of 4 px feels right, whether the line of the drop is clear, whether a drag starts by accident when he only wants to select, the arrow keys with the focus in the panel and on the canvas, and whether a held arrow key must repeat the move. (Before the test at work)
- **A parent that adds nodes between its children** (a line between the items) takes no move; the sample screens have no such parent, thus only the unit tests of `siblingsOf` cover it. (When a library has one)
- **No animations in popups,** because the package `tw-animate-css` is not installed. (When it matters)
- **Colors in other color spaces have no row.** The editor reads hex, `rgb()`, `rgba()`, `hsl()`, `hsla()` and `color(srgb …)`. A color written as `oklch()`, `lab()`, `color(display-p3 …)` or a mix in such a space stays in that space when computed; the inspector cannot compare it and leaves its row out. Fix when a library needs it: convert these spaces to sRGB. (When a library needs it)
- **A `keep` drops the open items of the other options with no warning in the editor.** The agent deletes the request files of each option of the base, thus a comment or an edit on an option that is not kept is not done; the guide tells the agent to name each one in the report. Possible fix: "Keep this option" says how many open items the other options have. (When it gets in the way)
- **The part of an option is not checked with an agent** (2026-11-23). The crop was checked in the browser with option files written by hand. Whether a fresh agent puts the marker `canvas-part` before the right block, keeps it there in a later change of the option, and leaves it out of the base at a `keep`, is open; `canvas check` finds only a marker that breaks a rule, not one before the wrong block.
- **A cropped option counts the deviations of its whole screen.** The count of issues in its title row and its Issues list are of the whole file, because a `keep` writes the whole file. A marker that breaks a rule shows in the title row and in `canvas check`, but it is not an issue of the Issues list (`.canvas/issues/`).
- **A mark of the canvas outside the crop is not drawn.** A pin, a dot or a marker of an element that the crop does not show comes back with "Show the whole screen"; the Changes tab lists its item all the same. A block that the library draws outside the rectangle of its first node (a menu in a portal, an absolute child) is cut by the crop.
- **Options and states with a real design system.** The checks used the sample library. Whether the options of a real screen differ in a way that helps a choice, and whether a group and a column of options are easy to read at the zoom that shows a whole flow, is not known. (The test at work)
- **An agent in an automatic mode may not be permitted to delete files that Git does not track.** In the checks of 2026-11-21 the agents moved the option files and their files in `.canvas/` to a folder outside the project in place of a delete. The result in the project is the same. (Watch it at work)
- **A style of a part inside a component has no form.** A comment asked for a text size of the label of a field; the agent wrote it through the slot props of the component. The guide of a pack names no form for an inner part, and "a pill" names no value for the corners. (The next change of the setup skill)
- **Two dots of edits can be at one point.** An element and its last child with the same bottom left corner (a `Stack` and its last chip) give two dots at the same place, one under the other. Possible fix: move a dot that has a dot at its place, or put the count of both in one dot. (When it gets in the way)
- **The time between two paints with the pins and the marks is not measured.** The pane was hidden in the check of thirty frames, thus only the work of the editor for each step of a pan was measured (about 25 ms). Measure it with a visible pane, and in Edge on the computers at work. (The test at work)
- **The actions of a title row go out first at a low zoom.** At the zoom that fits all four sample screens the 1440 frames show no "Comment on the screen" and no "Ask for options of the screen"; the user zooms in, or uses the same buttons in the header of the Changes tab. Whether that is clear is for the user to decide. (The checks of the user)
- **A draft of a closed bubble can be left at an old place.** A draft is kept by its place in the code (`draftKey`). The draft and the open bubble of the selected element follow it when the agent writes the screen file (`followPlace`, the event `moved`), and an element that is gone keeps its bubble open with the draft and the button "Add on the screen". A draft whose bubble is closed, or whose element is not selected, does not move: it stays under the old place, and a different element at that place later shows it. Possible fix: move each draft of the screen with the anchor pass. (When it gets in the way)
- **The bar, the pins, the bubble and the two tabs are not checked by the user.** The checks of step 10 ran in a hidden pane, with reads of the DOM and screenshots. The user checks them with his own mouse and trackpad in Edge, and whether a pin and its bubble are clear with no explanation and the two tabs put each thing where he looks for it. (Before the test at work)
- **A confirmation that the user asks for has no rule for its link.** The agent drew the confirmation below the main button and left the link on the main button. Whether the link moves to the confirm control, or the confirmation is a state file, is not written. (The next change of the guide)
- **Two readers of the files of a project.** `canvas init`, `sync` and `status` read the disk through `Disk` (`tools/disk.ts`), and the screen actions through `Reader` (`tools/screen-ops.ts`); `filesBelow` and `Reader.list` do the same work. One interface in one module would be simpler; the code review of 2026-11-23 left it, because the two have tests of their own and the merge touches each plan. (When one of them changes)
- **The sample token entry is written by hand.** `packs/mui/library/tokens.ts` does not call `tokensFromObject`; a test compares the two. A rewrite with the helper must give a `tokens.json` that is the same byte for byte. (When the sample pack changes)
- **A rename keeps the title.** "Rename…" changes the file and the id, not `meta.title`; after a rename of `forgot-password` to `password-reset` the title said "Forgot password". The agent left it, because the title is an action of the user. Possible fix: the rename dialog offers the title too. (When it gets in the way)
- **An edit during a delete goes with the screen.** An edit made while the `POST` of a delete runs is not in the request file that goes into the trash, and a restore does not bring it back. After a rename such an edit goes to the new id, and so does a change or a discard of an item (since 2026-11-23, `carriedEdits`, with the moved screens held in the request sync while the call runs, thus the order of the answer and the new list does not matter). (When it gets in the way)
- **A rename and a parse error.** A rename reads and writes only the request files that it changes (since 2026-11-23). A screen file with a parse error keeps its links and its relation after a rename, with no note. A file that goes while a screen action reads the folder gives an error of the server. (When it gets in the way)
- **A color role as a text prop of a component of MUI 9** (`<Typography color="text.secondary">`) wrote no color in the setup of the proof, by the report of the agent. The library skill of the sample pack now writes `color="textSecondary"` and warns against the form with a dot; the form is not checked in the editor. (When a library skill writes a role as a text prop)
- **The full cycle is proved only on invented material** (2026-12-11). One run of each case on this machine, with subagents of this repository. Open: a real transcript and a real discussion, a page in an application with the work library, whether the four descriptions make the agent at work load the right skill, what the agent there reads of a PDF or a long transcript, and whether the line `/sources/` of `.gitignore` is right for the repositories at work. (At the test at work)
- **A retelling is not always marked as one.** In run 1 not each part of a story that rests on the words of a participant said so in its text; the status was `confirmed` all the same, as the rule permits. (When it misleads a reader)
- **The later steps of an independent tool.** Not built, by the plan: a drag of the title of a frame along its row (the menu has "Move left" and "Move right"); the menu of a screen on a row of the Project tab; a command of the user that runs an agent with no window, with its output in a log; `canvas wait`; a note of `canvas dev` when the copy of the guide in a host is older than the tool; the extra Vite config of a project for the aliases and loaders of a host; a list of the flows for the sequence of the rows; the tokens from the page; a name of the tool in the internal registry. (When the user asks)

## Current state

`docs/development.md`, section "Current state", has the state of the branches, of the clean repository and its last tag, and what is not done yet; this section does not repeat it.

## Next steps

The plans of the done steps are in `docs/plans/completed/`.

1. The user, with his own mouse and trackpad at work: the floating panel, Comment on the page (the hold, a text selection against a rectangle, Alt+C), Canvas, the pins, and Preview with the app that works in a frame.
2. A real prototype of the user with the internal library: the setup from an empty folder, the tokens, the single file, and the agent there with the new guide.
3. A new export into the clean repository with a new tag, when the user asks.
