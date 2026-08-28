/**
 * The AAN-TV wordmark in text form.
 *
 * The hyphen is a non-breaking hyphen so the mark never wraps mid-word, and the
 * accessible name spells the product plainly. The vermilion signal dash of the
 * drawn wordmark is reserved for `brand/wordmark.svg`; this text form stays
 * monochrome so a view keeps exactly one vermilion accent.
 */
export function Wordmark({ className = 'wordmark' }: { readonly className?: string }) {
  return (
    <span className={className}>
      <span aria-hidden="true">AAN&#8209;TV</span>
      <span className="sr-only">AAN-TV</span>
    </span>
  );
}
