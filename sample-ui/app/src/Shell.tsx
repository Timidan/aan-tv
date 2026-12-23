import { Link, NavLink, useLocation } from "react-router"
import { Dialog, DropdownMenu } from "radix-ui"
import { DotsThree, MagnifyingGlass } from "@phosphor-icons/react"
import { CAPTURE_ID, CAPTURE_PINNED, FROM_COPY } from "@/lib/api"
import { PALETTE_KEY, PALETTE_TITLE, openPalette } from "@/components/CommandPalette"
import { useFreshness, useOnline } from "@/lib/freshness"
import { useHead } from "@/lib/heart"
import { Ago, Num } from "@/components/live"
import { ThemeToggle } from "@/components/ThemeToggle"
import { Tape } from "@/components/Tape"
import { Tips } from "@/components/Tips"
import { LiveMark, Mark } from "@/components/Mark"
import { A, Facts, Jump, PageHead, Section as LookSection, Unavailable as LookUnavailable } from "@/look"
import { D, PRICE, onePrice, ageOf, fmtMoment, indexerStatus, momentTip, n } from "@/lib/data"
import { useLive, type LiveStatus } from "@/lib/live"
import { MORE, NAV, OTHER } from "@/lib/board"
import { holdPlace } from "@/lib/place"

const SITE_DESCRIPTION = "An independent dashboard for the Vara network, read from the chain itself: who uses it, what they do, what is decided and what waits."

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

/** What the reader must see before any number: the last refresh failed, the data source was not keeping up, or a newer
 *  capture exists. Every page renders this, the landing included, so the state is never hidden behind one route. */
export function CaptureBanner() {
  const { latest } = useFreshness(), online = useOnline()
  const { problem } = indexerStatus()
  return (
    <>
      {!online && <p role="status" className="lk-notice">You are offline. These are the last numbers that were read; new ones come by themselves when you are connected again.</p>}
      {FROM_COPY && !latest && online && <p role="status" className="lk-notice">Our server is away. The daily figures are from {fmtMoment(D.capture.boundary)}, {ageOf(D.capture.boundary)}.</p>}
      {latest?.refresh?.state === "failed" && <p role="status" className="lk-notice" data-bad>The latest refresh failed. Showing the last accepted capture.</p>}
      {problem && <p role="status" className="lk-notice" data-bad>{problem}</p>}
      {latest && latest.capture_id !== CAPTURE_ID && (CAPTURE_PINNED
        ? <p role="status" className="lk-notice">This link is pinned to capture <span data-tip={CAPTURE_ID}>{CAPTURE_ID.slice(8, 20)}</span>, captured {fmtMoment(D.capture.boundary)}; a newer capture exists. <a className="lk-link" href={location.pathname}>View the latest capture</a></p>
        : <p role="status" className="lk-notice">A newer capture is available. <button className="lk-link" onClick={() => location.reload()}>Load latest</button></p>)}
    </>
  )
}

/** Pages that read the chain as it goes and print their own block. The age of the daily capture would contradict them. */
const LIVE = /^\/($|board|waiting|message|address|bridge|staking|tokens)/
/** Pages where figures that are counted once a day stand beside live ones. */
const MIXED = /^\/($|network|programs|treasury|referenda|grants|chain|staking)/
const here = (pathname: string, to: string) => `${pathname}/`.startsWith(`${to}/`)

