import { Identifier } from '@/components/evidence/Identifier.tsx';
import { MonitorStateBadge } from '@/components/status/MonitorStateBadge.tsx';
import { href, type PageContext } from '@/lib/api/page-context.ts';
import { describeDuration, monitorFreshness } from '@/lib/format/time.ts';

/**
 * The standing state strip every Control Room surface carries.
 *
 * Two readings, side by side and never merged: what the live monitor last
 * reported about itself, and which immutable Publication this surface is
 * pinned to. Both are read; neither is written here. A read that did not
 * complete says so in place of the chip rather than leaving the strip short.
 *
 * It is one component because it is one claim, and a surface that stated it in
 * its own words would let two surfaces disagree about the same two facts.
 *
 * The monitor's own state is only what its last check reported. When that check
 * is older than this deployment allows, the strip says so rather than repeating
 * a stale verdict as though it were current: every surface used to carry
 * "Healthy, quiet" while the Status surface said the monitor had not written in
 * days. Age is the one place a relative phrase is allowed, because it describes
 * the monitor and not the evidence.
 *
 * A pinned Publication is named as pinned rather than drawn identically to the
 * current one. The way back is offered by the shell, which is the only place
 * that knows the concrete path of the surface being read.
 *
 * The monitor reading links to Status, where the two clocks are drawn apart and
 * the state is explained. It is the one claim on every surface that a reader
 * has no other way to interrogate from where they are standing.
 *
 * Both readings are operational: they describe the interface's own clock and
 * the boundary the page was read under, and neither is evidence about the
 * network. The first moderated non-technical reader met them at the top of a
 * detail surface and read `Monitor not reporting` as the program's own
 * activity, so the strip is carried in the developer projection only. Nothing
 * is deleted: the same two readings are one link away in the Developer view,
 * the Status surface draws the clocks apart in either projection, and Home
 * states source health in its own words.
 */
export function StatusStrip({ context }: { readonly context: PageContext }) {
  const freshness = context.monitor.state === 'ok'
    ? monitorFreshness(context.monitor.value.observedAt, context.now, context.monitorMaxAgeMs)
    : null;
  return (
    <div
      className="strip dev-only"
      role="group"
      aria-label="Source state and publication boundary"
    >
      <a className="strip-monitor" href={href('/status', context)}>
      {context.monitor.state === 'ok' ? (
        freshness?.state === 'stale' ? (
          <span className="tag tag-unknown">
            {'Monitor not reporting · ' + describeDuration(freshness.ageMs)}
            <span className="sr-only">
              {'. The last check it wrote reported '
                + context.monitor.value.state
                + '. Published evidence is immutable and is unchanged by it.'}
            </span>
          </span>
        ) : (
          <MonitorStateBadge
            state={context.monitor.value.state}
            reasonCodes={context.monitor.value.reasonCodes}
          />
        )
      ) : (
        <span className="tag tag-unknown">Monitor state not read</span>
      )}
      <span className="sr-only">. What this means, on the Status surface.</span>
      </a>
      {context.selection.state === 'ok' ? (
        <span className="mono sec-ink">
          <span className="cap">
            {context.selection.value.pinned ? 'Pinned Publication' : 'Publication'}
          </span>
          <Identifier
            value={context.selection.value.publicationId}
            label="Publication ID"
            kind="proof"
          />
        </span>
      ) : (
        <span className="tag tag-unknown">No Publication selected</span>
      )}
    </div>
  );
}
