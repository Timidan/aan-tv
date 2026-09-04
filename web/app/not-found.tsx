import type { Metadata } from 'next';

import { SurfaceHeader } from '@/components/shell/SurfaceHeader.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';

/**
 * Nothing at this address belongs to a Publication this deployment serves.
 *
 * A record absent from a verified Publication is absent. It is not rendered as
 * an empty result, and it is not filled in from another evidence boundary,
 * because either of those would present one Publication's silence as another
 * Publication's answer.
 *
 * This page carries a 404, and the package has no route-level `loading.tsx` so
 * that it can. A `loading.tsx` opens a Suspense boundary above the page, which
 * commits the response before the page has decided whether the record exists,
 * and a `notFound()` raised after that cannot set a status.
 *
 * It is also marked `noindex, nofollow`. The status is the correct answer and
 * the marking is not a substitute for it: an absent record is not a page, so
 * nothing should record it as one even if some intermediary rewrites the status
 * on the way out.
 */
export const metadata: Metadata = {
  title: 'No such record · AAN-TV',
  robots: { index: false, follow: false },
};
export default function NotFound() {
  return (
    <div data-audience="normal_user">
      <SurfaceHeader
        context={null}
        route="/not-found"
        eyebrow="Not found"
        headline={<>No such record</>}
        deck="Nothing at this address belongs to a Publication this deployment serves."
        instrumentLabel="Nothing was read"
        instrument={
          <p className="sec-ink">
            {'No evidence was read for this address, so nothing is drawn. An identifier that does '
              + 'not match the shape its route expects is rejected before any read, so a '
              + 'malformed address never reaches the read interface.'}
          </p>
        }
      />
      <main id="main" className="region" aria-labelledby="aan-not-found">
        <div className="region-head">
          <h2 id="aan-not-found">Nothing was read</h2>
        </div>
        <StateBlock heading="Not found" tone="unknown">
          <p>
            A record that is absent from a verified Publication is absent. It is not rendered as an
            empty result, and it is not filled in from another boundary.
          </p>
          <p>
            An identifier that does not match the shape its route expects is rejected before any
            read, so a malformed address never reaches the read interface.
          </p>
          <ul className="limits">
            <li>
              <span className="cap">Start again</span>
              <span><a href="/">Home</a></span>
            </li>
            <li>
              <span className="cap">Every observation</span>
              <span><a href="/tape">Tape</a></span>
            </li>
            <li>
              <span className="cap">Every registered application</span>
              <span><a href="/network">Network</a></span>
            </li>
          </ul>
        </StateBlock>
      </main>
    </div>
  );
}
