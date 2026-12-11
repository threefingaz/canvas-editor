# Pages

A page is a screen that works: a part of the application, with behavior and data, built from a screen of the canvas. This file says how a page and a screen stand next to each other. The skill [canvas-page](./skills/canvas-page/SKILL.md) builds one.

A path of a page and `context.md` are at the root of the host. Each other path in this file is relative to the folder of the project (the folder of `AGENTS.md`), except a Markdown link, which is relative to this file.

Pages are optional: a project can end with its screens. Build one only when the user asks for it.

## A screen and a page

| | A screen | A page |
|---|---|---|
| Where | `screens/<flow>/<name>.tsx`, on the canvas | The code of the application |
| What it shows | A picture of one state, at one width | All the states, at each width |
| Behavior | None, only links | The behavior of the product |
| Data | Fixed values | The data of the application, or sample data in its form |
| Made from | The parts of the library | The parts of the library, as the other pages of the application use them |

A page imports nothing from the canvas, and a screen imports nothing from a page.

## The name of a page

The page of the screen `<flow>/<name>` has the same flow and the same name, in the folder and in the letter case that the pages of the application use. In an application with pages such as `src/pages/orders/OrderList.tsx`, the page of `returns/decide` is `src/pages/returns/Decide.tsx`.

- **The states and the widths of a screen are the same one page.** The page of `returns/decide-too-late` (a state, `stateOf`) and of `returns/decide-mobile` (a second width) is the page of `returns/decide`. An option has no page of its own: it belongs to its base.
- **Nothing is stored.** No screen and no page names the other one; the name is the only relation.
- **One line of the [context](./context.md) names the place,** with one example, when the user accepted it:

  ```markdown
  - The pages of the application are in `src/pages/`: the screen `returns/decide` is `src/pages/returns/Decide.tsx`. (the user, 2026-12-11)
  ```

**Does a screen have a page?** Read that line, compute the one path, and look whether the file is there. Look for no similar name and in no other folder. With no `context.md` or no such line, there is no check. When there is no check, or no file at that path, say nothing about a page.

## Who holds the form

- **A screen with no page:** the screen holds the form.
- **A screen with a page:** the page holds the form. The screen is a draft that can be behind, and nobody keeps it up to date.

To compare options for a page, bring it back to the canvas ("Bring a screen that exists" in the skill [canvas-screen](./skills/canvas-screen/SKILL.md)), keep one option, and then change the page.

## Where a change goes

| The change | Its usual place |
|---|---|
| A small change of the look of a finished page | The page |
| Options to compare | The canvas, then the page |
| A rule, a condition, a state | A change of OpenSpec ([Specifications](./specs.md)), then the page |
| A new screen | The canvas |
| The understanding of the work changed | A [story](./stories.md), when the user decides |

The two ways, the canvas and the page, are permitted. Name the usual place in one line and do what the user asks: do not refuse, and do not wait for an answer. With a layer that is not there (no `openspec/`, no stories), leave that place out.

**A request of the canvas changes no page,** also when the screen has one: [Requests](./requests.md) are for the files of the canvas. The user asks for the change of the page in words.

## The own components

A component in `components/` is of the canvas. When a page needs it, the application gets its own version, and the two copies can differ: no tool keeps them equal. The canvas edits only its own copy.

## The two results to show

| The result | What a person can do there | How |
|---|---|---|
| The site of the canvas | Look at each screen and follow the links | `canvas build` writes it into `dist/` of the project |
| The application | Do the task | The way the application runs and is published |
