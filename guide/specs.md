# Specifications

A specification says what the system does, and a change of it says why that was decided. The specifications of a project are in `openspec/`, in the form of OpenSpec, an outside tool that the canvas starts. The skills of OpenSpec have the sequence of the work: how to propose a change, carry it out and close it. This file says only how the specifications stand next to the screens and the stories.

`openspec/` and the skills of OpenSpec (`.agents/skills/openspec*/`) are in the root of the app (the folder of its `vite.config.ts`). Each path in this file is relative to it; a Markdown link is relative to this file.

Specifications are an optional layer. Write or change one only when the user asks for it. With no `openspec/`, do not mention it while you work on a screen.

## The border

The canvas holds the form: what a person sees, and where. A specification holds the behavior: the rules, the conditions and the states, which stay true when each screen is drawn again in a different way.

| The decision | Its place |
|---|---|
| The reason for a return is chosen before the receipt is scanned, on one screen | The canvas: a screen file |
| Three ways to place the list of the returned items | The canvas: options |
| The text of the message when a return is too late, and its color | The canvas: a value of a control of the screen |
| A return is accepted up to 30 days after the sale | A specification: a rule |
| A return over 200 needs a second assistant | A specification: a condition |
| A return that waits for the second assistant is kept until the shop closes | A specification: a state and its end |

- **An option never goes into a change.** A choice of a layout is no requirement, also after the user kept one option.
- **A state has two halves.** The specification says when it occurs and what is then possible; the screen shows it, as a value of a control. The prototype also behaves (a send that fails, a list that filters): that is a way to try the form, and no rule is decided by it. When a rule is in the code of a screen and in no specification, name it in your report.
- **A request of the canvas writes no specification.** When an edit, a comment or a kept option changes a rule, do the part of the form as [Requests](./requests.md) says, and name the rule in your report; the user decides on a change.
- **A change does not draw.** A screen that the change needs is a job of its own, in the sequence of [canvas-screen](./skills/canvas-screen/SKILL.md).

Not sure on which side a decision is? Ask: if a person did the same work with a different screen, would it still hold? When it would, it is behavior.

## The words of a change

When the project has a [context](./context.md) (`context.md`), read it first: a proposal and its requirements take their words from its vocabulary, and "Why" keeps to its limits. A statement with `[assumed]` is no requirement: name it as an assumption. With no such file, do not ask for one.

## A change and the stories

When a flow of the change has a story file (`stories/<flow>.md`, [Stories](./stories.md)), read it first. With no story file, leave out what this section says, and do not ask for stories.

- **The reason comes from the goals.** "Why" of the proposal is built from the goals of the stories that the change touches, with their ids. Do not invent a reason: when the goal of a story is `unknown`, write that it is, and ask.
- **A requirement names its story:** the id, `S-<number>`, in the text of the requirement that carries the story out. A requirement that serves no story names none.
- **A decision names what it rests on:** the part of the story, and its status when that is `assumed` or `unknown`.
- **A change does not change a story.** When the two differ, name the difference in your report. The skill [canvas-stories](./skills/canvas-stories/SKILL.md) changes a story, when the user asks.

### The section "Stories and screens"

The proposal of such a change has a section "Stories and screens": each story of the change, with the ids of the screens that carry it out, and the state when it is one of a control, and each story with no screen. Find them as job 3 of [canvas-stories](./skills/canvas-stories/SKILL.md) does.

```markdown
## Stories and screens

- S-4 Decide on the return: `returns/decide`, also with `return: too late`
- S-5 Put the item back on sale: no screen
```

This is the one place where a story and a screen are written next to each other. It is a record of the day of the proposal: nobody keeps it up to date, and a later rename of a screen does not change it.

## The command

Run OpenSpec as `canvas openspec <command>` (`AGENTS.md` says how `canvas` runs here), for example `canvas openspec list` or `canvas openspec validate --all`. It works in the root of the app. There is no bare `openspec` on the machine: when an output names one as the next step, run it as `canvas openspec` with the same arguments.

`openspec/config.yaml` gives the rules of this file to the skills of OpenSpec. When the project has a config of its own with no such rules, this file holds all the same.

## When OpenSpec is not set up

`canvas status` has a line for OpenSpec. When the user asks for a specification and that line says that OpenSpec is not installed or not set up:

1. Say so, and name the command that the line gives: `canvas init` sets it up; a package that is missing comes first, with the install command of that line. When the project has an `openspec/` of its own, `canvas init` does not change it and names the command that the user runs in a terminal.
2. Run them only when the user agrees.
3. Do not write `openspec/` by hand, and do not put the requirements into a different file in its place.
