import { useRef } from "react"
import { motion, useInView, useReducedMotion } from "motion/react"
import { Link } from "react-router"

/* The interaction moves shared across pages, all on the app's one engine: a press on anything that navigates, rows
   arriving a few at a time, a block settling in the first time it scrolls into view. Nothing loops, nothing bounces,
   nothing counts up; under reduced motion every move resolves at once. */

export const EASE = [0.16, 1, 0.3, 1] as const
export const MOVE = { duration: 0.28, ease: EASE }

/** A link that presses: one pixel down while held, back on release. */
export const MLink = motion.create(Link)
export const press = { whileTap: { y: 1 }, transition: { duration: 0.08 } } as const

/** A list whose rows arrive 30 ms apart, once, from a few pixels below; key the list to re-run it on a new page. */
const list = { hidden: {}, shown: { transition: { staggerChildren: 0.03 } } }
const item = { hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0, transition: MOVE } }
export function StaggerList({ children, className, ordered = false }: { children: React.ReactNode; className?: string; ordered?: boolean }) {
  const Tag = ordered ? motion.ol : motion.ul
  return <Tag variants={list} initial="hidden" animate="shown" className={className}>{children}</Tag>
}
export function StaggerItem({ children, className }: { children: React.ReactNode; className?: string }) {
  return <motion.li variants={item} className={className}>{children}</motion.li>
}

/** A block that settles in the first time it scrolls into view. */
export function Reveal({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.15 })
  const reduce = useReducedMotion()
  return <motion.div ref={ref} initial={{ opacity: 0, y: 10 }} animate={seen ? { opacity: 1, y: 0 } : undefined} transition={reduce ? { duration: 0 } : MOVE} className={className}>{children}</motion.div>
}
