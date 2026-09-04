import { EvidenceUnavailable } from '@/components/states/EvidenceUnavailable.tsx';
import type { Unavailable } from '@/lib/api/result.ts';

/**
 * What could not be read, said in one place under the opening screen.
 *
 * The landing page draws a picture of one Publication. A read that did not
 * complete has to be visible on it, or the picture would quietly become a
 * picture of less than it claims — so every read this page issues that produced
 * nothing is named here, by name, immediately below the arena and above
 * everything else.
 *
 * A read that did not complete is never converted into a zero anywhere on this
 * page. The figure it would have carried says it was not read instead, and this
 * fold says which read it was and why.
 */

export type RoomNotice = {
  readonly key: string;
  readonly result: Unavailable;
  readonly heading: string;
  readonly what: string;
};

export function RoomNotices({ notices }: { readonly notices: readonly RoomNotice[] }) {
  if (notices.length === 0) return null;
  return (
    <section className="rc-fold rc-notices" aria-labelledby="rc-notices">
      <div className="rc-in">
        <h2 id="rc-notices">What was not read</h2>
        <div className="rc-notice-list">
          {notices.map((notice) => (
            <EvidenceUnavailable
              key={notice.key}
              result={notice.result}
              heading={notice.heading}
              what={notice.what}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
