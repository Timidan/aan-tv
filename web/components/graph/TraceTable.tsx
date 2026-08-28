import { Identifier } from '@/components/evidence/Identifier.tsx';
import { nodeLabel, type TraceGraph } from '@/lib/explanation/model.ts';
import { describeEdgeClass } from '@/lib/provenance/edge-class.ts';

/**
 * The complete text form of a Trace.
 *
 * This is not a fallback. It carries every node, every relationship and every
 * class, so a reader who never sees the diagram loses nothing. The diagram is
 * the enhancement; this is the record.
 */
export function TraceTable({
  graph,
  captionId,
}: {
  readonly graph: TraceGraph;
  readonly captionId?: string;
}) {
  const byId = new Map(graph.nodes.map((node) => [node.nodeId, node]));

  return (
    <div>
      <table className="graph-table">
        <caption id={captionId}>Participants</caption>
        <thead>
          <tr>
            <th scope="col">Participant</th>
            <th scope="col">Kind</th>
            <th scope="col">Identifier</th>
          </tr>
        </thead>
        <tbody>
          {graph.nodes.map((node) => (
            <tr key={node.nodeId}>
              <th scope="row">{nodeLabel(node)}</th>
              <td>
                {node.nodeKind === 'actor'
                  ? node.identityState.split('_').join(' ')
                  : 'queued message observation'}
              </td>
              <td>
                <Identifier
                  value={node.nodeKind === 'actor' ? node.address : node.observationId}
                  label={node.nodeKind === 'actor' ? 'Program address' : 'Observation ID'}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="graph-table">
        <caption>Relationships</caption>
        <thead>
          <tr>
            <th scope="col">From</th>
            <th scope="col">To</th>
            <th scope="col">Class</th>
            <th scope="col">Basis</th>
          </tr>
        </thead>
        <tbody>
          {graph.edges.map((edge) => {
            const descriptor = describeEdgeClass(edge.edgeClass);
            const from = byId.get(edge.fromNodeId);
            const to = byId.get(edge.toNodeId);
            return (
              <tr key={edge.edgeId}>
                <th scope="row">{from === undefined ? edge.fromNodeId : nodeLabel(from)}</th>
                <td>{to === undefined ? edge.toNodeId : nodeLabel(to)}</td>
                <td>
                  {descriptor.label}
                  <span className="sr-only">{'. ' + descriptor.boundary}</span>
                </td>
                <td>{edge.relationship.split('_').join(' ')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
