# Pages

The prototype of the canvas is an app that works: a screen has its behavior, its states and its sample data, and a person can do the task in it. Often that is the end of the work. When the product is a different application, a screen that is decided can move there and become a page of it. This file says how a page and a screen stand next to each other after that. The skill [canvas-page](./skills/canvas-page/SKILL.md) does the move.

A path in this file is relative to the root of the app of the prototype (the folder of its `vite.config.ts`), except the path of a page, which is relative to the root of the application, and a Markdown link, which is relative to this file.

Pages are optional. Build one only when the user asks for it. When the prototype is in the application itself (the screens are its routes, the option `screens` of the plugin names them), a screen and its page are the same code, and this file has nothing to say.

## A screen and a page

| | A screen | A page |
|---|---|---|
| Where | `src/screens/<flow>/<name>.tsx` of the prototype, on the canvas | The code of the application |
| Behavior | What the task needs to be tried | The behavior of the product |
| States | Values of its controls, each with sample data | The same states, each with the condition that leads to it |
| Data | Sample data | The data of the application |
| Made from | The parts of the library | The parts of the library, as the other pages of the application use them |

A page imports nothing from the prototype and nothing of the canvas (`useControl`), and a screen imports nothing from a page.

## The name of a page

The page of the screen `<flow>/<name>` has the same flow and the same name, in the folder and in the letter case that the pages of the application use. In an application with pages such as `src/pages/orders/OrderList.tsx`, the page of `returns/decide` is `src/pages/returns/Decide.tsx`.

- **The states and the widths of a screen are the same one page,** as they are one screen file. A second screen for a phone (`returns/decide-mobile`) is the page of `returns/decide` too. An option has no page of its own: it belongs to its base.
- **Nothing is stored.** No screen and no page names the other one; the name is the only relation.
- **One line of the [context](./context.md) names the place,** with one example, when the user accepted it:

  ```markdown
  - The pages of the application are in `../shop/src/pages/`: the screen `returns/decide` is `../shop/src/pages/returns/Decide.tsx`. (the user, 2026-12-11)
  ```

**Does a screen have a page?** Read that line in `context.md`, compute the one path, and look whether the file is there. Look for no similar name and in no other folder. With no `context.md` or no such line, there is no check. When there is no check, or no file at that path, say nothing about a page.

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

**A request of the canvas changes no page,** also when the screen has one: [Requests](./requests.md) are for the files of the prototype. The user asks for the change of the page in words.

## The own components

A component of the prototype (`src/components/`) stays in it. When a page needs it, the application gets its own version, and the two copies can differ: no tool keeps them equal.

## The two results to show

| The result | What a person can do there | How |
|---|---|---|
| The prototype | Do the task with sample data, and switch each state with the panel | The build of the app (`npm run build`); with the option `singleFile` of the plugin it is one HTML file that opens from the disk |
| The application | Do the task with its data | The way the application runs and is published |
