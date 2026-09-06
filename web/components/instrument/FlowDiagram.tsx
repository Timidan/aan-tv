import { domId } from '@/lib/accessibility/ids.ts';

/**
 * A named sequence of stages, drawn as a flow.
 *
 * This is the diagram primitive the explanatory surfaces use instead of a list
 * of paragraphs. It draws exactly what it is given: stages in the caller's
 * order, joined left to right, each with a short label and one bounding line.
 *
 * What it refuses to do:
 *
 *   - **No magnitude.** Every stage is the same size. Nothing here is a count,
 *     so nothing here may look like one.
 *   - **No inferred edge.** A connector exists between consecutive stages
 *     because the caller stated the sequence. The diagram derives no
 *     relationship of its own.
 *   - **No colour-only meaning.** A stage's lane is written in its text as well
 *     as carried in `data-lane`, so the drawing is readable with no colour.
 *
 * The drawing itself is hidden from assistive technology and the same sequence
 * is published beside it as an ordered list, so a reader who cannot see the
 * shape gets the stages, their order and their bounds rather than a description
 * of a picture.
 */

export type FlowStage = {
  readonly key: string;
  readonly label: string;
  /**
   * Where this stage's label goes, when the stage stands for something that
   * has its own page in this Publication. A stage without one is drawn as
   * plain text, because a link to a page that does not exist would say the
   * capture holds a record it does not hold.
   */
  readonly href?: string;
  /** One short line stating what this stage does. */
  readonly caption: string;
  /** Which rail this stage belongs to. Never carried by colour alone. */
  readonly lane?: 'evidence' | 'private' | 'operational';
  /**
   * An optional mark above the label, for a flow a reader meets before they
   * have read anything else. It is decoration over the words: the label and
   * the caption carry the stage, the mark is `aria-hidden`, and a stage
   * without one is drawn exactly as before.
   */
  readonly icon?: FlowIcon;
};

/** The marks a stage may carry. Each one is drawn from the shared icon set. */
export type FlowIcon = 'send' | 'record' | 'receive';

const ICON_PATHS: Readonly<Record<FlowIcon, string>> = {
  // Phosphor Light: paper-plane-tilt, note, tray-arrow-down.
  send: 'M227.32 28.68a16 16 0 0 0-15.66-4.08l-.15.05L19.57 82.84a16 16 0 0 0-2.49 29.8L102 154l41.3 84.87A15.86 15.86 0 0 0 157.74 248q.69 0 1.38-.06a15.88 15.88 0 0 0 14-11.51l58.2-192.15v-.15a16 16 0 0 0-4-15.45ZM157.83 231.85l-.05.14v-.07l-40.6-83.48 48-48a8 8 0 0 0-11.31-11.31l-48 48-83.61-40.68h-.07l.14-.05Z',
  record: 'M208 32H48a16 16 0 0 0-16 16v160a16 16 0 0 0 16 16h160a16 16 0 0 0 16-16V48a16 16 0 0 0-16-16Zm0 176H48V48h160v160ZM88 96a8 8 0 0 1 8-8h64a8 8 0 0 1 0 16H96a8 8 0 0 1-8-8Zm0 32a8 8 0 0 1 8-8h64a8 8 0 0 1 0 16H96a8 8 0 0 1-8-8Zm0 32a8 8 0 0 1 8-8h32a8 8 0 0 1 0 16H96a8 8 0 0 1-8-8Z',
  receive: 'M208 32H48a16 16 0 0 0-16 16v160a16 16 0 0 0 16 16h160a16 16 0 0 0 16-16V48a16 16 0 0 0-16-16Zm0 16v104h-28.7a16 16 0 0 0-11.3 4.7L148.7 176h-41.4l-19.3-19.3a16 16 0 0 0-11.3-4.7H48V48ZM48 208v-40h28.7l19.3 19.3a16 16 0 0 0 11.3 4.7h41.4a16 16 0 0 0 11.3-4.7l19.3-19.3H208v40Zm74.3-73.7a8 8 0 0 0 11.4 0l32-32a8 8 0 0 0-11.4-11.3L136 108.7V64a8 8 0 0 0-16 0v44.7L101.7 91a8 8 0 0 0-11.4 11.3Z',
};

const LANE_TEXT: Readonly<Record<NonNullable<FlowStage['lane']>, string>> = {
  evidence: 'Published evidence',
  private: 'Private, never published',
  operational: 'Operational, not part of a Publication',
};

export function FlowDiagram({
  stages,
  caption,
  headingId = domId('flow'),
}: {
  readonly stages: readonly FlowStage[];
  readonly caption: string;
  readonly headingId?: string;
}) {
  return (
    <figure className="flow-figure">
      <figcaption className="cap" id={headingId}>{caption}</figcaption>

      <ol className="flow" aria-labelledby={headingId}>
        {stages.map((stage, index) => (
          <li className="flow-stage" key={stage.key} data-lane={stage.lane ?? 'evidence'}>
            <span className="flow-index mono" aria-hidden="true">
              {String(index + 1)}
            </span>
            {stage.icon === undefined ? null : (
              <svg
                className="flow-icon"
                viewBox="0 0 256 256"
                fill="currentColor"
                aria-hidden="true"
                focusable="false"
              >
                <path d={ICON_PATHS[stage.icon]} />
              </svg>
            )}
            <span className="flow-label">
              {stage.href === undefined
                ? stage.label
                : <a className="app-link" href={stage.href}>{stage.label}</a>}
            </span>
            <span className="flow-caption">{stage.caption}</span>
            {stage.lane === undefined ? null : (
              <span className="cap flow-lane">{LANE_TEXT[stage.lane]}</span>
            )}
            {index === stages.length - 1 ? null : (
              <svg
                className="flow-join"
                viewBox="0 0 24 8"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M0 4 H18" />
                <path d="M15 1 L19 4 L15 7" />
              </svg>
            )}
          </li>
        ))}
      </ol>
    </figure>
  );
}
