import { useSyncExternalStore } from "react"
import type { Theme } from "./scene"

const root = document.documentElement
const subscribe = (f: () => void) => { const o = new MutationObserver(f); o.observe(root, { attributes: true, attributeFilter: ["data-theme"] }); return () => o.disconnect() }
/** The paint in use. Anything that is not dark is light. */
export const cordTheme = (): Theme => (root.dataset.theme === "dark" ? "dark" : "light")
export const useCordTheme = () => useSyncExternalStore(subscribe, cordTheme)
