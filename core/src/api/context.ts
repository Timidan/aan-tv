import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Value } from '@sinclair/typebox/value';
import type { TSchema, Static } from '@sinclair/typebox';

import { sha256Bytes } from '../capture/files.js';
import { ActivityArtifactSchema, type ActivityArtifact } from '../activity/index.js';
import { SourceCapabilityContractSchema, type SourceCapabilityContract } from '../contracts/index.js';
import { NormalizationArtifactSchema, type NormalizationArtifact } from '../evidence/normalize.js';
import { ExplanationArtifactSchema, type ExplanationArtifact } from '../explanations/types.js';
import { ObservationArtifactSchema, type ObservationArtifact } from '../observations/types.js';
import {
  InputPackSchema,
  ManifestCoreSchema,
  MethodConfigSchema,
  MethodReleaseSchema,
  PortablePathSchema,
  PublicationIdSchema,
  PublicationIndexSchema,
  ReleaseSchema,
  SignatureSchema,
  type InputPack,
  type ManifestCore,
  type MethodConfig,
  type MethodRelease,
  type PublicationIndex,
  type PublicationSignature,
  type Release,
  verifyPublicationDirectory,
  verifyPublicationIndex,
  type TrustedPublicKeys,
} from '../publications/index.js';
import { TraceArtifactSchema, type TraceArtifact } from '../traces/types.js';
import { BoundedLruCache } from './lru.js';
import {
  CorrectionArtifactCollectionSchema,
  EditionArtifactCollectionSchema,
  type CorrectionArtifactCollection,
  type EditionArtifactCollection,
} from '../editorial/types.js';

interface FileEntry {
  path: string;
  sha256: string;
  bytes: number;
}

export interface SelectedPublication {
  publication_id: string;
  publication_path: string;
  manifest: ManifestCore;
  release: Release;
  core_signature: PublicationSignature;
  release_signature: PublicationSignature;
  activity: ActivityArtifact | null;
  normalization: NormalizationArtifact;
  traces: TraceArtifact;
  observations: ObservationArtifact;
  explanations: ExplanationArtifact;
  capabilities: SourceCapabilityContract;
  method_config: MethodConfig;
  method_release: MethodRelease;
  input_pack: InputPack;
  editions: EditionArtifactCollection;
  corrections: CorrectionArtifactCollection;
  files: ReadonlyMap<string, FileEntry>;
}

async function readTypedJson<T extends TSchema>(path: string, schema: T): Promise<Static<T>> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(path, 'utf8')) as unknown;
  } catch {
    throw new Error('Required Publication JSON could not be read');
  }
  if (!Value.Check(schema, value)) {
    throw new Error('Required Publication JSON failed its contract');
  }
  return value as Static<T>;
}

function fileEntries(value: unknown): ReadonlyMap<string, FileEntry> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Publication checksum inventory was invalid');
  }
  const entries = (value as { entries?: unknown }).entries;
  if (!Array.isArray(entries)) throw new Error('Publication checksum inventory was invalid');
  const files = new Map<string, FileEntry>();
  for (const entry of entries) {
    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('Publication checksum entry was invalid');
    }
    const candidate = entry as Partial<FileEntry>;
    if (!Value.Check(PortablePathSchema, candidate.path)
      || typeof candidate.sha256 !== 'string'
      || !/^[a-f0-9]{64}$/.test(candidate.sha256)
      || !Number.isSafeInteger(candidate.bytes)
      || candidate.bytes! < 0
      || files.has(candidate.path!)) {
      throw new Error('Publication checksum entry was invalid');
    }
    files.set(candidate.path!, candidate as FileEntry);
  }
  return files;
}

export class PublicationReader {
  static readonly MAX_VERIFIED_PUBLICATIONS = 8;

