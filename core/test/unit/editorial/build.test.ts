import { describe, expect, it } from 'vitest';

import { buildEditorialArtifacts, assertEditorialPublicationBoundary } from '../../../src/editorial/build.js';
import { editionApprovalContentSha256, parseEditionMarkdown } from '../../../src/editorial/parse.js';
import {
  correctionApprovalContentSha256,
  parseCorrectionJson,
} from '../../../src/editorial/correction.js';
import { assertEditorialEvidenceExists } from '../../../src/editorial/validate.js';

const publicationId = 'pub_' + 'a'.repeat(64);

function edition(): ReturnType<typeof parseEditionMarkdown> {
  const body = '# Baseline\n\nThe captured trace is bounded evidence. [[evidence:trace]]\n';
  const content = {
    schema_version: 1 as const,
    slug: 'edition-0',
    title: 'Edition 0',
    summary: 'This baseline stays within one captured evidence boundary.',
    evidence_publication_id: publicationId,
    authors: ['editor-01'],
    evidence_refs: [{
      label: 'trace',
      kind: 'trace' as const,
      id: 'trace_' + 'b'.repeat(64),
      publication_id: publicationId,
    }],
    summary_refs: ['trace'],
    body_markdown: body,
  };
  return parseEditionMarkdown([
    '---',
    ...Object.entries({
      ...content,
      body_markdown: undefined,
      approval: {
        approved_by: 'publisher-01',
        approved_at: '2026-08-28T00:00:00.000Z',
        content_sha256: editionApprovalContentSha256(content),
      },
    }).filter(([, value]) => value !== undefined).map(([key, value]) => `${key}: ${JSON.stringify(value)}`),
    '---',
    body,
  ].join('\n'), 'editorial/editions/edition-0.md');
}

function correction(target = publicationId): ReturnType<typeof parseCorrectionJson> {
  const content = {
    schema_version: 1 as const,
    input_kind: 'correction' as const,
    target_publication_id: target,
    reason: 'editorial_error' as const,
    summary: 'The prior wording exceeded what its cited observation established.',
    evidence_refs: [{
      label: 'trace',
      kind: 'trace' as const,
      id: 'trace_' + 'b'.repeat(64),
      publication_id: target,
    }],
    dispute_case_id: null,
  };
  return parseCorrectionJson(JSON.stringify({
    ...content,
    approval: {
      approved_by: 'publisher-01',
      approved_at: '2026-08-28T00:00:00.000Z',
      content_sha256: correctionApprovalContentSha256(content),
    },
  }) + '\n', 'editorial/corrections/fix-001.json');
}

describe('deterministic editorial artifacts', () => {
  it('builds stable Edition identity and preserves approval and source hashes', () => {
    const first = buildEditorialArtifacts([edition()]);
    const second = buildEditorialArtifacts([edition()]);
    expect(second).toEqual(first);
    expect(first.editions.editions[0]).toMatchObject({
      edition_id: expect.stringMatching(/^edition_[a-f0-9]{64}$/),
      slug: 'edition-0',
      approval: { approved_by: 'publisher-01' },
    });
  });

  it('requires the cited Publication to be the explicit predecessor', () => {
    expect(() => assertEditorialPublicationBoundary({
      editorial_inputs: [edition()],
      predecessor_publication_id: 'pub_' + 'c'.repeat(64),
      correction_of_publication_id: null,
    })).toThrow(/predecessor Publication/i);
    expect(() => assertEditorialPublicationBoundary({
      editorial_inputs: [edition()],
      predecessor_publication_id: publicationId,
      correction_of_publication_id: null,
    })).not.toThrow();
  });

  it('requires correction inputs and binds their target to the predecessor', () => {
    expect(() => assertEditorialPublicationBoundary({
      editorial_inputs: [],
      predecessor_publication_id: publicationId,
      correction_of_publication_id: publicationId,
    })).toThrow(/requires one or more approved correction inputs/i);
    expect(() => assertEditorialPublicationBoundary({
      editorial_inputs: [correction('pub_' + 'c'.repeat(64))],
      predecessor_publication_id: publicationId,
      correction_of_publication_id: 'pub_' + 'c'.repeat(64),
    })).toThrow(/target the predecessor Publication/i);
  });

  it('rejects a well-shaped reference that is absent from the verified Publication', () => {
    const empty = {
      agent: new Set<string>(),
      observation: new Set<string>(),
      trace: new Set<string>(),
      context_cluster: new Set<string>(),
      signal: new Set<string>(),
      explanation: new Set<string>(),
    };
    expect(() => assertEditorialEvidenceExists([edition()], publicationId, empty))
      .toThrow(/reference was absent/i);
    expect(() => assertEditorialEvidenceExists([edition()], publicationId, {
      ...empty,
      trace: new Set(['trace_' + 'b'.repeat(64)]),
    })).not.toThrow();
  });
});
