import { ObservationRow } from '@/components/tape/ObservationRow.tsx';
import { EmptyState } from '@/components/states/EmptyState.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import type { TapeEntry } from '@/lib/api/observation.ts';
import { EDGE_CLASSES } from '@/lib/provenance/edge-class.ts';

/**
 * The Tape: queued-message Observations in the order the Publication lists
 * them, each linked to the Trace it belongs to and to its raw source record.
 *
 * The standing sentence above the list is the observed-relationship boundary
 * from the relationship-class table, so the Tape cannot state the boundary in
 * different words from the diagram legend.
 */
export function TapeList({
  entries,
  heading,
  windowStart,
  windowEnd,
  traceHref,
  agentHref,
  headingId = domId('tape'),
}: {
  readonly entries: readonly TapeEntry[];
  readonly heading: string;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly traceHref: (traceId: string) => string;
  readonly agentHref: (programId: string) => string;
  readonly headingId?: string;
}) {
  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>{heading}</h2>
        <p className="sec-ink prose">{EDGE_CLASSES.observed.boundary}</p>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          heading="No observations in this window"
          collection="queued-message observations"
          windowStart={windowStart}
          windowEnd={windowEnd}
        />
      ) : (
        <ul className="claims">
          {entries.map((entry) => (
            <ObservationRow
              key={entry.observation.observationId}
              observation={entry.observation}
              traceHref={traceHref(entry.traceId)}
              agentHref={agentHref}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
