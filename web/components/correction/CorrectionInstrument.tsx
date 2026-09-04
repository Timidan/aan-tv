import { StateMatrix, type MatrixCell } from '@/components/instrument/StateMatrix.tsx';
import {
  CORRECTION_REASONS,
  CORRECTION_REASON_TEXT,
  type Correction,
} from '@/lib/api/editorial.ts';

/**
 * Corrections' instrument: the correction record as one field, by reason.
 *
 * One cell per correction this Publication carries, in the order it was read,
 * with the reason the operator recorded. It answers, before any single record
 * is read, what this Publication has had to correct and on what grounds.
 *
 * A reason is a recorded ground for a correction. It is not a severity, it is
 * not an order of importance, and the cells are not ordered by anything: a
 * correction that fixed a digit and one that withdrew a claim are the same size
 * here, because this shape counts corrections and nothing else.
 *
 * An empty field is a complete answer. It means this Publication carries no
 * correction, which is the record rather than an absence of checking.
 */
export function CorrectionInstrument({
  corrections,
}: {
  readonly corrections: readonly Correction[] | null;
}) {
  if (corrections === null) {
    return (
      <p className="sec-ink">
        {'The correction record could not be read, so no field is drawn and this surface does '
          + 'not claim there are none.'}
      </p>
    );
  }

  const cells: readonly MatrixCell[] = corrections.map((correction) => ({
    key: correction.correctionId,
    state: correction.reason,
    name: correction.summary,
    meaning: CORRECTION_REASON_TEXT[correction.reason],
  }));

  return (
    <StateMatrix
      cells={cells}
      caption="Every correction this Publication carries, one cell each"
      stateOrder={CORRECTION_REASONS}
      stateText={Object.fromEntries(
        CORRECTION_REASONS.map((reason) => [reason, 'recorded as ' + reason.split('_').join(' ')]),
      )}
      emptySentence="This Publication carries no correction. That is the record, not an absence of checking."
      footer={'Cells are in the order the Publication lists them and are all the same size. A '
        + 'reason is the recorded ground for a correction. It is not a severity and it is not an '
        + 'order of importance.'}
    />
  );
}
