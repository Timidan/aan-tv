import { motion } from "motion/react"
import { Link } from "react-router"

/** A link that presses: one pixel down while held, back on release. */
export const MLink = motion.create(Link)
export const press = { whileTap: { y: 1 }, transition: { duration: 0.08 } } as const
