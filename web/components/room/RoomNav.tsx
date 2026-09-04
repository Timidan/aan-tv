import { Wordmark } from '@/components/brand/Wordmark.tsx';
import type { MonitorState } from '@/lib/api/model.ts';
import { monitorStateLabel } from '@/components/status/MonitorStateBadge.tsx';

/**
 * The top bar: two corners and nothing else.
 *
 * The prototype puts a pulsing dot and a rising block number here. Both are
 * kept, and both are made to say something that is true. The dot is the Live
 * Monitor's own state — the one thing on this page that really is a live
 * reading — and it stops pulsing the moment the monitor is anything other than
 * reporting. The number beside it is the evidence cutoff of the selected
 * Publication, which does not move while a reader is on the page and is not
 * drawn as though it does.
 *
 * The state line is written twice at one width and once at another. Below the
 * narrowest breakpoint the full wording — the `Monitor:` lede and `evidence
 * through block` — is taken out of the picture but left in the accessibility
 * tree, and a sighted-only abbreviation stands in its place. A reader on a
 * phone sees the state and the cutoff; a screen reader still hears what they
 * are. Neither the state nor the cutoff is ever dropped.
 *
 * The three links are the prototype's, and they move a reader down this page.
 * The complete list of surfaces is in the foot, where a reader goes after the
 * picture rather than before it.
 */
export function RoomNav({
  monitor,
  cutoffBlock,
  homeHref,
}: {
  /** The monitor's own state, or null when that read did not complete. */
  readonly monitor: MonitorState | null;
  /** The evidence cutoff of the selected Publication, already formatted. */
  readonly cutoffBlock: string | null;
  readonly homeHref: string;
}) {
  const state = monitor ?? 'unread';
  return (
    <nav className="rc-nav" aria-label="Masthead">
      <a className="rc-wordmark" href={homeHref}>
        <Wordmark className="rc-wm-text" />
      </a>
      <div className="rc-nav-end" data-state={state}>
        <span className="rc-nav-state">
          <i aria-hidden="true" />
          {monitor === null ? (
            'Monitor not read'
          ) : (
            <>
              <span className="rc-nav-long">Monitor: </span>
              {monitorStateLabel(monitor)}
            </>
          )}
          {cutoffBlock === null ? null : (
            <>
              <span className="rc-nav-long"> · evidence through block </span>
              <span className="rc-nav-short" aria-hidden="true">
                {' · block '}
              </span>
              <span className="rc-mono">{cutoffBlock}</span>
            </>
          )}
        </span>
        <a href="#standard">Standard</a>
        <a href="#edition">Editions</a>
        <a href="#feed">Interface</a>
      </div>
    </nav>
  );
}
