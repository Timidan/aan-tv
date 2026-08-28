import { MeasureGrid, RatioTile, UnavailableMeasureTile } from '@/components/evidence/Measure.tsx';
import { MeasureTile } from '@/components/evidence/Measure.tsx';
import { unavailableReason } from '@/components/home/SignalFamilyPanel.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { findSignal, REGISTRY_SNAPSHOT_LENS, type Signal } from '@/lib/api/signals.ts';

/**
 * How the registry's declarations are distributed across declared owners.
 *
 * This is a shape, not a verdict. One declared owner holding many applications
 * is a fact about registry declarations; it is not evidence of coordination,
 * control, wrongdoing or quality, and the boundary sentence says so wherever
 * the numbers appear. The declared owner is itself self-authored registry data,
 * so two applications with the same declared owner are two declarations that
 * agree, not a proven common operator.
 */

export const CONCENTRATION_BOUNDARY =
  'This describes how self-authored registry declarations are distributed. It is not evidence of coordination, common control, or anything about how any application behaves.';

export function Concentration({
  signals,
  headingId = domId('concentration'),
}: {
  readonly signals: readonly Signal[];
  readonly headingId?: string;
}) {
  // Every figure here is the registry snapshot at the cutoff. The lens is named
  // in the lookup rather than left to whichever record happened to come first,
  // because this Publication also carries the same population counted through
  // narrower lenses and one of those is not the registry.
  const owners = findSignal(signals, {
    metric: 'distinct_declared_owners',
    windowKind: 'snapshot',
    lens: REGISTRY_SNAPSHOT_LENS,
  });
  const largestGroup = findSignal(signals, {
    metric: 'maximum_declared_owner_group_applications',
    windowKind: 'snapshot',
    lens: REGISTRY_SNAPSHOT_LENS,
  });
  const share = findSignal(signals, {
    metric: 'maximum_declared_owner_group_share',
    windowKind: 'snapshot',
    lens: REGISTRY_SNAPSHOT_LENS,
  });

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>Concentration of declared ownership</h2>
        <p className="sec-ink prose">{CONCENTRATION_BOUNDARY}</p>
      </div>

      <MeasureGrid>
        {owners !== null && owners.measure.kind === 'count' ? (
          <MeasureTile
            name="Distinct declared owners"
            value={owners.measure.value}
            scope="At the capture cutoff"
            note="Counted from the declared owner field of each captured registry declaration."
            series={owners.seriesId}
          />
        ) : (
          <UnavailableMeasureTile
            name="Distinct declared owners"
            scope="At the capture cutoff"
            reason={absentReason(owners, 'distinct declared owners')}
            reasonCode={owners === null ? 'signal_absent' : owners.reasonCodes.join(', ')}
            series={owners?.seriesId}
          />
        )}

        {largestGroup !== null && largestGroup.measure.kind === 'count' ? (
          <MeasureTile
            name="Largest declared-owner group"
            value={largestGroup.measure.value}
            scope="At the capture cutoff"
            note="The number of applications sharing the most common declared owner value."
            series={largestGroup.seriesId}
          />
        ) : (
          <UnavailableMeasureTile
            name="Largest declared-owner group"
            scope="At the capture cutoff"
            reason={absentReason(largestGroup, 'the largest declared-owner group')}
            reasonCode={largestGroup === null
              ? 'signal_absent'
              : largestGroup.reasonCodes.join(', ')}
            series={largestGroup?.seriesId}
          />
        )}

        {share !== null && share.measure.kind === 'ratio' ? (
          <RatioTile
            name="That group, against the whole registry"
            numerator={share.measure.numerator}
            denominator={share.measure.denominator}
            scope="At the capture cutoff"
            series={share.seriesId}
          />
        ) : (
          <UnavailableMeasureTile
            name="That group, against the whole registry"
            scope="At the capture cutoff"
            reason={absentReason(share, 'that group against the whole registry')}
            reasonCode={share === null ? 'signal_absent' : share.reasonCodes.join(', ')}
            series={share?.seriesId}
          />
        )}
      </MeasureGrid>
    </section>
  );
}

/**
 * Why a figure is not here.
 *
 * A signal the Publication carries states its own recorded reason. A signal it
 * does not carry says exactly that and nothing more: this surface cannot know
 * why a record it never received is missing, and it is not a zero either way.
 */
function absentReason(signal: Signal | null, named: string): string {
  return signal === null
    ? 'This Publication carries no measurement of ' + named + ' under the registry snapshot. '
      + 'That is not a zero.'
    : unavailableReason(signal);
}
