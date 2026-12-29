# The items of the data

Data come as tables, and all tables look the same. A table of a thermostat in a room and a table of the tracker of a delivery van have the same columns: a time and three numbers. The first is a place where values change slowly. The second is a van that moves through a town. Their pictures have no reason to look the same. Before you choose a form for a picture of data, find what is behind the table, and then the smallest thing that it is made of.

This file is for a chart or a larger visualisation. A sentence or a table of a few numbers does not need it.

## The process behind the data

- **Say what happens, in one or two short paragraphs.** Name each thing that takes part, with the properties that matter, and join the things with verbs of action: "Couriers of three depots carry parcels of different sizes along their routes through the town, at different hours, and some parcels come back."
- **Write it from the life, not from the columns.** Ask what goes on behind the table: who does what, with what, where and when. The sentence has more in it than the table.
- **The sentence shows which values belong together.** A latitude and a longitude are one place. A start and an end are one period. Show such values with one means, not as two series.
- **The sentence shows what the data lack.** If the traffic matters to the courier and the table has no traffic, say so in your report, or add it to the sample data.
- **Do not go on with no such sentence.** A picture made from the columns alone is a set of separate charts that know nothing of each other. The whole is then not on the screen.

## The item

- **Find the smallest thing with a meaning that the whole is made of**: one payment, one parcel, one visit, one hour of work of one machine. This is the item of the data.
- **The test**: each question to the data becomes an operation on a set of items. "The share of returned parcels of each depot" is: take the parcels of the depot, count the returned ones, divide. If a question cannot be answered in this way, the item is too large.
- **An item is a thing or an event, never a property.** "Returned" is a property of a parcel, not an item.
- **A thing that has more than one result is too large.** One product is bought by many customers on many days, thus the item is not the product. It is the meeting of a customer and a product: the order line.
- **Name the item with one exact word.** "Order line" and not "order", because an order can have many products. "Delivery" says more than "record". The word is usually in your sentence about the process already.
- **The item can give a dimension that no column has**: the number of a visit of a customer (the first, the second, the tenth) changes what "a loyal customer" means.

## The items in the file

- **Keep the sample data as a list of items**, each with its properties, in the file of the screen or in the data file of the flow.
- **Compute each total, mean, share and count from the list**, in the file. Then each number on the screen agrees with each other number, and a filter needs no second set of data.
- **Put values into one unit before you compare or add them**: payments in different currencies become one currency first.
- This is the rule "Each size comes from the data" of [Building a picture of data](./building-charts.md), one step deeper.

## The whole and the detail

- **A good picture shows the whole and lets the person find one item in it.** A map with a dot for each delivery shows the streets where the vans are late, which no row of the table has, and each dot is still one delivery.
- **Many items are not too many.** A screen can show thousands of small marks, and the eye reads their pattern: where they are dense, where they are absent, what is not usual. Do not reduce the data to five means before you looked at the items.
- **Do not make the data more complex than they are.** If the content of the picture is one sentence ("parcels returned, by depot and week"), its structure is that sentence: one row of depots, one time line, and the controls for the other words.
- **A form that is built from the item can be divided with no new rule**: the same picture for each region, each group or each year. See [Repeated elements](./small-multiples.md).
- **The simplest form still wins.** If the answer is four numbers, write them; see [The choice of the form](./format.md).

## What to draw

- One or two paragraphs about the process, and the one word for the item, before the form. They go into your reply, not on the screen.
- Sample data as a list of items, with each sum computed from it.
- A picture in which the person sees the whole and can find one item.
- No set of separate charts that each show one column.
