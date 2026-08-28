import { readFile } from 'node:fs/promises';

import { DisputeSpool, type DisputeRetentionResult } from '../../disputes/spool.js';
import { createIntakeServer } from '../../disputes/server.js';
import type { DisputePublicCase, DisputeReceipt } from '../../disputes/types.js';

export interface CliIntakeServerInput {
  spool_root: string;
  rate_limit_secret_path: string;
  host: string;
  port: number;
  cors_origin: string;
}

export interface CliDisputeTriageInput {
  spool_root: string;
  receipt_token: string;
  operator_id: string;
  decision: 'open' | 'reject';
}

export interface CliDisputeCloseInput {
  spool_root: string;
  public_case_id: string;
  operator_id: string;
  correction_publication_id: string | null;
}

function decodeSecret(contents: Buffer): Uint8Array {
  const text = contents.toString('utf8').trim();
  let secret: Buffer;
  if (/^[a-fA-F0-9]{64,}$/.test(text) && text.length % 2 === 0) {
    secret = Buffer.from(text, 'hex');
  } else if (/^[A-Za-z0-9_-]{43,}$/.test(text)) {
    secret = Buffer.from(text, 'base64url');
  } else {
    secret = contents;
  }
  if (secret.length < 32) {
    throw new Error('Intake rate-limit secret file must contain at least 256 bits');
  }
  return secret;
}

export async function serveDisputeIntake(input: CliIntakeServerInput): Promise<{
  listening: true;
  origin: string;
}> {
  const rateLimitSecret = decodeSecret(await readFile(input.rate_limit_secret_path));
  const server = await createIntakeServer({
    spool_root: input.spool_root,
    rate_limit_secret: rateLimitSecret,
    cors_origin: input.cors_origin,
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

export async function triageDispute(input: CliDisputeTriageInput): Promise<{
  receipt: DisputeReceipt;
  public_case: DisputePublicCase | null;
}> {
  return new DisputeSpool({ root: input.spool_root }).triage({
    receipt_token: input.receipt_token,
    operator_id: input.operator_id,
    decision: input.decision,
  });
}

export async function closeDispute(input: CliDisputeCloseInput): Promise<DisputePublicCase> {
  return new DisputeSpool({ root: input.spool_root }).closeCase({
    public_case_id: input.public_case_id,
    operator_id: input.operator_id,
    correction_publication_id: input.correction_publication_id,
  });
}

export async function retainDisputes(input: {
  spool_root: string;
}): Promise<DisputeRetentionResult> {
  return new DisputeSpool({ root: input.spool_root }).retain();
}
