---
name: canvas-handoff
description: Collect one dated document for the developers from the state of the project, the file `handoff/<yyyymmdd>.md`, with the stories, the objects, the requirements and the reasons of the decisions, the alternatives, the open questions, the pages of the prototype and the deviations from the library. Read this skill when the user asks to hand the work over to the developers or to a different team, to prepare a handoff, or to put the result of the project into one document (передача в разработку, передать разработчикам, хендофф, документ для разработки, собрать итог проекта). Do not read it to write a requirement or a change of OpenSpec, which is the job of `guide/specs.md` and the skills of OpenSpec, to build a working page, which is the job of `canvas-page`, or to write the stories or the context, which are the jobs of `canvas-stories` and `canvas-context`.
---

# The handoff

The handoff is one document for the people who build the product: what the work is, what was decided and why, what nobody knows yet, and where the prototype shows it. It collects what the project has already; it adds no decision and no requirement of its own.

A path in this skill is relative to the root of the app (the folder of its `vite.config.ts`). A Markdown link is relative to this file. `canvas <command>` runs as `AGENTS.md` says.

## Read first

The whole project, or only the flows that the user names. Each of these is optional: with a layer that is not there, do not ask for it and do not make it now.

1. **`context.md`,** for the words of the document, the limits and the open questions ([The context](../../context.md)).
2. **The stories** of the flows ([Stories](../../stories.md)).
3. **The specifications:** `openspec/specs/`, the open changes in `openspec/changes/`, and the closed ones in `openspec/changes/archive/`, whose proposals and designs have the reasons ([Specifications](../../specs.md)).
4. **The screens** with their controls (each value is a state), **and the pages** of the application that came from them ([Pages](../../pages.md), "The name of a page").
5. **The deviations:** run `canvas check`, and read `.canvas/issues/<screen id>.json` of each screen when it is there. Fix nothing: that is the job of [canvas-check](../canvas-check/SKILL.md).

With no stories, no specifications and no screens, there is nothing to hand over: say so, and write no file. An older handoff is no source: its content can be out of date.

## The file

- **`handoff/<yyyymmdd>.md`**, with the date of today. When that file is there, take `handoff/<yyyymmdd>-2.md`, then `-3`: a new request writes a new file.
- **It is a record of its day.** Write it only when the user asks. Nobody keeps it up to date, and you never change an older file, also when the project changed since. A correction that the user asks for in the file that you just wrote goes into that file.
- It is in the language of the project, the headings too. Keep it short: a line or two for each thing, and a link to the file that has the rest. A link is relative to the document (`../openspec/specs/returns/spec.md`).
- Git does not track `sources/` by default, thus a developer often cannot open a file there: name it as a source, and write what it says in your own words, with the role and not the name of a person ([Input material](../../sources.md)).

## The sections

In this sequence, below a title with the date and one line that says what `assumed` and `unknown` mean:

| Section | What it says | Where it comes from |
|---|---|---|
| **The process** | The stories in the sequence of the work, by stage: the id, who acts and when, the principle of acting, and the goal. Write out a carrier or a goal that a story takes over from the story before it. | The stories |
| **The objects** | Each thing that the people work with, what happens to it from step to step, and its states | The objects of the stories, the specifications |
| **The requirements and their reasons** | Each requirement in one line, with a link, the id of its story and the reason of the decision. A requirement of an open change is "proposed". | `openspec/` |
| **The alternatives** | The chosen principle, and each one that was rejected or set aside, with its reason | `Form` and the alternatives of the stories; the proposals and designs of the closed changes |
| **Open questions, assumptions and risks** | What nobody knows and what it would change; what is only assumed; what goes wrong when an assumption is false | `context.md`, the stories, the open changes, the code of the pages |
| **The prototype** | How to open it (the command, or the HTML file of the build), each screen with its id and its controls with their values, and what in it is sample data or does nothing. Each page that came from a screen, with its path. | The screens and the pages |
| **The deviations from the library** | What the prototype uses that the library does not have, or a value with no token, with its file; an own component, which the library could get | `canvas check` with its notes, the issues files |

**A section whose layer is not there is left out,** and so is one that has nothing to say: no empty heading, and no "there are no stories" in the document. The report names what was missing.

In the issues files, leave out an issue with `set: "library"`, which is a default of a component. The editor writes these files only while it is open: with none, the section has what `canvas check` found.

## The marks

The reader must see what is known and what is guessed.

- **Each `assumed` and `unknown` keeps its mark,** in each section where the statement occurs, in the form that the stories have: `[assumed]`, `[unknown]`. Never take a mark out because the statement is probable. A `confirmed` part needs no mark.
- **An assumption is never a requirement.** It goes into the assumptions, also when the prototype already works that way. A rule that a screen or a page carries out and that no specification states is an assumption: write it there, with `[assumed]`.
- **A requirement that rests on an assumption** keeps its place, with the assumption named next to it and marked.
- **A risk that you derived** is an assumption too, with its mark.
- **A rejected alternative keeps its reason.** When no file gives the reason, write that it is not known; do not invent one.
- **An option of the canvas is no alternative:** it is a choice of the look. A screen with options that are still open is named in the section of the prototype: its look is not decided.
- **Two layers that contradict each other** (a page and a specification, a story and a screen) are an open question with the two sides. Do not choose one.

## Report

In about five lines:

- the path of the document;
- the sections that were left out, in one line that names what was missing ("No stories and no specifications, thus no process and no requirements");
- the open questions and the assumptions that a developer meets first;
- the edits of the editor that are not applied yet, when `.canvas/requests/` has a file: the prototype does not show them.

Change no other file: what you found wrong on the way goes into the document or the report.
