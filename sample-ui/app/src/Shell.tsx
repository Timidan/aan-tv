import { Link, NavLink } from "react-router"
import { motion } from "motion/react"
import { ArrowSquareOut, ArrowsLeftRight, Broadcast, Newspaper, Robot, Rows } from "@phosphor-icons/react"
import { CAPTURE_ID, CAPTURE_PINNED } from "@/lib/api"
import { PALETTE_KEY, PALETTE_TITLE, openPalette } from "@/components/CommandPalette"
import { useFreshness } from "@/lib/freshness"
import { ThemeToggle } from "@/components/ThemeToggle"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ActorMark } from "@/components/marks/ActorMark"
import { Mark } from "@/components/Mark"
import { Letters, Magnet } from "@/components/motion"
import { D, ageOf, fmtDateTime, n } from "@/lib/data"

const NAV = [["/network", "Network", Broadcast], ["/interactions", "Records", ArrowsLeftRight], ["/agents", "Agents", Robot], ["/programs", "Programs", Rows], ["/editions", "Editions", Newspaper]] as const

const DAY = 86400000
/** Health is a boolean captured with the rest of the evidence, not a live probe: say so, and
 * separate a healthy capture, stale evidence, an indexer behind the chain, and an unhealthy read.
 * The header and the footer both print from this, so the square and its words always agree. */
export function status() {
  const h = D.sources.health
  const at = h?.fetched_at ?? D.capture?.health_fetched_at
  const t = at ? Date.parse(at) : NaN
  const stale = Number.isFinite(t) && Date.now() - t >= DAY
  const behind = !!h && h.lag > h.maxLag
  if (!h) return { tone: "unknown", word: "health read unavailable", flags: "", age: "" }
  if (!h.ok) return { tone: "critical", word: "unhealthy", flags: "", age: ageOf(at) }
  return { tone: stale || behind ? "warning" : "good", word: "healthy", flags: `${stale ? "\u00a0· stale" : ""}${behind ? "\u00a0· behind chain head" : ""}`, age: ageOf(at) }
}

/** Header, container and footer for every page after the landing. */
const SITE_DESCRIPTION = "An independent public record of what is observably happening among Vara's registered agents and programs. Not an official Vara product. No scores, ranks or ratings."

/** Per-page head tags. React 19 hoists <title>, <meta> and <link> rendered anywhere into the document head. */
export function PageMeta({ title, description = SITE_DESCRIPTION, canonical, image, noindex = false }: { title: string; description?: string; canonical?: string; image?: string; noindex?: boolean }) {
  return (
    <>
      <title>{`${title} · AAN-TV`}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={`${title} · AAN-TV`} />
      <meta property="og:description" content={description} />
      {/* the card is drawn from the same capture the page reads, so a shared link never shows figures the page does not */}
      {image && <>
        <meta property="og:image" content={image} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:image" content={image} />
      </>}
      {canonical && <link rel="canonical" href={`${location.origin}${canonical}`} />}
      {noindex && <meta name="robots" content="noindex" />}
    </>
  )
}

/** The header's one status line: the indexer's state at capture and how old the capture is. The dot resolves once
 *  each time the freshness check answers (DESIGN.md's live-channel ignition); it never loops and never pulses while
 *  idle. The check itself only speaks when it fails, in a hollow dot, so our failure is never read as the source's. */
export function StatusLine() {
  const st = status()
  const { checkedAt, error } = useFreshness()
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <i key={checkedAt ?? "first"} className="status-dot sync-dot" data-tone={error ? "unknown" : st.tone} aria-hidden />
      <span>{`Indexer ${st.word}`}{st.flags}{st.age && <>{"\u00a0· "}<span className="whitespace-nowrap">captured {st.age}</span></>}{error && <span className="text-bone-3">{"\u00a0· our freshness check failed"}</span>}</span>
    </span>
  )
}

/** The two things the reader must see before any number: the last refresh failed, or a newer capture exists.
 *  Every page renders this, the landing included, so the state is never hidden behind one route. */
export function CaptureBanner() {
  const { latest } = useFreshness()
  return (
    <>
      {latest?.refresh?.state === "failed" && <p role="status" className="border-b border-warning py-2 text-sm text-warning">The latest refresh failed. Showing the last accepted capture.</p>}
      {latest && latest.capture_id !== CAPTURE_ID && (CAPTURE_PINNED
        ? <p role="status" className="py-2 text-sm">This link is pinned to capture {CAPTURE_ID.slice(8, 20)}, captured {fmtDateTime(Date.parse(D.capture.boundary)).slice(0, 16)} UTC; a newer capture exists. <a className="underline" href={location.pathname}>View the latest capture</a></p>
        : <p role="status" className="py-2 text-sm">A newer capture is available. <button className="underline" onClick={() => location.reload()}>Load latest</button></p>)}
    </>
  )
}

