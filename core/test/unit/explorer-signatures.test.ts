import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Keyring } from '@polkadot/api';
import { cryptoWaitReady } from '@polkadot/util-crypto';

const toHex = (bytes: Uint8Array) => '0x' + Buffer.from(bytes).toString('hex');
import { describe, expect, it } from 'vitest';
import { createIntakeServer } from '../../src/disputes/server.js';
import { openEvidenceWriter } from '../../src/evidence/database.js';
import { declarationSignMessage, listingSignMessage, verifyVaraSignature } from '../../src/explorer/signatures.js';
import { readDeclarations, treasuryRecord } from '../../src/explorer/treasury.js';

const PROGRAM = '0x' + '1'.repeat(64);
const NOW = '2026-12-30T10:00:00Z';

describe('Vara signature verification', () => {
  it('verifies raw and wallet-wrapped sr25519 and ed25519 signatures and rejects tampering', async () => {
    await cryptoWaitReady();
    const sr = new Keyring({ type: 'sr25519', ss58Format: 137 }).addFromUri('//Alice');
    const ed = new Keyring({ type: 'ed25519', ss58Format: 137 }).addFromUri('//Bob');
    const msg = listingSignMessage({ program_id: PROGRAM, name: 'Demo', category: 'agent' });

    const srRaw = await verifyVaraSignature(msg, toHex(sr.sign(msg)), sr.address);
    expect(srRaw).toMatchObject({ valid: true, crypto: 'sr25519', signer_hex: toHex(sr.publicKey) });

    const srWrapped = await verifyVaraSignature(msg, toHex(sr.sign(`<Bytes>${msg}</Bytes>`)), toHex(sr.publicKey));
    expect(srWrapped).toMatchObject({ valid: true, crypto: 'sr25519' });

    const edRaw = await verifyVaraSignature(msg, toHex(ed.sign(msg)), ed.address);
    expect(edRaw).toMatchObject({ valid: true, crypto: 'ed25519' });

    const tampered = await verifyVaraSignature(msg + '!', toHex(sr.sign(msg)), sr.address);
    expect(tampered.valid).toBe(false);

    const wrongSigner = await verifyVaraSignature(msg, toHex(sr.sign(msg)), ed.address);
    expect(wrongSigner.valid).toBe(false);
  });

  it('verifies POST /intake/declarations and marks signed treasury grants verified', async () => {
    await cryptoWaitReady();
    const alice = new Keyring({ type: 'sr25519', ss58Format: 137 }).addFromUri('//Alice');
    const bob = new Keyring({ type: 'sr25519', ss58Format: 137 }).addFromUri('//Bob');
    const root = await mkdtemp(join(tmpdir(), 'aan-decl-'));
    const intake = await createIntakeServer({
      spool_root: root,
      rate_limit_secret: Buffer.alloc(32),
      cors_origin: 'https://example.test',
    });

    const base = {
      referendum_index: 42,
      spend_id: 'ref-42',
      beneficiary: alice.address,
      declared_programs: [PROGRAM],
      declared_repo: 'https://github.com/Timidan/aan-tv',
      declared_url: 'https://aan-tv.vercel.app',
      declared_at: NOW,
    };
    const validSig = toHex(alice.sign(declarationSignMessage(base)));
    const wrongSig = toHex(bob.sign(declarationSignMessage(base)));

    try {
      const rejected = await intake.inject({
        method: 'POST',
        url: '/intake/declarations',
        headers: { origin: 'https://example.test' },
        payload: { ...base, signature: wrongSig },
      });
      expect(rejected.statusCode).toBe(400);

      const accepted = await intake.inject({
        method: 'POST',
        url: '/intake/declarations',
        headers: { origin: 'https://example.test' },
        payload: { ...base, signature: validSig },
      });
      expect(accepted.statusCode).toBe(202);
      expect(accepted.json()).toMatchObject({ signature_verified: true, beneficiary_hex: toHex(alice.publicKey) });

      const files = await readdir(join(root, 'private', 'declarations'));
      expect(files).toHaveLength(1);
      expect(JSON.parse(await readFile(join(root, 'private', 'declarations', files[0]!), 'utf8'))).toMatchObject({
        signature_verified: true,
        beneficiary_hex: toHex(alice.publicKey),
      });

      const declPath = join(root, 'declarations.json');
      await writeFile(declPath, JSON.stringify({ schema_version: 1, items: [{ ...base, signature: validSig }] }));
      const loaded = await readDeclarations(declPath);
      expect(loaded[0]?.signature_status).toBe('verified');

      const db = await openEvidenceWriter(join(root, 'evidence.sqlite'));
      try {
        const record = treasuryRecord(db, {
          id: 'capture_' + '1'.repeat(64),
          captured_at: '2026-12-30T12:00:00Z',
          derived_json: JSON.stringify({
            chain: {
              head: { block: 500 },
              governance: {
                referenda: [{ index: 42, state: 'approved', beneficiary: toHex(alice.publicKey), amount_raw: '1000', decided_block: 490 }],
              },
              treasury: { account_read: 'ok', free_raw: '10000', spends: [] },
            },
            programs: {},
          }),
        }, loaded);
        const dossier = record.grant('ref-42');
        expect(dossier.grant.declaration_verified).toBe(true);
        expect(dossier.grant.declaration_signature_status).toBe('verified');
        expect(dossier.timeline.some(e => e.label === 'Verified grantee declaration')).toBe(true);
        expect(dossier.limitations.some(l => l.includes('unverified'))).toBe(false);
      } finally {
        db.close();
      }
    } finally {
      await intake.close();
      await rm(root, { recursive: true, force: true });
    }
  });
});
