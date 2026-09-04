'use client';

import { useEffect, useState } from 'react';

/**
 * The tape line that runs along the foot of the arena.
 *
 * In the prototype this is a ticker of invented events. Here it can only ever
 * cycle lines the Publication actually carries: the caller builds them from the
 * Tape read, and when the Tape holds nothing inside the current window the
 * caller passes the one line that says so. Nothing is generated, nothing is
 * timed to look live, and the cycle stops at a single line rather than
 * inventing a second one.
 *
 * The cycle is presentation. It never changes which lines exist, so a reader
 * with reduced motion, or with no script, sees the first line and the rest are
 * in the document already for assistive technology.
 */
export function RoomTapeLine({ lines }: { readonly lines: readonly string[] }) {
  const [at, setAt] = useState(0);

  useEffect(() => {
    if (lines.length < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setAt((current) => (current + 1) % lines.length);
    }, 6000);
    return () => {
      window.clearInterval(timer);
    };
  }, [lines]);

  return (
    <span className="rc-ev">
      <span aria-hidden="true">{lines[at] ?? ''}</span>
      <span className="sr-only">{lines.join(' ')}</span>
    </span>
  );
}
