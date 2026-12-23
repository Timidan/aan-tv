/* Cords: how messages, addresses and time are drawn. One engine, a few things to reach for:

   <PanelView panel ask onAsk />        a panel: addresses as sockets, streams of messages as cords, the names beside
                                        them. `ask` is what the reader's yellow cord joins. `fly` moves the camera on
                                        scroll. Give it a new `panel` and the cords change in place. Where it comes from:
     build(day, width, theme)             from messages you hold,
     lay(flowsFrom(pairs), {...})         from /v1/live/pairs (`form: "rows"` is the phone's, one stream a row),
     one(message, width, theme, day)      one cord with its steps as beads (failed: hanging, steps beside it),
     hanging(items, width, theme)         what waits, a cord each, and where each tag goes: { panel, tags }.
   <AddressMark id kind size />         an address: its loop, round for a wallet, square for a program. Drawn once per
                                        id and kept, so a table of a hundred rows is fine. Always put the name beside it.
   <Strand from to a b outcome count /> one message, or a pile of alike ones, between its two loops: for a row or ticket.
   <Beads id bins from w h />           counts over time: beads on a cord, one place per day or stretch.
                                        A bin that is null was not read: there the cord is cut.
   braid(id, theme).css                 an address's two colours, for a flat chart.

   Marks have no ground of their own: they lie on whatever is behind them. `width` is the width of the place the panel
   stands in; `useWidth()` is the page's and `useCordTheme()` its paint. Everything takes "0x" ids; kinds are "program"
   and "wallet". Without WebGL2 the same things are drawn still, with canvas 2D. */
export { PanelView, NONE, useWidth, type Fly, type PanelViewProps } from "./PanelView"
export { AddressMark, Beads, Strand, type Bin } from "./sprite"
export { build, braid, flowsOf, lay, spot, PAINT, type Cord, type Day, type Flow, type Kind, type Lay, type Panel, type Socket, type Stop, type Theme } from "./scene"
export { flowsFrom, unread } from "./pairs"
export { Stage, calm, flat, painter, type Ask } from "./stage"
export { at } from "./rope"
export { unit, type Cam, type V3 } from "./gl"
export { hanging, one, type Tag } from "./small"
export { cordTheme, useCordTheme } from "./theme"
