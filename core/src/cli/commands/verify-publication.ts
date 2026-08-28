import {
  loadTrustedPublicKeys,
  verifyPublicationDirectory,
} from '../../publications/index.js';

export interface CliPublicationVerifyInput {
  publication_path: string;
  public_key_path: string;
}

export async function verifyPublicationFromCli(input: CliPublicationVerifyInput): Promise<unknown> {
  return verifyPublicationDirectory(input.publication_path, {
    trusted_public_key: await loadTrustedPublicKeys(input.public_key_path),
  });
}
