import { useSyncExternalStore } from "react"
import { Moon, Sun } from "@phosphor-icons/react"

// "paper" is the old name for light; pages that still ask for it get it until they are redrawn.
type Theme = "paper" | "dark"
const root = document.documentElement
/** The browser's own bar takes the ground of the page under it. */
export const tint = () => document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(root).getPropertyValue("--ground").trim())
const subscribe = (fn: () => void) => {
  const watch = new MutationObserver(fn)
  watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] })
  return () => watch.disconnect()
}
/** The theme index.html resolved before first paint; re-renders whenever it changes. */
export const useTheme = () => useSyncExternalStore(subscribe, (): Theme => (root.dataset.theme === "dark" ? "dark" : "paper"))

/** Sets the theme and remembers the choice. With nothing stored, index.html follows the system setting. */
export function setTheme(next: Theme | "light") {
  const theme = next === "dark" ? "dark" : "light"
  try { localStorage.setItem("theme", theme) } catch { /* storage blocked: the choice lasts until reload */ }
  root.dataset.theme = theme
  tint()
}

/** Shows the theme a press would bring. */
export function ThemeToggle() {
  const dark = useTheme() === "dark"
  return (
    <button type="button" role="switch" aria-checked={dark} aria-label="Dark theme" data-tip={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setTheme(dark ? "light" : "dark")} className="lk-throw">
      {dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
    </button>
  )
}
