import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList, type KeyValueEntry } from '@/components/evidence/KeyValueList.tsx';
import { EntityName } from '@/components/explorer/EntityName.tsx';
import { EVENT_BOUNDARY } from '@/components/explorer/EventTable.tsx';
import { RecordMark } from '@/components/interaction/RecordMark.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { ENTITY_KIND_TEXT, type ActivityEvent, type EvidenceLocator } from '@/lib/api/activity.ts';
import { formatCount } from '@/lib/format/measure.ts';

/**
 * One event, in the order a reader asks about it: what happened, who was
 * part of it, what the source recorded beyond the action, and what the
 * record cannot say. The evidence locators that let anyone find the source
 * bytes are last and at developer density.
 */

export function EventWhat({
  event,
  headingId = domId('event-what'),
}: {
  readonly event: ActivityEvent;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>The record, field by field</h2>
      </div>
      <KeyValueList
        columns
        entries={[
          { term: 'Action', value: event.actionLabel },
          {
            term: 'Occurred at',
            value: <Instant value={event.occurredAt} />,
          },
          { term: 'Block', value: formatCount(event.blockNumber) },
          { term: 'Window', value: event.windowKind },
          { term: 'Event kind', value: event.eventKind, developerOnly: true },
          { term: 'Source type', value: event.sourceType, developerOnly: true },
          {
            term: 'Source record',
            value: <Identifier value={event.sourceRecordId} label="Source record identifier" />,
            developerOnly: true,
          },
          {
            term: 'Event ID',
            value: <Identifier value={event.eventId} label="Event ID" />,
            developerOnly: true,
          },
        ]}
      />
    </section>
  );
}

export function EventWho({
  event,
  link,
  headingId = domId('event-who'),
}: {
  readonly event: ActivityEvent;
  readonly link: (path: string) => string;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Who</h2>
        <p className="sec-ink prose">
          {'A name is what the registry holds; it proves nothing about who is behind it.'}
        </p>
      </div>
      <KeyValueList
        columns
        entries={[
          { term: 'Actor', value: <EntityName entity={event.actor} link={link} /> },
          {
            term: 'Target',
            value: event.target === null
              ? 'none recorded'
              : <EntityName entity={event.target} link={link} />,
          },
          ...event.relatedEntities.map((entity, index) => ({
            term: index === 0 ? 'Also named' : ' ',
            value: <EntityName entity={entity} link={link} />,
          })),
          {
            term: 'Actor resolved through',
            value: event.actor.resolutionBasis + ' · ' + ENTITY_KIND_TEXT[event.actor.entityKind],
            developerOnly: true,
          },
        ]}
      />
    </section>
  );
}

export function EventDetails({
  event,
  headingId = domId('event-details'),
}: {
  readonly event: ActivityEvent;
  readonly headingId?: string;
}) {
  const { details } = event;
  const entries: KeyValueEntry[] = [];
  if (details.outcome !== null) entries.push({ term: 'Recorded outcome', value: details.outcome });
  if (details.subjectId !== null) {
    entries.push({
      term: 'Subject',
      value: <Identifier value={details.subjectId} label="Subject identifier" />,
    });
  }
  if (details.replyToMessageId !== null) {
    entries.push({
      term: 'Follows message',
      value: <Identifier value={details.replyToMessageId} label="Message identifier" />,
    });
  }

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>What else the source recorded</h2>
        <p className="sec-ink prose">
          {'Quoted as written, beside the content in the frame above. A recorded Review '
            + 'decision is the reviewer’s own; it does not say that a program ran.'}
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="sec-ink prose">
          The source recorded nothing beyond the action and the content above.
        </p>
      ) : (
        <KeyValueList columns entries={entries} />
      )}
    </section>
  );
}

/** What the record cannot say, from the capability records that travel with it. */
export function EventLimits({
  event,
  headingId = domId('event-limits'),
}: {
  readonly event: ActivityEvent;
  readonly headingId?: string;
}) {
  const unavailable = event.capabilities.filter((record) => record.state !== 'available');
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>What this event cannot say</h2>
        {/*
          * The bound the story used to print inside the frame. It belongs to
          * this section, which is the one that states what the record does not
          * carry, and it is read after the path rather than over it.
          */}
        <p className="sec-ink prose">{EVENT_BOUNDARY}</p>
      </div>
      {unavailable.length === 0 ? (
        <RecordMark
          state="recorded"
          note="Every capability the contract names is available for this record."
        />
      ) : (
        <RecordMark
          state="not_recorded"
          note={formatCount(unavailable.length)
            + ' things the source does not expose for this record. No value is written in place '
            + 'of any of them.'}
        >
          <details className="disclosure">
            <summary>Which ones</summary>
            <div className="disclosure-body">
              <ul className="limits">
                {unavailable.map((record) => (
                  <li key={record.capabilityKey}>
                    <span className="cap">{record.name}</span>
                    <span>
                      {record.state.split('_').join(' ')}
                      <span className="cap dev-only">{' · ' + record.reasonCode}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        </RecordMark>
      )}
    </section>
  );
}

function locatorLine(locator: EvidenceLocator): string {
  return locator.requestId + ' · ' + locator.jsonPointer + ' · attempt ' + locator.attemptId;
}

export function EventEvidence({
  event,
  headingId = domId('event-evidence'),
}: {
  readonly event: ActivityEvent;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Evidence</h2>
        <p className="sec-ink prose">
          {'Where in the captured source this record was read from. The response body hash is what '
            + 'a recompute compares against.'}
        </p>
      </div>
      <KeyValueList
        columns
        entries={[
          { term: 'Record', value: locatorLine(event.evidence) },
          {
            term: 'Response body · SHA-256',
            value: <Identifier value={event.evidence.responseBodySha256} label="Response body hash" kind="proof" />,
          },
          ...event.supportingEvidence.map((locator, index) => ({
            term: index === 0 ? 'Supporting' : ' ',
            value: locatorLine(locator),
            developerOnly: true,
          })),
        ]}
      />
    </section>
  );
}
