# Canvas Editor

A prototype that works, and a canvas of its screens. The prototype is an ordinary app (Vite, React, TypeScript) built from the parts of your component library. You open it and do the task; a panel on the page switches the states of each screen. The button **Comment** of the panel lets you comment on the page itself: click an element and write what to change. The button **Canvas** shows the same app as a canvas: each screen, in each of its states, as a frame.

On the canvas, click an element to see its place in the code and its style values. Each value is linked to a token, equal to a token, or has no token. Change a token, a spacing or layout value, or the text; move an element among its siblings, or remove it. Each edit shows at once as a preview in each frame of the screen; the code does not change. Write a comment for a change that has no control, or ask for options of a screen or of one part and keep the one you choose. The tool saves all this as request files, and an AI agent writes them into the code.

The tool is a Vite plugin, a small part of your app at run time, and a command. It runs on the local machine only, with no remote server and no cloud service, and works with each coding agent that reads files and runs commands.

```
npm run dev      one server: the prototype, and its canvas at /__canvas/
npm run build    the prototype only; with `singleFile`, one HTML file that opens with a double click
```

## Install with an agent

Your coding agent can do the install. Open it in your project, or in an empty folder for a new prototype, and give it this sentence, with the address of the tool:

```text
Install the canvas tool from <address of the tool repository> into this project, as "Install with an agent" in its README says.
```

The rest of this section is for the agent. Do this in the root of the app: the folder of its `vite.config.ts`. In a repository with workspaces, that is the folder of the app, not the root of the repository.

1. **Check the project.** `node -v` must be 22.20 or later. The app must be one of Vite and React, with TypeScript. In an empty folder, or when the user wants the prototype apart from an application with a different bundler, make one first: `npm create vite@latest . -- --template react-ts`, then `npm install`, and install the component library with the packages that it needs. The lock file says which package manager the project uses. With one that is not npm, ask the user before you install from a Git address with it: the tool was tried with npm only.
2. **Install the tool.** Take the tag that the user named, else the newest one:

   ```sh
   git ls-remote --tags --refs --sort=-version:refname <address>
   npm install -D "git+<address>#<tag>"
   ```

   For an address such as `git@host:org/repo.git`, write `git+ssh://git@host/org/repo.git#<tag>`. When the user gave a file (`canvas-editor-<version>.tgz`), run `npm install -D <file>`.
3. **Set up the app.** `<agent>` is you:

   ```sh
   npx canvas init --agent <agent>
   ```

   - You know your name: `claude`, `cursor`, `codex`, `gemini`, `github-copilot` and others. A wrong name prints the list and writes nothing.
   - Your name is not on the list: give the folder that you scan for skills (`--agent .myagent`) and, when you do not read `AGENTS.md` by yourself, your instruction file (`--agent MYAGENT.md`).
   - You know neither: leave `--agent` out. `AGENTS.md` and `.agents/skills/` are written each time.
   - The command lists more than one library: ask the user which one, and run it again with `--library <package>`. Do not guess. A folder of the app is `--library ./src/<folder>`.
4. **Connect the app.** The command prints two changes that it does not make itself, because the files are the user's:
   - `vite.config.ts`: `import canvas from 'canvas-editor/vite'`, and `canvas({ library: ['<package>'] })` in `plugins`, with the options that the command names.
   - the entry of the app (`src/main.tsx`): `import { Prototype } from 'canvas-editor/runtime'`, and `<Prototype />` inside the providers of the app (the theme, the styles of the library). For an app with a router of its own, see "The options of the plugin".
5. **Check the result.** `npx canvas status` must say that the plugin is in the config, and name the library. The type check and the build of the app must pass. Then read `canvas/AGENTS.md`: it is your guide from now on. Skills load when you start, thus the new ones can need a new session; `canvas/AGENTS.md` names each one with its path.
6. **Report to the user:** the version, the files that are new or changed (`git status`), the known warning of `npm audit` (below), and the next steps: `npm run dev`, then ask you for a first screen.

**Stop and ask the user** when a step fails: name the command and its error. Do not use `--force` or `--legacy-peer-deps`, add a different package, or change the registry to make it work. Leave the commit to the user. `npm install` warns of vulnerabilities of high severity, which are known: one chain, `canvas-editor` → `@fission-ai/openspec` → `skills` → `tar`, with no fix yet. Do not run `npm audit fix`.

## Install by hand

