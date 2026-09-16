/** The AAN-TV mark: a split circle, the left half a ring, the right half solid with one vermilion square against the
 *  gap. Ink follows the text colour; `mono` turns the square ink too (the footer, one-colour uses). */
export function Mark({ className = "", mono = false }: { className?: string; mono?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`inline-block shrink-0 ${className}`} aria-hidden>
      <path d="M11.4 2.018A10 10 0 1 0 11.4 21.982L11.4 16.46A4.5 4.5 0 1 1 11.4 7.54Z" fill="currentColor" />
      <path d="M12.6 2.018A10 10 0 0 1 12.6 21.982Z" fill="currentColor" />
      <rect x="12.6" y="9.7" width="4.6" height="4.6" fill={mono ? "currentColor" : "var(--aan-vermilion)"} />
    </svg>
  )
}
