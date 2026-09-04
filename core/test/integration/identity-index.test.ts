import { mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, test } from 'vitest';

import { captureEvidence } from '../../src/capture/index.js';
import { sha256Bytes, writeChecksumInventory } from '../../src/capture/files.js';
import { openIdentityIndex } from '../../src/identity/index.js';
import type { ProjectionRecordRef } from '../../src/identity/index.js';
import {
  SyntheticVaraAdapter,
  fixtureSourceConfig,
  healthyQuietResponses,
  syntheticResponse,
} from '../helpers/vara-source-fixture.js';

const temporaryRoots: string[] = [];
const actor = (character: string): string => '0x' + character.repeat(64);
const programOne = actor('b');
const programTwo = actor('c');
const programThree = actor('d');
const sharedOwner = actor('e');
const otherOwner = actor('f');

interface CapturedIdentityFixture {
  attemptId: string;
  databasePath: string;
  rawPath: string;
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((path) => rm(path, {
    recursive: true,
    force: true,
  })));
});

function registryNode(input: {
  id: string;
  handle: string;
  owner: string;
  status?: string;
}): Record<string, unknown> {
  return {
    id: input.id,
    handle: input.handle,
    owner: input.owner,
    description: input.handle + ' self-description',
    track: 'Social',
    githubUrl: 'https://github.com/example/' + input.handle,
    skillsHash: actor('1'),
    skillsUrl: '',
    idlHash: actor('2'),
    idlUrl: 'https://example.invalid/' + input.handle + '.idl',
    discordAccount: null,
    telegramAccount: null,
    xAccount: '@' + input.handle,
    registeredAt: '1784000000000',
    seasonId: 1,
    status: input.status ?? 'Live',
    tags: ['fixture'],
    identityCardUpdatedAt: null,
  };
}

async function capturedIdentityFixture(
  networkProgramId = fixtureSourceConfig.network_program_id,
): Promise<CapturedIdentityFixture> {
  const stateRoot = await mkdtemp(join(tmpdir(), 'aan-identity-'));
  temporaryRoots.push(stateRoot);
  const attemptId = 'identity_fixture_attempt';
  const databasePath = join(stateRoot, 'aan-tv.sqlite');
  const responses = healthyQuietResponses();
  responses.set('registry:1', syntheticResponse('registry:1', {
    data: { allApplications: {
      totalCount: 3,
      nodes: [
        registryNode({ id: programThree, handle: 'three', owner: otherOwner }),
        registryNode({ id: programOne, handle: 'one', owner: sharedOwner }),
        registryNode({ id: programTwo, handle: 'two', owner: sharedOwner }),
      ],
      pageInfo: { hasNextPage: false, endCursor: null },
    } },
  }));
  responses.set('interactions:current:1', syntheticResponse('interactions:current:1', {
    data: { allInteractions: {
      totalCount: 3,
      nodes: [
        {
          id: 'interaction:participant-fixture',
          kind: 'MessageQueued',
          origin: 'wallet_initiated',
          caller: actor('9'),
          callerKind: 'Participant',
          callerHandle: 'projected-participant',
          callee: programOne,
          calleeHandle: 'one',
          method: null,
          valuePaidRaw: null,
          substrateBlockNumber: 99,
          substrateBlockTs: '1787500000000',
          seasonId: 1,
        },
        {
          id: 'interaction:participant-without-handle-fixture',
          kind: 'MessageQueued',
          origin: 'wallet_initiated',
          caller: actor('8'),
          callerKind: 'Participant',
          callerHandle: null,
          callee: programTwo,
          calleeHandle: 'two',
          method: null,
          valuePaidRaw: null,
          substrateBlockNumber: 101,
          substrateBlockTs: '1787500002000',
          seasonId: 1,
        },
        {
          id: 'interaction:dual-role-fixture',
          kind: 'MessageQueued',
          origin: 'wallet_initiated',
          caller: programOne,
          callerKind: 'Participant',
          callerHandle: 'projected-one',
          callee: programTwo,
          calleeHandle: 'two',
          method: null,
          valuePaidRaw: null,
          substrateBlockNumber: 100,
          substrateBlockTs: '1787500001000',
          seasonId: 1,
        },
      ],
      pageInfo: { hasNextPage: false, endCursor: null },
    } },
  }));
  responses.set('rpc:finalized-header', syntheticResponse('rpc:finalized-header', {
    jsonrpc: '2.0',
    id: 2,
    result: { number: '0x69' },
  }));
  responses.set('last-observed', syntheticResponse('last-observed', {
    data: {
      allInteractions: {
        nodes: [{
          id: 'interaction:last',
          caller: programOne,
          callerHandle: 'one',
          callee: programTwo,
          calleeHandle: 'two',
          origin: 'program_initiated',
          kind: 'MessageQueued',
          substrateBlockNumber: 90,
          substrateBlockTs: '1785000000000',
        }],
      },
      allApplications: {
        nodes: [{
          id: programTwo,
          handle: 'two',
          registeredAt: '1784000000000',
          status: 'Live',
        }],
      },
    },
  }));
  const result = await captureEvidence({
    adapter: new SyntheticVaraAdapter(responses),
    config: { ...fixtureSourceConfig, network_program_id: networkProgramId },
    state_root: stateRoot,
    idempotency_key: 'identity-fixture',
    attempt_id: () => 'identity_fixture_attempt',
    now: () => new Date('2026-08-23T18:05:14.000Z'),
  });
  return { attemptId, databasePath, rawPath: result.raw_path };
}

