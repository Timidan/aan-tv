'use client';

import { ErrorState } from '@/components/states/ErrorState.tsx';

/**
 * The last resort when a render itself does not complete.
 *
 * It withholds rather than degrades, for the same reason every read does: an
 * incomplete render is not an observation of zero. The control below runs the
 * reads again from the start; it reuses nothing from the incomplete attempt.
 */
export default function RouteError({
  error,
  reset,
}: {
  readonly error: Error & { digest?: string };
  readonly reset: () => void;
}) {
  return (
    <main id="main" className="region">
      <ErrorState
        heading="This page did not render"
        {...(error.digest === undefined ? {} : { detail: 'digest ' + error.digest })}
      />
      <p style={{ marginTop: '16px' }}>
        <button className="btn" type="button" onClick={reset}>
          Read again
        </button>
      </p>
    </main>
  );
}
