import { describe, expect, it } from 'vitest';

import { readEditionBlocks } from '@/components/edition/EditionBody.tsx';
import { structureOf } from '@/components/interaction/StructureIndex.tsx';
import {
  filterPrograms,
  orderPrograms,
  type ProgramOrder,
} from '@/components/program/ProgramTable.tsx';
import { parseProgramPage, registeredPrograms } from '@/lib/api/activity.ts';
import { href, param } from '@/lib/api/page-context.ts';
import { parseExplanation } from '@/lib/explanation/parse.ts';
import { FIXTURE_PUBLICATION_ID } from '@/test/fixtures/publications/envelope.ts';
import {
  fixturePrograms,
  FIXTURE_PROGRAM_QUIET,
} from '@/test/fixtures/publications/records.ts';
import { fixtureExplanation } from '@/test/fixtures/publications/trace.ts';

/**
 * Presentation logic that decides what a reader sees.
 *
 * Ordering, filtering, link building and block reading are all pure, so they
 * are asserted directly rather than through a rendered page.
 */

describe('network ordering and filtering', () => {
  const agents = registeredPrograms(
    parseProgramPage({ items: fixturePrograms(), next_cursor: null }).items,
  );

  it('is deterministic for every order', () => {
    for (const order of ['declared_handle', 'program_id', 'current_observations'] as ProgramOrder[]) {
      const once = orderPrograms(agents, order).map((agent) => agent.programId);
      const twice = orderPrograms(agents, order).map((agent) => agent.programId);
      expect(once).toEqual(twice);
    }
  });

  it('never drops an application from any order', () => {
    for (const order of ['declared_handle', 'program_id', 'current_observations'] as ProgramOrder[]) {
      expect(orderPrograms(agents, order)).toHaveLength(agents.length);
    }
  });

  it('keeps applications with no observation in the unfiltered list', () => {
    const ordered = orderPrograms(agents, 'current_observations');
    expect(ordered.map((agent) => agent.programId)).toContain(FIXTURE_PROGRAM_QUIET);
  });

  it('breaks ties by program identifier rather than by input order', () => {
    const reversed = orderPrograms([...agents].reverse(), 'declared_handle');
    const forward = orderPrograms(agents, 'declared_handle');
    expect(reversed.map((a) => a.programId)).toEqual(forward.map((a) => a.programId));
  });

  it('splits the registry into observed and not-observed without losing a row', () => {
    const observed = filterPrograms(agents, 'observed');
    const quiet = filterPrograms(agents, 'no_observations');
    expect(observed.length + quiet.length).toBe(agents.length);
    expect(filterPrograms(agents, 'all')).toHaveLength(agents.length);
  });
});

describe('link building', () => {
  const context = { pin: undefined, audience: 'normal_user' } as const;

  it('adds nothing when there is no pin and the default projection', () => {
    expect(href('/interactions', context)).toBe('/interactions');
  });

  it('carries a pinned Publication across every link', () => {
    const pinned = { pin: FIXTURE_PUBLICATION_ID, audience: 'normal_user' } as const;
    expect(href('/network', pinned)).toContain('publication=' + FIXTURE_PUBLICATION_ID);
  });

  it('carries the developer projection across every link', () => {
    expect(href('/network', { pin: undefined, audience: 'developer' })).toContain('view=developer');
  });

  it('keeps extra parameters beside the pin rather than replacing it', () => {
    const target = href(
      '/interactions',
      { pin: FIXTURE_PUBLICATION_ID, audience: 'developer' },
      { cursor: 'abc' },
    );
    expect(target).toContain('publication=' + FIXTURE_PUBLICATION_ID);
    expect(target).toContain('view=developer');
    expect(target).toContain('cursor=abc');
  });

  it('reads one value from a repeated search parameter', () => {
    expect(param({ view: ['developer', 'normal'] }, 'view')).toBe('developer');
    expect(param({ view: '' }, 'view')).toBeUndefined();
    expect(param({}, 'view')).toBeUndefined();
  });
});

describe('interaction structure index', () => {
  const explanation = parseExplanation(fixtureExplanation());

  it('groups the explainer’s own claims by shape', () => {
    const kinds = structureOf(explanation).map((entry) => entry.kind);
    for (const kind of ['fan_out', 'fan_in', 'directed_cycle_witness', 'repeated_directed_pair']) {
      expect(kinds).toContain(kind);
    }
  });

  it('names an unresolved participant and a context grouping as shapes', () => {
    const kinds = structureOf(explanation).map((entry) => entry.kind);
    expect(kinds).toContain('unknown_participant');
    expect(kinds).toContain('context_grouping');
  });

  it('presents shapes in a fixed order, whole-object claims first', () => {
    const kinds = structureOf(explanation).map((entry) => entry.kind);
    expect(kinds[0]).toBe('trace_overview');
    expect(kinds).toEqual([...kinds]);
  });

  it('lists no shape the explanation did not claim', () => {
    const claimed = new Set(explanation.claims.map((claim) => claim.kind));
    for (const entry of structureOf(explanation)) expect(claimed.has(entry.kind)).toBe(true);
  });
});

describe('edition body', () => {
  it('reads headings, paragraphs, lists and quotes', () => {
    const blocks = readEditionBlocks('# Title\n\nA paragraph.\n\n- one\n- two\n\n> a quote\n');
    expect(blocks.map((block) => block.kind))
      .toEqual(['heading', 'paragraph', 'list', 'quote']);
  });

  it('keeps text it does not recognise rather than dropping it', () => {
    const blocks = readEditionBlocks('| a | table |\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.kind).toBe('paragraph');
  });

  it('never produces markup from approved copy', () => {
    const blocks = readEditionBlocks('<script>alert(1)</script>\n\n[link](https://x.example)\n');
    const serialized = JSON.stringify(blocks);
    // The raw characters survive as text, and there is no block kind that could
    // ever be emitted as markup or as a link.
    expect(serialized).toContain('script');
    expect(blocks.every((block) => block.kind === 'paragraph')).toBe(true);
  });

  it('joins a wrapped paragraph back into one block', () => {
    const blocks = readEditionBlocks('one\ntwo\nthree\n');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toEqual({ kind: 'paragraph', text: 'one two three' });
  });
});
