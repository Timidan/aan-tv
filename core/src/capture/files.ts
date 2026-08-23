import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  stat,
} from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

interface ChecksumEntry {
  path: string;
  sha256: string;
  bytes: number;
}

interface ChecksumInventory {
  schema_version: 1;
  algorithm: 'sha256';
  entries: ChecksumEntry[];
}

export function sha256Bytes(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex');
}

export async function writeDurableFile(path: string, value: Uint8Array | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const handle = await open(path, 'wx');
  try {
    await handle.writeFile(value);
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function writeDurableJson(path: string, value: unknown): Promise<void> {
  await writeDurableFile(path, JSON.stringify(value, null, 2) + '\n');
}

export async function syncDirectory(path: string): Promise<void> {
  const handle = await open(path, 'r');
  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function atomicWriteJson(path: string, value: unknown): Promise<void> {
  const directory = dirname(path);
  await mkdir(directory, { recursive: true });
  const temporary = join(directory, '.' + randomUUID() + '.tmp');
  await writeDurableFile(temporary, JSON.stringify(value, null, 2) + '\n');
  await rename(temporary, path);
  await syncDirectory(directory);
}

async function listFiles(root: string, current = root): Promise<string[]> {
  const entries = await readdir(current, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(current, entry.name);
    if (entry.isDirectory()) {
      files.push(...await listFiles(root, path));
    } else if (entry.isFile()) {
      files.push(relative(root, path));
    } else {
      throw new Error('Capture contains an unsupported filesystem entry: ' + relative(root, path));
    }
  }
  return files.sort();
}

export async function writeChecksumInventory(root: string): Promise<ChecksumInventory> {
  const files = (await listFiles(root)).filter((path) => path !== 'checksums.json');
  const entries: ChecksumEntry[] = [];
  for (const path of files) {
    const bytes = await readFile(join(root, path));
    entries.push({
      path,
      sha256: sha256Bytes(bytes),
      bytes: bytes.byteLength,
    });
  }
  const inventory: ChecksumInventory = {
    schema_version: 1,
    algorithm: 'sha256',
    entries,
  };
  await writeDurableJson(join(root, 'checksums.json'), inventory);
  return inventory;
}

export async function verifyRawCapture(
  rawPath: string,
): Promise<{ valid: true }> {
  const root = resolve(rawPath);
  const inventory = JSON.parse(
    await readFile(join(root, 'checksums.json'), 'utf8'),
  ) as ChecksumInventory;
  if (
    inventory.schema_version !== 1
    || inventory.algorithm !== 'sha256'
    || !Array.isArray(inventory.entries)
  ) {
    throw new Error('Invalid checksum inventory');
  }
  const seenPaths = new Set<string>();
  for (const entry of inventory.entries) {
    if (
      typeof entry.path !== 'string'
      || entry.path.length === 0
      || isAbsolute(entry.path)
      || !/^[a-f0-9]{64}$/.test(entry.sha256)
      || !Number.isSafeInteger(entry.bytes)
      || entry.bytes < 0
      || seenPaths.has(entry.path)
    ) {
      throw new Error('Invalid checksum inventory entry');
    }
    seenPaths.add(entry.path);
  }

  const actualPaths = (await listFiles(root)).filter((path) => path !== 'checksums.json');
  const expectedPaths = inventory.entries.map((entry) => entry.path).sort();
  if (JSON.stringify(actualPaths) !== JSON.stringify(expectedPaths)) {
    throw new Error('Capture file inventory does not match checksums.json');
  }

  for (const entry of inventory.entries) {
    const path = resolve(root, entry.path);
    const localPath = relative(root, path);
    if (localPath.startsWith('..') || isAbsolute(localPath)) {
      throw new Error('Checksum path escaped capture root');
    }
    const file = await readFile(path);
    const metadata = await stat(path);
    if (metadata.size !== entry.bytes || sha256Bytes(file) !== entry.sha256) {
      throw new Error('Checksum mismatch: ' + entry.path);
    }
  }
  return { valid: true };
}
