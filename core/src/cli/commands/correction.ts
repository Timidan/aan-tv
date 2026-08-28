import { createPublicKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { PublicationReader } from '../../api/context.js';
import { buildEditorialArtifacts } from '../../editorial/build.js';
import { parseCorrectionJson } from '../../editorial/correction.js';
import {
  assertEditorialEvidenceExists,
  buildEditorialEvidenceIndex,
} from '../../editorial/validate.js';

export interface CliCorrectionValidateInput {
  correction_path: string;
  publication_root: string;
  public_key_path: string;
}

function publicSourcePath(path: string): string {
  const normalized = path.replaceAll('\\', '/');
  const marker = '/editorial/corrections/';
  const offset = normalized.lastIndexOf(marker);
  if (offset < 0) throw new Error('Correction source must be inside editorial/corrections');
  return normalized.slice(offset + 1);
}

export async function validateCorrectionFromCli(input: CliCorrectionValidateInput): Promise<{
  valid: true;
  correction_id: string;
  target_publication_id: string;
  approved_by: string;
  approved_at: string;
  content_sha256: string;
  source_sha256: string;
}> {
  const sourcePath = publicSourcePath(input.correction_path);
  const correction = parseCorrectionJson(
    await readFile(input.correction_path, 'utf8'),
    sourcePath,
  );
  const reader = new PublicationReader({
    publication_root: input.publication_root,
    trusted_public_key: createPublicKey(await readFile(input.public_key_path)),
  });
  const selected = await reader.select(correction.target_publication_id);
  assertEditorialEvidenceExists(
    [correction],
    selected.publication_id,
    buildEditorialEvidenceIndex(selected),
  );
  const artifact = buildEditorialArtifacts([correction]).corrections.corrections[0]!;
  return {
    valid: true,
    correction_id: artifact.correction_id,
    target_publication_id: artifact.target_publication_id,
    approved_by: artifact.approval.approved_by,
    approved_at: artifact.approval.approved_at,
    content_sha256: artifact.approval.content_sha256,
    source_sha256: artifact.source_sha256,
  };
}
