import type { ReactNode } from 'react';

/**
 * The three states a reader has to be able to tell apart at a glance.
 *
 * A reviewer of the first public candidate said the interaction surfaces still
 * did not communicate what the capture holds: every claim, every absence and
 * every caveat arrived as the same paragraph of the same grey prose, so nothing
 * said which of them was the record, which was the source content, and which
 * was the gap.
 *
 *   observed      the source recorded that this action happened;
 *   recorded      the capture holds the source content of it, as written;
 *   not recorded  the capture holds nothing, and nothing stands in.
 *
 * The middle state is about availability of source bytes and nothing else. A
 * browser review of the first correction found the older wording, `Meaning
 * available`, printed over quoted source text while the mark beside it said the
 * record does not state what it means. Holding the original message is not
 * having decoded it, so the word is now `Recorded`: the capture holds the
 * message as written, and no reading of it exists anywhere on the page.
 *
 * Each state carries its own mark, its own border style and its own word, so
 * the three are told apart by shape and by text before colour is involved. The
 * mark is `aria-hidden`: the label is the fact.
 *
 * The component states what the capture holds. It never says what a record
 * means, what anyone wanted, what followed it or what it achieved, because the
 * source exposes none of that.
 */

export type RecordState = 'observed' | 'recorded' | 'not_recorded';

const LABEL: Readonly<Record<RecordState, string>> = {
  observed: 'Observed',
  recorded: 'Recorded',
  not_recorded: 'Not recorded',
};

/** A mark per state: a record dot, a page of content, a struck-out ring. */
function Mark({ state }: { readonly state: RecordState }) {
  return (
    <svg
      className="record-mark-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-state={state}
    >
      {state === 'observed' ? (
        <>
          <circle cx="12" cy="12" r="8.5" fill="none" />
          <circle cx="12" cy="12" r="3.5" stroke="none" />
        </>
      ) : null}
      {state === 'recorded' ? (
        <>
          <path d="M4 4.5 h16 v12 h-9 l-4 3.5 v-3.5 h-3 Z" fill="none" />
          <path d="M7.5 9 h9 M7.5 12.5 h6" fill="none" />
        </>
      ) : null}
      {state === 'not_recorded' ? (
        <>
          <circle cx="12" cy="12" r="8.5" fill="none" strokeDasharray="3 3" />
          <path d="M7 17 L17 7" fill="none" />
        </>
      ) : null}
    </svg>
  );
}

export function RecordMark({
  state,
  note,
  children,
}: {
  readonly state: RecordState;
  /** One short line saying what the capture holds, or does not. */
  readonly note: string;
  /** Anything subordinate to the mark, such as a disclosure of the source text. */
  readonly children?: ReactNode;
}) {
  return (
    <div className="record-mark" data-state={state}>
      <Mark state={state} />
      <span className="cap record-mark-label">{LABEL[state]}</span>
      <p className="record-mark-note">{note}</p>
      {children === undefined ? null : <div className="record-mark-more">{children}</div>}
    </div>
  );
}
