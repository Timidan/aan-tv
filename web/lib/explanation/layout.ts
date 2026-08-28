import type { TraceEdge, TraceGraph, TraceNode } from './model.ts';

/**
 * Deterministic graph layout.
 *
 * There is no physics simulation and no randomness: the same Trace produces the
 * same coordinates on the server and in every browser, which is what lets the
 * diagram be server-rendered and lets a screenshot be compared with a
 * recomputed Publication.
 *
 * Layers come from a breadth-first pass over a stable node order, so branching,
 * fan-out, fan-in and cycles all lay out without needing a spanning tree or a
 * single root. Disconnected components keep their own layers instead of being
 * dropped.
 */

export type PlacedNode = {
  readonly node: TraceNode;
  readonly x: number;
  readonly y: number;
  readonly layer: number;
};

export type PlacedEdge = {
  readonly edge: TraceEdge;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  /** True when both ends share a layer, so the line is drawn with a bow. */
  readonly sameLayer: boolean;
};

export type GraphLayout = {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly PlacedNode[];
  readonly edges: readonly PlacedEdge[];
  readonly nodeRadius: number;
};

const LAYER_WIDTH = 150;
const ROW_HEIGHT = 68;
const MARGIN_X = 70;
const MARGIN_Y = 44;
const NODE_RADIUS = 16;

function compare(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Assign every node a layer, treating edges as undirected for reachability. */
function assignLayers(graph: TraceGraph): Map<string, number> {
  const neighbours = new Map<string, string[]>();
  for (const node of graph.nodes) neighbours.set(node.nodeId, []);
  for (const edge of graph.edges) {
    neighbours.get(edge.fromNodeId)?.push(edge.toNodeId);
    neighbours.get(edge.toNodeId)?.push(edge.fromNodeId);
  }

  const depthOf = new Map<string, number>();
  // Directed in-degree decides where a component starts, so a linear chain
  // reads left to right. A cycle has no zero-in-degree node, and then the
  // lowest node id starts it, which keeps the layout stable.
  const incoming = new Map<string, number>();
  for (const node of graph.nodes) incoming.set(node.nodeId, 0);
  for (const edge of graph.edges) {
    incoming.set(edge.toNodeId, (incoming.get(edge.toNodeId) ?? 0) + 1);
  }

  const ordered = [...graph.nodes]
    .map((node) => node.nodeId)
    .sort((left, right) => {
      const byIncoming = (incoming.get(left) ?? 0) - (incoming.get(right) ?? 0);
      return byIncoming !== 0 ? byIncoming : compare(left, right);
    });

  for (const start of ordered) {
    if (depthOf.has(start)) continue;
    depthOf.set(start, 0);
    const queue: string[] = [start];
    while (queue.length > 0) {
      const current = queue.shift() as string;
      const depth = depthOf.get(current) ?? 0;
      const next = [...(neighbours.get(current) ?? [])].sort(compare);
      for (const neighbour of next) {
        if (depthOf.has(neighbour)) continue;
        depthOf.set(neighbour, depth + 1);
        queue.push(neighbour);
      }
    }
  }

  return depthOf;
}

export function layoutTrace(graph: TraceGraph): GraphLayout {
  const depthOf = assignLayers(graph);

  const rows = new Map<number, string[]>();
  for (const nodeId of [...depthOf.keys()].sort(compare)) {
    const depth = depthOf.get(nodeId) ?? 0;
    const row = rows.get(depth);
    if (row === undefined) rows.set(depth, [nodeId]);
    else row.push(nodeId);
  }

  const byId = new Map(graph.nodes.map((node) => [node.nodeId, node]));
  const placed = new Map<string, PlacedNode>();
  let maxRowLength = 1;

  for (const [layer, members] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    maxRowLength = Math.max(maxRowLength, members.length);
    members.forEach((nodeId, index) => {
      const node = byId.get(nodeId);
      if (node === undefined) return;
      placed.set(nodeId, {
        node,
        x: MARGIN_X + layer * LAYER_WIDTH,
        y: MARGIN_Y + index * ROW_HEIGHT,
        layer,
      });
    });
  }

  const edges: PlacedEdge[] = graph.edges.flatMap((edge) => {
    const from = placed.get(edge.fromNodeId);
    const to = placed.get(edge.toNodeId);
    if (from === undefined || to === undefined) return [];
    return [{
      edge,
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      sameLayer: from.layer === to.layer,
    }];
  });

  const layerCount = rows.size === 0 ? 1 : rows.size;
  return {
    width: MARGIN_X * 2 + (layerCount - 1) * LAYER_WIDTH,
    height: MARGIN_Y * 2 + (maxRowLength - 1) * ROW_HEIGHT,
    nodes: [...placed.values()].sort((left, right) => compare(left.node.nodeId, right.node.nodeId)),
    edges,
    nodeRadius: NODE_RADIUS,
  };
}
