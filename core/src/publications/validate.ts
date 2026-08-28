import { createPublicKey, type KeyObject } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';
import type { TSchema } from '@sinclair/typebox';

import { verifyRawCapture } from '../capture/files.js';
import { canonicalJson, contentSha256 } from '../evidence/canonical.js';
import { NormalizationArtifactSchema, type NormalizationArtifact } from '../evidence/normalize.js';
import { ExplanationArtifactSchema, type ExplanationArtifact } from '../explanations/types.js';
import { validateExplanationArtifact } from '../explanations/validator.js';
import { ObservationArtifactSchema, type ObservationArtifact } from '../observations/types.js';
import { TraceArtifactSchema, type TraceArtifact } from '../traces/types.js';
import { buildTraceArtifact } from '../traces/builder.js';
import {
  CorrectionArtifactCollectionSchema,
  EditionArtifactCollectionSchema,
  type CorrectionArtifactCollection,
  type EditionArtifactCollection,
} from '../editorial/types.js';
import { buildEditorialArtifacts } from '../editorial/build.js';
import {
  canonicalManifestCoreBytes,
  canonicalReleaseBytes,
} from './canonicalize.js';
import { publicationIdentity } from './identity.js';
import { verifyInputPack } from './input-pack.js';
import { verifyPublicationSignature } from './sign.js';
import {
  InputPackSchema,
  ManifestCoreSchema,
  PublicationIndexSchema,
  ReleaseSchema,
  SignatureSchema,
  type ManifestCore,
  type PublicationSignature,
  type Release,
} from './types.js';

export interface PublicationVerification {
  valid: true;
  publication_id: string;
  core_sha256: string;
  input_pack_sha256: string;
  artifact_sha256: Record<string, string>;
  publisher_id: string;
  key_id: string;
}

export function validateDerivedArtifactHashes(input: {
  normalization: NormalizationArtifact;
  traces: TraceArtifact;
  observations: ObservationArtifact;
}): void {
  const { input_sha256: normalizationSha, ...normalizationBody } = input.normalization;
  if (contentSha256(normalizationBody) !== normalizationSha) {
    throw new Error('Publication normalization self-hash failed');
  }
  if (canonicalJson(buildTraceArtifact(input.normalization)) !== canonicalJson(input.traces)) {
    throw new Error('Publication trace self-hash or derivation failed');
  }
  const { semantic_sha256: signalsSha, ...signalsBody } = input.observations.signals;
  const { semantic_sha256: networkSha, ...networkBody } = input.observations.network_snapshot;
  const { semantic_sha256: observationSha, ...observationBody } = input.observations;
  if (contentSha256(signalsBody) !== signalsSha
    || contentSha256(networkBody) !== networkSha
    || contentSha256(observationBody) !== observationSha) {
    throw new Error('Publication observation self-hash failed');
  }
}

async function verifyBundledSchemas(publicationPath: string): Promise<void> {
  const expected = new Map<string, TSchema>([
    ['input-pack.schema.json', InputPackSchema],
    ['manifest-core.schema.json', ManifestCoreSchema],
    ['publication-index.schema.json', PublicationIndexSchema],
    ['release.schema.json', ReleaseSchema],
    ['signature.schema.json', SignatureSchema],
    ['normalization.schema.json', NormalizationArtifactSchema],
    ['traces.schema.json', TraceArtifactSchema],
    ['observations.schema.json', ObservationArtifactSchema],
    ['explanations.schema.json', ExplanationArtifactSchema],
  ]);
  for (const [name, schema] of expected) {
    const bytes = await readFile(join(publicationPath, 'schemas', name));
    if (!bytes.equals(Buffer.from(canonicalJson(schema)))) {
      throw new Error('Bundled publication schema did not match Method code: ' + name);
    }
  }
  const editorial = new Map<string, TSchema>([
    ['editions.schema.json', EditionArtifactCollectionSchema],
    ['corrections.schema.json', CorrectionArtifactCollectionSchema],
  ]);
  const present = await Promise.all([...editorial].map(async ([name]) => {
    try {
      await access(join(publicationPath, 'schemas', name));
      return true;
    } catch (error) {
      if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
        return false;
      }
      throw error;
    }
  }));
  if (present.some(Boolean) && !present.every(Boolean)) {
    throw new Error('Bundled publication editorial schema set was incomplete');
  }
  if (present.every(Boolean)) {
    for (const [name, schema] of editorial) {
      const bytes = await readFile(join(publicationPath, 'schemas', name));
      if (!bytes.equals(Buffer.from(canonicalJson(schema)))) {
        throw new Error('Bundled publication schema did not match Method code: ' + name);
      }
    }
  }
}

