import { cp, mkdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { canonicalManifestCoreBytes } from './canonicalize.js';
import { canonicalJson } from '../evidence/canonical.js';
import { derivePublicationArtifacts } from './export.js';
import { publicationIdentity } from './identity.js';
import type { ManifestCore } from './types.js';
import type { MethodRelease } from './types.js';
import { verifyPublicationDirectory } from './validate.js';
import { syncDirectory, writeDurableFile } from '../capture/files.js';
import type { TrustedPublicKeys } from './trust.js';

export interface PublicationRecomputeResult {
  publication_id: string;
  publication_path: string;
  manifest_core_sha256: string;
  artifact_sha256: Record<string, string>;
  offline: true;
}

export async function recomputePublication(input: {
  publication_path: string;
  clean_root: string;
  trusted_public_key: TrustedPublicKeys;
  method_release: MethodRelease;
}): Promise<PublicationRecomputeResult> {
  const verified = await verifyPublicationDirectory(input.publication_path, {
    trusted_public_key: input.trusted_public_key,
  });
  const capturedMethodRelease = JSON.parse(
    await readFile(join(input.publication_path, 'input-pack', 'method-release.json'), 'utf8'),
  ) as MethodRelease;
  const { runtime: capturedRuntime, ...capturedMethodIdentity } = capturedMethodRelease;
  const { runtime: localRuntime, ...localMethodIdentity } = input.method_release;
  void capturedRuntime;
  void localRuntime;
  if (canonicalJson(capturedMethodIdentity) !== canonicalJson(localMethodIdentity)) {
    throw new Error('Clean-room Method release did not match the pinned publication Method');
  }
  await mkdir(dirname(input.clean_root), { recursive: true });
  await mkdir(input.clean_root);
  const derived = await derivePublicationArtifacts({
    input_pack_path: join(input.publication_path, 'input-pack'),
    clean_path: join(input.clean_root, '.work'),
  });
  const originalCoreBytes = await readFile(join(input.publication_path, 'manifest.core.json'));
  const original = JSON.parse(originalCoreBytes.toString('utf8')) as ManifestCore;
  const normalization = derived.artifacts.normalization;
  const observations = derived.artifacts.observations;
  const recomputed: ManifestCore = {
    schema_version: 1,
    publication_format_version: 'publication-v1',
    method_release_sha256: original.method_release_sha256,
    input_pack_sha256: derived.input_pack_sha256,
    predecessor_publication_id: original.predecessor_publication_id,
    correction_of_publication_id: original.correction_of_publication_id,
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
  const recomputedBytes = canonicalManifestCoreBytes(recomputed);
  const publicationId = publicationIdentity(recomputed);
  if (!Buffer.from(recomputedBytes).equals(originalCoreBytes)
    || publicationId !== verified.publication_id) {
    throw new Error('Clean-room recompute did not reproduce the publication core');
  }

  const publicationPath = join(input.clean_root, publicationId);
  await mkdir(publicationPath);
  await writeDurableFile(join(publicationPath, 'manifest.core.json'), recomputedBytes);
  for (const pointer of Object.values(derived.checksums)) {
    await writeDurableFile(
      join(publicationPath, pointer.path),
      await readFile(join(derived.output_path, pointer.path)),
    );
  }
  await cp(
    join(input.publication_path, 'input-pack'),
    join(publicationPath, 'input-pack'),
    { recursive: true },
  );
  await syncDirectory(publicationPath);
  return {
    publication_id: publicationId,
    publication_path: publicationPath,
    manifest_core_sha256: publicationId.slice(4),
    artifact_sha256: Object.fromEntries(
      Object.entries(derived.checksums).map(([name, pointer]) => [name, pointer.sha256]),
    ),
    offline: true,
  };
}
