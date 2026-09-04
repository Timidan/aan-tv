import { formatCount } from '@/lib/format/measure.ts';

/**
 * One measured value, or one named reason there is no measurement.
 *
 * A measure always states the window it was measured in. An unavailable measure
 * keeps its name and gives its reason; it never renders as `0`, `None`, a dash
 * or a dimmed blank, because a missing measurement and a measured zero are
 * different facts and a reader must be able to tell them apart at a glance.
 *
 * A tile rendered from a signal carries that signal's series identifier. It is
 * the contract's own identity for the series, read at request time like every
 * other value here, and it makes which series a surface chose to render an
 * observable fact rather than something inferred from a label.
 *
 * That identifier is also the tile's address. A figure printed on another
 * surface links to the tile that shows its derivation and its exclusions, so a
 * reader is never left with a number and no way to ask how it was counted.
 */
export function MeasureTile({
  name,
  value,
  scope,
  note,
  series,
}: {
  readonly name: string;
  readonly value: number;
  /** The window or set this was measured in. Always shown. */
  readonly scope: string;
  readonly note?: string | undefined;
  readonly series?: string | undefined;
}) {
  return (
    <li
      className="measure"
      {...(series === undefined ? {} : { id: 'series-' + series })}
      data-signal-series={series}
    >
      <span className="num">{formatCount(value)}</span>
      <span className="name">{name}</span>
      <span className="scope">{scope}</span>
      {note === undefined ? null : <span className="why">{note}</span>}
    </li>
  );
}

export function UnavailableMeasureTile({
  name,
  reason,
  reasonCode,
  scope,
  series,
}: {
  readonly name: string;
  readonly reason: string;
  readonly reasonCode: string;
  readonly scope?: string;
  readonly series?: string | undefined;
}) {
  return (
    <li
      className="measure"
      {...(series === undefined ? {} : { id: 'series-' + series })}
      data-signal-series={series}
    >
      <span className="tag tag-unknown">No measurement</span>
      <span className="name">{name}</span>
      {scope === undefined ? null : <span className="scope">{scope}</span>}
      <span className="why">{reason}</span>
      <span className="cap dev-only">{'reason_code ' + reasonCode}</span>
    </li>
  );
}

/** A ratio, shown as its two counted parts rather than as one derived figure. */
export function RatioTile({
  name,
  numerator,
  denominator,
  scope,
  note,
  series,
}: {
  readonly name: string;
  readonly numerator: number;
  readonly denominator: number;
  readonly scope: string;
  readonly note?: string | undefined;
  readonly series?: string | undefined;
}) {
  return (
    <li
      className="measure"
      {...(series === undefined ? {} : { id: 'series-' + series })}
      data-signal-series={series}
    >
      <span className="num">
        {formatCount(numerator)}
        <span className="sec-ink" style={{ fontSize: '18px' }}>
          {' / ' + formatCount(denominator)}
        </span>
      </span>
      <span className="name">{name}</span>
      <span className="scope">{scope}</span>
      <span className="why">
        {'Shown as the two counted parts. The share is not reduced to one figure, '
          + 'because the parts are what was measured.'}
      </span>
      {note === undefined ? null : <span className="why">{note}</span>}
    </li>
  );
}

export function MeasureGrid({ children }: { readonly children: React.ReactNode }) {
  return <ul className="measures">{children}</ul>;
}
