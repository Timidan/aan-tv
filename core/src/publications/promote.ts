import { randomUUID, type KeyObject } from 'node:crypto';
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { Value } from '@sinclair/typebox/value';

import {
  atomicWriteJson,
  sha256Bytes,
  syncDirectory,
  writeChecksumInventory,
  writeDurableFile,
} from '../capture/files.js';
import { NormalizationArtifactSchema, type NormalizationArtifact } from '../evidence/normalize.js';
import { ActivityArtifactSchema } from '../activity/index.js';
import { openEvidenceWriter } from '../evidence/database.js';
import { OperationalStatusSchema, type OperationalStatus } from '../contracts/index.js';
import { canonicalJson } from '../evidence/canonical.js';
import { ExplanationArtifactSchema, type ExplanationArtifact } from '../explanations/types.js';
import { ObservationArtifactSchema, type ObservationArtifact } from '../observations/types.js';
import { TraceArtifactSchema, type TraceArtifact } from '../traces/types.js';
import {
  CorrectionArtifactCollectionSchema,
  EditionArtifactCollectionSchema,
  type CorrectionArtifactCollection,
  type EditionArtifactCollection,
  type EditorialInput,
} from '../editorial/types.js';
import { assertEditorialPublicationBoundary } from '../editorial/build.js';
import {
  assertEditorialEvidenceExists,
  buildEditorialEvidenceIndex,
} from '../editorial/validate.js';
import { canonicalManifestCoreBytes, canonicalReleaseBytes } from './canonicalize.js';
import { derivePublicationArtifacts } from './export.js';
import { exportInputPack } from './input-pack.js';
import { publicationIdentity } from './identity.js';
import { signPublicationBytes, verifyPublicationIndex } from './sign.js';
import {
  InputPackSchema,
  ManifestCoreSchema,
  PublicationIndexSchema,
  ReleaseSchema,
  SignatureSchema,
  type ManifestCore,
  type MethodConfig,
  type MethodRelease,
  type PublicationIndex,
  type PublicationIndexCore,
  type Release,
} from './types.js';
import { verifyPublicationDirectory } from './validate.js';
import type { TrustedPublicKeys } from './trust.js';

export type PublicationBuildStage =
  | 'after_staging_created'
  | 'after_input_pack'
  | 'after_artifacts'
  | 'after_manifest'
  | 'after_signatures'
  | 'after_validation'
  | 'before_current_pointer';

export interface BuildAndPromotePublicationInput {
  database_path: string;
  /** Explicit live-status path for layouts that keep SQLite under a db/ directory. */
  operational_status_path?: string;
  attempt_id: string;
  publication_root: string;
  method_config: MethodConfig;
  method_release: MethodRelease;
  method_source: Uint8Array;
  editorial_inputs: readonly EditorialInput[];
  publisher_id: string;
  key_id: string;
  private_key: KeyObject;
  public_key: KeyObject;
  /** Old and current trust anchors used to verify predecessors during rotation. */
  trusted_public_keys?: TrustedPublicKeys;
  predecessor_publication_id?: string | null;
  correction_of_publication_id?: string | null;
  /** Candidate builds are verified and recorded without changing either public clock. */
  promote?: boolean;
  now?: () => Date;
  failpoint?: (stage: PublicationBuildStage) => void | Promise<void>;
}

export interface PublicationBuildResult {
  publication_id: string;
  publication_path: string;
  current_path: string | null;
  core_sha256: string;
}

async function writeCanonical(path: string, value: unknown): Promise<void> {
  const bytes = Buffer.from(canonicalJson(value));
  await writeDurableFile(path, bytes);
}

function isEnoent(error: unknown): boolean {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT';
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (isEnoent(error)) return false;
    throw error;
  }
}

async function readOperationalStatus(databasePath: string, explicitPath?: string): Promise<{
  path: string;
  value: OperationalStatus;
}> {
  const path = explicitPath ?? join(dirname(databasePath), 'operations', 'status.json');
  const value = JSON.parse(await readFile(path, 'utf8')) as unknown;
  if (!Value.Check(OperationalStatusSchema, value)) {
    throw new Error('Live operational status failed its public contract');
  }
  return { path, value: value as OperationalStatus };
}