The tool needs Node 22.20 or later. It is tried with Vite 8 and with React 18 and 19. With Vite 7 the server starts and shows the frames, but not each part is tried; Vite 6 is not tried. In the root of a Vite app with React:

```sh
npm install -D <the tool>
npx canvas init
```

`<the tool>` is a Git address with a tag (`git+<address of the tool repository>#<tag>`), or a file that `npm pack` wrote in a clone of the tool. Then add the two lines that the command prints:

```ts
// vite.config.ts
import canvas from 'canvas-editor/vite'

export default defineConfig({
  plugins: [canvas({ library: ['<package>'] }), react()],
})
```

```tsx
// src/main.tsx
import { Prototype } from 'canvas-editor/runtime'

createRoot(document.getElementById('root')!).render(
  <LibraryProvider>
    <Prototype />
  </LibraryProvider>,
)
```

`canvas init` writes only what is not there, prints each file, and changes nothing in a second run:

- `src/screens/start/welcome.tsx`, a first screen with one control, when the app has no screen;
- `canvas/AGENTS.md` and `canvas/guide/`, the guide for the agent;
- the short stubs of the skills in `.agents/skills/` and in the folder of each agent that you name, and a marked block in `AGENTS.md` that sends an agent to the guide;
- `/.canvas/` and `/sources/` in `.gitignore`;
- `openspec/`, the setup of the specifications (see "The three layers").

**Your agent.** Many agents read `.agents/skills/` and `AGENTS.md`. For one that reads a different place, name it, one or more times: `npx canvas init --agent claude`. The value is the name of the agent (the list of OpenSpec; a wrong name prints it), the folder that the agent scans for skills (`--agent .myagent`), or its instruction file (`--agent MYAGENT.md`). The choice is in `agents.json` in the root of the app, which you commit: `canvas sync` keeps it up to date.

**After an update of the tool,** run `npx canvas sync`: it writes the copy of the guide, the stubs and the block again.

The install needs `@fission-ai/openspec` 2.3.0 and its packages from your npm registry, also when you want no specifications. When an internal registry does not have them, the install of the tool fails.

## The folders

```
vite.config.ts                    the plugin canvas(…) with its options
src/main.tsx                      the providers of the app, and <Prototype />
src/screens/<flow>/<name>.tsx     the screens; one folder is one flow
src/…                             the rest of the app
canvas/AGENTS.md, canvas/guide/   the guide for the agent, a copy that the tool writes
canvas/library/                   what the agent must know about your library
.canvas/                          requests, issues, the tokens; Git ignores it
```

Optional: `stories/`, `openspec/`, `sources/`, `context.md`, `handoff/` (see "The three layers" and "The full cycle").

## A screen and its states

```tsx
import { useControl } from 'canvas-editor/runtime'

export const meta = { title: 'Invite the team', width: 1440 }

export default function Invite() {
  const people = useControl('people', ['some', 'none', 'many'])
  …
}
```

- A screen is working code: it has its state, its handlers and its data.
- A **control** is a named list of values. The first value is the default. The panel of the prototype has a switcher for each control of the screen, and the values are in the address, thus a link opens the same state.
- The canvas shows the screen in its default state, one frame for each other value of each control, and each frame that you add by hand (**Add a frame…** in the menu of a frame: a combination, or a different width from 200 to 4000 px). The frames that you add are in `src/screens/<flow>/flow.json`, which you commit.
- A state that a person reaches only by a click is not on the canvas. Ask the agent to make it a value of a control.

## The options of the plugin

| Option | What it is | Default |
|---|---|---|
| `library` | The packages of the component library, and its folders of code (`./src/ui`, or an absolute path). | none |
| `tokens` | The token entry: a module that exports `tokens()`, for example `./src/tokens.ts`. The agent writes it. | none |
| `scaleKeys` | The style keys whose number is a step of a scale of the theme (`padding`, `gap`). | none |
| `screens` | The folder of the screens; or, for an app with a router of its own, a list of `{ id, title, path, width }`, where `path` is the address in the app and `<Prototype />` is not used. | `'src/screens'` |
| `widths` | The widths that a frame can have; the first is the default. | `[1440, 1024, 390]` |
| `singleFile` | `true`: the build is one HTML file with each script, stylesheet and asset in it. | `false` |

### An app with its own router

When the app has its routes already, name its screens in the option, and do not use `<Prototype />`:

