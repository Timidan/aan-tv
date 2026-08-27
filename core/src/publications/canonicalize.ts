import { Value } from '@sinclair/typebox/value';

import { canonicalJson } from '../evidence/canonical.js';
import {
  ManifestCoreSchema,
  ReleaseSchema,
  type ManifestCore,
  type Release,
} from './types.js';

const OPERATIONAL_CORE_FIELDS = new Set([
  'publication_id',
  'created_at',
  'promoted_at',
  'publisher',
  'publisher_id',
  'key_id',
  'signature',
]);

function rejectOperationalFields(value: unknown): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
  for (const key of Object.keys(value)) {
    if (OPERATIONAL_CORE_FIELDS.has(key)) {
      throw new Error('Core manifest contained operational field: ' + key);
    }
  }
}

export function canonicalManifestCoreBytes(value: unknown): Uint8Array {
  rejectOperationalFields(value);
  if (!Value.Check(ManifestCoreSchema, value)) {
    throw new Error('Core manifest failed its public contract');
  }
  return Buffer.from(canonicalJson(value));
}

export function parseManifestCore(value: unknown): ManifestCore {
  canonicalManifestCoreBytes(value);
  return value as ManifestCore;
}

export function canonicalReleaseBytes(value: unknown): Uint8Array {
  if (!Value.Check(ReleaseSchema, value)) {
    throw new Error('Publication release failed its public contract');
  }
  const release = value as Release;
  if (release.publication_id.slice(4) !== release.core_sha256) {
    throw new Error('Publication release did not name its core hash');
  }
  if (release.promoted_at < release.created_at) {
    throw new Error('Publication promotion preceded creation');
  }
  return Buffer.from(canonicalJson(release));
}
