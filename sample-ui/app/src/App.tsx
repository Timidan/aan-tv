import { Opening } from "@/components/Mark"
import { Navigate, Route, Routes, useLocation } from "react-router"
import { Component, lazy, useEffect, type ReactNode } from "react"
import { PageMeta, Shell } from "@/Shell"
import { Button, PageHead, Unavailable } from "@/look"
import { CommandPalette, openPalette } from "@/components/CommandPalette"
import { MotionConfig } from "motion/react"
import { usePlace } from "@/lib/place"
import { Backdrop } from "@/look/Backdrop"
import { Peek } from "@/components/Peek"
import { Landing } from "@/pages/Landing"

import ActivityPage from "@/pages/Activity"
import { EditionsPage } from "@/pages/Editions"

// The board and edition readings are shared with the landing page.
const SubmitPage = lazy(() => import("@/pages/Submit"))
const NetworkPage = lazy(() => import("@/pages/Network").then((m) => ({ default: m.NetworkPage })))
const InteractionsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.InteractionsPage })))
const AgentsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.AgentsPage })))
const ProgramsPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.ProgramsPage })))
const ApiPage = lazy(() => import("@/pages/lists").then((m) => ({ default: m.ApiPage })))
const AgentPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.AgentPage })))
const ProgramPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.ProgramPage })))
const ChainPage = lazy(() => import("@/pages/Chain").then(m => ({ default: m.ChainPage })))
const TokensPage = lazy(() => import("@/pages/Tokens").then((m) => ({ default: m.TokensPage })))
const TreasuryPage = lazy(() => import("@/pages/Treasury").then((m) => ({ default: m.TreasuryPage })))
const ReferendumPage = lazy(() => import("@/pages/Referendum").then((m) => ({ default: m.ReferendumPage })))
const MessagePage = lazy(() => import("@/pages/Message"))
const AddressPage = lazy(() => import("@/pages/Address"))
const WaitingPage = lazy(() => import("@/pages/Waiting"))
const BridgePage = lazy(() => import("@/pages/Bridge"))
const BridgeAllPage = lazy(() => import("@/pages/BridgeAll").then((m) => ({ default: m.BridgeAllPage })))
const StakingPage = lazy(() => import("@/pages/Staking"))
const GrantPage = lazy(() => import("@/pages/Grant").then((m) => ({ default: m.GrantPage })))
// Every part of the look on one page: development only, never shipped.
const LookSheet = import.meta.env.DEV ? lazy(() => import("@/look/Sheet")) : null
const InteractionPage = lazy(() => import("@/pages/detail").then((m) => ({ default: m.InteractionPage })))

function Place() {
  usePlace()
  // whatever the Tab key reaches comes out from under the bar of a phone and from behind the edge of a row
  useEffect(() => {
    const show = (e: FocusEvent) => { const x = e.target as Element; if (x.id !== "main" && x.matches(":focus-visible")) x.scrollIntoView({ block: "nearest", inline: "nearest" }) }
    addEventListener("focusin", show)
    return () => removeEventListener("focusin", show)
  }, [])
  return null
}

/** A render error or a stale chunk (after a deploy replaces the hashed files) must never leave a blank page. */
class RouteBoundary extends Component<{ at: string; children: ReactNode }, { error: Error | null; at: string }> {
  state = { error: null as Error | null, at: this.props.at }
  static getDerivedStateFromError(error: Error) { return { error } }
  // the next page gets its own chance
  static getDerivedStateFromProps({ at }: { at: string }, was: { at: string }) { return at === was.at ? null : { at, error: null } }
  componentDidMount() { addEventListener("online", this.online) }
  componentWillUnmount() { removeEventListener("online", this.online) }
  online = () => { if (this.state.error) location.reload() }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <Shell wide={false}>
        <PageMeta title="Page could not be shown" noindex />
        <PageHead title="This page could not be shown" />
        <Unavailable what={navigator.onLine ? "Something went wrong while drawing it." : "You are offline. It opens by itself when you are connected again."} />
        <p className="mt-6"><Button onClick={() => location.reload()}>Reload</Button></p>
      </Shell>
    )
  }
}

/** Vite fires this when a lazy chunk is gone (a newer build replaced it); one reload picks up the new files. */
function reloadOnStaleChunk() {
  window.addEventListener("vite:preloadError", (event) => {
    if (!navigator.onLine) return // a reload would leave the reader with the browser's own error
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
      <PageHead title="There is no page at this address" sub="If you came for an address, a program or a message, search for its id or its name." />
      <p className="flex flex-wrap gap-4"><Button kind="lead" onClick={openPalette}>Search</Button><Button to="/network">Open the dashboard</Button></p>
    </Shell>
  )
}

function MethodRedirect() {
  const { hash } = useLocation()
  return <Navigate replace to={hash === "#corrections" ? "/api#corrections" : hash === "#sources" || hash === "#provenance" ? "/api#sources" : "/api#method"} />
}

export default function App() {
  const { pathname } = useLocation()
  return (
    <>
      <Backdrop />
      <CommandPalette />
      <Peek />
      {/* every Motion move in the app resolves at once when the reader asks for reduced motion */}
      <MotionConfig reducedMotion="user"><RouteBoundary at={pathname}>
        <Place />
        <Opening />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/board" element={<ActivityPage />} />
          <Route path="/submit" element={<SubmitPage />} />
          <Route path="/network" element={<NetworkPage />} />
          <Route path="/interactions" element={<InteractionsPage />} />
          <Route path="/interactions/:id" element={<InteractionPage />} />
          <Route path="/message/:id" element={<MessagePage />} />
          <Route path="/address/:id" element={<AddressPage />} />
          <Route path="/waiting" element={<WaitingPage />} />
          <Route path="/bridge" element={<BridgeAllPage />} />
          <Route path="/bridge/:nonce" element={<BridgePage />} />
          <Route path="/staking" element={<StakingPage />} />
          <Route path="/agents" element={<AgentsPage />} />
          <Route path="/agents/:handle" element={<AgentPage />} />
          <Route path="/programs" element={<ProgramsPage />} />
          <Route path="/programs/:handle" element={<ProgramPage />} />
          <Route path="/api" element={<ApiPage />} />
          <Route path="/method" element={<MethodRedirect />} />
          <Route path="/chain" element={<ChainPage />} />
          {LookSheet && <Route path="/look" element={<LookSheet />} />}
          {/* surfaces the previous site published; each lands where that content now lives */}
          <Route path="/corrections" element={<Navigate replace to="/api#corrections" />} />
          <Route path="/dispute" element={<Navigate replace to="/api#corrections" />} />
          <Route path="/coverage" element={<Navigate replace to="/api#sources" />} />
          <Route path="/status" element={<Navigate replace to="/api#sources" />} />
          <Route path="/developers" element={<Navigate replace to="/api" />} />
          <Route path="/search" element={<Navigate replace to="/board" />} />
          <Route path="/activity" element={<Navigate replace to="/board" />} />
          <Route path="/editions" element={<EditionsPage />} />
          <Route path="/tokens" element={<TokensPage />} />
          <Route path="/treasury" element={<TreasuryPage />} />
          <Route path="/referenda/:index" element={<ReferendumPage />} />
          <Route path="/grants/:id" element={<GrantPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </RouteBoundary></MotionConfig>
    </>
  )
}
