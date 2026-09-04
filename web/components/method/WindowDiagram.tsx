import { domId } from '@/lib/accessibility/ids.ts';
import type { EvidenceWindow } from '@/lib/api/model.ts';

/**
 * The two windows, drawn as two equal half-open spans.
 *
 * Both bars are the same length because both windows are the same length. That
 * is the whole claim: nothing here is a count, nothing is a magnitude, and the
 * only thing the shape carries is the boundary — where one window ends, where
 * the next begins, and that a record on the boundary belongs to exactly one of
 * them.
 *
 * The bounds are read from the Publication. When they could not be read the
 * diagram states that instead of drawing a span it does not have.
 */
export function WindowDiagram({
  windows,
  headingId = domId('windows'),
}: {
  readonly windows: {
    readonly current: EvidenceWindow;
    readonly previous: EvidenceWindow;
  } | null;
  readonly headingId?: string;
}) {
  if (windows === null) {
    return (
      <p className="sec-ink">
        {'The windows this Publication was built with could not be read, so no span is drawn.'}
      </p>
    );
  }

  const spans = [
    { key: 'previous', name: 'Previous window', window: windows.previous },
    { key: 'current', name: 'Current window', window: windows.current },
  ];

  return (
    <figure className="window-figure" aria-labelledby={headingId}>
      <figcaption className="cap" id={headingId}>
        Two windows of equal length, each holding its start and not its end
      </figcaption>
      <ol className="window-track">
        {spans.map((span) => (
          <li className="window-span" key={span.key} data-window={span.key}>
            <span className="cap window-name">{span.name}</span>
            <span className="window-bar" aria-hidden="true" />
            <span className="mono window-bounds">
              <time dateTime={span.window.start}>{span.window.start}</time>
              <span aria-hidden="true"> → </span>
              <time dateTime={span.window.end}>{span.window.end}</time>
            </span>
          </li>
        ))}
      </ol>
      <p className="cap field-note">
        {'Both spans are drawn the same length because both windows are the same length. Nothing '
          + 'here is a count. A record on a boundary belongs to exactly one window, so no record '
          + 'is counted twice, and a window that measured nothing is a result rather than a gap.'}
      </p>
    </figure>
  );
}
