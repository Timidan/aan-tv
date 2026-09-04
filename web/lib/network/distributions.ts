import type { AgentRow } from '@/lib/api/network.ts';

/**
 * How the captured registry's self-authored fields are distributed.
 *
 * Both distributions are counted directly from the registry rows this
 * Publication carries, so the shape and the table under it are the same read
 * and cannot disagree. Neither one is behaviour: a lifecycle status and an
 * owner string are fields a registrant wrote about themselves.
 *
 * Groups are returned in first-appearance order — the order the Publication
 * listed the rows — and never sorted by count. Ordering by size would publish an
 * order of importance the evidence never had and invite a reading of the first
 * row that the Method does not support.
 */

export type DeclaredGroup = {
  readonly key: string;
  readonly label: string;
  readonly count: number;
};

function groupBy(
  agents: readonly AgentRow[],
  read: (agent: AgentRow) => string,
): readonly DeclaredGroup[] {
  const counts = new Map<string, number>();
  for (const agent of agents) {
    const key = read(agent);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ key: label, label, count }));
}

export function lifecycleGroups(agents: readonly AgentRow[]): readonly DeclaredGroup[] {
  return groupBy(agents, (agent) => agent.lifecycleStatus);
}

export function declaredOwnerGroups(agents: readonly AgentRow[]): readonly DeclaredGroup[] {
  return groupBy(agents, (agent) => agent.declaredOwner);
}
