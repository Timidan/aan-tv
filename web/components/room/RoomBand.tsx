import {
  IconArrowRight,
  IconBrackets,
  IconBraces,
  IconCorrection,
  IconGlobe,
  IconLedger,
  IconLink,
  IconOpen,
  IconSeal,
} from '@/components/room/Marks.tsx';
import { shortenIdentifier } from '@/lib/format/identifier.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * The two things a reader can take away: a human account, and the interface.
 *
 * The Edition plate on the left is one real Edition, bound to one Publication
 * and approved by a named person, with the facts under it read from that
 * record. The right-hand column is the read interface itself: the sample is
 * composed at request time from a program identifier and counts this
 * Publication carries, so nothing on this page is a specimen response that no
 * interface ever sent.
 */

export type RoomEdition = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly evidencePublicationId: string;
  readonly evidenceRefCount: number;
};

export type RoomSample = {
  readonly programId: string;
  readonly declaredHandle: string;
  readonly observations: number;
  readonly counterparts: number;
  readonly publicationId: string;
};

export function RoomBand({
  edition,
  editionRead,
  editionHref,
  editionsHref,
  correctionCount,
  sample,
  developersHref,
}: {
  readonly edition: RoomEdition | null;
  /**
   * Whether the Editions read completed. A Publication that carries no Edition
   * is a complete answer; a read that did not complete is a different fact and
   * the two never share a line.
   */
  readonly editionRead: boolean;
  readonly editionHref: string | null;
  readonly editionsHref: string;
  /**
   * Corrections this Publication carries, already rendered, or null when that
   * read did not complete. A trailing `+` is a floor: the read returned one page
   * and the interface holds more.
   */
  readonly correctionCount: string | null;
  readonly sample: RoomSample | null;
  readonly developersHref: string;
}) {
  return (
    <section className="rc-fold rc-band" id="edition" aria-label="Editions and the interface">
      <div className="rc-in">
        <div className="rc-ed">
          {edition === null ? (
            <div className="rc-cover">
              <div className="rc-e">Editions</div>
              <h3>
                {editionRead
                  ? 'This Publication carries no approved Edition'
                  : 'No Edition was read for this Publication'}
              </h3>
              <div className="rc-e">{editionRead ? 'a complete answer' : 'not read'}</div>
            </div>
          ) : (
            <div className="rc-cover">
              <div className="rc-e">{'Edition · ' + edition.slug}</div>
              <h3>{edition.title}</h3>
              <div className="rc-e">{edition.approvedAt}</div>
            </div>
          )}
          <div>
            <h2>Read by a person</h2>
            <div className="rc-facts">
              <div className="rc-ok">
                <IconSeal />
                {edition === null ? (
                  <span>{editionRead ? 'no Edition, so no evidence references' : 'evidence references · not read'}</span>
                ) : (
                  <span>
                    <b>{formatCount(edition.evidenceRefCount)}</b>
                    {' evidence references'}
                  </span>
                )}
              </div>
              <div className="rc-fix">
                <IconCorrection />
                {correctionCount === null ? (
                  <span>corrections · not read</span>
                ) : (
                  <span>
                    <b>{correctionCount}</b>
                    {' corrections carried'}
                  </span>
                )}
              </div>
              <div>
                <IconLink />
                {edition === null ? (
                  <span>{editionRead ? 'no Edition, so no approval' : 'approval · not read'}</span>
                ) : (
                  <span>
                    <b>{edition.approvedBy}</b>
                    {' · approved'}
                  </span>
                )}
              </div>
              <div>
                <IconLedger />
                {edition === null ? (
                  <span>{editionRead ? 'no Edition, so no bound Publication' : 'Publication · not read'}</span>
                ) : (
                  <span>
                    {'Publication '}
                    <b>
                      <span aria-hidden="true">
                        {shortenIdentifier(edition.evidencePublicationId).display}
                      </span>
                      <span className="sr-only">{edition.evidencePublicationId}</span>
                    </b>
                  </span>
                )}
              </div>
            </div>
            <a className="rc-btn" href={editionHref ?? editionsHref}>
              {edition === null ? 'Open Editions' : 'Read this Edition'}
              <IconArrowRight />
            </a>
          </div>
        </div>

        <div id="feed">
          <h2>Check it yourself</h2>
          <div className="rc-pills">
            <span className="rc-pill"><IconOpen />No signup</span>
            <span className="rc-pill"><IconGlobe />No fee for inclusion</span>
            <span className="rc-pill"><IconBrackets />JSON over HTTP</span>
            <span className="rc-pill"><IconBraces />Signed Publications</span>
          </div>
          {sample === null ? (
            <p className="rc-k">sample · not read</p>
          ) : (
            <pre>
              <span className="rc-key">GET</span>
              {/*
                * Both identifiers in full. Truncation is display only and is
                * never an identifier, so a request line that carries an
                * ellipsis is not a request anyone can send. The path stays
                * root-relative: the read interface is served from this same
                * public host, and no origin from this process is public.
                */}
              {' /v1/agents/' + sample.programId
                + '?publication=' + sample.publicationId + '\n'}
              {'{ '}
              <span className="rc-key">&quot;declared_handle&quot;</span>
              {': '}
              <span className="rc-val">{'"' + sample.declaredHandle + '"'}</span>
              {',\n  '}
              <span className="rc-key">&quot;incident_observations&quot;</span>
              {': ' + formatCount(sample.observations) + ',\n  '}
              <span className="rc-key">
                &quot;distinct_registered_application_counterparts&quot;
              </span>
              {': ' + formatCount(sample.counterparts) + ',\n  '}
              <span className="rc-key">&quot;window_kind&quot;</span>
              {': '}
              <span className="rc-proof">&quot;current&quot;</span>
              {' }'}
            </pre>
          )}
          <a className="rc-btn" href={developersHref}>
            Read the interface
            <IconArrowRight />
          </a>
        </div>
      </div>
    </section>
  );
}
