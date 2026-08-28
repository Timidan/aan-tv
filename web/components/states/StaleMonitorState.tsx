import { StateBlock } from '@/components/states/StateBlock.tsx';
import { describeDuration } from '@/lib/format/time.ts';

/**
 * The Live Monitor has not written a status document recently.
 *
 * This is a statement about the monitor and nothing else. Published evidence is
 * immutable: it does not expire, and a stale monitor does not make any
 * Publication less true or any observation less exact.
 */
export function StaleMonitorState({
  observedAt,
  ageMs,
  maxAgeMs,
  heading = 'Monitor not reporting',
}: {
  readonly observedAt: string;
  readonly ageMs: number;
  readonly maxAgeMs: number;
  readonly heading?: string;
}) {
  return (
    <StateBlock
      heading={heading}
      tone="unknown"
      marker={<p className="mono sec-ink">Operational clock only</p>}
    >
      <p>
        {'The monitor last wrote its status document '
          + describeDuration(ageMs)
          + ' ago, longer than the '
          + describeDuration(maxAgeMs)
          + ' this deployment expects.'}
      </p>
      <p>
        Published evidence is unchanged. A Publication is immutable, so a monitor that has stopped
        reporting says nothing about the observations already published.
      </p>
      <p className="cap">
        {'Live monitor · '}
        <time dateTime={observedAt}>{observedAt}</time>
      </p>
    </StateBlock>
  );
}
