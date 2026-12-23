import { Mark } from "@/components/Mark"

/* Loading states in the shape of what is coming: places on the paint where paper is about to lie. The container
   tells a screen reader it is loading. */

export const Skel = ({ className = "" }: { className?: string }) => <div aria-hidden className={`lk-skel ${className}`} />

function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return <div role="status" aria-live="polite" aria-label={label}><span className="sr-only">{label}</span>{children}</div>
}

/** A page that has not arrived yet: its heading, a sentence, then paper. */
export function PageSkeleton() {
  return (
    <Loading label="Loading page">
      <Skel className="mt-8 h-14 w-80 max-w-full" />
      <Skel className="mt-4 h-6 w-[60%] max-w-[560px]" />
      <div className="mt-10 grid gap-1"><Skel className="h-[70px]" /><Skel className="h-[70px]" /><Skel className="h-[70px]" /></div>
    </Loading>
  )
}

/** A dossier: the address and its facts beside one tall sheet. */
export function DossierSkeleton() {
  return (
    <Loading label="Loading captured detail">
      <div className="mt-6 grid gap-8 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="grid content-start gap-3"><div className="flex items-center gap-4"><Skel className="size-14 rounded-full" /><Skel className="h-9 w-48" /></div><Skel className="mt-3 h-52" /></div>
        <div className="grid content-start gap-4"><Skel className="h-12 w-72 max-w-full" /><Skel className="h-80" /></div>
      </div>
    </Loading>
  )
}

/** A list of records: a count line, then tickets. */
export function ListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <Loading label="Loading records">
      <Skel className="h-5 w-56" />
      <ul className="mt-4 grid gap-1">{Array.from({ length: rows }, (_, k) => <li key={k}><Skel className="h-[70px]" /></li>)}</ul>
    </Loading>
  )
}

/** A message page: the sentence, the cord's place beside the facts. */
export function RecordSkeleton() {
  return (
    <Loading label="Loading message">
      <Skel className="mt-6 h-12 w-[70%]" />
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,340px)_1fr]"><Skel className="h-80" /><div className="grid content-start gap-4">{Array.from({ length: 8 }, (_, k) => <Skel key={k} className="h-6 w-[70%]" />)}</div></div>
    </Loading>
  )
}

/** Before the capture has arrived only the lockup can be drawn; the nav and the status line come with the data. */
export function BootFrame({ children }: { children: React.ReactNode }) {
  const logo = <span className="lk-logo"><Mark /><span>AAN-TV</span></span>
  return <div className="lk-shell">{location.pathname === "/" ? <><div className="lk-top">{logo}</div><main>{children}</main></> : <><div className="lk-side">{logo}</div><div className="lk-bar">{logo}</div><div className="lk-col"><main>{children}</main></div></>}</div>
}

export function BootSkeleton() {
  return <BootFrame><PageSkeleton /></BootFrame>
}
