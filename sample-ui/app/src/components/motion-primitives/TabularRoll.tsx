import { motion, useReducedMotion } from "motion/react"

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"]
const EASE = [0.16, 1, 0.3, 1] as const

function DigitColumn({ digit, height = "1em" }: { digit: string; height?: string }) {
  const reduce = useReducedMotion()
  const num = parseInt(digit, 10)
  const isNumber = !isNaN(num)

  if (!isNumber) {
    return <span className="inline-block">{digit}</span>
  }

  return (
    <span
      className="relative inline-block overflow-hidden tabular-nums align-top"
      style={{ height }}
    >
      <motion.span
        className="flex flex-col"
        initial={false}
        animate={{ y: `-${num * 10}%` }}
        transition={
          reduce
            ? { duration: 0 }
            : {
                duration: 0.42,
                ease: EASE,
              }
        }
      >
        {DIGITS.map((d) => (
          <span
            key={d}
            className="flex items-center justify-center tabular-nums"
            style={{ height }}
          >
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  )
}

/**
 * Mechanical tabular digit roll for telemetry numbers.
 * Respects prefers-reduced-motion, tabular-nums, and AAN-TV's cubic-bezier(0.16, 1, 0.3, 1) easing.
 */
export function TabularRoll({
  value,
  className = "",
}: {
  value: number | string
  className?: string
}) {
  const reduce = useReducedMotion()
  const formatted = typeof value === "number" ? value.toLocaleString("en-US").replace(/,/g, " ") : String(value)

  if (reduce) {
    return <span className={`tabular-nums ${className}`}>{formatted}</span>
  }

  return (
    <span className={`inline-flex items-center tabular-nums ${className}`}>
      {formatted.split("").map((char, index) => (
        <DigitColumn key={`${index}-${char}`} digit={char} />
      ))}
    </span>
  )
}
