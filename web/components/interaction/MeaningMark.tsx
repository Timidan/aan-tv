import type { ReactNode } from 'react';

/**
 * The three states a reader has to be able to tell apart at a glance.
 *
 * A reviewer of the first public candidate said the interaction surfaces still
 * did not communicate decoded meaning: every claim, every absence and every
 * caveat arrived as the same paragraph of the same grey prose, so nothing said
 * which of them was the record, which was the content, and which was the gap.
 *
 *   observed action        the source recorded that this action happened;
 *   meaning available      the capture holds the content of it, as written;
 *   meaning not available  the capture holds no content, and nothing stands in.
 *
 * Each state carries its own mark, its own border style and its own word, so
 * the three are told apart by shape and by text before colour is involved. The
 * mark is `aria-hidden`: the label is the fact.
 *
 * The component states what the capture holds. It never says what a record
 * means, what anyone wanted, what followed it or what it achieved, because the
 * source exposes none of that.
 */

export type MeaningState = 'observed_action' | 'meaning_available' | 'meaning_not_available';

const LABEL: Readonly<Record<MeaningState, string>> = {
  observed_action: 'Observed action',
  meaning_available: 'Meaning available',
  meaning_not_available: 'Meaning not available',
};

/** A mark per state: a record dot, a page of content, a struck-out ring. */
function Mark({ state }: { readonly state: MeaningState }) {
  return (
    <svg
      className="meaning-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-state={state}
    >
      {state === 'observed_action' ? (
        <>
          <circle cx="12" cy="12" r="8.5" fill="none" />
          <circle cx="12" cy="12" r="3.5" stroke="none" />
        </>
      ) : null}
      {state === 'meaning_available' ? (
        <>
          <path d="M4 4.5 h16 v12 h-9 l-4 3.5 v-3.5 h-3 Z" fill="none" />
          <path d="M7.5 9 h9 M7.5 12.5 h6" fill="none" />
        </>
      ) : null}
      {state === 'meaning_not_available' ? (
        <>
          <circle cx="12" cy="12" r="8.5" fill="none" strokeDasharray="3 3" />
          <path d="M7 17 L17 7" fill="none" />
        </>
      ) : null}
    </svg>
  );
}

export function MeaningMark({
  state,
  note,
  children,
}: {
  readonly state: MeaningState;
  /** One short line saying what the capture holds, or does not. */
  readonly note: string;
  /** Anything subordinate to the mark, such as a disclosure of the full bound. */
  readonly children?: ReactNode;
}) {
  return (
    <div className="meaning" data-state={state}>
      <Mark state={state} />
      <span className="cap meaning-label">{LABEL[state]}</span>
      <p className="meaning-note">{note}</p>
      {children === undefined ? null : <div className="meaning-more">{children}</div>}
    </div>
  );
}
