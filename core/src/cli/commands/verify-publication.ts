import { createPublicKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { verifyPublicationDirectory } from '../../publications/index.js';

export interface CliPublicationVerifyInput {
  publication_path: string;
  public_key_path: string;
}

export async function verifyPublicationFromCli(input: CliPublicationVerifyInput): Promise<unknown> {
  return verifyPublicationDirectory(input.publication_path, {
    trusted_public_key: createPublicKey(await readFile(input.public_key_path)),
  });
}
