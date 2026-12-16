# Canvas Editor

## What this project is

A prototype that works, and a canvas of its screens. The prototype is an ordinary app (Vite, React, TypeScript), built from the parts of one React component library. A person opens it and does the task; a panel on it switches the states of each screen, and in the dev server a person writes comments on the page itself. The canvas is a view of the same app: it shows each screen, in each of its states, as a frame. A person selects elements there, changes them and writes comments; the tool saves each as a request, and you, the agent, write each request into the code. Code is the source of truth: you create the screens, you make them work, you apply the requests, and you keep each screen within the library, except where the user asks for a part that the library lacks or brings a screen of an application as it is: the canvas then marks what is not from the library.

Read this file first, and then `context.md` when it is there. Then read only the file of your job, as the table below says. Each path in this file is relative to the root of the app (the folder of its `vite.config.ts`), except the links, which are relative to this file.

## The folders

| Path | What it is |
|---|---|
| `src/screens/<flow>/<name>.tsx` | The screens, one file for each: working code, with its states as controls. One folder is one flow and one row on the canvas. The option `screens` of the plugin can name a different folder, or the routes of an app with its own router. |
| `src/` | The rest of the app: its entry with the providers of the library, its components, its data. You change it as the work needs. |
| `vite.config.ts` | The config of the app, with the plugin `canvas(…)`: its options name the library, the token entry, the screens and the widths. Change it only for the setup, or when the user asks. |
| `stories/<flow>.md` | The stories of a flow: what the people do in their work, and why. Optional. [guide/stories.md](guide/stories.md) has their form. |
| `openspec/` | The specifications: what the system does, and why it was decided. Optional. [guide/specs.md](guide/specs.md) has the border between a specification and a screen. |
| `sources/` | The input material: talks, notes, documents, feedback. Optional. Read it; never change a file in it. [guide/sources.md](guide/sources.md) says what a material proves. |
| `context.md` | The context of the project: the vocabulary, the product, the roles, the limits, the open questions. Optional. [guide/context.md](guide/context.md) has its form. |
| `handoff/<yyyymmdd>.md` | The handoff to the developers, written on request: a record of its day. Optional. |
| `canvas/` | This guide (`canvas/AGENTS.md`, `canvas/guide/`), a copy that the tool writes: do not change it by hand. In an app with its own router, `canvas/flows/` is the project's own: the pinned frames of each flow (`flow.json`). Never delete it with the copy. |
| `canvas/library/` | What you must know about the component library: `AGENTS.md` (its packages, its breakpoints, how an edit is written with it) and the library skill that it links. The project's own. |
| `.canvas/requests/` | The request files that the editor and the page of the prototype write, one for each screen with open edits. |
| `.canvas/issues/` | The Issues list of each screen, written by the editor while it is open. Read it; do not change it. A `keep` deletes the file of each option that it deletes. |
| `.canvas/tokens.json` | The tokens of the library, written from the token entry. Do not change it by hand. |
| `agents.json` | The coding agents of the project, written by `canvas init --agent`. Optional. |
| `archive/` | What a restart moved away. A reference: read it only when the user asks, and copy nothing from it by your own decision. |
| `../src/`, `../tools/` | The tool itself. A screen or a request never changes them. |

The input material (`sources/`), the context (`context.md`, the world around the work), the stories (`stories/`, the work of the people), the specifications (`openspec/`, the behavior of the system) and the handoff (`handoff/`) are optional layers next to the screens, and none is a condition of a different one: when a layer is there, use it; when it is not, do not ask for it and do not invent its content.

## What to read

