import { useRef } from "react"
import { motion, useInView, useReducedMotion } from "motion/react"

/* Live-channel ignition (DESIGN.md's second permitted move): marks resolve from dark to bone once, when their
   group first scrolls into view, about 30 ms apart. They never replay, never loop, never pulse. Under reduced
   motion the group resolves at once. */

const EASE = [0.16, 1, 0.3, 1] as const

/** Wrap the list, table or grid that holds the marks. Variants reach every `Ignite` inside it, at any depth,
 *  as long as no motion component in between sets its own `animate`. */
export function IgniteGroup({ children, className, amount = 0.2, stagger = 0.03 }: { children: React.ReactNode; className?: string; amount?: number; stagger?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const seen = useInView(ref, { once: true, amount })
  const reduce = useReducedMotion()
  return (
    <motion.div ref={ref} initial="dark" animate={seen ? "lit" : "dark"} variants={{ lit: { transition: { staggerChildren: reduce ? 0 : stagger } } }} className={className}>
      {children}
    </motion.div>
  )
}

/** Wrap one mark (or one mark-and-name pair). Inline, so it sits in a table cell or a flex row unchanged. */
export function Ignite({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.span variants={{ dark: { opacity: 0.14 }, lit: { opacity: 1, transition: reduce ? { duration: 0 } : { duration: 0.42, ease: EASE } } }} className={`inline-flex ${className}`}>
      {children}
    </motion.span>
  )
}
