import { useSyncExternalStore } from "react"
import { Moon, Sun } from "@phosphor-icons/react"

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

/** Flips the theme and remembers the choice. With nothing stored, index.html follows the system setting. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = useTheme()
  const next: Theme = theme === "paper" ? "dark" : "paper"
  const Icon = theme === "paper" ? Moon : Sun
  const flip = () => {
    try { localStorage.setItem("theme", next) } catch { /* storage blocked: the choice lasts until reload */ }
    root.dataset.theme = next
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", GROUND[next])
  }
  return (
    <button type="button" onClick={flip} className={className} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      <Icon size={18} weight="light" aria-hidden />
    </button>
  )
}
