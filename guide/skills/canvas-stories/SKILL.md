---
name: canvas-stories
description: Write and use the working stories of a flow in `stories/`, which say what the people do in their work and why, with no word about screens. Read this skill when the user asks to write, collect, change or check stories (working stories, a story map, рабочие истории, карта реализации историй), gives notes, an interview, requirements or a prototype and wants the steps of the work from it, asks to derive the stories from the screens on the canvas, or asks which stories are not drawn or which screens have no story. The form of a story file is in `guide/stories.md`. Do not read it to draw a screen, which is the job of `canvas-screen`.
---

# Stories

The stories of a flow are in `stories/<flow>.md`. [Stories](../../stories.md) is the reference: the format, the five parts with their usual mistakes, the statuses and the checks. Read it before each job here. A path in this skill is relative to the folder of the project (the folder of `AGENTS.md`); a Markdown link is relative to this file.

| The user | The job | What it writes |
|---|---|---|
| gives a material and wants stories | 1 | a story file |
| has screens and wants their stories | 2 | a story file |
| asks what is not drawn, or what has no story | 3 | nothing |

The rules of each job:

- **Never set a status to `confirmed` by your own decision.** Only the words of a person who knows the work, or a source that the user gave, confirm a part. When the user confirms one, write it and add the source.
- **Never change a story for the reason of a screen.** When a screen and a story differ, name the difference and propose a text; the user decides.
- **An option gives no story,** also when it looks like a different way: it is a choice that is still open.
- Do not draw, change or delete a screen in these jobs.
- **A change of the behavior** (a rule, a condition, a requirement) is not a story: it is a job of the skills of OpenSpec, as [Specifications](../../specs.md) says.
- Ask the user only for what stops the split into steps. Each other gap is a part with `unknown` and a question in your report.

## Job 1: Write stories from a material

The material is what the user gives: notes, an interview, requirements, a list of features, a prototype in HTML. It can be a file in `sources/`, at the root of the host, as [Input material](../../sources.md) says: read such a file, and never change it.

1. **Read the material, and the story files that are there.** They give the highest number, and a step that is already written in a different flow. When `context.md` is there, at the root of the host, read it first: the stories take their words from its vocabulary. With no such file, do not ask for one.
2. **Find the activity before the steps:** whose work is it, and what is different in the world when it is done? Leave out the work of the people who build the product.
3. **Split it into steps.** A new step starts where the carrier, the situation or the result changes. Ask the user now when you cannot tell where the activity starts or ends, or who acts; with no answer, take the most probable split and say so.
4. **Write each step as a story,** with the stages. A material often speaks of the interface ("they press Export each Friday"): the way is the principle behind it, and the rest goes into `Form`. A feature with no reason is a story whose goal is `unknown`, not a goal that you invent.
5. **Give each part its status.** The kind of the evidence decides it, as [The five kinds of evidence](../../sources.md#the-five-kinds-of-evidence) says: what somebody observed, what a participant tells of their own work and what a rule states is `confirmed`; a decision of the project goes into `Form`; what you derived is `assumed`. `Source` names the material, by its file when it has one (`sources/2026-11-30-talk.md`). A prototype states what somebody drew, not what the people do, thus its parts are `assumed`.
6. **Check** the stories and the file with "The checks" of the reference, and correct the file.
7. **Report:** the stages and the stories in one line each, then the questions that would turn `assumed` and `unknown` into `confirmed`, the most important first: the ones whose answer would change the steps, then the goals, then the rest. Name also each file, and each part of a file, that you could not read.

When the file is there already, add to it and change only what the user asked for. Keep the ids.

## Job 2: Derive a draft from screens

The screens show what somebody decided to draw. The stories are a guess about the work behind it, made for a talk with the people who know the work.

1. **Read the screens of the flow:** the base screens in the sequence of the row and of the links, then the states. Leave out the options. Read the files of both widths of a screen as one screen. When the flow has a story file, use job 3, or ask the user before you add to it.
2. **Write one story for each step that the screens show.** The count of the stories is not the count of the screens: one screen can carry two steps, and a step can need three screens. A text that only promises a step shows none. A state is a story when the person then acts in a different way: a thing of their work is wrong and they must put it right (an amount that does not agree with the receipt), or the first day, with nothing there yet. A field that is only empty, a wait and a message of success are no stories.
3. **Look for the steps that are not drawn.** One is a story only when the screens cannot do without it: between two screens, a step whose result the next one uses; at the other person, the step that answers what a screen sends. Give it `assumed` or `unknown` parts, and name it as a gap in your report. What comes before the first screen and after the last one is no story: name it in your report as a question, where does the activity start and end.
4. **Give each part `assumed` or `unknown`,** never `confirmed`. A goal is often `unknown`: a screen seldom says why. `Source` names the screens of the flow in general ("the screens of the flow") and the date.
5. **Check** as in job 1.
6. **Report, as a page for that talk:** the stories in the words of the people; the guesses, with what on the screens led to each; the gaps; the questions to ask, the most important first.

## Job 3: Which stories are not drawn

This job only answers. It writes no file.

1. **Read the stories of the flow** (the reference lines too: read the story in its home file) **and the screens** with their states. Leave out the options and the lines `(removed)`. With no story file, say so and stop: job 2 is the way to a first one.
2. **For each story, find the screens and states where the person can carry it out:** they meet the situation, have the objects and get the result. A control that leads nowhere, or a text that only names the step, does not carry it.
3. **Report four lists,** each with the reason in a few words; leave out an empty one:
   - the stories that the screens carry, each with its screens and states;
   - the stories with no screen, or with only a part of the step drawn;
   - the screens and states with no story;
   - the stories whose `Form` says a different principle from the one that the screens show.

Do not offer to draw all of them. A story with no screen can be right as it is: a step that happens away from the product needs none, and you say so.
