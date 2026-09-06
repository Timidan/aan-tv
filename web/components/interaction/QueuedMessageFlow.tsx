import { FlowDiagram, type FlowStage } from '@/components/instrument/FlowDiagram.tsx';
import { RecordMark } from '@/components/interaction/RecordMark.tsx';
import { domId } from '@/lib/accessibility/ids.ts';
import { nodeLabel, type TraceGraph, type TraceNode } from '@/lib/explanation/model.ts';
import { EDGE_CLASSES } from '@/lib/provenance/edge-class.ts';

/**
 * A queued-message interaction, said as the path the record holds.
 *
 * The first moderated non-technical reader was shown this object and said only
 * "im lost". What they met first was a graph, a relationship table and a
 * legend: three technical views of a shape nobody had described to them. The
 * shape itself is small — someone queued a message, the capture recorded it, it
 * named a destination — and it is now drawn as that path, with marks, in the
 * frame a reader arrives in.
 *
 * The reviewer of the first public candidate then found that the account was
 * still prose: two paragraphs of what the object does not prove, under a
 * picture of unnamed circles. The bound is now one mark, and its full wording
 * sits under it in a disclosure rather than across the screen. The second mark
 * names each absence as the source leaves it — contents, called method and
 * outcome are three separate things the capture does not hold.
 *
 * The two marks are one short line each. They carried the same sentences the
 * disclosure under the frame carries, and at 390px that prose, not the path,
 * was the opening screen. The three absences are still three words, and the
 * wording that bounds them is directly under the frame.
 *
 * Nothing here is derived beyond what the object already carries. The stages
 * are read off the object's own nodes and edges; when the object is not that
 * shape the path is not drawn at all, because a three-step account of a
 * different shape would be a story rather than a reading.
 *
 * A participant the trace artifact could not name may still be named by this
 * Publication's own registries at the same address. `resolved` carries that
 * exact-address match, made by the page through the pinned endpoints, and the
 * caption says which registry the name came from. Nothing is guessed: an
 * address with no matching record keeps the artifact's own label.
 */

/** A participant named by a registry in this same Publication, by exact address. */
export type ResolvedActor = {
  /** The name the registry holds. */
  readonly label: string;
  /** Site path for that registry record, already carrying pin and projection. */
  readonly href: string;
  /** Which registry in this Publication matched the address. */
  readonly registry: string;
};

export type QueuedMessageShape = {
  readonly from: TraceNode;
  readonly to: TraceNode;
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
    from,
    to,
    observationCount: graph.observationCount,
    windowKind: graph.windowKind,
  };
}

/** The stage a participant gets: the registry name when there is one, else the artifact's. */
function party(
  node: TraceNode,
  resolved: ReadonlyMap<string, ResolvedActor>,
): { readonly label: string; readonly href: string | undefined; readonly basis: string } {
  const match = node.nodeKind === 'actor' ? resolved.get(node.address) : undefined;
  if (match === undefined) {
    return {
      label: nodeLabel(node),
      href: undefined,
      basis: 'carried by address only',
    };
  }
  return { label: '“' + match.label + '”', href: match.href, basis: 'named in the ' + match.registry };
}

export function QueuedMessageFlow({
  graph,
  resolved,
  headingId = domId('queued-flow'),
}: {
  readonly graph: TraceGraph;
  /** Exact-address matches the page made through this Publication's endpoints. */
  readonly resolved: ReadonlyMap<string, ResolvedActor>;
  readonly headingId?: string;
}) {
  const shape = queuedMessageShape(graph);
  if (shape === null) return null;

  const from = party(shape.from, resolved);
  const to = party(shape.to, resolved);
  const records = shape.observationCount === 1
    ? 'One queued-message record'
    : String(shape.observationCount) + ' queued-message records';

  const stages: readonly FlowStage[] = [
    {
      key: 'from',
      label: from.label,
      ...(from.href === undefined ? {} : { href: from.href }),
      caption: 'put a message on the queue · ' + from.basis,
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
      label: to.label,
      ...(to.href === undefined ? {} : { href: to.href }),
      caption: 'is the destination the message named · ' + to.basis,
      icon: 'receive',
    },
  ];

  return (
    <div className="story" id={headingId}>
      <RecordMark
        state="observed"
        note="Queued message recorded, with its source and its destination."
      />

      <FlowDiagram
        stages={stages}
        caption="The path this object holds, in the order the record names it"
        headingId={headingId + '-flow'}
      />

      <RecordMark
        state="not_recorded"
        note="Contents, method, and outcome not recorded."
      />
    </div>
  );
}

/**
 * The bound that travels with the mark, one click away and directly under it.
 *
 * It is a separate export because the frame carries pictures and marks only:
 * a reader meets the path and the two states first, and the wording that
 * bounds them is the first thing under the frame rather than a paragraph
 * inside it.
 */
export function QueuedMessageBound() {
  return (
    <section className="region" aria-label="What this record does not prove">
      <details className="disclosure">
        <summary>What this record does not prove</summary>
        <div className="disclosure-body">
          <p>{EDGE_CLASSES.observed.boundary}</p>
          <p>
            {'The source records that the message was queued and the addresses it named. It '
              + 'does not record that it arrived, that anyone acted on it, that value moved, '
              + 'or that any task finished. None of that appears anywhere on this page, '
              + 'because none of it was captured.'}
          </p>
        </div>
      </details>
    </section>
  );
}