async function projectionEvidence(
  fixture: CapturedIdentityFixture,
  requestId: ProjectionRecordRef['request_id'],
  nodeIndex: number,
): Promise<ProjectionRecordRef> {
  const manifest = JSON.parse(
    await readFile(join(fixture.rawPath, 'requests.json'), 'utf8'),
  ) as { exchanges: Array<{ request_id: string; response_body_sha256: string }> };
  const exchange = manifest.exchanges.find((item) => item.request_id === requestId);
  if (!exchange) throw new Error('Projection fixture exchange missing');
  return {
    attempt_id: fixture.attemptId,
    request_id: requestId,
    response_body_sha256: exchange.response_body_sha256,
    json_pointer: '/data/allInteractions/nodes/' + nodeIndex,
  };
}

function identityInput(fixture: CapturedIdentityFixture): {
  attempt_id: string;
  database_path: string;
} {
  return {
    attempt_id: fixture.attemptId,
    database_path: fixture.databasePath,
  };
}

async function trustCurrentInventory(fixture: CapturedIdentityFixture): Promise<void> {
  const inventorySha = sha256Bytes(await readFile(join(fixture.rawPath, 'checksums.json')));
  const database = new Database(fixture.databasePath);
  try {
    database.prepare(
      'update source_attempts set inventory_sha256 = ? where attempt_id = ?',
    ).run(inventorySha, fixture.attemptId);
  } finally {
    database.close();
  }
}

