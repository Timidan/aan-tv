import { useRef, useState } from "react"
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
export const list = { hidden: {}, shown: { transition: { staggerChildren: 0.03 } } }
export const item = { hidden: { opacity: 0, y: 6 }, shown: { opacity: 1, y: 0, transition: MOVE } }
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

/** A title arriving one letter at a time, words kept whole; under reduced motion it is simply there. */
const letters = { hidden: {}, shown: (reduce: boolean) => ({ transition: { staggerChildren: reduce ? 0 : 0.018 } }) }
const letter = { hidden: { opacity: 0, y: 14 }, shown: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 320, damping: 32 } } }
export function Letters({ text, className = "" }: { text: string; className?: string }) {
  const reduce = useReducedMotion()
  return (
    <motion.span variants={letters} custom={!!reduce} initial="hidden" animate="shown" className={`inline ${className}`} aria-label={text}>
      {text.split(" ").map((word, w) => (
        <span key={w} className="inline-block whitespace-nowrap" aria-hidden>
          {word.split("").map((ch, k) => <motion.span key={k} variants={letter} className="inline-block">{ch}</motion.span>)}
          {w < text.split(" ").length - 1 && <span className="inline-block">&nbsp;</span>}
        </span>
      ))}
    </motion.span>
  )
}

/** A small pull toward the pointer, a few pixels at most, springing back on leave; only where the pointer is a mouse. */
export function Magnet({ children, className = "", pull = 0.18, max = 4 }: { children: React.ReactNode; className?: string; pull?: number; max?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const fine = typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const onMove = (e: React.MouseEvent) => {
    if (!fine || reduce || !ref.current) return
    const { left, top, width, height } = ref.current.getBoundingClientRect()
    const clamp = (v: number) => Math.max(-max, Math.min(max, v))
    setPos({ x: clamp((e.clientX - left - width / 2) * pull), y: clamp((e.clientY - top - height / 2) * pull) })
  }
  return <motion.span ref={ref} onMouseMove={onMove} onMouseLeave={() => setPos({ x: 0, y: 0 })} animate={pos} transition={{ type: "spring", stiffness: 260, damping: 22 }} className={`inline-flex ${className}`}>{children}</motion.span>
}
