import { execFile } from 'node:child_process';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';

import { sha256Bytes } from '../../capture/files.js';
import { canonicalJson, compareText } from '../../evidence/canonical.js';
import { openEvidenceReader } from '../../evidence/database.js';
import {
  buildAndPromotePublication,
  loadTrustedPublicKeys,
  type MethodConfig,
  type MethodRelease,
} from '../../publications/index.js';
import { parseEditionMarkdown } from '../../editorial/parse.js';
import { parseCorrectionJson } from '../../editorial/correction.js';
import type { EditorialInput } from '../../editorial/types.js';

const execFileAsync = promisify(execFile);

export interface CliPublicationBuildInput {
  database_path: string;
  operational_status_path?: string;
  attempt_id: string;
  publication_root: string;
  private_key_path: string;
  key_id: string;
  publisher_id: string;
  editorial_root?: string;
  predecessor_publication_id?: string;
  correction_of_publication_id?: string;
  promote?: boolean;
  trusted_public_keys_path?: string;
}

async function editorialFiles(path: string, suffix: string): Promise<string[]> {
  try {
    return (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
      .map((entry) => entry.name)
      .sort(compareText);
  } catch (error) {
    if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function loadEditorialInputs(root: string | undefined): Promise<EditorialInput[]> {
  if (!root) return [];
  const editions = await editorialFiles(join(root, 'editions'), '.md');
  const corrections = await editorialFiles(join(root, 'corrections'), '.json');
  return [
    ...await Promise.all(editions.map(async (name) => parseEditionMarkdown(
      await readFile(join(root, 'editions', name), 'utf8'),
      'editorial/editions/' + name,
    ))),
    ...await Promise.all(corrections.map(async (name) => parseCorrectionJson(
      await readFile(join(root, 'corrections', name), 'utf8'),
      'editorial/corrections/' + name,
    ))),
  ];
}

async function methodConfigFromDatabase(input: {
  database_path: string;
  attempt_id: string;
}): Promise<MethodConfig> {
  const database = await openEvidenceReader(input.database_path);
  try {
    const rows = database.prepare([
      'select cutoff_at from observation_runs where attempt_id = ?',
      'order by semantic_sha256',
    ].join(' ')).all(input.attempt_id) as Array<{ cutoff_at: string }>;
    if (rows.length !== 1) {
      throw new Error('Publication requires exactly one persisted observation boundary');
    }
    return {
      schema_version: 1,
      method_version: 'aan-tv-method-v1',
      cutoff_at: rows[0]!.cutoff_at,
      trailing_window_days: 14,
      identity_version: 'identity-v1',
      normalization_version: 'normalization-v1',
      trace_version: 'trace-v1',
      observation_version: 'observation-v1',
      explanation_version: 'explanation-v1',
    };
  } finally {
    database.close();
  }
}

async function repositoryIdentity(cwd: string): Promise<{
  root: string;
  commit: string;
  tree: string;
  tracked_files: string[];
}> {
  const options = { cwd, maxBuffer: 16 * 1024 * 1024 };
  const root = (await execFileAsync('git', ['rev-parse', '--show-toplevel'], options)).stdout.trim();
  const commit = (await execFileAsync('git', ['rev-parse', 'HEAD'], options)).stdout.trim();
  const tree = (await execFileAsync('git', ['rev-parse', 'HEAD^{tree}'], options)).stdout.trim();
  const scopes = ['core/src', 'core/migrations', 'core/schemas', 'core/package.json', 'core/pnpm-lock.yaml'];
  const topLevelScopes = scopes.map((path) => ':(top)' + path);
  const dirty = (await execFileAsync(
    'git',
    ['status', '--porcelain', '--untracked-files=all', '--', ...topLevelScopes],
    options,
  )).stdout.trim();
  if (dirty.length > 0) {
    throw new Error('Method-bearing files must be committed before publication');
  }
  const tracked = (await execFileAsync(
    'git',
    ['ls-files', '--full-name', '-z', '--', ...topLevelScopes],
    options,
  )).stdout;
  const trackedFiles = tracked.split('\0').filter(Boolean).sort(compareText);
  if (trackedFiles.length === 0) throw new Error('Method source release contained no tracked files');
  return { root, commit, tree, tracked_files: trackedFiles };
}

export async function methodReleaseFromLocalCheckout(cwd: string): Promise<{
  release: MethodRelease;
  source: Uint8Array;
}> {
  const repository = await repositoryIdentity(cwd);
  const files = await Promise.all(repository.tracked_files.map(async (path) => {
    const bytes = await readFile(join(repository.root, path));
    return {
      path,
      sha256: sha256Bytes(bytes),
      bytes_base64: bytes.toString('base64'),
    };
  }));
  const source = Buffer.from(canonicalJson({
    schema_version: 1,
    source_release_version: 'method-source-v1',
    files,
  }));
  const lockfilePath = 'core/pnpm-lock.yaml';
  const lockfile = files.find((file) => file.path === lockfilePath);
  if (!lockfile) throw new Error('Pinned core lockfile was absent from method source');
  return {
    source,
    release: {
      schema_version: 1,
      method_release_version: 'method-release-v1',
      source_commit: repository.commit,
      source_tree: repository.tree,
      lockfiles: [{ path: relative('core', lockfilePath), sha256: lockfile.sha256 }],
      runtime: {
        node: process.version,
        platform: process.platform,
        architecture: process.arch,
      },
      build_sha256: sha256Bytes(source),
      source_release: {
        kind: 'embedded',
        path: 'method-source.json',
        sha256: sha256Bytes(source),
      },
    },
  };
}

export async function publishFromLocalCheckout(
  input: CliPublicationBuildInput,
): Promise<unknown> {
  const method = await methodReleaseFromLocalCheckout(process.cwd());
  const keyMetadata = await stat(input.private_key_path);
  if (process.platform !== 'win32' && (keyMetadata.mode & 0o077) !== 0) {
    throw new Error('Publication private key must not be accessible to group or other users');
  }
  const privateKey = createPrivateKey(await readFile(input.private_key_path));
  const editorialInputs = await loadEditorialInputs(input.editorial_root);
  const trustedPublicKeys = input.trusted_public_keys_path
    ? await loadTrustedPublicKeys(input.trusted_public_keys_path)
    : undefined;
  return buildAndPromotePublication({
    database_path: input.database_path,
    ...(input.operational_status_path
      ? { operational_status_path: input.operational_status_path }
      : {}),
    attempt_id: input.attempt_id,
    publication_root: input.publication_root,
    method_config: await methodConfigFromDatabase(input),
    method_release: method.release,
    method_source: method.source,
    editorial_inputs: editorialInputs,
    publisher_id: input.publisher_id,
    key_id: input.key_id,
    private_key: privateKey,
    public_key: createPublicKey(privateKey),
    ...(trustedPublicKeys ? { trusted_public_keys: trustedPublicKeys } : {}),
    predecessor_publication_id: input.predecessor_publication_id ?? null,
    correction_of_publication_id: input.correction_of_publication_id ?? null,
    promote: input.promote ?? true,
  });
}
