import type { ReactNode } from 'react';

/**
 * The rail of figures a Control Room surface carries under its instrument.
 *
 * A panel is a name, a scope, one read value and the sentence that bounds it.
 * There is no arithmetic here and no ordering by value: the rail draws what a
 * surface passed it, in the order it passed it.
 *
 * Three readings are kept apart and never share a colour or a heading:
 *
 *   observed      what the capture saw inside a bounded window;
 *   declared      what an application or a registrant wrote about itself;
 *   operational   what the live monitor or the interface reports about itself,
 *                 which is never evidence about the network.
 *
 * A panel with no value keeps its name and states its reason. It never renders
 * a zero, a dash or a dimmed blank, because a figure that could not be read and
 * a figure that was measured as none are different facts.
 */

export type RailPanel = {
  readonly key: string;
  readonly name: string;
  /** The read value, or null when there is no measurement to state. */
  readonly value: string | null;
  readonly scope: string;
  readonly note: string;
  readonly reading: 'observed' | 'declared' | 'operational';
  /**
   * What the value is, which decides how it is set.
   *
   * A figure is drawn at display scale. A term is machine text -- a state name,
   * a reason code, a source identifier -- and is set in mono at reading size.
   * Drawn as a figure, `complete_window_no_activity` became the largest object
   * on the Status surface and broke mid-word.
   */
  readonly kind?: 'figure' | 'term';
  readonly extra?: ReactNode;
  readonly series?: string | undefined;
};

const READING_LABEL: Readonly<Record<RailPanel['reading'], string>> = {
  observed: 'Observed',
  declared: 'Declared',
  operational: 'Operational',
};

export function PanelRail({
  panels,
  label,
}: {
  readonly panels: readonly RailPanel[];
  readonly label: string;
}) {
  if (panels.length === 0) return null;
  return (
    <ul className="panel-rail" aria-label={label} data-count={String(panels.length)}>
      {panels.map((panel) => (
        <li
          className="panel"
          key={panel.key}
          data-reading={panel.reading}
          data-signal-series={panel.series}
        >
          <span className="cap panel-reading">{READING_LABEL[panel.reading]}</span>
          {panel.value === null ? (
            <span className="tag tag-unknown">No measurement</span>
          ) : (
            <span className="panel-value" data-kind={panel.kind ?? 'figure'}>
              {panel.value}
            </span>
          )}
          <span className="panel-name">{panel.name}</span>
          <span className="panel-scope">{panel.scope}</span>
          {panel.extra === undefined ? null : <span className="panel-extra">{panel.extra}</span>}
          <span className="panel-why">{panel.note}</span>
        </li>
      ))}
    </ul>
  );
}
