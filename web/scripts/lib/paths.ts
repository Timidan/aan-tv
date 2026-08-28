import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** `web/` */
export const WEB_ROOT = resolve(here, '..', '..');

/** Repository root; the web package reads from it but never writes to it. */
export const REPO_ROOT = resolve(WEB_ROOT, '..');

/** The T09 contract handoff directory. Read-only from this package. */
export const CORE_SCHEMA_DIR = resolve(REPO_ROOT, 'core', 'schemas');

/** Generated client contract output. Never edited by hand. */
export const CONTRACTS_DIR = resolve(WEB_ROOT, 'lib', 'api', 'contracts');
