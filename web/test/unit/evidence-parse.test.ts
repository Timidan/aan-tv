import { describe, expect, it } from 'vitest';

import { parseCoverage, parseInputPack, parseMethod, parseSchemaInventory } from '@/lib/api/developer.ts';
import { evidenceRefHref, parseCorrectionPage, parseEdition } from '@/lib/api/editorial.ts';
import {
  isRegisteredProgram,
  parseEventPage,
  parseProgram,
  parseProgramPage,
  registeredPrograms,
} from '@/lib/api/activity.ts';
import { parseNetworkCounts } from '@/lib/api/network.ts';
import { actorHeading, parseObservation } from '@/lib/api/observation.ts';
import {
  findSignal,
  signalsOfFamily,
  RAW_LENS,
  REGISTRY_SNAPSHOT_LENS,
} from '@/lib/api/signals.ts';
import {
  FIXTURE_PREDECESSOR_PUBLICATION_ID,
  FIXTURE_PUBLICATION_ID,
} from '@/test/fixtures/publications/envelope.ts';
import {
  fixtureCorrection,
  fixtureCoverage,
  fixtureEdition,
  fixtureInputPack,
  fixtureMethod,
  fixtureEvents,
  fixtureNetworkCounts,
  fixtureObservation,
  fixtureRegisteredActor,
  fixtureSchemaInventory,
  fixturePrograms,
  fixtureProgram,
  fixtureUnknownActor,
  FIXTURE_OBSERVATION_ID,
  FIXTURE_PROGRAM_A,
  FIXTURE_PROGRAM_QUIET,
} from '@/test/fixtures/publications/records.ts';

/**
 * Parsers for the product surfaces.
 *
 * Each one is checked for the distinctions the product depends on: measured
 * zero against no measurement, a declaration against an observation, and an
 * unresolved participant against an absent one.
 */

describe('observations', () => {
  it('keeps the exact source record beside the normalized one', () => {
    const observation = parseObservation(fixtureObservation(), 'fixture');
    expect(observation.event.observedAt).toBe('2026-08-20T09:15:00.000Z');
    expect(observation.event.timestampRawMs).toBe('1787303700000');
    expect(observation.evidence.jsonPointer).toBe('/data/allInteractions/nodes/0');
  });

  it('carries every capability the source does not expose', () => {
    const observation = parseObservation(fixtureObservation(), 'fixture');
    const keys = observation.capabilities.map((capability) => capability.capabilityKey);
    for (const key of ['interaction.payload', 'interaction.outcome', 'interaction.reply_reference']) {
      expect(keys).toContain(key);
    }
    expect(observation.capabilities.every((capability) => capability.value === null)).toBe(true);
  });

  it('names an unresolved participant as unresolved rather than absent', () => {
    const observation = parseObservation(fixtureObservation(), 'fixture');
    expect(observation.callee.state).toBe('unknown');
    expect(observation.callee.canonicalAddress).toBeNull();
    expect(observation.callee.unresolvedReason).not.toBeNull();
    expect(actorHeading(observation.callee)).toBe('Unresolved participant');
  });

  it('quotes a declared handle instead of adopting it as a name', () => {
    const actor = fixtureRegisteredActor(FIXTURE_PROGRAM_A, 'fixture-alpha');
    const observation = parseObservation(fixtureObservation({ caller: actor }), 'fixture');
    expect(actorHeading(observation.caller)).toBe('Declared "fixture-alpha"');
  });

  it('rejects an actor the contract does not describe', () => {
    const broken = fixtureObservation({ caller: { ...fixtureUnknownActor(), state: 'invented' } });
    expect(() => parseObservation(broken, 'fixture')).toThrow(/state/);
  });

  it('reads an event page with its cursor, newest first', () => {
    const page = parseEventPage({ items: fixtureEvents(), next_cursor: 'cursor-2' });
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBe('cursor-2');
    expect(page.items[0]?.actionLabel).toBe('Messaged');
    expect(page.items[0]?.target).toBeNull();
    expect(page.items[1]?.target?.displayName).toBe('fixture-beta');
  });
});