```ts
canvas({
  library: ['<package>'],
  screens: [
    { id: 'clients/list', title: 'Clients', path: '/clients' },
    { id: 'clients/card', title: 'One client', path: '/clients/1', width: 1440 },
  ],
})
```

The first part of an `id` is the flow. `path` starts with `/` and comes after the `base` of Vite. The states are controls (`useControl`) as in each app. Some things are different:

- a screen has no options, because an option is a screen file;
- the menu of a frame has only the frames (**Add a frame…**, **Keep this frame**, **Remove this frame**) and the move in the row. For the rest, change the list;
- the frames that you add and the sequence of a row are in `canvas/flows/<flow>/flow.json`. Commit these files, and do not delete them with the copy of the guide;
- the links between the screens are the ones of your router, which the tool does not read: the canvas draws no arrow, and no list says that a link is broken or that no link leads to a screen;
- the tool catches no error of a screen: a frame with an error shows what the app shows then.

## A library in two levels

1. **Connected.** The option `library` names it. The screens use it, and each action of the canvas works. The canvas says "The tokens are not set up": the panel has no token controls, and no value counts as a deviation.
2. **Ready** (the agent, while you work): give the agent the sentence that the canvas shows, `Set up the tokens of the library as the skill canvas-library-setup says.` It writes the token entry with a helper of the tool (`tokensFromObject` for a theme object, `tokensFromCss` for a stylesheet with variables), fills `scaleKeys`, and writes what an agent must know about the library into `canvas/library/`.

With no library, the canvas shows the sentence for the first level:

```text
Connect a library as the skill canvas-library-setup says.
```

`canvas status` says where the setup is, and names the next step.

## The three layers

| Layer | It says | Its place |
|---|---|---|
| Stories | Why, and what a person does in their work | `stories/<flow>.md` |
| Screens | How it looks and works | `src/screens/<flow>/` |
| Specifications | What the system does, and why it was decided | `openspec/` |

Only the screens are needed. When a layer is there, the agent uses it; when it is not, the agent does not ask for it. `canvas status` has a line for the stories and one for OpenSpec.

- **Stories.** Give the agent notes, an interview or requirements and ask for the stories of a flow; or ask for a draft from the screens; or ask which stories are not drawn. Each part of a story is marked `confirmed`, `assumed` or `unknown`; a draft from screens is a guess for a talk with the people who do the work. The agent reads the stories of a flow before it draws a screen there, and changes a story only when you ask. After a rename of a flow, rename its story file too.
- **Specifications.** Ask the agent for a change, and it uses the skills of OpenSpec. A specification holds the behavior (a rule, a condition); the prototype holds the form. The reason of a change comes from the goals of the stories. OpenSpec is installed with the tool and runs as `canvas openspec <command>`, for example `npx canvas openspec list`; there is no bare `openspec`. It runs with no telemetry and no check for an update, and its home folder is in `.canvas/openspec/`, thus it writes nothing into yours. `canvas openspec` refuses `install`, `completion install` and `completion uninstall`, because they change your machine, and names the command of OpenSpec to run instead. A program that OpenSpec starts, as the editor of `canvas openspec config edit`, does not find its settings.
- **An app that has OpenSpec already.** `canvas init` leaves its `openspec/` and its skills as they are, thus the skills call your own `openspec`. To make them run the OpenSpec of the tool, remove the folders `openspec*` from `.agents/skills/` and from the folder of each other agent, run `npx canvas openspec init`, and then `npx canvas sync`. When OpenSpec asks where to keep the skills, answer "Keep in this project": the other answer takes them out of the project.
- **Start again.** `canvas restart` prints what it would move; `canvas restart --yes` moves the screens, the stories, the open changes, the issues, the deleted screens, the specifications, the input material (`sources/`), the context (`context.md`) and the handoff (`handoff/`) into `archive/<date>-<time>/`. It moves **all** specifications of `openspec/`, also the ones that are not about the canvas. The rest of the app, its library and its tokens stay, and it deletes nothing. Stop the dev server first. To go back, move the folders and files from `archive/<date>-<time>/` to their places by hand (its `README.md` lists them): there is no command for it, and the Project tab does not list the deleted screens in it.

## The full cycle

The layers are the middle of the work. Three more places give its start, its end and the way back; each is optional, and none is a condition of a different one. They are in the root of the app.

