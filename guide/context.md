# The context of the project

The context is the world around the work: what the product is, for whom, in which words, within which limits, and what nobody knows yet. It is one short file, which you read first. This file is its reference.

The context is an optional layer of a project. With no `context.md`, do not ask for one, do not invent its content, and do not name it in your report.

## The file

- **The place is `context.md`**, at the root of the host, next to `openspec/`. In a project of its own (no host), it is in the folder of `AGENTS.md`. The file at that place is the context of the project. Each other path in this file is relative to the folder of `AGENTS.md`, except a Markdown link, which is relative to this file.
- **Read it first,** before the stories, a screen or a specification: it gives the words that they are written in.
- **You propose, the user decides.** Change the file only when the user asks for it or accepts the change that you propose.
- **Each statement names its source, or is marked as an assumption.** The source is in parentheses at the end of the statement, as `(sources/2026-11-30-talk.md)` or `(the user, 2026-12-01)`, as [Input material](./sources.md) says; a statement that nobody said ends with `[assumed]`. A statement with a source needs no status.
- Keep it short: one or two pages. What is true of each product, and what the code already says, does not belong there. One exception: the line that names the folder of the [pages](./pages.md), when the user accepted it.

## The sections

No structure is fixed. These sections are useful; leave out one that has no content, and add one that the project needs. The texts are in the language of the project.

| Section | What it says |
|---|---|
| **Vocabulary** | The words of the people, with their meaning; two words for one thing, and which one the product uses. Write it first: the stories, the screens and the specifications take their words from it. |
| **Product** | What it is, for whom, and what is different for them when it works. |
| **Roles** | Who takes part in the work, what each one is responsible for, and who only watches. |
| **Limits** | What cannot change: a law, a system that stays, a date, a device, a place of work. |
| **Open questions** | What nobody knows yet and what it would change, with who could answer. |

```markdown
# Context: returns in the shops

## Vocabulary

- **Return**: a customer brings an item back, and the shop pays. An *exchange* is a different thing: no money moves. (sources/2026-11-30-talk.md)
- **Slip**: the word of the assistants for the receipt. The product says "receipt". (sources/2026-11-30-talk.md)

## Product

- The shops of one chain take items back at the till. The product gives the decision on the spot. (sources/rules-for-returns.pdf)
- A customer waits five minutes at most. [assumed]

## Roles

- **Shop assistant**: decides on a return, alone in the evening. (sources/2026-11-30-talk.md)
- **Shop manager**: reads the count of the returns, and takes no part in one. [assumed]

## Limits

- The till stays as it is until the end of the year. (the user, 2026-12-01)

## Open questions

- Who decides when the receipt is lost? It can need a second role in the flow. A shop manager would know.
```

## The border with a story

A [story](./stories.md) is a step of the work: who does what, in which situation, and why. The context is the world around the steps: what stays true in each of them.

- "The assistant compares the item with the receipt" is a story. "A return is not an exchange" is the context.
- A question about one step stays in its story, as a part with the status `unknown`. A question about more than one step, or about the product, goes to "Open questions".
- A rule of the system ("a return is accepted up to 30 days after the sale") is a [specification](./specs.md) when the project has them. The context can name the law or the contract that the rule comes from.

When an open question gets its answer, propose the statement with its source, and take the question out.
