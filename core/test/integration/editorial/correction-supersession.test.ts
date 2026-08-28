import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { sha256Bytes, writeChecksumInventory } from '../../../src/capture/files.js';
import { canonicalJson } from '../../../src/evidence/canonical.js';
import { editionApprovalContentSha256, parseEditionMarkdown } from '../../../src/editorial/parse.js';
import {
  correctionApprovalContentSha256,
  parseCorrectionJson,
} from '../../../src/editorial/correction.js';
import {
  buildAndPromotePublication,
  canonicalManifestCoreBytes,
  canonicalReleaseBytes,
  publicationIdentity,
  recomputePublication,
  signPublicationBytes,
  verifyPublicationDirectory,
  type ManifestCore,
  type MethodRelease,
  type Release,
} from '../../../src/publications/index.js';
import { createDerivationCapture, programA, programB } from '../../helpers/derivation-fixture.js';
import { createReadServer } from '../../../src/api/server.js';
import { PublicationReader } from '../../../src/api/context.js';

const roots: string[] = [];
const methodSource = Buffer.from('editorial fixture method source');
const methodRelease: MethodRelease = {
  schema_version: 1,
  method_release_version: 'method-release-v1',
  source_commit: '1'.repeat(40),
  source_tree: '2'.repeat(40),
  lockfiles: [{ path: 'pnpm-lock.yaml', sha256: '3'.repeat(64) }],
  runtime: { node: 'v22.23.1', platform: 'linux', architecture: 'x64' },
  build_sha256: sha256Bytes(methodSource),
  source_release: {
    kind: 'embedded',
    path: 'method-source.json',
    sha256: sha256Bytes(methodSource),
  },
};

