import { Identifier } from '@/components/evidence/Identifier.tsx';
import { KeyValueList, type KeyValueEntry } from '@/components/evidence/KeyValueList.tsx';
import { EntityName } from '@/components/explorer/EntityName.tsx';
import { Instant } from '@/components/evidence/Instant.tsx';
import { EVENT_BOUNDARY } from '@/components/explorer/EventTable.tsx';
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
        <h2 id={headingId}>What happened</h2>
        <p className="sec-ink prose">{EVENT_BOUNDARY}</p>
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
          {'Each party is named the way the source resolved it. '
            + 'A name is what the registry or the source holds; it proves nothing about who is behind it.'}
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
  if (details.content !== null) entries.push({ term: 'Content', value: <q>{details.content}</q> });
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
        <h2 id={headingId}>What the source recorded</h2>
        <p className="sec-ink prose">
          {'Quoted as written. A recorded Review outcome is the reviewer’s decision, and a Chat '
            + 'post that follows another is a thread; neither says that a program ran or that a '
            + 'task completed.'}
        </p>
      </div>
      {entries.length === 0 ? (
        <p className="sec-ink prose">
          The source recorded the action and nothing further. That is the complete record.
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
        <p className="sec-ink prose">
          {'Each line is a capability the source does not expose for this record. '
            + 'No value is guessed in its place.'}
        </p>
      </div>
      {unavailable.length === 0 ? (
        <p className="sec-ink prose">Every capability the contract names is available for this record.</p>
      ) : (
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
