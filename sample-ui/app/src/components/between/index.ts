/* Who an address is, for every list and table.
   <Party id /> is its name, with the short id only when two on the page share a name.
   useNames(id) gives the catalog name, then a label read from the live index, then the short id. It never fetches: call
   learn(items) with anything read that has id, label and kind, and the names appear.
   OUTCOME has the words for an outcome, fmtBlock and age the house forms for a block number and a time. */
export { Party } from "./parts"
export { OUTCOME, age, fmtBlock, learn, methodOf, nameOf, shapeOf, useNames, useNamesRead } from "./names"
