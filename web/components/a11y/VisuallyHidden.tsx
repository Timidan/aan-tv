import type { ReactNode } from 'react';

/**
 * Content available to assistive technology but not painted.
 *
 * Used to carry the full value of anything shortened on screen, so a truncated
 * identifier is never the only form a reader can reach.
 */
export function VisuallyHidden({ children }: { readonly children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}
