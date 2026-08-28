import { domId } from '@/lib/accessibility/ids.ts';
import { layoutTrace } from '@/lib/explanation/layout.ts';
import type { TraceGraph } from '@/lib/explanation/model.ts';
import { TRACE_KIND_TEXT } from '@/lib/provenance/edge-class.ts';

import { RelationshipLegend } from './RelationshipLegend.tsx';
import { TraceTable } from './TraceTable.tsx';

/**
 * A Trace as a diagram, with its complete text form beside it.
 *
 * The SVG is marked `aria-hidden` and the table carries the content, so nothing
 * depends on reading a picture. Layout is deterministic and static: no motion
 * draws a path between participants, because an animated path reads as a
 * sequence of cause and effect that the source does not prove.
 */
export function TraceDiagram({
  graph,
  headingId = domId('trace', graph.traceId),
}: {
  readonly graph: TraceGraph;
  readonly headingId?: string;
}) {
  const layout = layoutTrace(graph);
  const kind = TRACE_KIND_TEXT[graph.kind];
  const tableId = headingId + '-table';

  return (
    <section className="graph-shell" aria-labelledby={headingId}>
      <div className="region-head">
        <h3 id={headingId}>{kind.label}</h3>
        <p className="sec-ink prose">{kind.meaning}</p>
      </div>

      <svg
        className="graph"
        viewBox={'0 0 ' + String(layout.width) + ' ' + String(layout.height)}
        role="presentation"
        aria-hidden="true"
        focusable="false"
      >
        <g>
          {layout.edges.map((placed) => (
            <path
              key={placed.edge.edgeId}
              className="edge"
              data-edge-class={placed.edge.edgeClass}
              d={edgePath(placed.x1, placed.y1, placed.x2, placed.y2, placed.sameLayer)}
            />
          ))}
        </g>
        <g>
          {layout.nodes.map((placed) => (
            <g
              key={placed.node.nodeId}
              className="node"
              data-identity={
                placed.node.nodeKind === 'actor' ? placed.node.identityState : 'observation'
              }
            >
              <circle cx={placed.x} cy={placed.y} r={layout.nodeRadius} />
              <text x={placed.x} y={placed.y + layout.nodeRadius + 12} textAnchor="middle">
                {placed.node.nodeKind === 'actor' ? 'program' : 'message'}
              </text>
            </g>
          ))}
        </g>
      </svg>

      <p className="cap">
        {'Diagram is a static illustration of the table below. '
          + String(layout.nodes.length)
          + ' participants, '
          + String(layout.edges.length)
          + ' relationships.'}
      </p>

      <TraceTable graph={graph} captionId={tableId} />

      <RelationshipLegend />

      {graph.contextRule === null ? null : (
        <div className="proof-block">
          <span className="cap">Grouping rule</span>
          <p className="sec-ink prose" style={{ fontSize: '13px' }}>
            {'This object was formed by rule '
              + graph.contextRule.ruleId
              + ': records share a registered program, adjacent records are at most '
              + String(graph.contextRule.maxAdjacentGapMs / 1000)
              + ' seconds apart, the group spans at most '
              + String(graph.contextRule.maxClusterSpanMs / 1000)
              + ' seconds, and it holds at most '
              + String(graph.contextRule.maxObservations)
              + ' records. Grouping under this rule is proximity, not a verified relationship '
              + 'and not causality.'}
          </p>
          <p className="cap dev-only">
            {'context method ' + graph.contextRule.methodVersion
              + ' · ordering ' + graph.contextRule.orderingRule
              + ' · wallet_only_join ' + String(graph.contextRule.walletOnlyJoin)}
          </p>
        </div>
      )}
    </section>
  );
}

/** A straight line, or a bow when both ends sit in the same layer. */
function edgePath(x1: number, y1: number, x2: number, y2: number, sameLayer: boolean): string {
  const start = 'M ' + String(x1) + ' ' + String(y1);
  if (!sameLayer) return start + ' L ' + String(x2) + ' ' + String(y2);
  const bow = String(x1 + 44) + ' ' + String((y1 + y2) / 2);
  return start + ' Q ' + bow + ' ' + String(x2) + ' ' + String(y2);
}