async function exactCanonicalArtifact<T>(input: {
  publication_path: string;
  manifest: ManifestCore;
  name: string;
  schema: TSchema;
}): Promise<T> {
  const pointer = input.manifest.artifacts[input.name];
  if (!pointer) throw new Error('Core manifest omitted artifact: ' + input.name);
  const bytes = await readFile(join(input.publication_path, pointer.path));
  if ((await import('../capture/files.js')).sha256Bytes(bytes) !== pointer.sha256) {
    throw new Error('Publication artifact checksum mismatch: ' + input.name);
  }
  const value = JSON.parse(bytes.toString('utf8')) as unknown;
  if (!Value.Check(input.schema, value)) {
    throw new Error('Publication artifact failed its public contract: ' + input.name);
  }
  if (!bytes.equals(Buffer.from(canonicalJson(value)))) {
    throw new Error('Publication artifact was not canonical: ' + input.name);
  }
  return value as T;
}

export async function verifyPublicationDirectory(
  path: string,
  options: {
    trusted_public_key: KeyObject;
    expected_publication_id?: string;
  },
): Promise<PublicationVerification> {
  const publicationPath = resolve(path);
  await verifyRawCapture(publicationPath);
  await verifyBundledSchemas(publicationPath);
  const coreBytes = await readFile(join(publicationPath, 'manifest.core.json'));
  const coreValue = JSON.parse(coreBytes.toString('utf8')) as unknown;
  const expectedCoreBytes = canonicalManifestCoreBytes(coreValue);
  if (!coreBytes.equals(expectedCoreBytes)) throw new Error('Core manifest bytes were not canonical');
  const manifest = coreValue as ManifestCore;
  const publicationId = publicationIdentity(manifest);
  if ((options.expected_publication_id ?? basename(publicationPath)) !== publicationId) {
    throw new Error('Publication directory did not match its deterministic identity');
  }

  const releaseBytes = await readFile(join(publicationPath, 'release.json'));
  const releaseValue = JSON.parse(releaseBytes.toString('utf8')) as unknown;
  if (!Value.Check(ReleaseSchema, releaseValue)) throw new Error('Release failed its public contract');
  if (!releaseBytes.equals(canonicalReleaseBytes(releaseValue))) {
    throw new Error('Release bytes were not canonical');
  }
  const release = releaseValue as Release;
  if (release.publication_id !== publicationId) throw new Error('Release publication identity mismatch');

  const coreSignature = JSON.parse(
    await readFile(join(publicationPath, 'signature.json'), 'utf8'),
  ) as unknown;
  const releaseSignature = JSON.parse(
    await readFile(join(publicationPath, 'release.signature.json'), 'utf8'),
  ) as unknown;
  if (!Value.Check(SignatureSchema, coreSignature)
    || !Value.Check(SignatureSchema, releaseSignature)) {
    throw new Error('Publication signature failed its public contract');
  }
  const coreSig = coreSignature as PublicationSignature;
  const releaseSig = releaseSignature as PublicationSignature;
  const trustedKey = options.trusted_public_key.type === 'private'
    ? createPublicKey(options.trusted_public_key)
    : options.trusted_public_key;
  const trustedPublicKey = trustedKey.export({
    type: 'spki',
    format: 'der',
  }).toString('base64');
  if (coreSig.public_key_spki_base64 !== trustedPublicKey
    || releaseSig.public_key_spki_base64 !== trustedPublicKey) {
    throw new Error('Publication signature did not match the trusted public key');
  }
  if (coreSig.signed_path !== 'manifest.core.json'
    || releaseSig.signed_path !== 'release.json'
    || coreSig.publication_id !== publicationId
    || releaseSig.publication_id !== publicationId
    || coreSig.key_id !== release.key_id
    || releaseSig.key_id !== release.key_id
    || coreSig.public_key_spki_base64 !== releaseSig.public_key_spki_base64
    || !verifyPublicationSignature({ bytes: coreBytes, signature: coreSig })
    || !verifyPublicationSignature({ bytes: releaseBytes, signature: releaseSig })) {
    throw new Error('Publication signature verification failed');
  }

  const inputPack = await verifyInputPack(join(publicationPath, 'input-pack'));
  if (inputPack.input_pack_sha256 !== manifest.input_pack_sha256) {
    throw new Error('Core manifest input-pack checksum mismatch');
  }
  const methodReleaseBytes = await readFile(
    join(publicationPath, 'input-pack', 'method-release.json'),
  );
  if ((await import('../capture/files.js')).sha256Bytes(methodReleaseBytes)
    !== manifest.method_release_sha256) {
    throw new Error('Core manifest method-release checksum mismatch');
  }

  const baseNames = ['explanations', 'normalization', 'observations', 'traces'];
  const editorialNames = ['corrections', 'editions', ...baseNames].sort();
  const actualNames = Object.keys(manifest.artifacts).sort();
  const hasBaseSet = JSON.stringify(actualNames) === JSON.stringify(baseNames);
  const hasEditorialSet = JSON.stringify(actualNames) === JSON.stringify(editorialNames);
  if (!hasBaseSet && !hasEditorialSet) {
    throw new Error('Core manifest artifact set was incomplete');
  }
  const normalization = await exactCanonicalArtifact<NormalizationArtifact>({
    publication_path: publicationPath,
    manifest,
    name: 'normalization',
    schema: NormalizationArtifactSchema,
  });
  const traces = await exactCanonicalArtifact<TraceArtifact>({
    publication_path: publicationPath,
    manifest,
    name: 'traces',
    schema: TraceArtifactSchema,
  });
  const observations = await exactCanonicalArtifact<ObservationArtifact>({
    publication_path: publicationPath,
    manifest,
    name: 'observations',
    schema: ObservationArtifactSchema,
  });
  const explanations = await exactCanonicalArtifact<ExplanationArtifact>({
    publication_path: publicationPath,
    manifest,
    name: 'explanations',
    schema: ExplanationArtifactSchema,
  });
  validateDerivedArtifactHashes({ normalization, traces, observations });
  validateExplanationArtifact(explanations);
  const recomputedEditorial = buildEditorialArtifacts(inputPack.editorial_inputs);
  if (hasEditorialSet) {
    const editions = await exactCanonicalArtifact<EditionArtifactCollection>({
      publication_path: publicationPath,
      manifest,
      name: 'editions',
      schema: EditionArtifactCollectionSchema,
    });
    const corrections = await exactCanonicalArtifact<CorrectionArtifactCollection>({
      publication_path: publicationPath,
      manifest,
      name: 'corrections',
      schema: CorrectionArtifactCollectionSchema,
    });
    if (canonicalJson(recomputedEditorial.editions) !== canonicalJson(editions)
      || canonicalJson(recomputedEditorial.corrections) !== canonicalJson(corrections)) {
      throw new Error('Publication editorial artifact derivation failed');
    }
  } else if (recomputedEditorial.editions.editions.length > 0
    || recomputedEditorial.corrections.corrections.length > 0) {
    throw new Error('Legacy Publication omitted non-empty editorial artifacts');
  }

  if (normalization.attempt_id !== inputPack.attempt_id
    || normalization.attempt_id !== manifest.evidence.attempt_id
    || normalization.observed_at !== manifest.evidence.observed_at
    || normalization.evidence_cutoff_block !== manifest.evidence.cutoff_block
    || observations.signals.windows.current.start !== manifest.evidence.window_start
    || observations.signals.windows.current.end !== manifest.evidence.window_end
    || traces.normalization_input_sha256 !== normalization.input_sha256
    || observations.signals.normalization_input_sha256 !== normalization.input_sha256
    || explanations.normalization_input_sha256 !== normalization.input_sha256
    || explanations.trace_semantic_sha256 !== traces.semantic_sha256
    || explanations.observation_semantic_sha256 !== observations.semantic_sha256) {
    throw new Error('Publication artifact referential integrity failed');
  }

  return {
    valid: true,
    publication_id: publicationId,
    core_sha256: publicationId.slice(4),
    input_pack_sha256: inputPack.input_pack_sha256,
    artifact_sha256: Object.fromEntries(
      Object.entries(manifest.artifacts).map(([name, pointer]) => [name, pointer.sha256]),
    ),
    publisher_id: release.publisher_id,
    key_id: release.key_id,
  };
}