describe('programs and the network counts', () => {
  const programs = parseProgramPage({ items: fixturePrograms(), next_cursor: null }).items;

  it('keeps every registered program, including one with no observation', () => {
    const registered = registeredPrograms(programs);
    expect(registered).toHaveLength(3);
    const quiet = registered.find((program) => program.programId === FIXTURE_PROGRAM_QUIET);
    expect(quiet).toBeDefined();
    expect(quiet?.activity.current.incidentObservations).toBe(0);
    expect(quiet?.activity.latestBoundedObservation.state).toBe('none_in_captured_windows');
  });

  it('keeps an observed program apart from the register: no window record, not a zero', () => {
    const canonical = programs.find((program) => program.identityState === 'canonical_network_program');
    expect(canonical).toBeDefined();
    expect(isRegisteredProgram(canonical as never)).toBe(false);
    expect(canonical?.activity).toBeNull();
    expect(canonical?.declaredOwner).toBeNull();
    expect(canonical?.lifecycleStatus).toBeNull();
    expect(canonical?.evidence).toBeNull();
  });

  it('separates a measured zero from an absent measurement', () => {
    const quiet = parseProgram(fixtureProgram(FIXTURE_PROGRAM_QUIET, 'fixture-quiet', 0), 'f');
    expect(quiet.activity?.current.incidentObservations).toBe(0);
    expect(quiet.activity?.latestBoundedObservation.state).toBe('none_in_captured_windows');
  });

  it('reads two counts that are never one, and marks the historical projection as ineligible', () => {
    const counts = parseNetworkCounts(fixtureNetworkCounts());
    expect(counts.registeredProgramCount).toBe(3);
    expect(counts.registeredParticipantCount).toBe(1);
    expect(counts.historicalLatestInteraction.state).toBe('unavailable');
    expect(counts.historicalLatestInteraction.scope).toBe('network_global');
    expect(counts.digests).toHaveLength(8);
  });
});

describe('signals', () => {
  const coverage = parseCoverage(fixtureCoverage());

  it('keeps the five families apart', () => {
    expect(signalsOfFamily(coverage.signals, 'population').length).toBeGreaterThan(0);
    expect(signalsOfFamily(coverage.signals, 'activity').length).toBeGreaterThan(0);
    expect(signalsOfFamily(coverage.signals, 'expression').length).toBeGreaterThan(0);
    for (const signal of coverage.signals) {
      expect(signalsOfFamily(coverage.signals, signal.family)).toContain(signal);
    }
  });

  it('reads a count, a ratio and a comparison as three different shapes', () => {
    const count = findSignal(coverage.signals, {
      metric: 'registered_applications',
      windowKind: 'snapshot',
      lens: REGISTRY_SNAPSHOT_LENS,
    });
    const ratio = findSignal(coverage.signals, {
      metric: 'maximum_declared_owner_group_share',
      windowKind: 'snapshot',
      lens: REGISTRY_SNAPSHOT_LENS,
    });
    const comparison = findSignal(coverage.signals, {
      metric: 'queued_message_observations_change',
      windowKind: 'current_vs_previous',
      lens: RAW_LENS,
    });
    expect(count?.measure.kind).toBe('count');
    expect(ratio?.measure.kind).toBe('ratio');
    expect(comparison?.measure.kind).toBe('comparison');
  });

  it('keeps an unavailable signal with its reason rather than dropping it', () => {
    const expression = signalsOfFamily(coverage.signals, 'expression')[0];
    expect(expression?.state).toBe('unavailable');
    expect(expression?.measure.kind).toBe('unavailable');
    expect(expression?.reasonCodes).toContain('expression_source_not_in_capture_contract');
    expect(expression?.derivation.candidateCount).toBeNull();
  });

  it('carries the exclusions behind a count', () => {
    const activity = findSignal(coverage.signals, {
      metric: 'queued_message_observations',
      windowKind: 'current',
      lens: RAW_LENS,
    });
    expect(activity?.derivation.candidateCount).toBe(5);
    expect(activity?.derivation.includedCount).toBe(3);
    expect(activity?.derivation.exclusions[0]?.count).toBe(2);
  });

  it('returns nothing rather than a zero for a signal the Publication lacks', () => {
    expect(findSignal(coverage.signals, {
      metric: 'not_a_metric',
      windowKind: 'current',
      lens: RAW_LENS,
    })).toBeNull();
  });
});

