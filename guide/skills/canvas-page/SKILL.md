---
name: canvas-page
description: Move a screen of the prototype into a real application, as a page of it, with its behavior, its states and the data of the application. Read this skill when the user asks to turn a screen into a page of an application, to bring the prototype or a decided screen into the product, or to bring a change of a screen into its page (сделать страницу из экрана, перенести экран в приложение, внедрить экран в продукт). The rules of a page are in `guide/pages.md`. Do not read it to create a screen, to make a screen of the prototype work or to add a state or an option, or to bring a page of the application onto the canvas, which are the jobs of `canvas-screen`.
---

# Move a screen into an application

The task is one page of the application: the same form and the same behavior as the screen, with the data and the conditions of the product. Read [Pages](../../pages.md) before the work: the name of a page, who holds the form, and where a change goes.

A path in this skill is relative to the root of the app of the prototype (the folder of its `vite.config.ts`); the path of a page is in the application. A Markdown link is relative to this file. `canvas <command>` runs as `AGENTS.md` says.

**With no application, stop.** The prototype works by itself: a screen that does not do the task yet is a job of [canvas-screen](../canvas-screen/SKILL.md). When there is no different application with code that renders a page, say so, name the build of the prototype as the result to show (`npm run build`), and change nothing. When the screens are the routes of the application already, the screen is the page: say so. Do not start an application.

## Read first

1. **The screen:** its controls with their values (each value is a state of the page), its handlers, its sample data, and the components of the prototype that it uses. An option that is still open is not a part of the page: build the base, and name the option.
2. **The layers that are there:** `context.md` for the words, the specifications of this behavior in `openspec/` (and an open change), the stories of the flow. With a layer that is not there, do not ask for it.
3. **A page of the application near the new one:** how it gets its route, its data and its shell, how it uses the library, and where its components and tests are. The new page is written as that page is, not as a screen file is.
4. **`canvas/library/AGENTS.md`** and the library skill that it links, for the parts and the breakpoints.

## Build

1. **Run the checks of the application one time** (its build, its lint, its tests, as its `package.json` and its instruction files name them), thus you know the errors that were there.
2. **The file:** one page for the screen, at the path that the name of the screen gives ("The name of a page" in [Pages](../../pages.md)). When a file is there, see "When the page is there" below.
3. **Change what is of the prototype:**

   | In the screen | In the page |
   |---|---|
   | A control (`useControl`) | Nothing of the control. Each value is a state of the page, with the condition that leads to it: the data that came, an answer of the server, what the person did |
   | The sample data of a value | Data, from where the near page gets it. With no source, sample data in one place, in the form that the application uses: do not invent a server. Use the sample data in the tests, when the application has tests |
   | A handler that stands for a wait or an answer (a timer, a fixed result) | The call of the application, with its wait, its error and its result |
   | A link to a screen (`href="#/<screen id>"`) | The navigation of the application |
   | The shell that the prototype draws | The shell of the application |
   | `meta`, the marker `canvas-part`, an import of `canvas-editor/runtime` | Nothing |

   Keep the parts, the texts and the sequence of the screen: the design is decided. A link to a screen that has no page goes nowhere yet: leave the control without an effect, and name it in the report.
4. **The behavior** comes from the specification. Where it says nothing, take the behavior of the screen, and write down each rule that the prototype only assumed: a limit, a condition, a text of an error, what is kept. An `[assumed]` statement of the context, and an `assumed` or `unknown` part of a story, is an assumption too. How the behavior feels (a wait, an undo, the focus after an action) is in [canvas-screen-design](../canvas-screen-design/SKILL.md). Do not add a state that no screen and no specification has: name it when the task stops without it.
5. **A component of the prototype** that the screen uses is copied into the place of the components of the application, with its stylesheet. When the application has that component already, use the one of the application, and name the difference when the two differ.
6. **Connect the page:** its route, and an entry of the navigation when the screen shows one. Change no other page, install no package and change no library: say what is needed, and the user decides.

Do not change the screen or a specification.

## Check

Run the checks of the application again, and fix what your work broke. Then do the task on the page in a browser when you have one, through each state and at each width that the prototype shows; with no browser, say that you did not see the page.

## Report

In about ten lines:

- the page, its path and how to open it;
- **each rule that you assumed,** one line each, the most important first;
- what the screen does and the page does not, and where the page differs from the screen;
- the components that you copied, with the two paths, and the sample data that is left;
- the checks, with the errors that were there before.

Then, when no line of `context.md` names the folder of the pages, **propose that line** as "The name of a page" in [Pages](../../pages.md) writes it, with what it gives: a later change of the screen then says that it has a page. Write it only when the user accepts it; with no `context.md`, the file then has this line only.

## When the page is there

- **The page of this screen, built before:** it holds the form, and it can be ahead of the screen. Change the page in its place and bring only what the user asked for. Where the two differ in a thing that the user did not name, the page stays, and you name the difference.
- **A page that does a different thing:** ask the user for a name before you write. Never replace it by your own decision.
