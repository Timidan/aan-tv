import { readFile, readdir, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { sha256Bytes } from '../capture/files.js';
import { compareText } from '../evidence/canonical.js';

export interface FileChecksum {
  path: string;
  sha256: string;
  bytes: number;
}

export async function listRegularFiles(root: string, current = root): Promise<string[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(current, entry.name);
    if (entry.isDirectory()) files.push(...await listRegularFiles(root, path));
    else if (entry.isFile()) files.push(relative(root, path));
    else throw new Error('Publication contains unsupported filesystem entry: ' + entry.name);
  }
  return files.sort(compareText);
}

export async function checksumFiles(root: string, paths: readonly string[]): Promise<FileChecksum[]> {
  const resolvedRoot = resolve(root);
  const entries: FileChecksum[] = [];
  for (const portablePath of [...paths].sort(compareText)) {
    if (isAbsolute(portablePath)) throw new Error('Checksum path was not portable');
    const path = resolve(resolvedRoot, portablePath);
    const local = relative(resolvedRoot, path);
    if (local.startsWith('..') || isAbsolute(local)) throw new Error('Checksum path escaped root');
    const bytes = await readFile(path);
    const metadata = await stat(path);
    if (!metadata.isFile()) throw new Error('Checksum entry was not a regular file: ' + portablePath);
    entries.push({ path: portablePath, sha256: sha256Bytes(bytes), bytes: metadata.size });
  }
  return entries;
}

export async function verifyChecksumEntries(
  root: string,
  entries: readonly FileChecksum[],
  excluded: readonly string[] = [],
): Promise<void> {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.path)) throw new Error('Duplicate checksum path: ' + entry.path);
    seen.add(entry.path);
  }
  const actual = (await listRegularFiles(root))
    .filter((path) => !excluded.includes(path));
  const expected = entries.map((entry) => entry.path).sort(compareText);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('Input-pack file inventory did not match checksums.json');
  }
  const computed = await checksumFiles(root, expected);
  const expectedByPath = new Map(entries.map((entry) => [entry.path, entry]));
  for (const actualEntry of computed) {
    const expectedEntry = expectedByPath.get(actualEntry.path);
    if (!expectedEntry
      || actualEntry.sha256 !== expectedEntry.sha256
      || actualEntry.bytes !== expectedEntry.bytes) {
      throw new Error('Input-pack checksum mismatch: ' + actualEntry.path);
    }
  }
}
