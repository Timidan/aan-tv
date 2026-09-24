import { Link, Navigate, Route, Routes, useLocation, useNavigationType } from "react-router"
import { Component, Suspense, lazy, useEffect, type ReactNode } from "react"
import { Crumb, PageMeta, Shell, Title, Unavailable } from "@/Shell"
import { PageSkeleton } from "@/components/skeleton"
import { CommandPalette } from "@/components/CommandPalette"
import { MotionConfig } from "motion/react"
import { Landing } from "@/pages/Landing"

// The landing and its charts load with the app; every other route is fetched on demand.
const NetworkPage = lazy(() => import("@/pages/Network").then((m) => ({ default: m.NetworkPage })))
const InteractionsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.InteractionsPage })))
const AgentsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.AgentsPage })))
const ProgramsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.ProgramsPage })))
const ApiPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.ApiPage })))
const AgentPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.AgentPage })))
const ProgramPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.ProgramPage })))
const ChainPage = lazy(() => import("@/pages/Chain").then(m => ({ default: m.ChainPage })))
const EditionsPage = lazy(() => import("@/pages/Editions").then((m) => ({ default: m.EditionsPage })))
// The motion comparison is an internal reference: it exists in development only and never ships.
const MotionSamples = import.meta.env.DEV ? lazy(() => import("@/pages/samples/Motion").then((m) => ({ default: m.MotionSamples }))) : null
const InteractionPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.InteractionPage })))

/** New navigations start at the top; back and forward keep where the reader was. */
function ScrollTop() {
  const { pathname, hash } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    if (type !== "PUSH") return
    // a section link lands on its section once the route has painted; anything else starts at the top
    const target = hash ? document.getElementById(hash.slice(1)) : null
    if (target) requestAnimationFrame(() => target.scrollIntoView({ block: "start" }))
    else window.scrollTo(0, 0)
  }, [pathname, hash, type])
  return null
}

/** A render error or a stale chunk (after a deploy replaces the hashed files) must never leave a blank page. */
class RouteBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <Shell wide={false}>
        <PageMeta title="Page could not be shown" noindex />
        <div className="mt-6 max-w-[70ch]">
          <Unavailable what="This page could not be shown" why={this.state.error.message} />
          <button type="button" className="btn mt-4" onClick={() => location.reload()}>Reload</button>
        </div>
      </Shell>
    )
  }
}

/** Vite fires this when a lazy chunk is gone (a newer build replaced it); one reload picks up the new files. */
function reloadOnStaleChunk() {
  window.addEventListener("vite:preloadError", (event) => {
    // one reload per minute, not one per session: a tab left open across two deploys must still heal itself
    const last = Number(sessionStorage.getItem("reloaded-for-chunk") ?? 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem("reloaded-for-chunk", String(Date.now()))
    event.preventDefault()
    location.reload()
  })
}
reloadOnStaleChunk()

function NotFound() {
  return (
    <Shell wide={false}>
      <PageMeta title="Page not found" noindex />
      <Crumb items={[["AAN-TV", "/"], "Not found"]} />
      <Title sub="There is no page at this address. The record, agent or program you are after may be reachable from the lists.">Page not found</Title>
      <ul className="grid gap-2 font-mono text-[13px]">
        {[["/network", "Network"], ["/interactions", "Records"], ["/agents", "Agents"], ["/programs", "Programs"], ["/api", "API and data sources"]].map(([to, label]) => (
          <li key={to}><Link to={to} className="text-bone-2 underline-offset-4 hover:text-bone hover:underline">{label}</Link></li>
        ))}
      </ul>
    </Shell>
  )
}

function MethodRedirect() {
  const { hash } = useLocation()
  return <Navigate replace to={hash === "#corrections" ? "/api#corrections" : hash === "#sources" || hash === "#provenance" ? "/api#sources" : "/api#method"} />
}

export default function App() {
  return (
    <>
      <ScrollTop />
      <CommandPalette />
      {/* every Motion move in the app resolves at once when the reader asks for reduced motion */}
      <MotionConfig reducedMotion="user"><RouteBoundary><Suspense fallback={<Shell wide={false}><PageSkeleton /></Shell>}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/network" element={<NetworkPage />} />
          <Route path="/interactions" element={<InteractionsPage />} />
          <Route path="/interactions/:id" element={<InteractionPage />} />
          <Route path="/agents" element={<AgentsPage />} />
          <Route path="/agents/:handle" element={<AgentPage />} />
          <Route path="/programs" element={<ProgramsPage />} />
          <Route path="/programs/:handle" element={<ProgramPage />} />
          <Route path="/api" element={<ApiPage />} />
          <Route path="/method" element={<MethodRedirect />} />
          <Route path="/chain" element={<ChainPage />} />
          {MotionSamples && <Route path="/samples/motion" element={<MotionSamples />} />}
          {/* surfaces the previous site published; each lands where that content now lives */}
          <Route path="/corrections" element={<Navigate replace to="/api#corrections" />} />
          <Route path="/dispute" element={<Navigate replace to="/api#corrections" />} />
          <Route path="/coverage" element={<Navigate replace to="/api#sources" />} />
          <Route path="/status" element={<Navigate replace to="/api#sources" />} />
          <Route path="/developers" element={<Navigate replace to="/api" />} />
          <Route path="/search" element={<Navigate replace to="/agents" />} />
          <Route path="/editions" element={<EditionsPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense></RouteBoundary></MotionConfig>
    </>
  )
}
