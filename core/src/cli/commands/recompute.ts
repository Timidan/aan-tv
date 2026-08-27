import { createPublicKey } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { recomputePublication } from '../../publications/index.js';
import { methodReleaseFromLocalCheckout } from './publish.js';

export async function recomputePublicationFromCli(input: {
  publication_path: string;
  clean_root: string;
  public_key_path: string;
}): Promise<unknown> {
  const method = await methodReleaseFromLocalCheckout(process.cwd());
  return recomputePublication({
    publication_path: input.publication_path,
    clean_root: input.clean_root,
    trusted_public_key: createPublicKey(await readFile(input.public_key_path)),
    method_release: method.release,
  });
}
