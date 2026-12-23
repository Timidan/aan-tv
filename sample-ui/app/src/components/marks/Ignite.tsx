/* Marks used to fade in as their group scrolled into view. Nothing waits on an animation now: both are plain wrappers. */
export function IgniteGroup({ children, className }: { children: React.ReactNode; className?: string; amount?: number; stagger?: number }) {
  return <div className={className}>{children}</div>
}
export function Ignite({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex ${className}`}>{children}</span>
}
