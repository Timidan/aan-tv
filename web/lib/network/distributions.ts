import type { RegisteredProgram } from '@/lib/api/activity.ts';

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

/** The label a registered program that declared no status is grouped under. */
export const NO_DECLARED_STATUS = 'no status declared';

function groupBy(
  programs: readonly RegisteredProgram[],
  read: (program: RegisteredProgram) => string,
): readonly DeclaredGroup[] {
  const counts = new Map<string, number>();
  for (const program of programs) {
    const key = read(program);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([label, count]) => ({ key: label, label, count }));
}

export function lifecycleGroups(programs: readonly RegisteredProgram[]): readonly DeclaredGroup[] {
  return groupBy(programs, (program) => program.lifecycleStatus ?? NO_DECLARED_STATUS);
}

export function declaredOwnerGroups(
  programs: readonly RegisteredProgram[],
): readonly DeclaredGroup[] {
  return groupBy(programs, (program) => program.declaredOwner);
}
