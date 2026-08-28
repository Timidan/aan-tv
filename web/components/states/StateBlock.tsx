import type { ReactNode } from 'react';

export type StateTone = 'neutral' | 'unknown' | 'withheld';

/**
 * The shared frame for every state a surface can be in.
 *
 * Each state has its own heading, its own sentence and its own non-colour
 * marker. The tone only adjusts the border; it never carries the meaning on its
 * own.
 */
export function StateBlock({
  heading,
  tone = 'neutral',
  marker,
  children,
}: {
  readonly heading: string;
  readonly tone?: StateTone;
  /** Short mono line above the explanation, such as `Counts withheld`. */
  readonly marker?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <article className="state" data-tone={tone} aria-label={heading}>
      <h3>{heading}</h3>
      {marker}
      {children}
    </article>
  );
}
