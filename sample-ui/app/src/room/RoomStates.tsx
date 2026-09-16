import { Link } from 'react-router';

import { CircleDashed, ClockCounterClockwise, Rows } from '@phosphor-icons/react';

import { IconBroadcast, IconDispute, IconRecompute } from './Marks';
import type { FieldObservedState } from './marks';

/**
 * How a mark on the wall is called.
 *
 * The prototype sorts applications into four named labels here. AAN-TV
 * publishes no such label, so what this fold states instead is the only thing
 * the capture can support: which of
 * the two captured windows holds an Observation naming an application, counted
 * three ways, beside the registry's own declared total.
 *
 * The three observed counts and the declared count are deliberately drawn the
 * same size and never added together. A declaration is not behaviour, and a
 * count of applications no Observation names is a measured result of a bounded
 * capture rather than a verdict about those applications.
 */

export type RoomStateRow = {
  readonly key: FieldObservedState | 'declared';
  readonly name: string;
  readonly count: string | null;
  readonly rule: string;
};

export function RoomStates({
  rows,
  methodHref,
  disputeHref,
}: {
  readonly rows: readonly RoomStateRow[];
  readonly methodHref: string;
  readonly disputeHref: string;
}) {
  return (
    <section className="rc-fold rc-states" id="standard" aria-labelledby="rc-standard">
      <div className="rc-in">
        <div className="rc-hd">
          <h2 id="rc-standard">Which programs were messaged</h2>
          <div className="rc-links">
            <Link className="rc-btn" to={methodHref}>
              <IconRecompute />
              How it is computed
            </Link>
            <Link className="rc-btn" to={disputeHref}>
              <IconDispute />
              Report a mistake
            </Link>
          </div>
        </div>
        <div className="rc-srow">
          {rows.map((row) => (
            <div className="rc-st" key={row.key} data-observed={row.key}>
              <StateIcon state={row.key} />
              <div className="rc-n">
                {row.name}
                {row.count === null ? <b>Not read</b> : <b>{row.count}</b>}
              </div>
              <div className="rc-r">{row.rule}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* Neutral glyphs from the icon vocabulary (broadcast, the previous window, an empty dashed ring for no message, and
   the register's rows): none of them says dormant or phantom about an application. */
function StateIcon({ state }: { readonly state: RoomStateRow['key'] }) {
  if (state === 'current') return <IconBroadcast />;
  if (state === 'previous_only') return <ClockCounterClockwise className="rc-ic" weight="light" aria-hidden />;
  if (state === 'none') return <CircleDashed className="rc-ic" weight="light" aria-hidden />;
  return <Rows className="rc-ic" weight="light" aria-hidden />;
}
