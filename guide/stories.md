# Stories

A story says what a person does in their work, and why, with no word about a screen. The stories of a flow give the reason of its screens. This file is the reference of their form; the skill [canvas-stories](./skills/canvas-stories/SKILL.md) has the jobs (write them, derive them from screens, find what is not drawn). A path in this file is relative to the folder of the project (the folder of `AGENTS.md`), except a Markdown link, which is relative to this file.

The method is the working stories of A. Shapiro; the file, the ids and the statuses are an addition of this tool.

Stories are an optional layer of a project. Only the agent and the user read them: no command of the tool reads their text. When a flow has no story file, do not ask for one and do not invent its content.

## The file

- **One file for one flow:** `stories/<flow>.md`, with the folder name of the flow in `screens/`. A nested flow `a/b` has `stories/a/b.md`. The screens directly in `screens/`, with no flow, have `stories/_root.md`.
- A flow can have stories and no screens, or screens and no stories.
- **A story names no screen,** neither its id nor its title. Thus a rename, a delete or an option of a screen changes no story. Compute which screen carries which story when somebody asks.
- **The screen actions of the editor do not move a story file.** After a rename of a flow, rename its story file too; `canvas status` names a story file whose flow has no screens. When a flow is deleted, leave the file and ask the user.
- **A story file changes only when the user asks for it.** Neither a new screen nor a request of the canvas changes it.

## The format

The texts are in the language of the project. The form, the English words for the parts and the three status words stay as they are here:

```markdown
# Stories: returns

Source: a talk with two shop assistants, 2026-11-30; the rules of the shop for returns.

## Stage: Take the item back

### S-4 Decide on the return

- Carrier: Shop assistant [confirmed]
- Situation: A customer brings an item back, and the assistant did not sell it [confirmed]
- Way: Compares the item and its receipt with the rules of the shop, together with the customer [assumed]
- Objects: The item, the receipt → a decision that the customer heard the reason of [assumed]
- Goal: To pay back only what the shop owes, and to let the customer see that the rule is the same for each person [unknown]

Form: a short list of checks that gives the decision. Alternative, rejected: the manager decides each case.

### S-5 Put the item back on sale

- Situation: The return is accepted, and the item has no damage [confirmed]
- Way: Sets the item aside, and puts all the items of the day back at one time [assumed]
- Objects: The accepted items → the items on the shelf [confirmed]
- Goal: To have the item on sale again the same day, with no walk during the busy hours [assumed]

## Stage: Pay the customer

### S-11 → see `stories/payments.md`
```

- **The head:** the title with the name of the flow, then a line `Source:` with each source and its date. A source can be a file of `sources/`, at the root of the host (`sources/2026-11-30-talk.md`), as [Input material](./sources.md) says. A status `confirmed` rests on a source of this line.
- **The id** is `S-<number>`, continuous in the whole project, not in one file. A new story takes the highest number of all story files plus one. Do not number the stories again: a specification can name an id. When you delete a story that a specification names, keep the line `### S-<number> (removed)`.
- **The name** of a story is a few words that say the step: "Decide on the return".
- **A stage** is a part of the activity with a result of its own. The stages, and the stories in a stage, are in the sequence of time.
- **A story of two flows** is written one time, in the flow where it starts. The other file has only the reference line, `### S-<number> → see ` with the path of the first file, at its place in the sequence. This line has the id of that story and takes no number of its own.

## The five parts

Keep each part short: one line. Where nothing is known, write the question ("Who decides when the receipt is lost?") and the status `unknown`.

| Part | What it says | Usual mistakes |
|---|---|---|
| **Carrier** | The role that acts: the one whose knowledge the step needs most. It can be a machine that does the step by itself. | The name of one person. "The user". A false carrier: a person who builds the product, who only watches, or who gives the order. |
| **Situation** | When the step starts: what a person could observe at that moment. A condition that holds each time is written "always". | A vague situation ("when needed", "if there is a problem"). The story before it, with nothing new ("after S-4"). |
| **Way** | The principle of acting: what stays true if the product is replaced by paper or by a different product. | The implementation: a click, a list, a filter, a page, the name of a system. A list of small actions in place of the one principle. |
| **Objects** | What the person works with: a list, or what goes in → what comes out. The second form says more; use it when something changes. | Parts of an interface or of a system ("the form", "the database"). A result that comes from nothing. |
| **Goal** | The two reasons: why the step is done at all, and why in this way. | A shallow goal that only leads to the next step ("to continue"). The way again in different words. A goal of the business given to the person ("to sell more" for a shop assistant). |

Two questions find most of the mistakes. For the way: would it still be true with no screen at all? For the goal: ask "and why that?" until the answer is about the work and not about the step.

**What can be left out:** the carrier and the goal, when they are those of the story before it in the file, with the same status. At a reference line nothing is taken over: the next story writes the two out. The situation, the way and the objects are always written.

## The status of a part

Each part ends with one status, in square brackets:

- `confirmed`: a person who knows the work said it, or a source states it. `Source` names the person or the source.
- `assumed`: the agent or the user derived it. It is probable, and nobody said it.
- `unknown`: nobody knows. The text is a question or a first guess.

The user decides that a part is `confirmed`, with their words or with a source that they gave. An agent never does it by its own decision: a screen, a probable text or the silence of the user confirms nothing. A decision of the project ("we agreed to show the price first") is no `confirmed` fact about the work: it goes into `Form`, with its source. [The five kinds of evidence](./sources.md#the-five-kinds-of-evidence) says what each kind of source gives a part.

## The form and an alternative

After the parts, a story can have a line `Form:`, the principle of the solution in one or two lines: what the product gives to this step. It names no screen, no component and no place on a screen.

An **alternative** is a different principle for the same story, with its state: set aside, or rejected. An option on the canvas is usually not an alternative: most options differ only in their layout.

## The checks

A finished story:

1. Read its parts as one sentence: this carrier, in this situation, acts in this way on these objects, for this goal. A person of that work would say "yes, so it is" or "no".
2. The goal is a reason for this way: a different way would reach it less well.
3. No part has a word of the interface, and only `Form` speaks of the product.
4. Each written part has a status, and each `confirmed` has a source.

A finished file:

1. The stories of a stage lead from its start to its result, with no hole. A hole that you cannot fill is a question to the user.
2. The steps are of a similar size. Uneven steps ("Runs the shop" next to "Opens the drawer") are a mistake: split the large one, or join the small ones.
3. No two stories are near copies. Two stories with the same way and the same objects are one story, except where the situation changes the way.
4. Each id occurs one time in the project, reference lines aside, and each reference line leads to a story that is there.
