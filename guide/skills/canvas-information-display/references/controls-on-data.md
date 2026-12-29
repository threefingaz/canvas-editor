# Controls on data

A picture of data with controls is a tool for looking: the person compares parts of the data, finds a thing that is not usual, and asks where it comes from. Add controls when the task is such a search. A picture that gives one answer needs none.

The rules of a control itself (a switch, a list of choices, a slider) are in "Controls" of the skill `canvas-screen-design`. A control of this file is a part of the product that works. It is not a control of the states of the screen (`useControl`), which the screen never draws.

## Two kinds of controls

- **A control of the data selects which items show**: a country, a type, a period, a status. The axes and the marks stay as they are; only the set of items changes.
- **A control of the view changes how the same items show**: which property an axis carries, a linear or a logarithmic scale, what the size or the color of a mark means, dots or a mean line, a chart or a table. The set of items stays as it is.
- **Decide the two apart, and keep them apart on the screen.** First write the questions that the person asks of the data, and give each a control of the data. Then decide which views the person needs.
- **One control does one of the two.** A switch that changes the set of items and the axes at one time leaves the person with no way to know what changed.

## Where a control stands

- **The controls of the data stand at the heading and read with it as one sentence**: "Parcels · returned · from the depot North · in 2025". The heading then always says what the picture shows now, and nobody asks what a list of choices is for. When the controls cannot be a part of the heading, they stand next to it, and the sentence with the answer says the choice in words ("147 of the 1,500 deliveries from 9 to 15 November were late").
- **A control of the view stands at the part that it changes**: the choice of a property at its axis, the choice of what the size means at the note that explains the size, the speed at the slider of the time.
- **Many filters, or small charts that filter the main picture, go into a column at its right.**
- **The name of a value in a control is the name on the picture.**

## A picture that filters a picture

- **A pointer on a part of one picture can select the data of a second one**: on a month of the time line, and the map shows that month; on a region of the map, and the time line shows that region. Two plain forms that are tied in this way can take the place of a report of many sheets, because the person asks the next question with one movement.
- **Show which part is selected**, in the two pictures, and say it in the heading.
- **The state with nothing selected is complete**: it shows the whole, with its names and values. A selection only narrows it. See also "Layers that change with an action" in [Layers](./layers.md) and "Parallel views that move together" in [Parallel views](./parallel-views.md).
- **A touch screen has no pointer that rests on a part**: a selection there is a tap, and it stays until the next tap.

## The detail of one item

- **A small panel at the pointer is permitted for the detail of one item among many**: the values of one delivery among ten thousand dots, the orders behind one cell of a grid.
- **It never carries a thing that the answer needs.** The name of a series, the meaning of a color, the unit and each value that the person compares stand on the picture, as "No labels that show on hover" in [Labels on data](./labels-on-data.md) says.
- **The panel can be rich**: the count of the items behind a mean, a small chart of the item in time, a mark on the scale of the colors at the value of this cell.
- **The same detail is available with no pointer**: the mark takes the focus from the keyboard, and a click or a tap opens the detail and keeps it open.

## A slider of the time

- **A slider shows the state at each moment** where a still picture shows one: where each van is at each hour of the day.
- **It does not replace the still picture of the result.** A motion shows one moment at a time; see "A thing to play with" in [The choice of the form](./format.md).

## Values that the person enters

- **A picture can be computed from the values of the person**: the size of their flat, their use of power, their price. Then the picture answers their question, not a general one.
- **Show how the result is computed**, on request, with their numbers in it.
- **Each field has a default that gives a picture at once.**

## What to draw

- The controls of the data in the heading, as one sentence with it.
- Each control of the view at the axis or the note that it changes.
- A selection that shows in each picture that it changes.
- A panel of detail only for one item, with nothing in it that the answer needs.
- No control on a picture that gives one answer.
