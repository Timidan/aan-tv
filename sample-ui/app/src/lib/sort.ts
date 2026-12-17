import { useState } from "react"

/* Column sorting shared by every sortable table. The page's own order is the default; a sort is the reader's choice. */

export type Sort<K extends string> = { key: K; dir: "asc" | "desc" } | null
/** A column's sort state and its toggle: first click descending for numbers, ascending for the named text columns,
 *  then the reverse, then back to the page's own order. */
export function useSort<K extends string>(names: readonly K[] = []) {
  const [sort, setSort] = useState<Sort<K>>(null)
  const toggle = (key: K) => setSort((s) => {
    const first = names.includes(key) ? "asc" : "desc"
    if (s?.key !== key) return { key, dir: first }
    return s.dir === first ? { key, dir: first === "asc" ? "desc" : "asc" } : null
  })
  return { sort, toggle }
}
/** Rows in the chosen order; a null reading always sorts last, whichever way the column runs. */
export function sorted<T, K extends string>(rows: T[], sort: Sort<K>, get: (row: T, key: K) => string | number | null | undefined) {
  if (!sort) return rows
  const sign = sort.dir === "asc" ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = get(a, sort.key), y = get(b, sort.key)
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
    return (typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y)) : x - y) * sign
  })
}
export const ariaSort = <K extends string>(k: K, sort: Sort<K>) => (sort?.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none") as "ascending" | "descending" | "none"