const Logo = () => <Link to="/" aria-label="AAN-TV, home" className="lk-logo"><LiveMark /><span>AAN-TV</span></Link>
const Find = ({ phone }: { phone?: boolean }) => <button type="button" data-tip={phone ? PALETTE_TITLE : undefined} onClick={openPalette} aria-label={PALETTE_TITLE} className="lk-find"><MagnifyingGlass size={17} aria-hidden /><span>Search</span><b>Search</b><kbd>{PALETTE_KEY}</kbd></button>
/** The page of the navigation that a page without a place of its own belongs to. */
const UNDER: [RegExp, string][] = [[/^\/(message|address)\//, "/board"], [/^\/(referenda|grants)\//, "/treasury"]]
const useHere = () => { const { pathname, hash } = useLocation(), up = UNDER.find(([re]) => re.test(pathname))?.[1], part = hash && OTHER.find(([to]) => to === pathname + hash)?.[0]; return (to: string) => (part ? to === part : to === up || (!to.includes("#") && here(pathname, to))) }

/** The block the chain is at and how long ago it was read, so that every page shows whether its numbers are fresh. */
function Now() {
  const { data, error } = useLive<LiveStatus>("/status", 60_000), head = useHead()
  return <div className="lk-now">
    {head ? <Link to={`/chain?block=${head.block}`} data-block data-tip={momentTip(head.ts)}><b>Block <Num>{n(head.block)}</Num></b><span>{(error || data?.stale) && "Not up to date, "}<Ago ts={head.ts} /></span></Link> : <span>{error ? "The newest block could not be read" : "Reading the newest block"}</span>}
    <ThemeToggle />
  </div>
}
/** The navigation of the dashboards: every section in sight, the reader's place marked, search on top. */
function Side() {
  const on = useHere(), row = ([to, label, Icon]: (typeof NAV | typeof MORE | typeof OTHER)[number], small?: boolean) => <Link key={to} to={to} className={on(to) ? "active" : undefined} aria-current={on(to) ? "page" : undefined}><Icon size={small ? 17 : 20} weight={on(to) ? "fill" : "regular"} aria-hidden />{label}</Link>
  return <div className="lk-side"><Logo /><Find /><div className="lk-sections"><nav aria-label="Sections">{[...NAV, ...MORE].map((x) => row(x))}</nav><nav aria-label="About the data" data-small>{OTHER.map((x) => row(x, true))}</nav></div><Now /></div>
}
/** A phone's tabs along the bottom edge; "More" holds every other page and takes the name of the one that is open. */
function Rail() {
  const on = useHere(), rest = [...MORE, ...OTHER], more = rest.some(([to]) => on(to)), open = MORE.find(([to]) => on(to))?.[1]
  return (
    <nav aria-label="Sections" className="lk-rail">
      {NAV.map(([to, label, Icon]) => <Link key={to} to={to} className={on(to) ? "active" : undefined} aria-current={on(to) ? "page" : undefined}><Icon size={21} weight={on(to) ? "fill" : "regular"} aria-hidden />{label}</Link>)}
      <Dialog.Root>
        <Dialog.Trigger aria-current={more || undefined} aria-label={open && `More pages, now ${open}`}><DotsThree size={21} weight="bold" aria-hidden />{open ?? "More"}</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="lk-veil" />
          <Dialog.Content aria-describedby={undefined} className="lk-drawer">
            <div><Dialog.Title>More pages</Dialog.Title><Dialog.Close className="lk-key" data-size="small">Close</Dialog.Close></div>
            <ul>{rest.map(([to, label, Icon]) => <li key={to}><Dialog.Close asChild><Link to={to} aria-current={on(to) ? "page" : undefined}><Icon size={21} aria-hidden />{label}</Link></Dialog.Close></li>)}</ul>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </nav>
  )
}

/** The landing page's own bar, printed on its paint. The dashboards have the navigation at the left instead. */
export function Header({ className = "" }: { className?: string }) {
  useFreshness() // its clock keeps the age true while a page stays open
  const { pathname } = useLocation()
  const rest = [...MORE, ...OTHER], more = rest.some(([to]) => here(pathname, to.split("#")[0]))
  return (
    <header className={`lk-top ${className}`}>
      <Link to="/" aria-label="AAN-TV, home" className="lk-logo"><LiveMark /><span>AAN-TV</span></Link>
      <nav aria-label="Sections" className="lk-nav">
        {NAV.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger aria-current={more || undefined}>More</DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content align="start" sideOffset={10} className="lk-menu">
              {rest.map(([to, label]) => <DropdownMenu.Item key={to} asChild><Link to={to} aria-current={pathname === to ? "page" : undefined}>{label}</Link></DropdownMenu.Item>)}
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </nav>
      {!LIVE.test(pathname) && <span className="lk-stamp">Captured <span data-tip={momentTip(D.capture.boundary)}>{ageOf(D.capture.boundary)}</span></span>}
      <button type="button" onClick={openPalette} aria-label={PALETTE_TITLE} className="lk-find"><span>Address, message, block</span><b>Search</b><kbd>{PALETTE_KEY}</kbd></button>
      <ThemeToggle />
      <Rail />
    </header>
  )
}

/** The frame of every dashboard: navigation at the left, the page beside it (`wide={false}`: held to a reading width). */
export function Shell({ children, wide = true }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <>
      <Tips />
      <div className="lk-shell" data-narrow={!wide || undefined}>
        <Jump to="main" className="skip-link">Skip to content</Jump>
        <Side />
        <div className="lk-bar"><Logo /><Find phone /><ThemeToggle /></div>
        <div className="lk-col"><Tape /><CaptureBanner /><main id="main" tabIndex={-1} ref={holdPlace}>{children}</main><Footer /></div>
        <Rail />
      </div>
    </>
  )
}

/** The foot of every page: when the data was captured, what the site is and which price it uses. `links` adds the pages that a dashboard already lists at its side. */
export function Footer({ links }: { links?: boolean }) {
  const { error } = useFreshness(), { pathname } = useLocation(), mixed = MIXED.test(pathname), block = D.sources.chain?.finalized_block
  const at = D.chain?.cadence.find((x) => x.to_block === block)?.ended_at_ms
  return (
    <footer className="lk-foot">
      <div>
        {(mixed || !LIVE.test(pathname)) && <p>{mixed ? "Daily counts: " : <b>Captured </b>}<b>{fmtMoment(D.capture.boundary)}</b>{block != null ? <>, at <Link to={`/chain?block=${block}`} className="lk-link" data-tip={at == null ? undefined : momentTip(at)}>block {n(block)}</Link></> : ", block unavailable"}{mixed && ". The rest is live"}. <Link to={`${location.pathname}?capture=${CAPTURE_ID}`} className="lk-link">Link to this capture</Link></p>}
        {error && <p role="status">Could not check for a newer capture</p>}
        {PRICE && <p>1 VARA is {onePrice()} on {PRICE.source === "coingecko" ? <A to="https://www.coingecko.com/en/coins/vara-network">CoinGecko</A> : PRICE.source}, read {PRICE.stale ? <>{fmtMoment(PRICE.read_at)}. No newer price could be read</> : <Ago ts={Date.parse(PRICE.read_at)} />}.</p>}
      </div>
      <nav aria-label="More">{links && OTHER.map(([to, l]) => <Link key={to} to={to} className="lk-link">{l}</Link>)}<A to="https://x.com/aantvx">@aantvx<span className="sr-only"> on X</span></A></nav>
      {links && <span className="lk-logo"><Mark /><span>AAN-TV</span></span>}
    </footer>
  )
}

/** The way back up from the page of one thing. */
export function Crumb({ items }: { items: (string | [string, string])[] }) {
  return (
    <nav aria-label="Breadcrumb" className="lk-crumb">
      <ol>
        {items.map((it, i) => (
          <li key={i}>
            {i > 0 && <span aria-hidden>/</span>}
            {typeof it === "string" ? <b aria-current="page">{it}</b> : <Link to={it[1]}>{it[0]}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function Title({ children, sub }: { children: React.ReactNode; sub?: React.ReactNode }) {
  return <>
    {typeof children === "string" && <PageMeta title={children} description={typeof sub === "string" ? sub : undefined} canonical={location.pathname} />}
    <PageHead title={children} sub={sub} />
  </>
}

export const Section = LookSection

export function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  return <Facts rows={rows} />
}

/** One look for every reading we could not take: never a zero, never a bare dash. */
export const Unavailable = LookUnavailable

/** A link off the site, marked as one. */
export const Ext = ({ href, className = "", title, children }: { href: string; className?: string; title?: string; children: React.ReactNode }) => <A to={href} className={className} data-tip={title}>{children}</A>

export function Note({ children }: { children: React.ReactNode }) {
  return <div className="lk-note">{children}</div>
}
