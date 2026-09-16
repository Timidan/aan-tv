import { Mark } from "@/components/Mark"

/* Loading states drawn in the shape of what is coming: bars where text and figures will be, panels where panels will
   be. One pulse, none when the reader asks for reduced motion; the container tells a screen reader it is loading. */

export const Skel = ({ className = "" }: { className?: string }) => <div aria-hidden className={`animate-pulse rounded-[2px] bg-secondary motion-reduce:animate-none ${className}`} />

function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="status" aria-live="polite" aria-label={label}><span className="sr-only">{label}</span>{children}</div>
}

/** A page that has not arrived yet: crumb, title, a line of meta, a standfirst, two panels. */
export function PageSkeleton() {
  return (
    <Loading label="Loading page">
      <Skel className="mt-1 h-3 w-40" />
      <Skel className="mt-4 h-11 w-72" />
      <Skel className="mt-3 h-3 w-[60%] max-w-[520px]" />
      <Skel className="mt-6 h-16 w-full max-w-[720px]" />
      <div className="mt-6 grid gap-3 md:grid-cols-2"><Skel className="h-40" /><Skel className="h-40" /></div>
    </Loading>
  )
}

/** A dossier: the rail of identity, six figures and two cards beside a tab strip and one tall panel. */
export function DossierSkeleton() {
  return (
    <Loading label="Loading captured detail">
      <div className="mt-4 grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="grid gap-3">
          <div className="rounded-sm border border-border bg-card p-4"><div className="flex items-center gap-3"><Skel className="size-9" /><Skel className="h-7 w-40" /></div><Skel className="mt-3 h-5 w-32" /><Skel className="mt-2 h-3 w-48" /><Skel className="mt-1.5 h-3 w-36" /></div>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-border bg-border">{Array.from({ length: 6 }, (_, k) => <div key={k} className="bg-card px-3.5 py-2.5"><Skel className="h-6 w-14" /><Skel className="mt-2 h-2.5 w-24" /></div>)}</div>
          <div className="rounded-sm border border-border bg-card p-4"><Skel className="h-2.5 w-20" /><Skel className="mt-3 h-4 w-24" /><Skel className="mt-3 h-2.5 w-full" /><Skel className="mt-2 h-2.5 w-3/4" /></div>
          <div className="rounded-sm border border-border bg-card p-4"><Skel className="h-2.5 w-16" /><Skel className="mt-3 h-3 w-full" /><Skel className="mt-2 h-3 w-full" /><Skel className="mt-2 h-3 w-2/3" /></div>
        </div>
        <div className="min-w-0">
          <div className="flex gap-1 rounded-md bg-secondary p-0.5 w-fit">{Array.from({ length: 3 }, (_, k) => <Skel key={k} className="h-7 w-24 bg-card" />)}</div>
          <div className="mt-3 rounded-sm border border-border bg-card p-4"><Skel className="h-2.5 w-40" /><Skel className="mt-4 h-40 w-full" /><Skel className="mt-4 h-24 w-full" /></div>
          <div className="mt-3 rounded-sm border border-border bg-card p-4"><Skel className="h-2.5 w-24" /><div className="mt-4 flex gap-4"><Skel className="size-28 rounded-full" /><div className="flex-1"><Skel className="h-3 w-40" /><Skel className="mt-2 h-3 w-32" /><Skel className="mt-4 h-2.5 w-full" /><Skel className="mt-2 h-2.5 w-full" /></div></div></div>
        </div>
      </div>
    </Loading>
  )
}

/** A list of records: a count line, then rows of a meta line and a title line. */
export function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Loading label="Loading records">
      <Skel className="h-3 w-56" />
      <ul className="mt-3 divide-y divide-border">{Array.from({ length: rows }, (_, k) => <li key={k} className="py-3"><Skel className="h-2.5 w-64" /><Skel className="mt-2 h-4 w-[70%] max-w-[560px]" /></li>)}</ul>
    </Loading>
  )
}

/** A message page: the header line, the summary card beside the fact table. */
export function RecordSkeleton() {
  return (
    <Loading label="Loading message">
      <div className="mt-3 flex items-center gap-3"><Skel className="h-8 w-56" /><Skel className="h-6 w-20" /><Skel className="h-3 w-40" /></div>
      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,340px)_1fr]">
        <div className="rounded-sm border border-border bg-card p-4"><Skel className="h-3 w-40" />{Array.from({ length: 4 }, (_, k) => <div key={k} className="mt-4"><Skel className="h-2.5 w-12" /><Skel className="mt-1.5 h-4 w-36" /></div>)}</div>
        <div>{Array.from({ length: 8 }, (_, k) => <div key={k} className="grid gap-x-4 border-b border-border py-3 sm:grid-cols-[180px_1fr]"><Skel className="h-3 w-20" /><Skel className="h-3 w-[70%]" /></div>)}</div>
      </div>
    </Loading>
  )
}

/** Before the capture has arrived nothing can be drawn from data: the lockup, the shape of the nav, then a page. */
export function BootSkeleton() {
  return (
    <div className="px-[clamp(16px,2.5vw,40px)] py-4">
      <div className="grid items-start gap-4 lg:grid-cols-[auto_1fr_auto]">
        <span className="inline-flex items-center gap-[0.4em] whitespace-nowrap font-display text-[30px] leading-none text-bone"><Mark className="h-[0.8em] w-[0.8em]" />AAN<i className="mx-[3px] inline-block h-[0.11em] w-[0.42em] bg-vermilion align-middle" />TV</span>
        <div className="flex justify-center"><div className="flex gap-6 rounded-sm border border-border px-6 py-3">{Array.from({ length: 6 }, (_, k) => <Skel key={k} className="h-9 w-16" />)}</div></div>
        <div className="grid gap-2 justify-items-end"><Skel className="h-8 w-56" /><Skel className="h-3 w-44" /></div>
      </div>
      <div className="mt-8"><PageSkeleton /></div>
    </div>
  )
}