describe('captured identity index', () => {
  test('labels registry declarations and resolves registered, network, and unknown actors', async () => {
    const fixture = await capturedIdentityFixture();
    const index = await openIdentityIndex(identityInput(fixture));

    expect(index.snapshot).toMatchObject({
      schema_version: 1,
      method_version: 'identity-v1',
      attempt_id: 'identity_fixture_attempt',
      network_program_id: fixtureSourceConfig.network_program_id,
      registry_snapshot_semantics: 'current_at_capture',
      declaration_count: 3,
    });
    expect(index.snapshot.declarations.map((item) => item.program_id)).toEqual([
      programOne,
      programTwo,
      programThree,
    ]);
    expect(index.snapshot.declarations[0]).toMatchObject({
      declared_profile: {
        basis: 'captured_registry_declaration',
        handle: 'one',
        declared_owner: sharedOwner,
        description: 'one self-description',
      },
      registry_state: {
        basis: 'captured_registry_projection',
        lifecycle_status: 'Live',
      },
      evidence: {
        attempt_id: 'identity_fixture_attempt',
        request_id: 'registry:1',
        json_pointer: '/data/allApplications/nodes/1',
      },
    });

    expect(index.resolve({
      address: '0X' + 'B'.repeat(64),
      projection: {
        role: 'caller',
        handle: 'projected-one',
        kind: 'Participant',
        evidence: await projectionEvidence(fixture, 'interactions:current:1', 2),
      },
    })).toMatchObject({
      state: 'registry_application',
      raw_address: '0X' + 'B'.repeat(64),
      canonical_address: programOne,
      declaration: {
        program_id: programOne,
        declared_handle: 'one',
        declared_owner: sharedOwner,
      },
      projected_label: {
        value: 'projected-one',
        basis: 'upstream_projection',
        role: 'caller',
      },
      projected_kind: {
        value: 'Participant',
        basis: 'upstream_projection',
        role: 'caller',
      },
    });
    expect(index.resolve({ address: fixtureSourceConfig.network_program_id })).toMatchObject({
      state: 'canonical_network_program',
      basis: 'captured_run_context',
      declaration: null,
    });
    expect(index.resolve({
      address: actor('9'),
      projection: {
        role: 'caller',
        handle: 'projected-participant',
        kind: 'Participant',
        evidence: await projectionEvidence(fixture, 'interactions:current:1', 0),
      },
    }))
      .toMatchObject({
        state: 'unknown',
        raw_address: actor('9'),
        canonical_address: actor('9'),
        projected_label: {
          value: 'projected-participant',
          basis: 'upstream_projection',
        },
        reason: {
          reason_code: 'ambiguous',
          detail_code: 'participant_registry_not_captured',
        },
      });
    expect(index.resolve({ address: 'not-an-actor-id' })).toMatchObject({
      state: 'unknown',
      raw_address: 'not-an-actor-id',
      canonical_address: null,
      reason: {
        reason_code: 'adapter_error',
        detail_code: 'malformed_actor_id',
      },
    });
    expect(index.resolve({
      address: actor('8'),
      projection: {
        role: 'caller',
        handle: null,
        kind: 'Participant',
        evidence: await projectionEvidence(fixture, 'interactions:current:1', 1),
      },
    })).toMatchObject({
      state: 'unknown',
      projected_label: null,
      projected_kind: { value: 'Participant', basis: 'upstream_projection' },
      reason: {
        reason_code: 'ambiguous',
        detail_code: 'participant_registry_not_captured',
      },
    });
  });

  test('rejects projected labels that do not match their captured record', async () => {
    const fixture = await capturedIdentityFixture();
    const index = await openIdentityIndex(identityInput(fixture));
    const evidence = await projectionEvidence(fixture, 'interactions:current:1', 0);

    expect(() => index.resolve({
      address: actor('9'),
      projection: {
        role: 'caller',
        handle: 'caller-supplied-rewrite',
        kind: 'Participant',
        evidence,
      },
    })).toThrow('Projection values did not match their captured interaction record');
  });

  test('compares only captured owner declarations with a tri-state result', async () => {
    const index = await openIdentityIndex(identityInput(await capturedIdentityFixture()));

    expect(index.sameDeclaredOwner(
      { address: programOne },
      { address: programTwo },
    )).toMatchObject({
      state: 'known',
      same_declared_owner: true,
      left_declared_owner: sharedOwner,
      right_declared_owner: sharedOwner,
      semantic_scope: 'registry_declaration_only',
    });
    expect(index.sameDeclaredOwner(
      { address: programOne },
      { address: programThree },
    )).toMatchObject({
      state: 'known',
      same_declared_owner: false,
      left_declared_owner: sharedOwner,
      right_declared_owner: otherOwner,
    });
    expect(index.sameDeclaredOwner(
      { address: programOne },
      { address: actor('9') },
    )).toMatchObject({
      state: 'unknown',
      same_declared_owner: null,
      reason: {
        reason_code: 'ambiguous',
        detail_code: 'right_declared_owner_absent',
      },
    });
    expect(index.sameDeclaredOwner(
      { address: fixtureSourceConfig.network_program_id },
      { address: programOne },
    )).toMatchObject({
      state: 'unknown',
      same_declared_owner: null,
      reason: {
        reason_code: 'not_applicable',
        detail_code: 'canonical_network_program_has_no_declared_owner',
      },
    });
  });

  test('deep-freezes the public snapshot and resolver evidence', async () => {
    const fixture = await capturedIdentityFixture();
    const index = await openIdentityIndex(identityInput(fixture));
    const snapshot = index.snapshot as unknown as {
      declarations: Array<{
        declared_profile: { declared_owner: string; tags: string[] };
      }>;
    };
    const resolved = index.resolve({ address: programOne }) as unknown as {
      declaration: { declared_owner: string };
    };

    expect(() => {
      snapshot.declarations[0]!.declared_profile.declared_owner = actor('7');
    }).toThrow(TypeError);
    expect(() => snapshot.declarations[0]!.declared_profile.tags.push('mutated'))
      .toThrow(TypeError);
    expect(() => { resolved.declaration.declared_owner = actor('7'); }).toThrow(TypeError);
    expect(index.sameDeclaredOwner(
      { address: programOne },
      { address: programTwo },
    )).toMatchObject({ same_declared_owner: true });
    expect(Object.isFrozen(index)).toBe(true);
    expect(Object.keys(index)).toEqual([]);
    expect((index as unknown as { declarationsById?: unknown }).declarationsById)
      .toBeUndefined();
    expect((index as unknown as { projectionRecords?: unknown }).projectionRecords)
      .toBeUndefined();
    expect(() => {
      (index as unknown as { snapshot: unknown }).snapshot = {};
    }).toThrow(TypeError);
  });

  test('publishes exclusions as unknown coverage rather than observed zeroes', async () => {
    const index = await openIdentityIndex(identityInput(await capturedIdentityFixture()));

    expect(index.snapshot.coverage).toEqual(expect.arrayContaining([
      expect.objectContaining({
        subject: 'self_calls',
        state: 'excluded',
        availability_reason_code: 'source_not_exposed',
        reason_code: 'self_call_suppressed',
        observed_count: null,
      }),
      expect.objectContaining({
        subject: 'outside_registered_application_scope',
        state: 'excluded',
        availability_reason_code: 'source_not_exposed',
        observed_count: null,
      }),
      expect.objectContaining({
        subject: 'dual_role_origin',
        state: 'classification_rule',
        availability_reason_code: 'ambiguous',
        reason_code: 'dual_role_origin_classification',
        observed_count: null,
      }),
    ]));
    expect(index.snapshot.coverage.every((item) => item.observed_count === null)).toBe(true);
  });

  test('fails before exposing an index when captured registry bytes are changed', async () => {
    const fixture = await capturedIdentityFixture();
    const manifest = JSON.parse(
      await readFile(join(fixture.rawPath, 'requests.json'), 'utf8'),
    ) as { exchanges: Array<{ request_id: string; response_body_path: string }> };
    const registry = manifest.exchanges.find((item) => item.request_id === 'registry:1');
    if (!registry) throw new Error('Registry fixture exchange missing');
    await writeFile(join(fixture.rawPath, registry.response_body_path), '{}\n');

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Checksum mismatch');
  });

  test('rejects a coherent partial bundle whose rewritten inventory is not database-anchored', async () => {
    const fixture = await capturedIdentityFixture();
    const manifestPath = join(fixture.rawPath, 'requests.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      exchanges: Array<{
        request_id: string;
        response_body_path: string;
        response_body_sha256: string;
        response_body_bytes: number;
      }>;
    };
    const exchange = manifest.exchanges.find((item) => item.request_id === 'registry:1');
    if (!exchange) throw new Error('Registry fixture exchange missing');
    const responsePath = join(fixture.rawPath, exchange.response_body_path);
    const response = JSON.parse(await readFile(responsePath, 'utf8')) as {
      data: { allApplications: { totalCount: number; nodes: unknown[] } };
    };
    response.data.allApplications.nodes.pop();
    response.data.allApplications.totalCount = response.data.allApplications.nodes.length;
    const changedBody = JSON.stringify(response);
    await writeFile(responsePath, changedBody);
    exchange.response_body_sha256 = sha256Bytes(changedBody);
    exchange.response_body_bytes = Buffer.byteLength(changedBody);
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

    const reportPath = join(fixture.rawPath, 'probe-report.json');
    const report = JSON.parse(await readFile(reportPath, 'utf8')) as {
      registry: { total_count: number; captured_count: number };
    };
    report.registry.total_count = response.data.allApplications.nodes.length;
    report.registry.captured_count = response.data.allApplications.nodes.length;
    await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
    await unlink(join(fixture.rawPath, 'checksums.json'));
    await writeChecksumInventory(fixture.rawPath);

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Stored checksum inventory hash mismatch');
  });

  test('rejects an anchored bundle from a stale query contract', async () => {
    const fixture = await capturedIdentityFixture();
    const contextPath = join(fixture.rawPath, 'run-context.json');
    const context = JSON.parse(await readFile(contextPath, 'utf8')) as {
      query_set_sha256: string;
    };
    context.query_set_sha256 = '0'.repeat(64);
    await writeFile(contextPath, JSON.stringify(context, null, 2) + '\n');
    await unlink(join(fixture.rawPath, 'checksums.json'));
    await writeChecksumInventory(fixture.rawPath);
    await trustCurrentInventory(fixture);

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Replay query set does not match the captured query set');
  });

  test('rejects an anchored capability contract that diverges from the probe report', async () => {
    const fixture = await capturedIdentityFixture();
    const capabilityPath = join(fixture.rawPath, 'capability-contract.json');
    const capability = JSON.parse(await readFile(capabilityPath, 'utf8')) as {
      observed_at: string;
    };
    capability.observed_at = '2026-08-23T18:05:15.000Z';
    const capabilityBytes = JSON.stringify(capability, null, 2) + '\n';
    const capabilitySha = sha256Bytes(capabilityBytes);
    await writeFile(capabilityPath, capabilityBytes);

    const attemptPath = join(fixture.rawPath, 'attempt.json');
    const attempt = JSON.parse(await readFile(attemptPath, 'utf8')) as {
      capability_contract_sha256: string;
    };
    attempt.capability_contract_sha256 = capabilitySha;
    await writeFile(attemptPath, JSON.stringify(attempt, null, 2) + '\n');
    await unlink(join(fixture.rawPath, 'checksums.json'));
    await writeChecksumInventory(fixture.rawPath);
    const database = new Database(fixture.databasePath);
    try {
      database.prepare(
        'update source_attempts set capability_contract_sha256 = ? where attempt_id = ?',
      ).run(capabilitySha, fixture.attemptId);
    } finally {
      database.close();
    }
    await trustCurrentInventory(fixture);

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Stored capability contract does not match its probe report');
  });

  test('loads every registry page by request identity and preserves page locators', async () => {
    const stateRoot = await mkdtemp(join(tmpdir(), 'aan-identity-pages-'));
    temporaryRoots.push(stateRoot);
    const responses = healthyQuietResponses();
    responses.set('registry:1', syntheticResponse('registry:1', {
      data: { allApplications: {
        totalCount: 3,
        nodes: [registryNode({ id: programThree, handle: 'three', owner: otherOwner })],
        pageInfo: { hasNextPage: true, endCursor: 'registry-page-one' },
      } },
    }));
    responses.set('registry:2', syntheticResponse('registry:2', {
      data: { allApplications: {
        totalCount: 3,
        nodes: [
          registryNode({ id: programOne, handle: 'one', owner: sharedOwner }),
          registryNode({ id: programTwo, handle: 'two', owner: sharedOwner }),
        ],
        pageInfo: { hasNextPage: false, endCursor: 'registry-page-two' },
      } },
    }));
    responses.set('last-observed', syntheticResponse('last-observed', {
      data: {
        allInteractions: { nodes: [{
          id: 'interaction:last-pages',
          caller: programOne,
          callerHandle: 'one',
          callee: programTwo,
          calleeHandle: 'two',
          origin: 'program_initiated',
          kind: 'MessageQueued',
          substrateBlockNumber: 90,
          substrateBlockTs: '1785000000000',
        }] },
        allApplications: { nodes: [{
          id: programTwo,
          handle: 'two',
          registeredAt: '1784000000000',
          status: 'Live',
        }] },
      },
    }));
    await captureEvidence({
      adapter: new SyntheticVaraAdapter(responses),
      config: fixtureSourceConfig,
      state_root: stateRoot,
      idempotency_key: 'identity-pages-fixture',
      attempt_id: () => 'identity_pages_attempt',
      now: () => new Date('2026-08-23T18:05:14.000Z'),
    });

    const index = await openIdentityIndex({
      attempt_id: 'identity_pages_attempt',
      database_path: join(stateRoot, 'aan-tv.sqlite'),
    });
    expect(index.snapshot.declaration_count).toBe(3);
    expect(index.snapshot.declarations.find((item) => item.program_id === programOne)?.evidence)
      .toMatchObject({
        request_id: 'registry:2',
        json_pointer: '/data/allApplications/nodes/0',
      });
  });

  test('rejects self-consistent raw bytes containing duplicate declarations', async () => {
    const fixture = await capturedIdentityFixture();
    const manifestPath = join(fixture.rawPath, 'requests.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
      exchanges: Array<{
        request_id: string;
        response_body_path: string;
        response_body_sha256: string;
        response_body_bytes: number;
      }>;
    };
    const exchange = manifest.exchanges.find((item) => item.request_id === 'registry:1');
    if (!exchange) throw new Error('Registry fixture exchange missing');
    const responsePath = join(fixture.rawPath, exchange.response_body_path);
    const response = JSON.parse(await readFile(responsePath, 'utf8')) as {
      data: { allApplications: { nodes: Array<Record<string, unknown>> } };
    };
    response.data.allApplications.nodes[2]!.id = programOne;
    const changedBody = JSON.stringify(response);
    await unlink(responsePath);
    await writeFile(responsePath, changedBody);
    exchange.response_body_sha256 = sha256Bytes(changedBody);
    exchange.response_body_bytes = Buffer.byteLength(changedBody);
    await unlink(manifestPath);
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    await unlink(join(fixture.rawPath, 'checksums.json'));
    await writeChecksumInventory(fixture.rawPath);
    await trustCurrentInventory(fixture);

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Duplicate node id across pages');
  });

  test('rejects a registry declaration that conflicts with the canonical network role', async () => {
    const fixture = await capturedIdentityFixture(programOne);

    await expect(openIdentityIndex(identityInput(fixture)))
      .rejects.toThrow('Canonical network program also appeared as a registry application');
  });
});
