import { createPublicKey, type KeyObject } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export type TrustedPublicKeys = KeyObject | readonly KeyObject[];

function publicKeyIdentity(key: KeyObject): string {
  const publicKey = key.type === 'private' ? createPublicKey(key) : key;
  if (publicKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('Trusted publication keys must be Ed25519');
  }
  return publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
}

export function trustedPublicKeyIdentities(keys: TrustedPublicKeys): ReadonlySet<string> {
  const values = Array.isArray(keys) ? keys : [keys];
  if (values.length === 0) throw new Error('Publication trust keyring was empty');
  return new Set(values.map((key) => publicKeyIdentity(key)));
}

/** Load one PEM or every regular `.pem` file in a local trust directory. */
export async function loadTrustedPublicKeys(path: string): Promise<readonly KeyObject[]> {
  const metadata = await stat(path);
  const paths = metadata.isDirectory()
    ? (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.pem'))
      .map((entry) => join(path, entry.name))
      .sort()
    : [path];
  if (paths.length === 0) throw new Error('Publication trust path contained no PEM files');
  const keys = await Promise.all(paths.map(async (keyPath) => (
    createPublicKey(await readFile(keyPath))
  )));
  const identities = keys.map((key) => publicKeyIdentity(key));
  if (new Set(identities).size !== identities.length) {
    throw new Error('Publication trust keyring contained a duplicate key');
  }
  return keys;
}
