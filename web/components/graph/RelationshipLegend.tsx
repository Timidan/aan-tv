import { domId } from '@/lib/accessibility/ids.ts';
import {
  describeEdgeClass,
  EDGE_CLASS_ORDER,
  type EdgeClass,
} from '@/lib/provenance/edge-class.ts';

/**
 * What the three relationship classes mean, and what each one does not mean.
 *
 * Every class is named in words and marked by line style as well as colour, so
 * the distinction survives greyscale, colour blindness and a screen reader. The
 * boundary sentence is not optional: it is what stops a context relationship
 * from reading as a causal one.
 */
export function RelationshipLegend({
  classes = EDGE_CLASS_ORDER,
  headingId = domId('relationship-legend'),
}: {
  readonly classes?: readonly EdgeClass[];
  readonly headingId?: string;
}) {
  return (
    <section aria-labelledby={headingId}>
      <div className="region-head">
        <h3 id={headingId}>Relationship classes</h3>
      </div>
      <ul className="legend">
        {classes.map((edgeClass) => {
          const descriptor = describeEdgeClass(edgeClass);
          return (
            <li key={edgeClass}>
              <span className="name">
                <span
                  className="stroke-sample"
                  data-edge-class={edgeClass}
                  aria-hidden="true"
                />
                <span>{descriptor.label}</span>
                <span className="cap">{descriptor.marker}</span>
              </span>
              <span className="meaning">{descriptor.meaning}</span>
              <span className="boundary">{descriptor.boundary}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
