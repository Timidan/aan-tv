import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';

import {
  DisputeIntakeSchema,
  DisputePublicCaseSchema,
  DisputeReceiptSchema,
} from '../../../src/disputes/types.js';

const validIntake = {
  schema_version: 1,
  target: {
    kind: 'publication',
    id: 'pub_' + 'a'.repeat(64),
  },
  reason: 'incorrect_fact',
  supporting_text: 'The cited source record does not support this sentence.',
  supporting_urls: ['https://example.com/evidence'],
  private_contact: 'operator@example.com',
  honeypot: '',
};

describe('dispute contracts', () => {
  it('accepts the bounded intake shape and rejects private-field expansion', () => {
    expect(Value.Check(DisputeIntakeSchema, validIntake)).toBe(true);
    expect(Value.Check(DisputeIntakeSchema, {
      ...validIntake,
      supporting_urls: ['https://a.example', 'https://b.example', 'https://c.example'],
    })).toBe(false);
    expect(Value.Check(DisputeIntakeSchema, { ...validIntake, moderation_note: 'private' }))
      .toBe(false);
    expect(Value.Check(DisputeIntakeSchema, { ...validIntake, honeypot: 'filled' })).toBe(false);
  });

  it('keeps receipt and public-case contracts free of submitted/private fields', () => {
    const receipt = {
      schema_version: 1,
      receipt_token: 'receipt_' + 'A'.repeat(43),
      state: 'received',
      received_at: '2026-08-27T12:00:00.000Z',
      updated_at: '2026-08-27T12:00:00.000Z',
      public_case_id: null,
    };
    expect(Value.Check(DisputeReceiptSchema, receipt)).toBe(true);
    expect(Value.Check(DisputeReceiptSchema, { ...receipt, private_contact: 'nope' })).toBe(false);

    const publicCase = {
      schema_version: 1,
      public_case_id: 'case_' + 'b'.repeat(32),
      state: 'open',
      target: validIntake.target,
      reason: validIntake.reason,
      opened_at: '2026-08-27T13:00:00.000Z',
      updated_at: '2026-08-27T13:00:00.000Z',
      closed_at: null,
      correction_publication_id: null,
    };
    expect(Value.Check(DisputePublicCaseSchema, publicCase)).toBe(true);
    expect(JSON.stringify(publicCase)).not.toMatch(/contact|supporting|ip_hash|moderation/);
  });
});
