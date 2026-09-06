import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';
import { StateBlock } from '@/components/states/StateBlock.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { nodeLabel, type TraceGraph, type TraceNode } from '@/lib/explanation/model.ts';
import { EDGE_CLASSES } from '@/lib/provenance/edge-class.ts';

/**
 * A queued-message interaction, said in three steps before any table.
 *
 * The first moderated non-technical reader was shown this object and said only
 * "im lost". What they met first was a graph, a relationship table and a
 * legend: three technical views of a shape nobody had described to them in
 * words. The shape itself is small — someone queued a message, the capture
 * recorded it, it was addressed to someone — and it is now stated in that
 * order, in plain words, above everything technical.
 *
 * Nothing here is derived beyond what the object already carries. The steps are
 * read off the object's own nodes and edges; when the object is not that shape
 * the flow is not drawn at all, because a three-step story about a different
 * shape would be a story rather than a reading.
 *
 * The bound travels with it. A queued message records that a message was put
 * on the queue and who it named, and the source carries nothing about what
 * became of it — so the standing boundary sits under the flow rather than
 * further down the page, where the same reader never reached it.
 */

export type QueuedMessageShape = {
  readonly from: string;
  readonly to: string;
  readonly observationCount: number;
  readonly windowKind: string;
};

/**
 * The sender, the record and the addressee, read off the object.
 *
 * Returns null unless the object holds at least one queued-message record with
 * an actor on each side of it, which is the only shape these three steps
 * describe.
 */
export function queuedMessageShape(graph: TraceGraph): QueuedMessageShape | null {
  const byId = new Map<string, TraceNode>(graph.nodes.map((node) => [node.nodeId, node]));
  const messages = new Set(
    graph.nodes.filter((node) => node.nodeKind === 'message_observation').map((n) => n.nodeId),
  );
  if (messages.size === 0) return null;

  const actorOf = (nodeId: string | undefined): TraceNode | undefined => {
    const node = nodeId === undefined ? undefined : byId.get(nodeId);
    return node?.nodeKind === 'actor' ? node : undefined;
  };
  const from = actorOf(graph.edges.find((edge) => messages.has(edge.toNodeId))?.fromNodeId);
  const to = actorOf(graph.edges.find((edge) => messages.has(edge.fromNodeId))?.toNodeId);
  if (from === undefined || to === undefined) return null;

  return {
    from: nodeLabel(from),
    to: nodeLabel(to),
    observationCount: graph.observationCount,
    windowKind: graph.windowKind,
  };
}

export function QueuedMessageFlow({
  graph,
  headingId = domId('queued-flow'),
}: {
  readonly graph: TraceGraph;
  readonly headingId?: string;
}) {
  const shape = queuedMessageShape(graph);
  if (shape === null) return null;

  const records = shape.observationCount === 1
    ? 'One queued-message record'
    : String(shape.observationCount) + ' queued-message records';

  const stages: readonly FlowStage[] = [
    {
      key: 'from',
      label: shape.from,
      caption: 'put a message on the network’s queue.',
      icon: 'send',
    },
    {
      key: 'record',
      label: records,
      caption: 'is what the capture holds, inside the ' + shape.windowKind + ' window.',
      icon: 'record',
    },
    {
      key: 'to',
      label: shape.to,
      caption: 'is who the message named as its destination.',
      icon: 'receive',
    },
  ];

  return (
    <section className="region" aria-labelledby={headingId}>
      <div className="region-head">
        <h2 id={headingId}>What happened, in three steps</h2>
      </div>

      <FlowDiagram
        stages={stages}
        caption="The shape this object holds, in the order the record names it"
        headingId={headingId + '-flow'}
      />

      <StateBlock heading="What this does not prove" tone="unknown">
        <p>{EDGE_CLASSES.observed.boundary}</p>
        <p>
          {'The source records that the message was queued and who it named. It does not '
            + 'record that it arrived, that anyone acted on it, that value moved, or that any '
            + 'task finished. None of that is shown below, because none of it was captured.'}
        </p>
      </StateBlock>
    </section>
  );
}