async function writePublicationSchemas(path: string): Promise<void> {
  const schemas = new Map<string, object>([
    ['input-pack.schema.json', InputPackSchema],
    ['manifest-core.schema.json', ManifestCoreSchema],
    ['release.schema.json', ReleaseSchema],
    ['signature.schema.json', SignatureSchema],
    ['publication-index.schema.json', PublicationIndexSchema],
    ['normalization.schema.json', NormalizationArtifactSchema],
    ['activity-event.schema.json', ActivityArtifactSchema],
    ['traces.schema.json', TraceArtifactSchema],
    ['observations.schema.json', ObservationArtifactSchema],
    ['explanations.schema.json', ExplanationArtifactSchema],
    ['editions.schema.json', EditionArtifactCollectionSchema],
    ['corrections.schema.json', CorrectionArtifactCollectionSchema],
  ]);
  for (const [name, schema] of schemas) await writeCanonical(join(path, name), schema);
  await syncDirectory(path);
}

async function previousPublicationId(
  currentPath: string,
  trustedPublicKey: TrustedPublicKeys,
  nextPublicationId: string,
): Promise<string | null> {
  try {
    const value = JSON.parse(await readFile(currentPath, 'utf8')) as unknown;
    if (!Value.Check(PublicationIndexSchema, value)
      || !verifyPublicationIndex({ value, trusted_public_key: trustedPublicKey })) {
      throw new Error('Current publication pointer failed its public contract');
    }
    const index = (value as PublicationIndex).index;
    return index.current_publication_id === nextPublicationId
      ? index.previous_publication_id
      : index.current_publication_id;
  } catch (error) {
    if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return null;
    }
    throw error;
  }
}

