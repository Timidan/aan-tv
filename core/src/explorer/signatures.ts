import { decodeAddress, cryptoWaitReady, signatureVerify } from '@polkadot/util-crypto';

const HEX_32 = /^0x[0-9a-f]{64}$/i;
const HEX_SIG = /^0x[0-9a-f]{128}(?:[0-9a-f]{2})?$/i;

const toHex = (bytes: Uint8Array) => '0x' + Buffer.from(bytes).toString('hex');

/** Canonical lowercase 0x-prefixed 32-byte account hex, accepting either 0x hex or SS58. */
export function normalizeAccountHex(address: string): string | null {
  const trimmed = address.trim();
  if (HEX_32.test(trimmed)) return trimmed.toLowerCase();
  try {
    const bytes = decodeAddress(trimmed);
    return bytes.length === 32 ? toHex(bytes).toLowerCase() : null;
  } catch {
    return null;
  }
}

export function listingSignMessage(item: {
  program_id: string;
  name: string;
  category: string;
  repo?: string;
  url?: string;
  referendum_index?: number;
}): string {
  return [
    'AAN-TV Listing v1',
    `program_id: ${item.program_id.toLowerCase()}`,
    `name: ${item.name}`,
    `category: ${item.category}`,
    `repo: ${item.repo ?? ''}`,
    `url: ${item.url ?? ''}`,
    `referendum_index: ${item.referendum_index ?? ''}`,
  ].join('\n');
}

export function declarationSignMessage(item: {
  referendum_index?: number | undefined;
  spend_id?: string | undefined;
  beneficiary: string;
  declared_programs: string[];
  declared_repo: string | null;
  declared_url: string | null;
  declared_at: string;
}): string {
  const programs = [...item.declared_programs].map(p => p.toLowerCase()).sort().join(',');
  const beneficiary = normalizeAccountHex(item.beneficiary) ?? item.beneficiary.toLowerCase();
  return [
    'AAN-TV Grant Declaration v1',
    `referendum_index: ${item.referendum_index ?? ''}`,
    `spend_id: ${item.spend_id ?? ''}`,
    `beneficiary: ${beneficiary}`,
    `declared_programs: ${programs}`,
    `declared_repo: ${item.declared_repo ?? ''}`,
    `declared_url: ${item.declared_url ?? ''}`,
    `declared_at: ${item.declared_at}`,
  ].join('\n');
}

export interface SignatureCheck {
  valid: boolean;
  crypto: string | null;
  signer_hex: string | null;
}

/**
 * Verifies an sr25519 or ed25519 signature produced by a Vara/Substrate key.
 * Accepts both raw UTF-8 message signatures and Polkadot-JS wallet `<Bytes>...</Bytes>` wrapped payloads.
 */
export async function verifyVaraSignature(
  message: string,
  signature: string,
  signerAddress: string,
): Promise<SignatureCheck> {
  const signer_hex = normalizeAccountHex(signerAddress);
  if (!signer_hex || !HEX_SIG.test(signature)) {
    return { valid: false, crypto: null, signer_hex };
  }
  await cryptoWaitReady();
  const candidates = [message, `<Bytes>${message}</Bytes>`];
  for (const candidate of candidates) {
    try {
      const result = signatureVerify(candidate, signature, signer_hex);
      if (result.isValid) {
        return { valid: true, crypto: result.crypto ?? null, signer_hex };
      }
    } catch {
      // Try next candidate form before returning invalid.
    }
  }
  return { valid: false, crypto: null, signer_hex };
}
