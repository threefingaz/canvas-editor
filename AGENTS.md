# Canvas Editor

## What this project is

A canvas of screen prototypes. Each screen is a real code file, built from the parts of one React component library, and the tool shows each screen as a frame on a canvas. A person edits the screens on the canvas; the tool saves each edit as a request, and you, the agent, write each request into the code. Code is the source of truth: you create the screens, you apply the requests, and you keep each screen within the library, except where the user asks for a part that the library lacks or brings a screen of the application as it is: the canvas then marks what is not from the library.

Read this file first, and then `context.md` when it is there (in a project in a host, in the root of the host). Then read only the file of your job, as the table below says. Each path in this file is relative to the folder of this file, except where a row names the root of the host.

## The folders

| Path | What it is |
|---|---|
| `screens/<flow>/<name>.tsx` | The screens, one file for each. One folder is one flow and one row on the canvas. You write these files. |
| `components/<Name>.tsx` | The own components of the project: parts that the library does not have and that the user asked for. A screen can import them, and the canvas marks each as not from the library. [guide/screen-files.md](guide/screen-files.md) says when you write one. |
| `stories/<flow>.md` | The stories of a flow: what the people do in their work, and why. Optional. [guide/stories.md](guide/stories.md) has their form. |
| `openspec/` | The specifications: what the system does, and why it was decided. Optional. In a project in a host, it is in the root of the host. [guide/specs.md](guide/specs.md) has the border between a specification and a screen. |
| `sources/` | The input material: talks, notes, documents, feedback. Optional. In a project in a host, it is in the root of the host. Read it; never change a file in it. [guide/sources.md](guide/sources.md) says what a material proves. |
| `context.md` | The context of the project: the vocabulary, the product, the roles, the limits, the open questions. Optional. In a project in a host, it is in the root of the host. [guide/context.md](guide/context.md) has its form. |
| `handoff/<yyyymmdd>.md` | The handoff to the developers, written on request: a record of its day. Optional. In a project in a host, it is in the root of the host. |
| `packs/<name>/` | The library pack: all that is specific to the component library. `packs/<name>/AGENTS.md` names its packages, its breakpoints and how an edit is written with it, and links its library skill. |
| `.canvas/requests/` | The request files that the editor writes, one for each screen with open edits. |
| `.canvas/issues/` | The Issues list of each screen, written by the editor while it is open. Read it; do not change it. A `keep` deletes the file of each option that it deletes. |
| `tokens.json` | The tokens of the library, written by `canvas tokens`. Do not change it by hand. |
| `agents.json` | The coding agents of the project, written by `canvas init --agent`. Optional. |
| `canvas.config.ts` | The screen widths of the project and `agent`, the way of "Send to the agent". |
| `guide/` | The guide: the rules of a screen file, the guide of the requests, and the skills. |
| `archive/` | What a restart moved away. A reference: read it only when the user asks, and copy nothing from it by your own decision. |
| `dist/` | The prototype site, written by `canvas build`. |
| `src/`, `tools/` | The tool itself. A screen or a request never changes them. |

The input material (`sources/`), the context (`context.md`, the world around the work), the stories (`stories/`, the work of the people), the specifications (`openspec/`, the behavior of the system) and the handoff (`handoff/`) are optional layers next to the screens, and none is a condition of a different one: when a layer is there, use it; when it is not, do not ask for it and do not invent its content.

## What to read