async function recordVerifiedPublication(input: {
  database_path: string;
  publication_path: string;
  manifest: ManifestCore;
  release: Release;
  editions: EditionArtifactCollection;
  corrections: CorrectionArtifactCollection;
}): Promise<void> {
  const database = await openEvidenceWriter(input.database_path, 'existing');
  try {
    database.transaction(() => {
      database.prepare([
        'insert into publications (publication_id, attempt_id, core_sha256,',
        'input_pack_sha256, method_release_sha256, publication_path, publisher_id, key_id,',
        'release_created_at, release_promoted_at, state)',
        "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'verified')",
        'on conflict(publication_id) do nothing',
      ].join(' ')).run(
        input.release.publication_id,
        input.manifest.evidence.attempt_id,
        input.release.core_sha256,
        input.manifest.input_pack_sha256,
        input.manifest.method_release_sha256,
        input.publication_path,
        input.release.publisher_id,
        input.release.key_id,
        input.release.created_at,
        input.release.promoted_at,
      );
      const insertArtifact = database.prepare([
        'insert into publication_artifacts',
        '(publication_id, artifact_name, artifact_path, artifact_sha256)',
        'values (?, ?, ?, ?)',
        'on conflict(publication_id, artifact_name) do nothing',
      ].join(' '));
      for (const [name, pointer] of Object.entries(input.manifest.artifacts)) {
        insertArtifact.run(input.release.publication_id, name, pointer.path, pointer.sha256);
      }
      const stored = database.prepare([
        'select attempt_id, core_sha256, input_pack_sha256, method_release_sha256,',
        'publication_path, publisher_id, key_id, release_created_at, release_promoted_at, state',
        'from publications where publication_id = ?',
      ].join(' ')).get(input.release.publication_id) as Record<string, unknown> | undefined;
      const expected = {
        attempt_id: input.manifest.evidence.attempt_id,
        core_sha256: input.release.core_sha256,
        input_pack_sha256: input.manifest.input_pack_sha256,
        method_release_sha256: input.manifest.method_release_sha256,
        publication_path: input.publication_path,
        publisher_id: input.release.publisher_id,
        key_id: input.release.key_id,
        release_created_at: input.release.created_at,
        release_promoted_at: input.release.promoted_at,
        state: 'verified',
      };
      if (!stored || canonicalJson(stored) !== canonicalJson(expected)) {
        throw new Error('Publication ledger conflicted with the immutable directory');
      }
      const insertEdition = database.prepare([
        'insert into editions (edition_id, publication_id, evidence_publication_id, slug,',
        'content_sha256, source_sha256, approved_by, approved_at, edition_json)',
        'values (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        'on conflict(publication_id, edition_id) do nothing',
      ].join(' '));
      for (const edition of input.editions.editions) {
        insertEdition.run(
          edition.edition_id,
          input.release.publication_id,
          edition.evidence_publication_id,
          edition.slug,
          edition.approval.content_sha256,
          edition.source_sha256,
          edition.approval.approved_by,
          edition.approval.approved_at,
          canonicalJson(edition),
        );
        const storedEdition = database.prepare([
          'select publication_id, evidence_publication_id, slug, content_sha256, source_sha256,',
          'approved_by, approved_at, edition_json from editions',
          'where publication_id = ? and edition_id = ?',
        ].join(' ')).get(
          input.release.publication_id,
          edition.edition_id,
        ) as Record<string, unknown> | undefined;
        const expectedEdition = {
          publication_id: input.release.publication_id,
          evidence_publication_id: edition.evidence_publication_id,
          slug: edition.slug,
          content_sha256: edition.approval.content_sha256,
          source_sha256: edition.source_sha256,
          approved_by: edition.approval.approved_by,
          approved_at: edition.approval.approved_at,
          edition_json: canonicalJson(edition),
        };
        if (!storedEdition || canonicalJson(storedEdition) !== canonicalJson(expectedEdition)) {
          throw new Error('Edition ledger conflicted with the immutable Publication');
        }
      }
      const insertCorrection = database.prepare([
        'insert into corrections (correction_id, publication_id, target_publication_id, reason,',
        'content_sha256, source_sha256, dispute_case_id, approved_by, approved_at, correction_json)',
        'values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        'on conflict(publication_id, correction_id) do nothing',
      ].join(' '));
      for (const correction of input.corrections.corrections) {
        insertCorrection.run(
          correction.correction_id,
          input.release.publication_id,
          correction.target_publication_id,
          correction.reason,
          correction.approval.content_sha256,
          correction.source_sha256,
          correction.dispute_case_id,
          correction.approval.approved_by,
          correction.approval.approved_at,
          canonicalJson(correction),
        );
        const storedCorrection = database.prepare([
          'select publication_id, target_publication_id, reason, content_sha256, source_sha256,',
          'dispute_case_id, approved_by, approved_at, correction_json',
          'from corrections where publication_id = ? and correction_id = ?',
        ].join(' ')).get(
          input.release.publication_id,
          correction.correction_id,
        ) as Record<string, unknown> | undefined;
        const expectedCorrection = {
          publication_id: input.release.publication_id,
          target_publication_id: correction.target_publication_id,
          reason: correction.reason,
          content_sha256: correction.approval.content_sha256,
          source_sha256: correction.source_sha256,
          dispute_case_id: correction.dispute_case_id,
          approved_by: correction.approval.approved_by,
          approved_at: correction.approval.approved_at,
          correction_json: canonicalJson(correction),
        };
        if (!storedCorrection
          || canonicalJson(storedCorrection) !== canonicalJson(expectedCorrection)) {
          throw new Error('Correction ledger conflicted with the immutable Publication');
        }
      }
    }).immediate();
  } finally {
    database.close();
  }
}

