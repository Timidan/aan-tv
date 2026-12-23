// The parts every page is made of. The cords (src/cord) are the landing page's alone.
//
// How to build a page:
//   <Shell>                                the frame: navigation, footer (from "@/Shell")
//     <PageHead title sub aside />         one per page; the title is the answer in one plain sentence, the aside a control
//     <div className="lk-grid">            twelve columns; panels in one row are equally high
//       <Panel title aside span={8}>…      one subject each: a chart, a table, a short list
//   Figures in a row: <div className="lk-figures"> with <Figure>, never boxes of their own. What a figure means goes behind it (`about`), not under it.
//   A time that passes is <Ago>, one that comes is <Until>, a number that changes is <Num> (components/live).
//   Counts over time are <Columns>, an amount beside others is <Meter> in a <Table>.
//   A list of things that happened is <ul className="lk-rows">.
//   An address is its name, or its short id when it has none: <Party> (components/between).
//   One colour for the data, --pale for the part that is only background, --critical for the reasons of failure and a form that is wrong.
//   How many failed is plain ink with its share: no number marks where it becomes too many.
//   Button kind="lead", in ink, is the one main thing to do in a view. Yellow is for what is live, picked or pointed at.
//   A number that is missing is one of <Zero>, <NotRead> or <Unavailable>, never "0", "-" or an empty space.
//   Sizes: body 15 or 16, small 14 and never under, panel names 18, the page's title 30. Sentence case. B612.
//   look.css is not in a Tailwind layer, so on these parts it beats any utility that sets the same property.
export { PageHead } from "./parts"       // the page's h1, a sentence under it, and an aside at its right
export { Section } from "./parts"        // h2 and what belongs under it
export { Panel } from "./parts"          // one subject on its own sheet, in a lk-grid
export { Paper } from "./parts"          // a plain sheet; flush for a table
export { Ticket } from "./parts"         // one slip in a list; lifts and presses when it is a link
export { Word } from "./parts"           // a state as a bold word (answered, failed); never a chip or a dot
export { Tag } from "./parts"            // paper tag with a punched hole, only for what hangs and waits, with its block
export { Table, forRow, type Col } from "./parts" // table on paper; stacks into labelled rows on a phone
export { useOpened } from "./parts"      // whether a long list shows all its rows, kept for Back
export { None } from "./parts"           // an empty cell of a table: a word on a wide screen, no line on a phone
export { Figure } from "./parts"         // a headline number: rolls, leads on or explains itself
export { Facts } from "./parts"          // names and values, a pair a line
export { Fill } from "./parts"           // a list as tall as its neighbour, with only the rows that fit whole
export { Button } from "./parts"         // key: paper, lead (ink, one a view) or quiet; `to` makes it a link
export { A } from "./parts"              // link in text; marks the ones that leave the site
export { Jump } from "./parts"           // link to a part of the same page
export { Field } from "./parts"          // labelled well to type in, with hint or error under it
export { Choice } from "./parts"         // one of a few, as keys in a well (day, 7 days, 30 days)
export { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs" // the same well, switching panels
export { Fold } from "./parts"           // more, folded away
export { Copy } from "./parts"           // small key that copies and says so
export { Zero, NotRead, Unavailable } from "./parts" // none, nobody looked, could not be read: three looks, three words
export { Skeleton } from "./parts"       // the place where something is about to lie
export { Bars, Columns, Line, Meter, Spark, useBoxWidth, type Bin, type Column, type Point, type Series } from "./charts"
