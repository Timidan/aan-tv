import { useSyncExternalStore } from "react"
import { Moon, Sun } from "@phosphor-icons/react"
import { motion } from "motion/react"

type Theme = "paper" | "dark"
const root = document.documentElement
const GROUND: Record<Theme, string> = { paper: "#F2EFE8", dark: "#0A0A0A" }
const subscribe = (fn: () => void) => {
  const watch = new MutationObserver(fn)
  watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] })
  return () => watch.disconnect()
}
/** The theme index.html resolved before first paint; re-renders whenever it changes. */
export const useTheme = () => useSyncExternalStore(subscribe, (): Theme => (root.dataset.theme === "paper" ? "paper" : "dark"))

/** Sets the theme and remembers the choice. With nothing stored, index.html follows the system setting. */
export function setTheme(next: Theme) {
  try { localStorage.setItem("theme", next) } catch { /* storage blocked: the choice lasts until reload */ }
  root.dataset.theme = next
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[next])
}

export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useTheme()
  const next: Theme = theme === "paper" ? "dark" : "paper"
  const Icon = theme === "paper" ? Moon : Sun
  return (
    <button type="button" onClick={() => setTheme(next)} className={className} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {/* the new icon turns in from a quarter turn; a keyed span re-mounts it on each flip */}
      <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }} className="inline-flex"><Icon size={18} weight="light" aria-hidden /></motion.span>
    </button>
  )
}
