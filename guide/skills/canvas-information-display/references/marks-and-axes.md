# Marks and axes

A picture of data has three parts that you decide one by one. The mark is the shape that stands for one item of the data (see [The items of the data](./data-items.md)). The axes are what the level and the upright direction of the screen mean. The controls change the two (see [Controls on data](./controls-on-data.md)). The parts do not depend on each other: the same marks can go onto different axes, and the same axes can take a different mark. The usual chart types are only some of the combinations, thus do not start from a chart type.

## The mark

Each type of mark can carry some properties of its item, before an axis is used.

| The mark | It can carry | Use it when |
|---|---|---|
| a dot | a color | the items are many, and their places make the pattern |
| a bar | a color and a length | the person compares amounts; a length is the most exact means for an amount |
| a circle | a color and an area | the amounts differ so much that the small bars would be lost, and the person needs only the order of size |
| a shape (a triangle, a square) | a color and a form | one more property with two values: in stock or not |
| a segment, or a line | a color, a width, and a different value at each end | the item has a start and an end: a change, a move, a link between two things |
| a letter or a sign | its text, a color | the property has signs that people know: a currency |
| a picture | its parts, a color | the items are few (about thirty or fewer), and the thing has a look that the person knows |
| a small chart | many values on its own axes | the item is itself a series; see [Repeated elements](./small-multiples.md) |

- **A mark that stands for a group of items says so.** A bar for one day of one depot is the sum of the deliveries of that day, not one item. Name the group and the value (a count, a sum, a mean, a median) at the picture, and compute it from the list of items.
- **A size shows a size.** The amount of a payment is the length or the area of its mark, not its shade. A property that has a size in life gets a size on the screen.
- **A circle carries its value by its area**, never by its radius. The eye reads an area badly, thus an area is never the only carrier of a value that the answer needs: write the number too.
- **A form carries two values, not five.** The person does not keep in mind that a star is one type of contract. And a size on forms cannot be compared: nobody sees if a triangle and a circle have the same area.
- **A sign inside a mark adds one more property** that has few values. Choose a sign that says what it means (a snowflake for goods that are kept cold).
- **The two ends of a segment are two marks**, and its slope is data too: on axes of price and rating, a segment for each product from the last year to this one shows which rose, which stayed and which fell.
- **The style of a text (bold, slanted) carries one property with two values**, not more.
- **Do not show one property with two means** (the depot as the row and also as the color). The second means is then free for a different property. An exception: a color that has the same meaning in each picture of the screen.
- **A property has the same means in each picture of one screen.** If the depot is a color in the first chart, a small dot of that color adds the depot to the second chart with no new explanation.
- **Use the meanings that the person knows**, thus the picture needs no key; see "When a code stays" in [Labels on data](./labels-on-data.md).

## A picture as a mark

- **A picture is permitted as a mark when one picture is one item and its parts carry data.** A drawing of a van on which each of its six shelves has the shade of its load shows six values with no legend, because the shelves are where they are in the van. A photo of each person of a small team shows who it is to a reader who knows the team.
- **The picture must carry a property that the answer needs.** When each picture only says which item it is (a photo of a person, a logo of a customer) and the question is about one value of each item, the form is a ranked table with the picture in each row; see "A table" in [The format](./format.md). A picture that cannot be told from the next one, as a placeholder for a photo, is no mark.
- **It is not permitted as a count**: a row of equal figures for ten thousand people is decoration; see "Data need no decoration" in [Clutter](./clutter.md).
- **It is not permitted when the items are many.** A picture needs a least size to be read. For some hundreds of items, use a dot.
- **A picture does not stand at a place that looks like a value** unless the place is its value; see "Do not dress data as a scene" in [Many dimensions](./dimensions.md).

## The axes

- **The axes carry the question.** The two properties that the question is about go onto the axes; the lesser properties go onto the mark. A property that is not important never gets an axis.
- **The life can give the axes**: a map for things that have a place, the route for things that move along it, the day from midnight to midnight.
- **A direction of the screen can agree with a direction of life**: goods that come from the north enter the picture from the top.
- **The axes give two dimensions, the mark the others.** The count of the dimensions of a picture is the sum; see [Many dimensions](./dimensions.md).

## Three ways to use one axis

- **A stack**: the marks stand one next to the other, with no gap. The length of the stack is the count of the items, or the sum of their lengths when the marks are bars.
- **Bins**: the axis is divided into named parts, and each mark is in its part. Bins take a property of each type: a depot, or a weight divided into steps of five kilograms. The place of a mark inside its bin means nothing.
- **A coordinate**: the value of the property gives the exact place. Only for a number or a time. Marks with the same value fall on each other: make them partly transparent, or move them apart a little across the axis, thus the density shows.
- **The sequence inside a stack or a bin is free, thus use it**: put the marks in the sequence of a property (by amount, by time), and the stack tells one more thing.

## The combinations

| Level | Upright | The result |
|---|---|---|
| bins | a stack of equal marks | a bar chart of counts, in which each item can still be seen and found |
| bins | a stack of bars | a bar chart of sums: the amount of each order, added up for each shop |
| bins as wide as the count of their items | a sum drawn as an area | a block for each group: its width is the count, its area is the sum, thus its height is the mean |
| bins | bins | a grid of cells; with a shade for each cell, a heat map |
| a coordinate | bins | a strip for each group, with the marks spread along it: the distribution inside each group |
| a coordinate | a coordinate | a scatter of marks: how two numbers relate |

- **Two properties that are not numbers, each with many values**: bins on the two axes. The shade of a cell is a value computed from the items in it: their count, a mean, a share. Say which, at the picture.
- **Two numbers**: a coordinate on the two axes.
- **One of each**: bins on one axis and a coordinate or a stack on the other.
- **A usual bar chart loses the items**: the bar for a shop does not say which orders are in it. If the properties of the items matter to the question, build the bar from its items.
- **A block whose width is a count and whose area is a sum** is honest in each of its three sizes, because the area of a rectangle is the product of its sides. Write the three meanings at the first block.
- The rules of the scale, of zero and of periods in [Honest charts](./honest-charts.md) hold for each combination. How to build the parts is in [Building a picture of data](./building-charts.md).

## Read a picture by its parts

To change a chart that exists, or one that a tool made, name its parts first: which item, which mark with which properties, which property on each axis and in which of the three ways, which controls. Then you see what is lost (the items behind a bar), what is said twice (a property as a place and as a color), and which property can take the free means.

## What to draw

- One mark for each item, with its properties on the means that fit them.
- The two properties of the question on the axes.
- A sequence inside each stack that says something.
- A shade of a cell with the name of the value that it shows.
- No form with five values, no size on forms, and no picture as a count.