| Place | What it is | Who writes it |
|---|---|---|
| `sources/` | The input material as it is: transcripts, notes, documents, the records of a discussion. The agent reads it and never changes a file there. `canvas init` adds `/sources/` to `.gitignore`, thus Git does not track it (`!/sources/` tracks it). | You |
| `context.md` | The context of the project: the vocabulary, the product and its people, the roles, the limits, the open questions. Each statement names its source or is marked `[assumed]`. The agent reads it first. | The agent proposes, you decide |
| `handoff/<yyyymmdd>.md` | One document for the developers, a record of its day. A new request writes a new file. | The agent, on request |

Four jobs use them. Say what you want in your own words; for example:

- **The context.** "Write the context of the project from the material in `sources/`." The agent writes a draft; after a new material it only proposes the changes, and writes the ones that you accept. Then ask for the stories of a flow: they take their sources from the same material.
- **Feedback.** "Go through the feedback in `sources/2026-12-11-review.md`." The agent gives one table: each remark, who said it, its kind (the work of the people, a rule, the look of a screen, nothing yet), and what it proposes. It changes no file until you decide; then each accepted row goes to the job of its layer.
- **A page.** "Move the screen `cases/case` into the application <folder>." This is for a product in a repository of its own. The agent writes one page there from the screen and its states, as the pages near it are written, and names each rule that it assumed. From then on the page holds the form, and the screen is a draft.
- **The handoff.** "Prepare the handoff to the developers." The agent collects the stories, the objects, the requirements with their reasons, the alternatives, the open questions, the pages and the deviations from the library into `handoff/<date>.md`, and keeps each `assumed` and `unknown` mark.

A record of a discussion goes into `sources/` too: the feedback is input material again.

## Use

