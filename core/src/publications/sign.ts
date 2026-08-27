import {
  createPublicKey,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';

import { Value } from '@sinclair/typebox/value';

import { sha256Bytes } from '../capture/files.js';
import { canonicalJson } from '../evidence/canonical.js';
import {
  PublicationIndexSchema,
  SignatureSchema,
  type PublicationIndex,
  type PublicationSignature,
} from './types.js';

export function signPublicationBytes(input: {
  bytes: Uint8Array;
  signed_path: PublicationSignature['signed_path'];
  publication_id: string;
  key_id: string;
  private_key: KeyObject;
  public_key: KeyObject;
}): PublicationSignature {
  if (input.private_key.asymmetricKeyType !== 'ed25519'
    || input.public_key.asymmetricKeyType !== 'ed25519') {
    throw new Error('Publication signing requires an Ed25519 key pair');
  }
  const signature: PublicationSignature = {
    schema_version: 1,
    algorithm: 'Ed25519',
    publication_id: input.publication_id,
    key_id: input.key_id,
    signed_path: input.signed_path,
    signed_sha256: sha256Bytes(input.bytes),
    public_key_spki_base64: input.public_key.export({
      type: 'spki',
      format: 'der',
    }).toString('base64'),
    signature_base64: sign(null, input.bytes, input.private_key).toString('base64'),
  };
  if (!Value.Check(SignatureSchema, signature)) {
    throw new Error('Generated publication signature failed its public contract');
  }
  return signature;
}

export function verifyPublicationIndex(input: {
  value: unknown;
  trusted_public_key: KeyObject;
}): boolean {
  if (!Value.Check(PublicationIndexSchema, input.value)) return false;
  const value = input.value as PublicationIndex;
  if (value.signature.signed_path !== 'current.index.json'
    || value.signature.publication_id !== value.index.current_publication_id) {
    return false;
  }
  const trustedKey = input.trusted_public_key.type === 'private'
    ? createPublicKey(input.trusted_public_key)
    : input.trusted_public_key;
  const trustedBase64 = trustedKey.export({ type: 'spki', format: 'der' }).toString('base64');
  return value.signature.public_key_spki_base64 === trustedBase64
    && verifyPublicationSignature({
      bytes: Buffer.from(canonicalJson(value.index)),
      signature: value.signature,
    });
}

export function verifyPublicationSignature(input: {
  bytes: Uint8Array;
  signature: unknown;
}): boolean {
  if (!Value.Check(SignatureSchema, input.signature)) return false;
  const signature = input.signature as PublicationSignature;
  if (sha256Bytes(input.bytes) !== signature.signed_sha256) return false;
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(signature.public_key_spki_base64, 'base64'),
      type: 'spki',
      format: 'der',
    });
    return publicKey.asymmetricKeyType === 'ed25519'
      && verify(
        null,
        input.bytes,
        publicKey,
        Buffer.from(signature.signature_base64, 'base64'),
      );
  } catch {
    return false;
  }
}
