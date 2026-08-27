import { sha256Bytes } from '../capture/files.js';
import { canonicalManifestCoreBytes } from './canonicalize.js';

export function publicationIdentity(manifestCore: unknown): string {
  return 'pub_' + sha256Bytes(canonicalManifestCoreBytes(manifestCore));
}