- **The prototype and the canvas.** `npm run dev` opens the **prototype**: the working app, with a small panel that floats on the page. Drag it where it does not cover your work; its button **Hide the panel** (the minus) folds it to one round button, and the browser keeps its place and its form. It has the switchers of the states of the screen and, only in the dev server, three buttons: **Comment**, **Copy for the agent** and **Canvas**. It keeps one line: a screen with three controls or more has one button **States (N)** in place of the switchers, which opens them in a small popover; Escape (while the focus is in the panel), a press outside the panel, a drag of the panel or the button again closes it. A press outside that closes the popover also does what it does on the page. **Canvas** opens all screens in all their states; **Prototype** in the toolbar of the canvas goes back to the app, at the same screen and state.
- **Comment on the page.** **Comment** on the panel, or Alt with C (Option with C on a Mac) outside a text field, turns the page into a page for comments; the button shows the count of the comments of the screen; Escape, or the button again, ends it. While the focus is in the panel, Escape first closes its open popover; else it closes the open box or thread of a comment first, and only then ends the mode. A press outside the panel that closes its popover also picks the element under it, as each press while Comment is on. While it is on, the app takes no click, no key and no press: a link, a button and a form do nothing, and work again after it. The pointer outlines the element below it with its name in the code. A click on an element opens a box: write the task, and **Add**, or Ctrl or Cmd with Enter, adds the comment; Escape closes the box and keeps the text for that element. A click with Shift, Ctrl or Cmd adds an element or takes it out, and the box is then for all of them ("3 elements"): the agent gets one comment for each. A drag from a place with no text draws a rectangle and selects each element that is whole inside it; with Shift, Ctrl or Cmd it starts on a text too, and selects no text. A drag on a text selects it as usual, and the box then opens with the selected text as a quote: the comment is about that part. While Comment is on, each element with a comment has a numbered mark; a click on a mark shows its comments next to the mark, with the reply of the agent, a change of the text and a discard (the trash icon). A mark is orange when the agent replied. While Comment is on, the panel lists the comments of the screen, each with its state; a click on one sets that state and opens it. A comment of the page is the same as a comment of the canvas: it is a pin in the frame of its state there, at the width of the screen (its `meta`), and a comment of the canvas is a mark on the page. The marks follow the agent and the canvas with no reload.
- **Add a screen.** Ask the agent in plain words ("create the screens for …"). A screen is a file `src/screens/<flow>/<name>.tsx` (see "A screen and its states"). A file that breaks a rule shows as a frame with the error. A screen whose content scrolls inside a root as tall as the window (the shell of an application) gets a frame as tall as all of its content.
- **Bring a screen that exists.** Ask the agent to bring a page of an application into the prototype as it is. It copies the page and the components that the page uses, puts sample data in place of what needs the running application, and keeps each deviation from the library: the canvas marks them, and the Issues list names them.
- **Components of the app.** A part that the library does not have is a component of the app, outside `src/screens/`. The canvas marks it as not from the library. You select and edit the elements inside it as on a screen; such an edit changes each screen that uses the component, and an element inside it has no **Ask for options**.
- **Move, rename and delete a screen.** The menu at the end of the title row of a frame (the three dots) has **Add a frame…** (the state and the width of a new frame), **Keep this frame** for a frame that is there only for now (the state that you came from, or the state of a comment), **Remove this frame** for one that you added (a frame with open changes stays until they are done), **Rename…**, **Change the title…**, **Move to flow…**, **Move left**, **Move right** and **Delete…**. An option keeps the place and the flow of its screen, thus it has no move in the row. The tool does each at once in the files: a move in the row writes `src/screens/<flow>/flow.json`; a rename and a move to a different flow take the options with the screen, and change each link to them, each relative import of them in the code of the app, their open changes and the flow files; a dialog shows the new id and refuses one that exists. **Delete…** first names what goes with the screen and the screens that link to it, then moves the files into `.canvas/trash/`; the group **Deleted screens** of the Project tab has **Restore** for each. A link to a deleted screen shows as a broken link: the quick request **Fix the deviations**, or a comment, asks the agent what the control does now. An action is off while a change of the screen is not saved yet. The menu is not there with Preview on.
- **Move and zoom.** The wheel pans. Ctrl or Cmd with the wheel, or a pinch, zooms. Space and drag, or a drag with the middle button, pans too. A click on the zoom value sets 100%. The zoom buttons and 100% keep the selected element in the view. A double click on the title of a frame fits that frame. Keys: Shift with 1 fits all frames, Shift with 2 fits the frame of the selection, or the frame that the Changes tab shows, Shift with 0 sets 100%.
- **Select.** A click on a frame selects the element of the screen file there. The element gets a small bar on the canvas with its name and its actions: the two arrows of a move with its position ("2 of 3"), **Comment** (the key C), **Ask for options**, and **Remove** (Delete or Backspace). A button that is off says why. Escape cancels a drag (of a move, or of the rectangle of a selection) first, then closes an open comment bubble or options panel; then it clears the selection. A click on the empty canvas, outside each frame, clears the selection too. As at each change of the selection, the comment bubble or options panel of the element closes, and a text that you typed there stays for the next time; with nothing selected, an open panel stays. While you change the text of a comment, that click does nothing: Save, Cancel or Escape ends the change first. A click on a parent in the breadcrumb of the panel selects it.
- **Select more than one.** You can select more than one element, also in more than one frame (the same button in a desktop frame, a mobile frame and two states), and change all of them in one step. There are three ways:
  - a click with Shift, Ctrl or Cmd adds an element to the selection, or takes it out;
  - **Select all the same** on the bar of one element, with **In this frame** or **In each frame**: each element with the same name in the code;
  - a rectangle: press on a frame or on the empty canvas and drag. Each element that is whole inside the rectangle is selected, in each frame that it crosses; when a parent is whole inside, the parent is selected and not its children. With Shift, Ctrl or Cmd at the release, the elements are added to the selection. Only the one selected element that can move starts a move with a drag; each other drag is a rectangle.

  A group has a bar with its count and **Comment** (the key C), **Ask for options** and **Remove** (Delete or Backspace); it has no arrows, because a move is for one element. The Design tab shows the values that each element has: a value that differs says **Mixed**, and a pick of a token gives it to each element. The Content field gives each element the same text. **Comment** opens one box for the group, with the quick requests that each element has, and adds the comment to each element; **Ask for options** asks for options of each element and says the total before ("3 elements × 3 options: 9 option screens"). Each change of a group is one step of undo, and the agent gets one usual change for each element. When one screen of the group takes no edit (an open request to keep an option), the whole group takes none, and the panel says why. The Design tab shows the values of a group of 50 elements or fewer; Remove and a comment work for a larger group too.
