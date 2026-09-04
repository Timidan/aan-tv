import { StateMatrix, type MatrixCell } from '@/components/instrument/StateMatrix.tsx';
import type { Capability } from '@/lib/api/developer.ts';

/**
 * Coverage's instrument: the whole capability contract as one field.
 *
 * One cell per capability the probe asked the source for, in the order the
 * contract recorded them, coloured by the state the contract gave. This is the
 * composition of the contract at a glance — how much of it the source exposed,
 * how much of it it did not, and how much of it could not be probed at all —
 * before a reader descends into any single line of it.
 *
 * A state is what the probe recorded. It is never a judgment of the source, and
 * an unavailable capability is published evidence about what the capture could
 * see rather than a gap in the data.
 */

export const CAPABILITY_STATE_ORDER: readonly string[] = [
  'available',
  'unavailable',
  'ambiguous',
  'probe_failed',
];

export const CAPABILITY_STATE_TEXT: Readonly<Record<string, string>> = {
  available: 'reached, and reported a usable value',
  unavailable: 'reached, and the source did not carry it',
  ambiguous: 'reported a value this Method cannot interpret without guessing',
  probe_failed: 'not reached, so its state is unknown rather than negative',
};

export function CapabilityMatrix({
  capabilities,
}: {
  readonly capabilities: readonly Capability[] | null;
}) {
  if (capabilities === null) {
    return (
      <p className="sec-ink">
        {'The coverage document could not be read, so no capability field is drawn. Nothing is '
          + 'drawn in its place.'}
      </p>
    );
  }

  const cells: readonly MatrixCell[] = capabilities.map((capability) => ({
    key: capability.key,
    state: capability.state,
    name: capability.key,
    meaning: 'The probe ' + (CAPABILITY_STATE_TEXT[capability.state] ?? capability.state) + '.',
  }));

  return (
    <StateMatrix
      cells={cells}
      caption="Every capability probed for this Publication, one cell each"
      stateOrder={CAPABILITY_STATE_ORDER}
      stateText={CAPABILITY_STATE_TEXT}
      emptySentence="This Publication carries no capability record, so there is no contract to draw."
      footer={'Cells are in the order the contract recorded them and are all the same size. '
        + 'Position and area carry nothing. Every state is what the probe reported.'}
    />
  );
}