async function legacyCopy(input: {
  source_path: string;
  publication_root: string;
  private_key: KeyObject;
  public_key: KeyObject;
}): Promise<string> {
  await mkdir(input.publication_root);
  const staging = join(input.publication_root, '.legacy-staging');
  await cp(input.source_path, staging, { recursive: true });
  await Promise.all([
    unlink(join(staging, 'checksums.json')),
    unlink(join(staging, 'editions.json')),
    unlink(join(staging, 'corrections.json')),
    unlink(join(staging, 'schemas', 'editions.schema.json')),
    unlink(join(staging, 'schemas', 'corrections.schema.json')),
  ]);
  const manifest = JSON.parse(
    await readFile(join(staging, 'manifest.core.json'), 'utf8'),
  ) as ManifestCore;
  const { editions: _editions, corrections: _corrections, ...artifacts } = manifest.artifacts;
  void _editions;
  void _corrections;
  const legacyManifest: ManifestCore = { ...manifest, artifacts };
  const coreBytes = canonicalManifestCoreBytes(legacyManifest);
  const publicationId = publicationIdentity(legacyManifest);
  const release = JSON.parse(
    await readFile(join(staging, 'release.json'), 'utf8'),
  ) as Release;
  const legacyRelease: Release = {
    ...release,
    publication_id: publicationId,
    core_sha256: publicationId.slice(4),
  };
  const releaseBytes = canonicalReleaseBytes(legacyRelease);
  await Promise.all([
    writeFile(join(staging, 'manifest.core.json'), coreBytes),
    writeFile(join(staging, 'release.json'), releaseBytes),
    writeFile(join(staging, 'signature.json'), canonicalJson(signPublicationBytes({
      bytes: coreBytes,
      signed_path: 'manifest.core.json',
      publication_id: publicationId,
      key_id: legacyRelease.key_id,
      private_key: input.private_key,
      public_key: input.public_key,
    }))),
    writeFile(join(staging, 'release.signature.json'), canonicalJson(signPublicationBytes({
      bytes: releaseBytes,
      signed_path: 'release.json',
      publication_id: publicationId,
      key_id: legacyRelease.key_id,
      private_key: input.private_key,
      public_key: input.public_key,
    }))),
  ]);
  await writeChecksumInventory(staging);
  const finalPath = join(input.publication_root, publicationId);
  await rename(staging, finalPath);
  await verifyPublicationDirectory(finalPath, {
    trusted_public_key: input.public_key,
    expected_publication_id: publicationId,
  });
  return publicationId;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('publication-bound editorial supersession', () => {
  it('freezes an approved Edition into a successor while preserving predecessor bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'aan-editorial-successor-'));
    roots.push(root);
    const capture = await createDerivationCapture({
      state_root: join(root, 'state'),
      current: [{
        id: 'interaction:edition',
        caller: programA,
        callerHandle: 'alpha',
        callerKind: 'Program',
        callee: programB,
        calleeHandle: 'beta',
        origin: 'program_initiated',
        substrateBlockNumber: 99,
        substrateBlockTs: String(Date.parse('2026-08-20T18:05:15.000Z')),
      }],
    });
    const keys = generateKeyPairSync('ed25519');
    const publicationRoot = join(root, 'publications');
    const common = {
      database_path: capture.database_path,
      attempt_id: capture.attempt_id,
      publication_root: publicationRoot,
      method_config: {
        schema_version: 1 as const,
        method_version: 'aan-tv-method-v1' as const,
        cutoff_at: '2026-08-23T18:05:14.000Z',
        trailing_window_days: 14 as const,
        identity_version: 'identity-v1' as const,
        normalization_version: 'normalization-v1' as const,
        trace_version: 'trace-v1' as const,
        observation_version: 'observation-v1' as const,
        explanation_version: 'explanation-v1' as const,
      },
      method_release: methodRelease,
      method_source: methodSource,
      publisher_id: 'aan-tv',
      key_id: 'editorial-test-key',
      private_key: keys.privateKey,
      public_key: keys.publicKey,
    };
    const predecessor = await buildAndPromotePublication({
      ...common,
      editorial_inputs: [],
      now: () => new Date('2026-08-28T00:00:00.000Z'),
    });
    const legacyRoot = join(root, 'legacy-publications');
    const legacyPublicationId = await legacyCopy({
      source_path: predecessor.publication_path,
      publication_root: legacyRoot,
      private_key: keys.privateKey,
      public_key: keys.publicKey,
    });
    const legacy = await new PublicationReader({
      publication_root: legacyRoot,
      trusted_public_key: keys.publicKey,
    }).select(legacyPublicationId);
    expect(legacy.editions.editions).toEqual([]);
    expect(legacy.corrections.corrections).toEqual([]);
    const predecessorManifest = await readFile(
      join(predecessor.publication_path, 'manifest.core.json'),
    );
    const traces = JSON.parse(
      await readFile(join(predecessor.publication_path, 'traces.json'), 'utf8'),
    ) as { traces: Array<{ trace_id: string }> };
    const traceId = traces.traces[0]!.trace_id;
    const body = '# Edition 0\n\nOne observed trace is present in this bounded window. [[evidence:trace]]\n';
    const content = {
      schema_version: 1 as const,
      slug: 'edition-0',
      title: 'Edition 0',
      summary: 'The first Edition describes one observed trace without judging it.',
      evidence_publication_id: predecessor.publication_id,
      authors: ['editor-01'],
      evidence_refs: [{
        label: 'trace',
        kind: 'trace' as const,
        id: traceId,
        publication_id: predecessor.publication_id,
      }],
      summary_refs: ['trace'],
      body_markdown: body,
    };
    const edition = parseEditionMarkdown([
      '---',
      ...Object.entries({
        ...content,
        body_markdown: undefined,
        approval: {
          approved_by: 'publisher-01',
          approved_at: '2026-08-28T01:00:00.000Z',
          content_sha256: editionApprovalContentSha256(content),
        },
      }).filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
      '---',
      body,
    ].join('\n'), 'editorial/editions/edition-0.md');
    const successor = await buildAndPromotePublication({
      ...common,
      editorial_inputs: [edition],
      predecessor_publication_id: predecessor.publication_id,
      now: () => new Date('2026-08-28T01:00:00.000Z'),
    });

    expect(successor.publication_id).not.toBe(predecessor.publication_id);
    expect(await readFile(join(predecessor.publication_path, 'manifest.core.json')))
      .toEqual(predecessorManifest);
    const successorManifest = JSON.parse(
      await readFile(join(successor.publication_path, 'manifest.core.json'), 'utf8'),
    ) as { predecessor_publication_id: string };
    expect(successorManifest.predecessor_publication_id).toBe(predecessor.publication_id);
    const editions = JSON.parse(
      await readFile(join(successor.publication_path, 'editions.json'), 'utf8'),
    ) as { editions: Array<{
      edition_id: string;
      slug: string;
      evidence_publication_id: string;
    }> };
    expect(editions.editions).toEqual([
      expect.objectContaining({
        slug: 'edition-0',
        evidence_publication_id: predecessor.publication_id,
      }),
    ]);
    const frozenInputs = JSON.parse(
      await readFile(
        join(successor.publication_path, 'input-pack', 'editorial-inputs.json'),
        'utf8',
      ),
    ) as Array<{ source_text: string; source_sha256: string }>;
    expect(frozenInputs).toEqual([
      expect.objectContaining({
        source_text: edition.source_text,
        source_sha256: edition.source_sha256,
      }),
    ]);
    const tamperedEditionLedger = new Database(capture.database_path);
    try {
      tamperedEditionLedger.prepare(
        "update editions set edition_json = '{}' where edition_id = ?",
      ).run(editions.editions[0]!.edition_id);
    } finally {
      tamperedEditionLedger.close();
    }
    await expect(buildAndPromotePublication({
      ...common,
      editorial_inputs: [edition],
      predecessor_publication_id: predecessor.publication_id,
      now: () => new Date('2026-08-28T01:00:00.000Z'),
    })).rejects.toThrow(/Edition ledger conflicted/i);
    const recomputed = await recomputePublication({
      publication_path: successor.publication_path,
      clean_root: join(root, 'recomputed'),
      trusted_public_key: keys.publicKey,
      method_release: methodRelease,
    });
    expect(recomputed.publication_id).toBe(successor.publication_id);

    const successorBytes = await readFile(join(successor.publication_path, 'manifest.core.json'));
    const correctionContent = {
      schema_version: 1 as const,
      input_kind: 'correction' as const,
      target_publication_id: successor.publication_id,
      reason: 'editorial_error' as const,
      summary: 'The successor replaces the prior Edition wording while retaining its bytes.',
      evidence_refs: [{
        label: 'trace',
        kind: 'trace' as const,
        id: traceId,
        publication_id: successor.publication_id,
      }],
      dispute_case_id: null,
    };
    const correction = parseCorrectionJson(JSON.stringify({
      ...correctionContent,
      approval: {
        approved_by: 'publisher-01',
        approved_at: '2026-08-28T02:00:00.000Z',
        content_sha256: correctionApprovalContentSha256(correctionContent),
      },
    }, null, 2) + '\n', 'editorial/corrections/edition-0-wording.json');
    const correctedContent = {
      ...content,
      title: 'Edition 0: corrected',
      summary: 'The corrected Edition describes one bounded trace and preserves prior copy.',
      evidence_publication_id: successor.publication_id,
      evidence_refs: [{
        label: 'trace',
        kind: 'trace' as const,
        id: traceId,
        publication_id: successor.publication_id,
      }],
    };
    const correctedEdition = parseEditionMarkdown([
      '---',
      ...Object.entries({
        ...correctedContent,
        body_markdown: undefined,
        approval: {
          approved_by: 'publisher-01',
          approved_at: '2026-08-28T02:00:00.000Z',
          content_sha256: editionApprovalContentSha256(correctedContent),
        },
      }).filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
      '---',
      body,
    ].join('\n'), 'editorial/editions/edition-0-corrected.md');
    const corrected = await buildAndPromotePublication({
      ...common,
      editorial_inputs: [correctedEdition, correction],
      predecessor_publication_id: successor.publication_id,
      correction_of_publication_id: successor.publication_id,
      now: () => new Date('2026-08-28T02:00:00.000Z'),
    });
    const correctedManifest = JSON.parse(
      await readFile(join(corrected.publication_path, 'manifest.core.json'), 'utf8'),
    ) as { predecessor_publication_id: string; correction_of_publication_id: string };
    expect(correctedManifest).toMatchObject({
      predecessor_publication_id: successor.publication_id,
      correction_of_publication_id: successor.publication_id,
    });
    expect(await readFile(join(successor.publication_path, 'manifest.core.json')))
      .toEqual(successorBytes);
    const correctionArtifacts = JSON.parse(
      await readFile(join(corrected.publication_path, 'corrections.json'), 'utf8'),
    ) as { corrections: Array<{ correction_id: string }> };
    const tamperedCorrectionLedger = new Database(capture.database_path);
    try {
      tamperedCorrectionLedger.prepare(
        "update corrections set correction_json = '{}' where correction_id = ?",
      ).run(correctionArtifacts.corrections[0]!.correction_id);
    } finally {
      tamperedCorrectionLedger.close();
    }
    await expect(buildAndPromotePublication({
      ...common,
      editorial_inputs: [correctedEdition, correction],
      predecessor_publication_id: successor.publication_id,
      correction_of_publication_id: successor.publication_id,
      now: () => new Date('2026-08-28T02:00:00.000Z'),
    })).rejects.toThrow(/Correction ledger conflicted/i);
    const database = new Database(capture.database_path, { readonly: true });
    try {
      expect(database.prepare(
        'select publication_id, evidence_publication_id, slug from editions order by approved_at',
      ).all()).toEqual([{
        publication_id: successor.publication_id,
        evidence_publication_id: predecessor.publication_id,
        slug: 'edition-0',
      }, {
        publication_id: corrected.publication_id,
        evidence_publication_id: successor.publication_id,
        slug: 'edition-0',
      }]);
      expect(database.prepare(
        'select publication_id, target_publication_id, reason from corrections',
      ).get()).toEqual({
        publication_id: corrected.publication_id,
        target_publication_id: successor.publication_id,
        reason: 'editorial_error',
      });
    } finally {
      database.close();
    }
    const server = await createReadServer({
      publication_root: publicationRoot,
      operational_status_path: join(root, 'state', 'operations', 'status.json'),
      trusted_public_key: keys.publicKey,
      public_base_url: 'https://aan.tv',
    });
    try {
      const response = await server.inject({ method: 'GET', url: '/v1/corrections' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({
        publication_id: corrected.publication_id,
        data: {
          items: [{
            target_publication_id: successor.publication_id,
            reason: 'editorial_error',
          }],
        },
      });
    } finally {
      await server.close();
    }
  }, 60_000);
});