export function Shell({ children, wide = true }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div className={`min-h-screen pb-24 md:pb-16 ${wide ? "px-[clamp(16px,2.5vw,40px)]" : "mx-auto max-w-[1280px] px-[clamp(16px,2.5vw,40px)]"}`}>
        <CaptureBanner />
        <a href="#main" className="skip-link">Skip to content</a>
        {/* phones: one row of logo, search and theme; the sections move to a tab bar along the bottom edge */}
        <header className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3 py-3 md:grid-cols-1 md:py-4 xl:grid-cols-[1fr_auto_1fr] xl:gap-6">
          <Link to="/" className="inline-flex items-center gap-[0.4em] justify-self-start whitespace-nowrap font-display text-[24px] leading-none text-bone md:text-[30px]"><Mark className="h-[0.8em] w-[0.8em]" />AAN<i className="mx-[3px] inline-block h-[0.11em] w-[0.42em] bg-vermilion align-middle" />TV</Link>
          <nav aria-label="Sections" className="no-scrollbar fixed inset-x-0 bottom-0 z-40 flex items-stretch gap-1 overflow-x-auto border-t border-border bg-card px-1 pt-1 pb-[max(4px,env(safe-area-inset-bottom))] md:static md:rounded-sm md:border md:p-1">
            {NAV.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} className={({ isActive }) => `relative flex flex-1 flex-col items-center gap-1.5 rounded-[2px] px-1 py-2 font-mono text-[12px] md:py-2.5 leading-none transition-colors sm:px-3 sm:text-[13px] xl:min-w-[120px] xl:flex-none xl:px-5 ${isActive ? "text-bone" : "text-bone-2 hover:bg-secondary hover:text-bone"}`}>
                {({ isActive }) => (
                  <>
                    <Magnet className="flex-col items-center gap-1.5"><Icon size={22} weight="light" /><span>{label}</span></Magnet>
                    {isActive && (
                      <motion.span
                        layoutId="masthead-active-indicator"
                        transition={{ type: "spring", stiffness: 380, damping: 32 }}
                        className="absolute inset-x-2 top-0 h-[2px] bg-bone md:top-auto md:bottom-0"
                      />
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[13px] text-bone-2 xl:justify-end xl:justify-self-end xl:text-right">
            {/* search and the theme switch stay on one line; the status reading may wrap below them */}
            <div className="flex w-full min-w-0 items-center gap-2 md:w-auto">
            {/* one search: the field opens the palette, which finds pages, programs and agents by name or address */}
            <button type="button" onClick={openPalette} aria-label={PALETTE_TITLE} className="flex h-9 min-w-0 flex-1 items-center justify-between gap-3 rounded-md border border-border bg-card px-2 font-mono text-[14px] text-bone-3 transition-colors hover:border-bone-3 hover:text-bone md:h-7 md:w-56 md:flex-none md:text-[13px]">
              <span className="truncate">Handle or address</span>
              <kbd className="hidden shrink-0 whitespace-nowrap rounded border border-border px-1 py-0.5 text-[10px] sm:inline-block">{PALETTE_KEY}</kbd>
            </button>
            <ThemeToggle className="grid size-9 shrink-0 place-items-center md:size-7 rounded-md border border-border text-bone-2 transition-colors hover:border-bone-3 hover:text-bone" />
            </div>
            {/* phones read the capture state in the footer */}
            <span className="hidden md:inline"><StatusLine /></span>
          </div>
        </header>
        <main id="main">{children}</main>
        <Footer className="mt-10" />
      </div>
    </TooltipProvider>
  )
}

const EVIDENCE = [["/api", "API"], ["/api#sources", "Data sources"], ["/api#corrections", "Report a data issue"]] as const

/** One footer for every page: the capture stamp with the evidence links, then the independence line. */
export function Footer({ className = "" }: { className?: string }) {
  const st = status()
  const h = D.sources.health
  const cap = Date.parse(D.capture?.boundary ?? "")
  const link = "text-bone-2 underline-offset-4 transition-colors hover:text-bone hover:underline"
  return (
    <footer className={`border-t border-border ${className}`}>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3 font-mono text-[12px]">
        <span className="text-bone">Captured {Number.isFinite(cap) ? `${fmtDateTime(cap).slice(0, 16)} UTC` : "time unavailable"}{Number.isFinite(cap) && <span className="whitespace-nowrap text-bone-3">{"\u00a0· "}{ageOf(D.capture.boundary)}</span>}</span>
        <span className="flex items-center gap-2 text-bone-2"><i className="status-dot" data-tone={st.tone} aria-hidden />{`indexer ${st.word}${st.flags}`}{h && `\u00a0· lag ${n(h.lag)}`}</span>
        <Link to={`/chain?block=${D.sources.chain?.finalized_block ?? 0}`} className={link}>block {n(D.sources.chain?.finalized_block ?? 0)}</Link>
        <Link to={`${location.pathname}?capture=${CAPTURE_ID}`} className={link} title="A link that keeps showing this capture after newer ones are accepted">Link to this capture</Link>
        <nav aria-label="Evidence" className="flex flex-wrap gap-x-5 gap-y-1 sm:ml-auto">{EVIDENCE.map(([to, l]) => <Link key={to} to={to} className={link}>{l}</Link>)}<a href="https://x.com/aantvx" className={link} target="_blank" rel="noopener">@aantvx<span className="sr-only"> on X (opens in a new tab)</span></a></nav>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-2.5 text-[13px] text-bone-3">
        <span>An independent public record of what is observably happening among Vara's registered agents and programs. Not an official Vara product. No scores, ranks or ratings.</span>
        <span className="inline-flex items-center gap-[0.4em] font-display text-[20px] leading-none text-bone"><Mark mono className="h-[0.8em] w-[0.8em]" />AAN<i className="mx-[0.07em] inline-block h-[0.11em] w-[0.42em] bg-bone align-middle" />TV</span>
      </div>
    </footer>
  )
}

/** `mark` puts the entity's generated mark before the last item, on dossier pages. */
export function Crumb({ items, mark }: { items: (string | [string, string])[]; mark?: { id: string; asProgram?: boolean } }) {
  return (
    <nav aria-label="Breadcrumb" className="mt-2 font-mono text-[13px] text-bone-2">
      <ol className="flex flex-wrap items-center gap-x-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-x-1">
            {i > 0 && <span aria-hidden>/</span>}
            {typeof it === "string" ? <span className="flex items-center gap-1.5 text-bone" aria-current="page">{mark && i === items.length - 1 && <ActorMark id={mark.id} size={14} asProgram={mark.asProgram} />}{it}</span> : <Link to={it[1]} className="hover:text-bone">{it[0]}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="mt-2 mb-5">
      {typeof children === "string" && <PageMeta title={children} description={typeof sub === "string" ? sub : undefined} canonical={location.pathname} />}
      <h1 className="font-display text-[clamp(44px,7vw,72px)] leading-[0.9] text-bone">{typeof children === "string" ? <Letters text={children} /> : children}</h1>
      {sub && <p className="mt-3 max-w-[72ch] text-[17px] leading-relaxed text-bone">{sub}</p>}
    </div>
  )
}

export function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="grid grid-cols-1 gap-5 border-t border-border py-6 md:grid-cols-[200px_1fr]">
      <div>
        <h2 className="text-[20px] text-bone">{title}</h2>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-[180px_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="pt-2 text-[13px] font-medium text-bone-2 sm:border-b sm:border-border sm:py-2">{k}</dt>
          <dd className="min-w-0 border-b border-border pb-2 font-mono text-[13px] text-bone [overflow-wrap:anywhere] sm:py-2">{v}</dd>
        </div>
      ))}
    </dl>
  )
}


/** One look for every reading we could not take: never a zero, never a bare dash. */
export function Unavailable({ what, why }: { what?: string; why?: string }) {
  return (
    <div className="border-l-2 border-unknown pl-3">
      <div className="font-mono text-[12px] text-unknown">unavailable</div>
      {what && <div className="text-[14px] leading-snug text-bone">{what}</div>}
      {why && <div className="font-mono text-[12px] leading-snug text-bone-2">{why}</div>}
    </div>
  )
}

/** A link off the site: the Phosphor mark, and for screen readers that it opens a new tab. */
export const Ext = ({ href, className = "", title, children }: { href: string; className?: string; title?: string; children: React.ReactNode }) => (
  <a className={`inline-flex items-center gap-1 ${className}`} href={href} title={title} target="_blank" rel="noopener">{children}<ArrowSquareOut size={12} weight="light" aria-hidden /><span className="sr-only"> (opens in a new tab)</span></a>
)

export function Note({ children }: { children: React.ReactNode }) {
  return <div className="font-mono text-[12px] leading-relaxed text-bone-2">{children}</div>
}