  readonly #root: string;
  readonly #trustedPublicKey: TrustedPublicKeys;
  readonly #cache = new BoundedLruCache<string, Promise<SelectedPublication>>(
    PublicationReader.MAX_VERIFIED_PUBLICATIONS,
  );

  constructor(input: { publication_root: string; trusted_public_key: TrustedPublicKeys }) {
    this.#root = resolve(input.publication_root);
    this.#trustedPublicKey = input.trusted_public_key;
  }

  async currentIndex(): Promise<PublicationIndex> {
    const value = await readTypedJson(join(this.#root, 'current.json'), PublicationIndexSchema);
    if (!verifyPublicationIndex({ value, trusted_public_key: this.#trustedPublicKey })) {
      throw new Error('Current Publication index did not verify with the trusted public key');
    }
    return value;
  }

  async select(requestedPublicationId?: string): Promise<SelectedPublication> {
    const publicationId = requestedPublicationId
      ?? (await this.currentIndex()).index.current_publication_id;
    if (!Value.Check(PublicationIdSchema, publicationId)) {
      throw new Error('Requested Publication ID was invalid');
    }
    const existing = this.#cache.get(publicationId);
    if (existing) return existing;
    const loading = this.#load(publicationId).catch((error: unknown) => {
      this.#cache.delete(publicationId);
      throw error;
    });
    this.#cache.set(publicationId, loading);
    return loading;
  }

  async readVerifiedFile(
    selected: SelectedPublication,
    portablePath: string,
  ): Promise<{ bytes: Buffer; entry: FileEntry }> {
    if (!Value.Check(PortablePathSchema, portablePath)) {
      throw new Error('Requested Publication file path was invalid');
    }
    const entry = selected.files.get(portablePath);
    if (!entry) throw new Error('Requested Publication file was not in the verified inventory');
    const bytes = await readFile(join(selected.publication_path, portablePath));
    if (bytes.length !== entry.bytes || sha256Bytes(bytes) !== entry.sha256) {
      throw new Error('Requested Publication file no longer matched its verified inventory');
    }
    return { bytes, entry };
  }

  async #load(publicationId: string): Promise<SelectedPublication> {
    const publicationPath = join(this.#root, publicationId);
    await verifyPublicationDirectory(publicationPath, {
      trusted_public_key: this.#trustedPublicKey,
      expected_publication_id: publicationId,
    });
    const manifest = await readTypedJson(
      join(publicationPath, 'manifest.core.json'),
      ManifestCoreSchema,
    );
    const [
      release,
      coreSignature,
      releaseSignature,
      activity,
      normalization,
      traces,
      observations,
      explanations,
      capabilities,
      methodConfig,
      methodRelease,
      inputPack,
      checksums,
      editions,
      corrections,
    ] = await Promise.all([
      readTypedJson(join(publicationPath, 'release.json'), ReleaseSchema),
      readTypedJson(join(publicationPath, 'signature.json'), SignatureSchema),
      readTypedJson(join(publicationPath, 'release.signature.json'), SignatureSchema),
      manifest.artifacts.activity
        ? readTypedJson(join(publicationPath, 'activity.json'), ActivityArtifactSchema)
        : Promise.resolve(null),
      readTypedJson(join(publicationPath, 'normalization.json'), NormalizationArtifactSchema),
      readTypedJson(join(publicationPath, 'traces.json'), TraceArtifactSchema),
      readTypedJson(join(publicationPath, 'observations.json'), ObservationArtifactSchema),
      readTypedJson(join(publicationPath, 'explanations.json'), ExplanationArtifactSchema),
      readTypedJson(join(publicationPath, 'input-pack', 'capabilities.json'), SourceCapabilityContractSchema),
      readTypedJson(join(publicationPath, 'input-pack', 'method-config.json'), MethodConfigSchema),
      readTypedJson(join(publicationPath, 'input-pack', 'method-release.json'), MethodReleaseSchema),
      readTypedJson(join(publicationPath, 'input-pack', 'checksums.json'), InputPackSchema),
      readFile(join(publicationPath, 'checksums.json'), 'utf8').then((bytes) => JSON.parse(bytes) as unknown),
      manifest.artifacts.editions
        ? readTypedJson(join(publicationPath, 'editions.json'), EditionArtifactCollectionSchema)
        : Promise.resolve({
          schema_version: 1 as const,
          editorial_version: 'editorial-v1' as const,
          editions: [],
        }),
      manifest.artifacts.corrections
        ? readTypedJson(
          join(publicationPath, 'corrections.json'),
          CorrectionArtifactCollectionSchema,
        )
        : Promise.resolve({
          schema_version: 1 as const,
          editorial_version: 'editorial-v1' as const,
          corrections: [],
        }),
    ]);
    return {
      publication_id: publicationId,
      publication_path: publicationPath,
      manifest,
      release,
      core_signature: coreSignature,
      release_signature: releaseSignature,
      activity,
      normalization,
      traces,
      observations,
      explanations,
      capabilities,
      method_config: methodConfig,
      method_release: methodRelease,
      input_pack: inputPack,
      editions,
      corrections,
      files: fileEntries(checksums),
    };
  }
}
