import { createPublicKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { createReadServer } from '../../api/server.js';

export interface CliReadServerInput {
  publication_root: string;
  operational_status_path: string;
  public_key_path: string;
  host: string;
  port: number;
  cors_origin: string;
  public_base_url: string;
}

export async function serveReadApi(input: CliReadServerInput): Promise<{
  listening: true;
  origin: string;
}> {
  const trustedPublicKey = createPublicKey(await readFile(input.public_key_path));
  if (trustedPublicKey.asymmetricKeyType !== 'ed25519') {
    throw new Error('Read server trusted public key must be Ed25519');
  }
  const server = await createReadServer({
    publication_root: input.publication_root,
    operational_status_path: input.operational_status_path,
    trusted_public_key: trustedPublicKey,
    cors_origin: input.cors_origin,
    public_base_url: input.public_base_url,
  });
  const origin = await server.listen({ host: input.host, port: input.port });
  const close = () => {
    void server.close().then(() => {
      process.exitCode = 0;
    });
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
  return { listening: true, origin };
}