- **The panel.** It has three tabs. **Design** shows the selected element: its name, its parents, its place in the code, and the controls for its values. **Changes** shows the changes and then the issues of one screen; its frame has a ring on the canvas. **Project** shows the whole project (see "Review the project" below). A click on an element in a frame opens Design; a click on the title of a frame, or on its count of issues, opens Changes for that screen. The title row of a frame shows only what fits its width on the screen: zoom in (or double click the title) to see its buttons. The header of the Changes tab has **Comment on the screen** and **Ask for options of the screen** too, at each zoom.
- **Edit.** The Design tab shows the controls for the selected element:
  - a select of the tokens of the group for each value that can take one: a color, the width and the color of a border, a shadow, a text style, a spacing or a corner (tokens only, no free numbers). A spacing, a corner and a shadow have **None** first, which takes the value to zero; Padding, Margin, Gap and Radius show at zero too, as "None", thus you can add a spacing. A pick of the token that a value is equal to, or of the nearest one, links the value;
  - **Link** on a value that is equal to a token, and **Use nearest** on a value with no token;
  - a button that splits padding, margin, the width of a border or the corners into one value for each side;
  - direction, wrap, alignment and justification of a flex or grid container;
  - a Content field for the text.

  **Move** an element on the canvas, among its siblings in its parent. Drag the selected element to a new place: a press and a move of a few pixels starts the drag, a line shows the place of the drop, and the release moves the element (Escape cancels). Only the selected element drags, thus the first click selects it. Or use the two arrows on the bar, or the arrow keys: Left and Right in a row, Up and Down in a column; the keys work while the focus is on the canvas, not in the panel or the toolbar. One key press is one place. When the parent is not a flex or grid container, the frame cannot show the new sequence: the position on the bar has a mark, the edit is saved, and no drag starts. A parent has one move: a move of a second sibling replaces the move of the first, and no drag starts while a different sibling has an open move (the arrows still work).

  **Remove** on the bar, or the Delete or Backspace key, removes the element. If the place in the code draws more than one copy (a list), all copies change, and the panel says so. An element with an open edit has a small dot at its bottom left corner; the Changes tab lists its edits. The dot is orange when the agent did not apply an item there; the Changes tab has its reply. The markers switch of the toolbar hides the dots with the markers.