describe('capability contract', () => {
  it('keeps ambiguous separate from unavailable', () => {
    const coverage = parseCoverage(fixtureCoverage());
    const states = new Map(coverage.capabilities.map((entry) => [entry.key, entry.state]));
    expect(states.get('interaction.queued_edge')).toBe('available');
    expect(states.get('interaction.payload')).toBe('unavailable');
    expect(states.get('interaction.row_finality')).toBe('ambiguous');
  });
});

describe('method and developer records', () => {
  it('reads the pinned release', () => {
    const method = parseMethod(fixtureMethod());
    expect(method.config.trailingWindowDays).toBe(14);
    expect(method.release.lockfiles).toHaveLength(1);
    expect(method.release.runtime.node).toBe('v22.23.1');
  });

  it('totals the input pack from its own file list', () => {
    const pack = parseInputPack(fixtureInputPack());
    expect(pack.entryCount).toBe(1);
    expect(pack.totalBytes).toBe(2048);
    expect(pack.files[0]?.url).toContain(FIXTURE_PUBLICATION_ID);
  });

  it('separates a publication schema from a runtime one', () => {
    const schemas = parseSchemaInventory(fixtureSchemaInventory());
    expect(schemas.map((schema) => schema.source)).toEqual(['publication', 'runtime']);
  });
});

describe('editorial records', () => {
  it('binds an Edition to exactly one evidence Publication', () => {
    const edition = parseEdition(fixtureEdition());
    expect(edition.evidencePublicationId).toBe(FIXTURE_PUBLICATION_ID);
    expect(edition.approval.approvedBy).toBe('Fixture Approver');
    for (const ref of edition.evidenceRefs) {
      expect(ref.publicationId).toBe(FIXTURE_PUBLICATION_ID);
    }
  });

  it('pins every evidence link to the Publication the reference names', () => {
    const edition = parseEdition(fixtureEdition());
    const agentRef = edition.evidenceRefs.find((ref) => ref.kind === 'agent');
    expect(agentRef).toBeDefined();
    const target = evidenceRefHref(agentRef as never);
    expect(target).toContain('/agents/');
    expect(target).toContain('publication=' + FIXTURE_PUBLICATION_ID);
  });

  /**
   * The Tape reads a cursor and a limit and nothing else.
   *
   * A link carrying `observation=` would look navigable and land a reader on an
   * unfiltered first page, which is a worse answer than no link. Until a direct
   * path for one observation exists and is tested, the reference is listed with
   * its identifier and is not a link.
   */
  it('does not link an observation reference to a query the Tape ignores', () => {
    const observationRef = {
      kind: 'observation' as const,
      id: FIXTURE_OBSERVATION_ID,
      label: 'The observation the correction names',
      publicationId: FIXTURE_PUBLICATION_ID,
    };
    expect(evidenceRefHref(observationRef as never)).toBeNull();
  });

  it('names the predecessor a correction corrects, not the Publication carrying it', () => {
    const page = parseCorrectionPage({ items: [fixtureCorrection()], next_cursor: null });
    expect(page.items[0]?.targetPublicationId).toBe(FIXTURE_PREDECESSOR_PUBLICATION_ID);
    expect(page.items[0]?.targetPublicationId).not.toBe(FIXTURE_PUBLICATION_ID);
    expect(page.items[0]?.reason).toBe('data_error');
  });
});
