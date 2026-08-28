import { describe, expect, it } from 'vitest';

import { layoutTrace } from '@/lib/explanation/layout.ts';
import { parseTraceGraph } from '@/lib/explanation/parse.ts';
import { fixtureContextCluster } from '@/test/fixtures/publications/trace.ts';

describe('trace parsing', () => {
  it('reads branching structure without flattening it', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    expect(graph.kind).toBe('context_cluster');
    expect(graph.nodes).toHaveLength(6);
    expect(graph.edges).toHaveLength(6);
  });

  it('keeps an unresolved participant explicit', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    const unknown = graph.nodes.filter(
      (node) => node.nodeKind === 'actor' && node.identityState === 'unknown',
    );
    expect(unknown).toHaveLength(1);
  });

  it('records the grouping rule that formed a context cluster', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    expect(graph.contextRule).not.toBeNull();
    expect(graph.contextRule?.ruleId).toBe('shared-registered-program-time-v1');
    expect(graph.contextRule?.walletOnlyJoin).toBe(false);
  });

  it('keeps context relationships in their own class', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    const context = graph.edges.filter((edge) => edge.edgeClass === 'context');
    expect(context).toHaveLength(1);
    expect(context[0]?.relationship).toBe('same_context_window');
  });
});

describe('trace layout', () => {
  it('is deterministic for the same input', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    expect(layoutTrace(graph)).toEqual(layoutTrace(graph));
  });

  it('places every node, including a disconnected one', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    const layout = layoutTrace(graph);
    expect(layout.nodes).toHaveLength(graph.nodes.length);
  });

  it('places every edge it can resolve', () => {
    const graph = parseTraceGraph(fixtureContextCluster());
    expect(layoutTrace(graph).edges).toHaveLength(graph.edges.length);
  });

  it('produces a positive canvas', () => {
    const layout = layoutTrace(parseTraceGraph(fixtureContextCluster()));
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.height).toBeGreaterThan(0);
  });

  it('does not reorder under a shuffled node list', () => {
    const source = fixtureContextCluster();
    const shuffled = {
      ...source,
      nodes: [...(source.nodes as unknown[])].reverse(),
      edges: [...(source.edges as unknown[])].reverse(),
    };
    const a = layoutTrace(parseTraceGraph(source));
    const b = layoutTrace(parseTraceGraph(shuffled));
    expect(a.nodes.map((placed) => placed.node.nodeId))
      .toEqual(b.nodes.map((placed) => placed.node.nodeId));
  });
});