- **Ask with one click.** The bubble of a comment has **Quick requests** above its text field: fixed tasks for the agent that need no typing. On an element: Duplicate, Stand out more, Stand out less, Shorten the text, Use a better part, Make it a list of choices, Use tokens, Add the next state, Add its error state, Simplify, and **Link to a screen…** with the list of the screens; an element that is not from the library has Rebuild with the library. On the screen: Add the missing states, Add the empty state, Add the loading state, Add the error state, Draw the next screen, Mobile width (390 px) and **Fit to … px** for each other width of the option `widths`, Fix the deviations, Check the design, Simplify, Link the flow. A click adds the request at once, as a comment with a fixed text; it shows as a pin and in the Changes tab, and you can discard it. A request that is already there shows as done.
- **Write a comment.** For a change that has no control and no quick request ("make this a select", "add a state for an empty list"), write a task for the agent. Select the element and use **Comment** on its bar, or the key C; for the whole screen, use **Comment on the screen** in the title row of its frame or in the header of the Changes tab. A bubble opens next to the element; **Add**, or Ctrl or Cmd with Enter, adds the comment. A text that you have not added yet stays for its element when you click somewhere else. A comment has no preview: it is a numbered pin at the top right corner of its element, and the comments on the screen are a pin in the title row of the frame. A click on a pin opens its bubble: each comment with its text, the reply of the agent, a change of the text, and a discard (the trash icon). A pin with a mark has a reply. An element can have more than one comment; its pin shows how many. A comment whose element is gone (removed, or not found after a change of the file) is in the pin of the title row too. The Changes tab lists the comments, and a click on one opens its bubble; the count of changes includes them. A part that a component draws inside it (the helper line of a field) cannot be selected; write the comment on the component and name the part.
- **Link screens.** A screen links to a different screen with a plain address on a part of the library that takes one: `href="#/<screen id>"`, for example `<Button href="#/onboarding/workspace">`. Ask the agent to link the screens of a flow; the instructions give it the rules. A link to an id that no screen has shows in the Issues list.
- **States of a screen.** Each edit, comment and issue keeps the state in which you made it, and the lists show it ("people: none"). An edit of a token or a text changes one place in the code, thus it shows in each frame of the screen that draws that element. A text that comes from data has no place in the code to edit: write a comment.
- **Options.** Select an element and use **Ask for options** on its bar, or use **Ask for options of the screen** in the title row of a frame or in the header of the Changes tab: a small panel opens with a note and the button **Ask for 3 options**; its arrow lists 1, 5 and 10 options, and a click on one asks at once. Ctrl or Cmd with Enter in the note asks for 3. The agent writes each option as a screen file with `optionOf`. The title row of the screen says how many options are asked. The options show in a column below their screen. An option of one element shows as that block only, cropped to its size; the button **Show the whole screen** in its title row shows the whole option, and **Show the block only** crops it again. **Keep this option** in the title of an option asks the agent to write it into its screen and to remove the other options. The button is off, with the reason, while the screen has open edits on its elements or an open request for options; while a keep is open, the screen takes no edit on an element and no new request for options.
- **Review the project.** The canvas names each flow at the left of its row and draws an arrow for each link between two screens: a dot on the control that has the link, and an arc above the frames to the screen that it opens. Click the title of a frame, or a row of the Project tab, to see the links of that screen: the arrows that leave it are strong and solid, the arrows that reach it are dashed, and the others are weak. The switch **Show links between screens** in the toolbar hides the arrows. The **Project** tab has one line for the whole project ("15 screens in 3 flows · 15 deviations in 1 screen · 12 changes") and then each flow with its screens: the width, the count of deviations, the count of open changes, and a note when no link leads to a screen or a link is broken. A click on a row shows that screen: its frame fits the canvas, and the Changes tab lists it.
- **Preview.** Press the **Preview** button in the toolbar, the button with the play icon. The app then works in each frame: you follow a link, type and press in it. While it is on, the button shows a stop icon and looks pressed. The wheel over a frame scrolls the app in it; next to the frames it moves the canvas. With Preview on, nothing is selected, the panel is closed, and the selection, the bar, the pins, the dots, the mark of the asked options and the markers are hidden. Turn Preview off, with the button or with Escape while the focus is in the editor, to edit again: each frame goes back to its screen and its state.
- **Undo and redo.** The toolbar buttons, or Ctrl or Cmd with Z, and with Shift for redo.
- **Light or dark.** The switch of the theme in the toolbar shows the editor light or dark; the browser keeps the choice, and a switch back to the theme of the system follows the system again.
- **See the changes and the issues.** The Changes tab shows the Changes list of the screen and then its Issues list: the deviations of the screen from the design system (values with no token that the screen file sets, local overrides, elements that are not from the library, also a component of the app and each plain element in it, links to a screen that does not exist, an option of a screen that does not exist, render errors). The count in the title of a frame is the count of these deviations. A library element with such a value has a marker on the canvas that names it (`gap 16px`). When the content of a screen is wider than the screen, the list says so under **Layout**, with the element that goes over the edge. Values with no token that a component of the library sets by itself are not deviations: they are in a closed group, **Defaults of the library**, at the end of the list. A click on an item selects its element and moves the canvas to it when it is out of the view; a change has a discard button (the trash icon). Elements that are not from the library have a marker on the canvas; a toolbar switch hides the markers.
- **Give the edits to the agent.** The tool saves the edits of each screen in `.canvas/requests/<screen id>.json` (for example `.canvas/requests/onboarding/welcome.json`), a short time after each edit, and the Issues list in `.canvas/issues/<screen id>.json`. Git ignores `.canvas/`. The button **Copy for the agent**, in the toolbar of the canvas and on the panel of the prototype, has the count of the open changes of all screens. A click copies the fixed sentence; paste it in the chat of the agent. On the panel the button keeps its size: its icon changes, and "Copied" is a small tooltip above the button (below it when the panel is at the top of the window). When the browser refuses the clipboard, the button shows the sentence to select (on the panel, in a small popover at the button; Escape or a press outside closes it, a click on the button copies again, and it closes by itself after a few seconds unless the pointer is on the panel). The sentence:

  ```text
  Apply the canvas requests as canvas/AGENTS.md says.
  ```

  The agent finds the rest by itself: the guide says where the request files are and names each skill in `canvas/guide/skills/` with its path and says when to read it. The skill `canvas-apply` applies the requests, `canvas-screen` is the entry for a new screen or flow, and `canvas-check` runs the check of the screens and fixes what it finds. Ask in plain words ("create the screens for …", "check the screens"). An agent that loads skills by their description finds them through the short stubs in `.agents/skills/`, `.github/skills/` and `.claude/skills/`: each stub has the name and the description of its skill and sends the agent to the skill in the guide.

  The agent applies the edits to the code, does the comments, adds an asked state as a value of a control, writes the asked options as screen files, writes a kept option into its screen, and removes each applied item from the file. The frames reload, and the applied previews go away. An item that the agent did not apply stays, with its reply in the Changes tab, and for a comment on its pin. Such an item has a second badge next to the count of changes in the toolbar and on **Copy for the agent** of the panel of the prototype ("3 changes, 1 not applied"), and its element has an orange dot on the canvas. The editor can stay open while the agent works.

  After a change of a screen file, an edit whose element the editor cannot find again is stale: the Changes tab shows a warning and no preview. Discard it and make it again. An error of a load or a save of a file shows as a warning in the toolbar; the edits stay in the editor, and the next change saves them again. A request file that the editor cannot read is never written over.
