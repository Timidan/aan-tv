import {
  IconBroadcast,
  IconDispute,
  IconExchange,
  IconMoon,
  IconOutline,
  IconRecompute,
} from '@/components/room/Marks.tsx';
import type { FieldObservedState } from '@/lib/home/dashboard.ts';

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
          <h2 id="rc-standard">How we call it</h2>
          <div className="rc-links">
            <a className="rc-btn" href={methodHref}>
              <IconRecompute />
              Recompute it
            </a>
            <a className="rc-btn" href={disputeHref}>
              <IconDispute />
              Dispute a reading
            </a>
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

function StateIcon({ state }: { readonly state: RoomStateRow['key'] }) {
  if (state === 'current') return <IconBroadcast />;
  if (state === 'previous_only') return <IconExchange />;
  if (state === 'none') return <IconMoon />;
  return <IconOutline />;
}