| The situation | Read |
|---|---|
| No library is connected: `packs/` has no pack, `canvas status` says level `none`, the editor says "No library is connected", or the user says `Connect a library as the skill canvas-library-setup says.` Level 1 is one command, `canvas init`; do it before a screen. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| Level 2: the library is connected and its tokens are not set up: `canvas status` says level `connected`, the editor says "The tokens are not set up", or the user says `Set up the tokens of the library as the skill canvas-library-setup says.` You can create screens meanwhile, as `canvas-screen` says. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| The library is added, replaced or updated. | [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |
| **How to create a screen:** the user asks for a new screen, a flow, a state, an option, or a screen at a second width. | [guide/skills/canvas-screen/SKILL.md](guide/skills/canvas-screen/SKILL.md): the sequence of the work, and who decides what |
| **Bring a screen:** the user asks to bring, copy or import a screen that the application already has onto the canvas. | [guide/skills/canvas-screen/SKILL.md](guide/skills/canvas-screen/SKILL.md), "Bring a screen that exists": the same screen, with its deviations shown, not a new design |
| You create or change a screen in `screens/`, for each reason. | [guide/skills/canvas-screen-design/SKILL.md](guide/skills/canvas-screen-design/SKILL.md): what goes on a screen and what does not |
| The screen has a chart, a diagram, a map, key numbers, numbers to compare, results of a survey, or a comparison of things. | [guide/skills/canvas-information-display/SKILL.md](guide/skills/canvas-information-display/SKILL.md), together with the design skill above |
| **Screen files:** the rules of a screen file (`meta`, only the library, states, options, links). | [guide/screen-files.md](guide/screen-files.md) |
| **Requests:** the user says `Apply the canvas requests as AGENTS.md says.` (or the older form with `in .canvas/requests/`), or asks to apply the edits, the comments or the options of the editor. | [guide/skills/canvas-apply/SKILL.md](guide/skills/canvas-apply/SKILL.md), then the full guide [guide/requests.md](guide/requests.md) |
| **The context:** the user asks to write or update the context of the project or its vocabulary, or to read the material in `sources/`. | [guide/skills/canvas-context/SKILL.md](guide/skills/canvas-context/SKILL.md) |
| **Feedback:** the user gives a record of a discussion, a review or a test of the screens, or asks to go through the remarks of other people. | [guide/skills/canvas-feedback/SKILL.md](guide/skills/canvas-feedback/SKILL.md) |
| **Stories:** the user asks to write or change the stories of a flow, to derive them from screens, or asks which stories are not drawn. | [guide/skills/canvas-stories/SKILL.md](guide/skills/canvas-stories/SKILL.md) |
| **Pages:** the user asks to turn a screen into a page of the application, to make a screen or the prototype work, or to change a page that came from a screen. | [guide/skills/canvas-page/SKILL.md](guide/skills/canvas-page/SKILL.md), with [guide/pages.md](guide/pages.md) |
| **Handoff:** the user asks to hand the work over to the developers, or to collect the state of the project in one document. | [guide/skills/canvas-handoff/SKILL.md](guide/skills/canvas-handoff/SKILL.md) |
| **Specifications:** the user asks for a specification, a requirement, or a change of OpenSpec. | [guide/specs.md](guide/specs.md), then the skills of OpenSpec that it names |
| The user asks to check the screens or to fix the deviations from the library. | [guide/skills/canvas-check/SKILL.md](guide/skills/canvas-check/SKILL.md) |
| You choose a component or a token, or write an edit with the library. | `packs/<name>/AGENTS.md` and the library skill that it links; with no pack, [guide/skills/canvas-library-setup/SKILL.md](guide/skills/canvas-library-setup/SKILL.md) |

The two design skills (`canvas-screen-design` and `canvas-information-display`) name no component and hold for each library. The library pack gives the components and the tokens.

## What stays fixed

These three things hold also when the user asks for a different thing:

1. **The form of a screen file:** one file for one screen, with `meta`; the parts of the library, and what is not from the library only where the user asked for it (an own component in `components/`, a screen brought as it is); no state, no handlers, no import from the tool, and no text that is not a text of the product: a note about the picture (what is not drawn, what is a sample) goes into your report, never on a screen. [guide/screen-files.md](guide/screen-files.md) has the rules.
2. **No change of the library:** not of its pack in `packs/`, and not of `tokens.json`. When a task needs one, say so in your reply. The one exception is the setup of the library itself (`canvas-library-setup`: its two levels, and an update of the library), and the provider step of `canvas-screen` ("Before the tokens are set up").
3. **No change outside `screens/` and `components/` for a request**, except the request files in `.canvas/requests/` and the issues files of the options that a `keep` deletes, as [guide/requests.md](guide/requests.md) says. What a command of the tool writes (`dist/` of `canvas build`) is not your change.

## Commands

The guide writes each command of the tool as `canvas <command>`. Here, `canvas <command>` runs as `npm run <command>`, with `--` before its arguments and options (or `node bin/canvas.js <command>`, with no `--`): `canvas check -- onboarding/welcome` is `npm run check -- onboarding/welcome`, and `canvas init --library @mui/material@^9` is `npm run init -- --library @mui/material@^9`.

- `canvas check -- <screen>…`: checks the named screen files with no browser, and prints each finding with its file, line and kind, the screens that it checked, and for each option the block that its marker gives. With no screen, it checks all. Run it after each change of a screen.
- `canvas build`: the type check, then the build of the prototype site into `dist/`.
- `canvas tokens`: writes `tokens.json` from the token entry of the library pack.
- `canvas dev`: starts the editor at http://localhost:5173/ and the site at http://localhost:5173/site.html (with `--port <number>`, at that port; the command prints the address).
- `canvas preview`: serves the built site from `dist/`.
- `canvas init`: connects a library at level 1 (the pack, an empty token entry), as [canvas-library-setup](guide/skills/canvas-library-setup/SKILL.md) says. In a project of its own it needs `--library <package>[@<range>]` (with no range, `latest`), and then `npm install`; in a host it finds the library that the host has installed. It also sets up OpenSpec (`openspec/` and its skills) in the root of the host, and adds the line `/sources/` to the `.gitignore` of the host when no line names that folder (with `!/sources/` Git tracks the material). `--agent <name, folder or file>` sets it up for one more coding agent.
- `canvas status`: the state of the project: the library and its level, the tokens by group, the library skill, the screens, the stories, OpenSpec, the input material (`sources/`), the context (`context.md`), the newest handoff, the findings of the check, the address of a dev server that runs, and the next step of the setup. Run it first when you are not sure what is set up.
- `canvas sync`: in a project in a host, copies this file and `guide/` again from the tool, after an update of the tool. Do not change the copy by hand.
- `canvas openspec <command>`: runs OpenSpec, as [guide/specs.md](guide/specs.md) says. There is no bare `openspec`.
- `canvas restart`: starts the project again: moves the screens, the own components, the stories, the requests, the Issues lists, the deleted screens, the specifications, the input material, the context and the handoff into a dated folder in `archive/`, and keeps the library and its tokens. It prints what it would move; with `--yes` it moves it. Run it only when the user asks, and with `--yes` only after they saw that list.

A path in a request file and in the output of `canvas check` is relative to the folder of this file.

In a host, `canvas build` runs the type check with `tsconfig.json` of this folder. When the host has no types of React (`@types/react`), it fails before any work: run it once before you change a file, and name the errors that were there in your report; do not install a package for them. The lint and the type check of the host can read this folder too: a finding of their rules in a screen file is not a finding of the canvas. Name it in your report, and tell the user that their config can leave this folder out (`archive/` in it at least: no file of the project imports it); do not change that config.

For a developer of the tool itself (`src/`, `tools/`, the guide, the documents): read [docs/development.md](docs/development.md).
