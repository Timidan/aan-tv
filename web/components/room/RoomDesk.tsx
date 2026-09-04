import { IconCorrection } from '@/components/room/Marks.tsx';
import { shortenIdentifier } from '@/lib/format/identifier.ts';

/**
 * The correction desk.
 *
 * The prototype strikes an original line through and prints the replacement
 * beside it. AAN-TV never edits a published byte, so what is struck here is the
 * superseded Publication rather than a sentence: the record on the left names
 * the Publication a correction targets, the record on the right is the
 * correction this Publication carries, and both stay on the page.
 *
 * A Publication carrying no correction renders the same fold and says so. That
 * is a complete state, not an empty one.
 *
 * A correction is only ever published against the predecessor of the
 * Publication that carries it, so nothing in this fold is a warning about the
 * evidence on this page. The corrected Publication is named and linked, and its
 * bytes are untouched: an immutable record is not edited by being corrected.
 */

export type RoomCorrection = {
  readonly correctionId: string;
  readonly summary: string;
  readonly reason: string;
  readonly targetPublicationId: string;
  readonly approvedAt: string;
};

export function RoomDesk({
  correction,
  correctionCount,
  correctionsHref,
  targetHref,
}: {
  readonly correction: RoomCorrection | null;
  /**
   * How many corrections this Publication carries, already rendered, or null
   * when not read. A trailing `+` is a floor: the read returned one page and the
   * interface holds more.
   */
  readonly correctionCount: string | null;
  readonly correctionsHref: string;
  /** Where a reader goes to read the Publication the correction targets. */
  readonly targetHref: string | null;
}) {
  return (
    <section className="rc-fold rc-desk" aria-label="Corrections">
      <div className="rc-in">
        <IconCorrection />
        {correction === null ? (
          <>
            <div className="rc-rec">
              <div className="rc-l">Corrections carried</div>
              <p>{correctionCount === null ? 'not read' : correctionCount}</p>
            </div>
            <div className="rc-rec">
              <div className="rc-l">Superseded</div>
              <p>none</p>
            </div>
          </>
        ) : (
          <>
            <div className="rc-rec rc-before">
              <div className="rc-l">
                <b>Superseded</b>
                <span aria-hidden="true">
                  {' · Publication ' + shortenIdentifier(correction.targetPublicationId).display}
                </span>
                <span className="sr-only">
                  {' · corrected Publication ' + correction.targetPublicationId}
                </span>
              </div>
              <p>{correction.reason}</p>
              {targetHref === null ? null : (
                <p><a href={targetHref}>Read the corrected Publication</a></p>
              )}
            </div>
            <div className="rc-rec">
              <div className="rc-l">
                <b>{correction.approvedAt}</b>
                <span aria-hidden="true">
                  {' · correction ' + shortenIdentifier(correction.correctionId).display}
                </span>
                <span className="sr-only">
                  {' · correction ' + correction.correctionId}
                </span>
              </div>
              <p>{correction.summary}</p>
              {correctionCount === null || correctionCount === '1' ? null : (
                <p className="rc-k">
                  {correctionCount.endsWith('+')
                    ? 'First shown · additional corrections carried'
                    : '1 of ' + correctionCount + ' carried'}
                </p>
              )}
            </div>
          </>
        )}
        <a className="rc-close" href={correctionsHref}>
          We publish <span>the misses</span> too.
        </a>
      </div>
    </section>
  );
}
