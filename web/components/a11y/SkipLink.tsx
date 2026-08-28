/**
 * First focusable element on every page. Invisible until focused, then pinned
 * to the top left over the masthead.
 */
export function SkipLink({
  targetId = 'main',
  children = 'Skip to content',
}: {
  readonly targetId?: string;
  readonly children?: string;
}) {
  return (
    <a className="sr-only skip-link" href={'#' + targetId}>
      {children}
    </a>
  );
}