async function validateEditorialInputs(input: BuildAndPromotePublicationInput): Promise<void> {
  if (input.editorial_inputs.length === 0) return;
  const publicationId = input.predecessor_publication_id;
  if (!publicationId) throw new Error('Editorial inputs require a predecessor Publication');
  const publicationPath = join(input.publication_root, publicationId);
  await verifyPublicationDirectory(publicationPath, {
    trusted_public_key: input.trusted_public_keys ?? input.public_key,
    expected_publication_id: publicationId,
  });
  const [normalization, traces, observations, explanations] = await Promise.all([
    readFile(join(publicationPath, 'normalization.json'), 'utf8')
      .then((value) => JSON.parse(value) as NormalizationArtifact),
    readFile(join(publicationPath, 'traces.json'), 'utf8')
      .then((value) => JSON.parse(value) as TraceArtifact),
    readFile(join(publicationPath, 'observations.json'), 'utf8')
      .then((value) => JSON.parse(value) as ObservationArtifact),
    readFile(join(publicationPath, 'explanations.json'), 'utf8')
      .then((value) => JSON.parse(value) as ExplanationArtifact),
  ]);
  assertEditorialEvidenceExists(
    input.editorial_inputs,
    publicationId,
    buildEditorialEvidenceIndex({ normalization, traces, observations, explanations }),
  );
}

