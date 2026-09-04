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
  /** One short line stating what this stage does. */
  readonly caption: string;
  /** Which rail this stage belongs to. Never carried by colour alone. */
  readonly lane?: 'evidence' | 'private' | 'operational';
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
            <span className="flow-label">{stage.label}</span>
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
