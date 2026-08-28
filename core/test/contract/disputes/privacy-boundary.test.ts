import { readFile } from 'node:fs/promises';

import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';

import { renderIntakeOpenApiDocument } from '../../../src/disputes/openapi.js';
import {
  DisputePublicCaseSchema,
  DisputeReceiptSchema,
} from '../../../src/disputes/types.js';

const privateNames = [
  'supporting_text',
  'supporting_urls',
  'private_contact',
  'ip_hash',
  'operator_id',
  'moderation_note',
];

describe('dispute public/private contract boundary', () => {
  it('keeps receipt and public-case schemas free of private intake and operator fields', () => {
    const publicSchemas = JSON.stringify({ DisputeReceiptSchema, DisputePublicCaseSchema });
    for (const name of privateNames) expect(publicSchemas).not.toContain(`"${name}"`);
  });

  it('publishes only the isolated intake, receipt, case, and contract routes', () => {
    const contract = renderIntakeOpenApiDocument();
    expect(Object.keys(contract.paths).sort()).toEqual([
      '/intake/v1/cases/{publicCaseId}',
      '/intake/v1/disputes',
      '/intake/v1/disputes/{receiptToken}/status',
      '/intake/v1/openapi.json',
    ]);
    expect(Value.Check(DisputeReceiptSchema, {
      schema_version: 1,
      receipt_token: 'receipt_' + 'A'.repeat(43),
      state: 'received',
      received_at: '2026-08-27T12:00:00.000Z',
      updated_at: '2026-08-27T12:00:00.000Z',
      public_case_id: null,
    })).toBe(true);
  });

  it('keeps generated schemas and the generated OpenAPI contract checked in', async () => {
    const schemaRoot = new URL('../../../schemas/', import.meta.url);
    const files = await Promise.all([
      'dispute-intake.schema.json',
      'dispute-receipt.schema.json',
      'dispute-public.schema.json',
      'intake-openapi.json',
    ].map(async (name) => JSON.parse(await readFile(new URL(name, schemaRoot), 'utf8'))));
    expect(files[0]).toMatchObject({ $id: 'https://aan.tv/schemas/dispute-intake.schema.json' });
    expect(files[1]).toMatchObject({ $id: 'https://aan.tv/schemas/dispute-receipt.schema.json' });
    expect(files[2]).toMatchObject({ $id: 'https://aan.tv/schemas/dispute-public.schema.json' });
    expect(files[3]).toMatchObject({ openapi: '3.1.0' });
  });
});
