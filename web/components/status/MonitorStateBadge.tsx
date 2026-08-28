import type { MonitorState } from '@/lib/api/model.ts';

/**
 * The Live Monitor's own state.
 *
 * Four states, four different sentences. `quiet` is a result rather than a
 * fault, and `unavailable` is not a zero, so the wording never lets one read as
 * the other. Colour is paired with the word itself, never used alone.
 */
const STATE_TEXT: Readonly<Record<MonitorState, { label: string; meaning: string }>> = {
  healthy: {
    label: 'Healthy',
    meaning: 'The monitor reached the source and completed its last check.',
  },
  quiet: {
    label: 'Healthy, quiet',
    meaning:
      'The monitor reached the source and completed its last check. Nothing was observed in it. Quiet is a result, not a failure.',
  },
  degraded: {
    label: 'Degraded',
    meaning:
      'The last check did not complete cleanly. No count can be emitted from an incomplete check, so none is shown.',
  },
  unavailable: {
    label: 'Unavailable',
    meaning:
      'The monitor could not reach the source. This is a monitoring state. It is not an observation that nothing happened.',
  },
};

export function MonitorStateBadge({
  state,
  reasonCodes = [],
}: {
  readonly state: MonitorState;
  readonly reasonCodes?: readonly string[];
}) {
  const text = STATE_TEXT[state];
  return (
    <span className="source-state" data-state={state}>
      <span className="dot" aria-hidden="true" />
      <span>{text.label}</span>
      {reasonCodes.length > 0 ? (
        <span className="sr-only">{'Reason codes: ' + reasonCodes.join(', ') + '.'}</span>
      ) : null}
    </span>
  );
}

export function monitorStateMeaning(state: MonitorState): string {
  return STATE_TEXT[state].meaning;
}

export function monitorStateLabel(state: MonitorState): string {
  return STATE_TEXT[state].label;
}