| The situation | Read |
|---|---|
| No library is connected: `canvas status` says level `none`, the canvas says "No library is connected", or the user says `Connect a library as the skill canvas-library-setup says.` Do level 1 before a screen. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| Level 2: the library is connected and its tokens are not set up: `canvas status` says level `connected`, the canvas says "The tokens are not set up", or the user says `Set up the tokens of the library as the skill canvas-library-setup says.` You can create screens meanwhile, as `canvas-screen` says. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| The library is added, replaced or updated. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| **How to create a screen:** the user asks for a new screen, a flow, a state, an option, or asks to make a screen work, or to work at a second width. | [guide/skills/canvas-screen/SKILL.md](guide/skills/canvas-screen/SKILL.md): the sequence of the work, and who decides what |
| **Bring a screen:** the user asks to bring, copy or import a screen that an application already has onto the canvas. | [guide/skills/canvas-screen/SKILL.md](guide/skills/canvas-screen/SKILL.md), "Bring a screen that exists": the same screen, with its deviations shown, not a new design |
| You create or change a screen, for each reason. | [guide/skills/canvas-screen-design/SKILL.md](guide/skills/canvas-screen-design/SKILL.md): what goes on a screen and what does not |
| The screen has a chart, a diagram, a map, key numbers, numbers to compare, results of a survey, or a comparison of things. | [guide/skills/canvas-information-display/SKILL.md](guide/skills/canvas-information-display/SKILL.md), together with the design skill above |
| **Screen files:** the rules of a screen file (`meta`, the controls, the library, options, links). | [guide/screen-files.md](guide/screen-files.md) |
| **Requests:** the user says `Apply the canvas requests as AGENTS.md says.` (or the older form with `in .canvas/requests/`), or asks to apply the edits, the comments or the options of the editor. | [guide/skills/canvas-apply/SKILL.md](guide/skills/canvas-apply/SKILL.md), then the full guide [guide/requests.md](guide/requests.md) |
| **The context:** the user asks to write or update the context of the project or its vocabulary, or to read the material in `sources/`. | [guide/skills/canvas-context/SKILL.md](guide/skills/canvas-context/SKILL.md) |
| **Feedback:** the user gives a record of a discussion, a review or a test of the screens, or asks to go through the remarks of other people. | [guide/skills/canvas-feedback/SKILL.md](guide/skills/canvas-feedback/SKILL.md) |
| **Stories:** the user asks to write or change the stories of a flow, to derive them from screens, or asks which stories have no screen. | [guide/skills/canvas-stories/SKILL.md](guide/skills/canvas-stories/SKILL.md) |
| **Pages:** the user asks to move a screen of the prototype into a different application, or to change a page that came from a screen. | [guide/skills/canvas-page/SKILL.md](guide/skills/canvas-page/SKILL.md), with [guide/pages.md](guide/pages.md) |
| **Handoff:** the user asks to hand the work over to the developers, or to collect the state of the project in one document. | [guide/skills/canvas-handoff/SKILL.md](guide/skills/canvas-handoff/SKILL.md) |
| **Specifications:** the user asks for a specification, a requirement, or a change of OpenSpec. | [guide/specs.md](guide/specs.md), then the skills of OpenSpec that it names |
| The user asks to check the screens or to fix the deviations from the library. | [guide/skills/canvas-check/SKILL.md](guide/skills/canvas-check/SKILL.md) |
| You choose a component or a token, or write an edit with the library. | `canvas/library/AGENTS.md` and the library skill that it links; when they are not there, [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |

The two design skills (`canvas-screen-design` and `canvas-information-display`) name no component and hold for each library. `canvas/library/` gives the components and the tokens.

## What stays fixed

These three things hold also when the user asks for a different thing:

1. **The form of a screen file:** one file for one screen, with `meta`; its states as controls, never as a second file and never as a switcher that you draw; the parts of the library, and what is not from the library only where the user asked for it or the app has it; and no text that is not a text of the product: a note about the prototype (what is not built, what is a sample) goes into your report, never on a screen. [guide/screen-files.md](guide/screen-files.md) has the rules.
2. **No change of the library:** not of its package, its theme, its token entry, and not of `.canvas/tokens.json`. When a task needs one, say so in your reply. The one exception is the setup of the library itself (`canvas-library-setup`).
3. **For a request, no change outside the source folder of the app** (its screens and its components), except the request files in `.canvas/requests/` and the issues files of the options that a `keep` deletes, as [guide/requests.md](guide/requests.md) says.

## Commands

The app has its own scripts: `npm run dev` starts it with the comments and the canvas (on the panel of the prototype, "Comment" comments on the page itself and "Canvas" opens the canvas, also at the address `/__canvas/`), and `npm run build` builds the prototype with no canvas; with the option `singleFile` of the plugin the result is one HTML file.

The guide writes each command of the tool as `canvas <command>`. Here, `canvas <command>` runs as `npm run <command>`, with `--` before its arguments and options, on the sample app in `sample/` (`agents` and `export` are of the tool): `canvas check -- onboarding/welcome` is `npm run check -- onboarding/welcome`. For a different app it is `node bin/canvas.js <command> --project <folder>`.

- `canvas check -- <screen>…`: checks the named screen files with no browser, and prints each finding with its file, line and kind, the screens that it checked, and its notes (a screen with no control, the block of an option, the components of the app). With no screen, it checks all. Run it after each change of a screen.
- `canvas status`: the state of the project: the library and its level, the tokens by group, the library skill, the screens, the stories, OpenSpec, the input material (`sources/`), the context (`context.md`), the newest handoff, the findings of the check, the address of a dev server that runs, and the next step of the setup. Run it first when you are not sure what is set up.
- `canvas requests`: lists the request files with the count of their changes, and the folder that it read. Use it, not a file search: many searches leave out `.canvas/`, because Git ignores it.
- `canvas tokens`: writes `.canvas/tokens.json` from the token entry. The dev server does it too.
- `canvas init`: sets up an app: this guide in `canvas/`, the skills for the agents, a first screen, OpenSpec, two lines in `.gitignore`, and it prints what to add to `vite.config.ts` and to the entry of the app. `--library <package or folder>` names the library, `--agent <name, folder or file>` sets it up for one more coding agent.
- `canvas sync`: writes the copy of the guide again, after an update of the tool.
- `canvas openspec <command>`: runs OpenSpec, as [guide/specs.md](guide/specs.md) says. There is no bare `openspec`.
- `canvas restart`: starts the project again: moves the screens, the stories, the requests, the Issues lists, the deleted screens, the specifications, the input material, the context and the handoff into a dated folder in `archive/`, and keeps the app and its library. It prints what it would move; with `--yes` it moves it. Run it only when the user asks, and with `--yes` only after they saw that list.

A finding of the lint of the app in a screen file is the app's, not the canvas's: follow the rules of the app.

For a developer of the tool itself (`src/` and `tools/` of this repository, the guide, the documents), the app here is `sample/`: each path of an app above is in it. Read [docs/development.md](docs/development.md).