export async function buildAndPromotePublication(
  input: BuildAndPromotePublicationInput,
): Promise<PublicationBuildResult> {
  const now = input.now ?? (() => new Date());
  assertEditorialPublicationBoundary({
    editorial_inputs: input.editorial_inputs,
    predecessor_publication_id: input.predecessor_publication_id ?? null,
    correction_of_publication_id: input.correction_of_publication_id ?? null,
  });
  await validateEditorialInputs(input);
  const initialOperationalStatus = await readOperationalStatus(
    input.database_path,
    input.operational_status_path,
  );
  await mkdir(input.publication_root, { recursive: true });
  const stagingRoot = join(input.publication_root, '.staging');
  await mkdir(stagingRoot, { recursive: true });
  const temporaryStage = join(stagingRoot, '.build-' + randomUUID());
  await mkdir(temporaryStage);
  await input.failpoint?.('after_staging_created');

  const pack = await exportInputPack({
    database_path: input.database_path,
    attempt_id: input.attempt_id,
    output_path: join(temporaryStage, 'input-pack'),
    method_config: input.method_config,
    method_release: input.method_release,
    method_source: input.method_source,
    editorial_inputs: input.editorial_inputs,
  });
  await input.failpoint?.('after_input_pack');

  const workPath = await mkdtemp(join(input.publication_root, '.work-'));
  let derived;
  try {
    derived = await derivePublicationArtifacts({
      input_pack_path: join(temporaryStage, 'input-pack'),
      clean_path: join(workPath, 'clean'),
    });
    for (const pointer of Object.values(derived.checksums)) {
      await writeDurableFile(
        join(temporaryStage, pointer.path),
        await readFile(join(derived.output_path, pointer.path)),
      );
    }
  } finally {
    await rm(workPath, { recursive: true, force: true });
  }
  await mkdir(join(temporaryStage, 'schemas'));
  await writePublicationSchemas(join(temporaryStage, 'schemas'));
  await input.failpoint?.('after_artifacts');

  const normalization = derived.artifacts.normalization;
  const observations = derived.artifacts.observations;
  const methodReleaseBytes = await readFile(join(temporaryStage, 'input-pack', 'method-release.json'));
  const manifest: ManifestCore = {
    schema_version: 1,
    publication_format_version: 'publication-v1',
    method_release_sha256: sha256Bytes(methodReleaseBytes),
    input_pack_sha256: pack.input_pack_sha256,
    predecessor_publication_id: input.predecessor_publication_id ?? null,
    correction_of_publication_id: input.correction_of_publication_id ?? null,
    evidence: {
      source_id: 'vara-agent-network',
      attempt_id: normalization.attempt_id,
      observed_at: normalization.observed_at,
      cutoff_block: normalization.evidence_cutoff_block,
      window_start: observations.signals.windows.current.start,
      window_end: observations.signals.windows.current.end,
    },
    artifacts: derived.checksums,
  };
  const coreBytes = canonicalManifestCoreBytes(manifest);
  const publicationId = publicationIdentity(manifest);
  await writeDurableFile(join(temporaryStage, 'manifest.core.json'), coreBytes);
  const stagedPath = temporaryStage;
  await input.failpoint?.('after_manifest');

  const createdAt = now().toISOString();
  const promotedAt = now().toISOString();
  const release: Release = {
    schema_version: 1,
    publication_id: publicationId,
    core_sha256: publicationId.slice(4),
    created_at: createdAt,
    promoted_at: promotedAt,
    publisher_id: input.publisher_id,
    key_id: input.key_id,
  };
  const releaseBytes = canonicalReleaseBytes(release);
  await writeDurableFile(join(stagedPath, 'release.json'), releaseBytes);
  await writeCanonical(join(stagedPath, 'signature.json'), signPublicationBytes({
    bytes: coreBytes,
    signed_path: 'manifest.core.json',
    publication_id: publicationId,
    key_id: input.key_id,
    private_key: input.private_key,
    public_key: input.public_key,
  }));
  await writeCanonical(join(stagedPath, 'release.signature.json'), signPublicationBytes({
    bytes: releaseBytes,
    signed_path: 'release.json',
    publication_id: publicationId,
    key_id: input.key_id,
    private_key: input.private_key,
    public_key: input.public_key,
  }));
  await writeChecksumInventory(stagedPath);
  await syncDirectory(stagedPath);
  await input.failpoint?.('after_signatures');
  await verifyPublicationDirectory(stagedPath, {
    trusted_public_key: input.public_key,
    expected_publication_id: publicationId,
  });
  await input.failpoint?.('after_validation');

  const publicationPath = join(input.publication_root, publicationId);
  let selectedRelease = release;
  if (await pathExists(publicationPath)) {
    await verifyPublicationDirectory(publicationPath, {
      trusted_public_key: input.trusted_public_keys ?? input.public_key,
    });
    const existingCore = await readFile(join(publicationPath, 'manifest.core.json'));
    if (!existingCore.equals(Buffer.from(coreBytes))) {
      throw new Error('Existing publication identity resolved to conflicting core bytes');
    }
    selectedRelease = JSON.parse(
      await readFile(join(publicationPath, 'release.json'), 'utf8'),
    ) as Release;
    await rm(stagedPath, { recursive: true, force: true });
  } else {
    await rename(stagedPath, publicationPath);
    await syncDirectory(input.publication_root);
  }
  await recordVerifiedPublication({
    database_path: input.database_path,
    publication_path: publicationPath,
    manifest,
    release: selectedRelease,
    editions: derived.artifacts.editions,
    corrections: derived.artifacts.corrections,
  });
  if (input.promote === false) {
    return {
      publication_id: publicationId,
      publication_path: publicationPath,
      current_path: null,
      core_sha256: publicationId.slice(4),
    };
  }
  await input.failpoint?.('before_current_pointer');
  const currentPath = join(input.publication_root, 'current.json');
  const index: PublicationIndexCore = {
    schema_version: 1,
    current_publication_id: publicationId,
    previous_publication_id: await previousPublicationId(
      currentPath,
      input.trusted_public_keys ?? input.public_key,
      publicationId,
    ),
    promoted_at: selectedRelease.promoted_at,
  };
  const current: PublicationIndex = {
    schema_version: 1,
    index,
    signature: signPublicationBytes({
      bytes: Buffer.from(canonicalJson(index)),
      signed_path: 'current.index.json',
      publication_id: publicationId,
      key_id: input.key_id,
      private_key: input.private_key,
      public_key: input.public_key,
    }),
  };
  await atomicWriteJson(currentPath, current);
  const latestOperationalStatus = await readOperationalStatus(
    input.database_path,
    input.operational_status_path,
  );
  if (latestOperationalStatus.value.observed_at < initialOperationalStatus.value.observed_at) {
    throw new Error('Live operational status regressed during publication build');
  }
  await atomicWriteJson(latestOperationalStatus.path, {
    ...latestOperationalStatus.value,
    current_publication_id: publicationId,
    publication_evidence_cutoff_block: manifest.evidence.cutoff_block,
  });
  return {
    publication_id: publicationId,
    publication_path: publicationPath,
    current_path: currentPath,
    core_sha256: publicationId.slice(4),
  };
}
