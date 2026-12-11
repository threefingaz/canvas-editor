---
name: canvas-page
description: Build a working page of the application, with behavior and data, from a screen of the canvas and its states. Read this skill when the user asks to turn a screen into a page, to make a screen or the prototype work, to build the finished or clickable prototype in the application from the screens, or to bring a change of a screen into its page (сделать страницу из экрана, рабочий прототип, кликабельный прототип, оживить экран, перенести экран в приложение). The rules of a page are in `guide/pages.md`. Do not read it to draw a screen, a state or an option on the canvas, or to bring a page of the application onto the canvas, which are the jobs of `canvas-screen`, or for links between screens on the canvas, which need no page.
---

# Build a page from a screen

The task is one page of the application: the same form as the screen, now with behavior. Read [Pages](../../pages.md) before the work: the name of a page, who holds the form, and where a change goes.

`screens/`, `components/`, `packs/` and `stories/` are in the folder of the project (the folder of `AGENTS.md`); `context.md`, `openspec/` and the code of the application are at the root of the host. A Markdown link is relative to this file. `canvas <command>` runs as `AGENTS.md` says.

**With no application, stop.** When the canvas is a project of its own (no host around the folder of `AGENTS.md`), or the host has no code that renders a page, say so: there is no place for a page. Name the site of the canvas as the result to show (`canvas build` writes it into `dist/`), and change nothing. Do not start an application.

## Read first

1. **The screen,** its states (`stateOf` with its id), and its other widths (`<name>-mobile`, `-tablet`). An option that is still open is not a part of the page: build the base, and name the option.
2. **The layers that are there:** `context.md` for the words, the specifications of this behavior in `openspec/` (and an open change), the stories of the flow. With a layer that is not there, do not ask for it.
3. **A page of the application near the new one:** how it gets its route, its data and its shell, how it uses the library, and where its components and tests are. The new page is written as that page is, not as a screen file is.
4. **`packs/<name>/AGENTS.md`** and the library skill that it links, for the parts and the breakpoints.

## Build

1. **Run the checks of the application one time** (its build, its lint, its tests, as its `package.json` and its instruction files name them), thus you know the errors that were there.
2. **The file:** one page for the screen with its states and widths, at the path that the name of the screen gives ("The name of a page" in [Pages](../../pages.md)). When a file is there, see "When the page is there" below.
3. **Change the picture into a page:**

   | In the screen | In the page |
   |---|---|
   | The states | The states of the one page, each with the condition that leads to it |
   | The widths | One layout, with the breakpoints of the library |
   | A link to a screen (`href="#/<screen id>"`) | The navigation of the application. A link to a state of this screen is behavior: what the person does there leads to that state. |
   | A fixed value | Data, from where the near page gets it. With no source, sample data in one place, in the form that the application uses: do not invent a server. |
   | Rows that are written out | One row for each item of the data |
   | The shell that the screen draws | The shell of the application |
   | `meta`, the marker `canvas-part` | Nothing |

   Keep the parts, the texts and the sequence of the screen: the design is decided. A link to a screen that has no page goes nowhere yet: leave the control without an effect, and name it in the report.
4. **The behavior** comes from the specification. Where it says nothing, build the least behavior that the states show (what leads from one state to the next, and back), and write down each rule that you assumed: a limit, a condition, a text of an error, what is kept. An `[assumed]` statement of the context, and an `assumed` or `unknown` part of a story, is an assumption too. How the behavior feels (a wait, an undo, the focus after an action) is in [canvas-screen-design](../canvas-screen-design/SKILL.md). Do not add a state that no screen and no specification has: name it when the task stops without it.
5. **An own component** of the screen (`components/<Name>.tsx`) is copied into the place of the components of the application, with its stylesheet; the copy of the canvas stays as it is. When the application has that component already (a comment at the top of the copy can name its source), use the one of the application, and name the difference when the two differ.
6. **Connect the page:** its route, and an entry of the navigation when the screen shows one. Change no other page, install no package and change no library: say what is needed, and the user decides.

Do not change the screen, its states or a specification.

## Check

Run the checks of the application again, and fix what your work broke. Then do the task on the page in a browser when you have one, through each state and at each width that was drawn; with no browser, say that you did not see the page.

## Report

In about ten lines:

- the page, its path and how to open it;
- **each rule that you assumed,** one line each, the most important first;
- what the screen shows and the page does not, and where the page differs from the screen;
- the components that you copied, with the two paths, and the sample data;
- the checks, with the errors that were there before.

Then, when no line of `context.md` names the folder of the pages, **propose that line** as "The name of a page" in [Pages](../../pages.md) writes it, with what it gives: a later change of the screen then says that it has a page. Write it only when the user accepts it; with no `context.md`, the file then has this line only.

## When the page is there

- **The page of this screen, built before:** it holds the form, and it can be ahead of the screen. Change the page in its place and bring only what the user asked for. Where the two differ in a thing that the user did not name, the page stays, and you name the difference.
- **A page that does a different thing:** ask the user for a name before you write. Never replace it by your own decision.
