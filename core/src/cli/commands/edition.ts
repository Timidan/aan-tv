import { createPublicKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { PublicationReader } from '../../api/context.js';
import { buildEditorialArtifacts } from '../../editorial/build.js';
import { parseEditionMarkdown } from '../../editorial/parse.js';
import {
  assertEditorialEvidenceExists,
  buildEditorialEvidenceIndex,
} from '../../editorial/validate.js';

export interface CliEditionValidateInput {
  edition_path: string;
  publication_root: string;
  public_key_path: string;
}

function publicSourcePath(path: string): string {
  const normalized = path.replaceAll('\\', '/');
  const marker = '/editorial/editions/';
  const offset = normalized.lastIndexOf(marker);
  if (offset < 0) throw new Error('Edition source must be inside editorial/editions');
  return normalized.slice(offset + 1);
}

export async function validateEditionFromCli(input: CliEditionValidateInput): Promise<{
  valid: true;
  edition_id: string;
  slug: string;
  evidence_publication_id: string;
  approved_by: string;
  approved_at: string;
  content_sha256: string;
  source_sha256: string;
}> {
  const sourcePath = publicSourcePath(input.edition_path);
  const edition = parseEditionMarkdown(await readFile(input.edition_path, 'utf8'), sourcePath);
  const reader = new PublicationReader({
    publication_root: input.publication_root,
    trusted_public_key: createPublicKey(await readFile(input.public_key_path)),
  });
  const selected = await reader.select(edition.evidence_publication_id);
  assertEditorialEvidenceExists(
    [edition],
    selected.publication_id,
    buildEditorialEvidenceIndex(selected),
  );
  const artifact = buildEditorialArtifacts([edition]).editions.editions[0]!;
  return {
    valid: true,
    edition_id: artifact.edition_id,
    slug: artifact.slug,
    evidence_publication_id: artifact.evidence_publication_id,
    approved_by: artifact.approval.approved_by,
    approved_at: artifact.approval.approved_at,
    content_sha256: artifact.approval.content_sha256,
    source_sha256: artifact.source_sha256,
  };
}