- **After a change of the token entry, the theme or a library folder of the app,** the dev server writes `.canvas/tokens.json` again, and the panel gets the new tokens. With no dev server, run `canvas tokens`.

## Share the prototype

`npm run build` is the build of your app. With `singleFile: true` the result is one file, `dist/index.html`, which opens from the disk, from an email or from a static host. It has the prototype with the switchers of its states, and no canvas, no comments and no place in the code. Anyone who opens it can read all of its code and sample data.

With no `singleFile`, the result is the usual folder of Vite; for an address in a sub folder set `base` in your Vite config.

## From version 0.4

The option `agent` and the button "Send to the agent" are gone: **Copy for the agent** gives the sentence. A config with `agent` still starts, and the dev server says in one line that the option does nothing; take it out of `vite.config.ts`. The view of one screen of the canvas is gone too: **Comment** on the panel comments on the page itself, and an old address of that view opens the canvas at its screen.

## From version 0.3 or older

This version has a new structure and reads no project of an older one: there is no `canvas.config.ts`, no `packs/`, no folder `canvas/screens/`, and no `canvas dev` and `canvas build`. The older version stays available as the tag `v0.3.0`. To move a project, ask your agent to do it by hand in a Vite app with this version: the screens go to `src/screens/`, each screen file with `stateOf` becomes a value of a control of its screen, the provider of the pack goes to the entry of the app, and the token entry to the option `tokens`.

## Commands

`npx canvas <command>`, in the root of the app or a folder below it; `npx canvas help` lists them. Each takes `--project <folder>`, except `export` (for `openspec`, directly after its name).

- `canvas init`: set up the app (see "Install by hand").
- `canvas status`: the state of the project and the next step of the setup.
- `canvas requests`: the request files with the open changes, and the folder that it read. The agent starts with it, because a file search can leave out `.canvas/`.
- `canvas check`: check the screen files against the library, with no browser. It finds an element that is not from the library, an inline `style`, a `className`, a raw value (`'13px'`, `'#667085'`), a number that stands for pixels (`fontSize: 14`, with the option `scaleKeys`), a placeholder text, a note of the author in a text, a link to a screen that does not exist, and a file that is not a valid screen. It prints each with its file and line, and exits with 1 when it finds one. `canvas check onboarding/welcome` checks one screen. A component of the app is a note, not a finding, and so is a screen with no control.
- `canvas tokens [<entry>]`: write `.canvas/tokens.json` from the token entry; with no entry, the one of the plugin in the Vite config. The dev server does it too.
- `canvas sync`: write the copy of the guide, the stubs and the block again, after an update of the tool.
- `canvas openspec <command>`: run OpenSpec in the root of the app, with each argument as it is. See "The three layers".
- `canvas restart`: show what a new start moves into `archive/`; with `--yes`, move it.

In the repository of the tool:

```sh
npm install
npm run dev
```

- `npm run dev`: the sample app in `sample/` with the canvas.
- `npm run build`: build the sample app into one HTML file.
- `npm test`, `npm run lint`, `npx tsc -b`: the tests, the lint and the type check.
- `npm run agents`: write the stubs of the skills, after a change of the head of a skill in `guide/skills/`.
- `npm run export -- <folder>`: write the clean tool into a new or empty folder: the tracked files with no stories, specifications, input material, context, handoff, archive and plans, and a new lock file.

## Documents

- `AGENTS.md`: the short entry for an AI agent: the folders, and the file to read for each job. `canvas init` copies it with `guide/` into `canvas/` of an app.
- `guide/`: the guide for the agent: `screen-files.md` (the rules of a screen file), `requests.md` (how the request files are applied), `stories.md`, `specs.md`, `sources.md`, `context.md`, `pages.md`, and the skills in `guide/skills/`.
- `docs/development.md`: the stack, the layout, the conventions and the current state, for a developer of the tool.
- `docs/canvas-tool-plan.md`: the goal, the decisions, the design, the open issues and the next steps.
