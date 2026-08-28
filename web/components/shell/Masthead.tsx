import type { ReactNode } from 'react';

import { Wordmark } from '@/components/brand/Wordmark.tsx';

/**
 * The page masthead: publication identity, source state and controls.
 *
 * One display headline, one deck, then the strips. It carries no count and no
 * identifier of its own; everything it shows is passed in from a read.
 */
export function Masthead({
  eyebrow,
  headline,
  deck,
  strips = [],
  controls,
}: {
  readonly eyebrow: string;
  readonly headline: ReactNode;
  readonly deck: ReactNode;
  /** Groups of state and boundary chips, each with its own accessible name. */
  readonly strips?: readonly { readonly label: string; readonly content: ReactNode }[];
  readonly controls?: ReactNode;
}) {
  return (
    <header className="masthead">
      <div className="masthead-in">
        <div className="brandline">
          <Wordmark />
          <span className="cap">{eyebrow}</span>
        </div>
        <h1 className="display">{headline}</h1>
        <p className="deck">{deck}</p>

        {strips.map((strip) => (
          <div className="strip" role="group" aria-label={strip.label} key={strip.label}>
            {strip.content}
          </div>
        ))}

        {controls === undefined ? null : (
          <div className="controls">{controls}</div>
        )}
      </div>
    </header>
  );
}
