import { describe, expect, it } from 'vitest';

import {
  editionApprovalContentSha256,
  parseEditionMarkdown,
} from '../../../src/editorial/parse.js';

const publicationId = 'pub_' + 'a'.repeat(64);
const traceId = 'trace_' + 'b'.repeat(64);

function editionSource(overrides: {
  body?: string;
  evidenceRefs?: Array<{
    label: string;
    kind: 'trace';
    id: string;
    publication_id: string;
  }>;
  approvalHash?: string;
} = {}): string {
  const body = overrides.body ?? [
    '# A quiet window',
    '',
    'The captured window contains no queued-message observations. [[evidence:window]]',
    '',
  ].join('\n');
  const content = {
    schema_version: 1 as const,
    slug: 'edition-0',
    title: 'Edition 0: the baseline',
    summary: 'A healthy source can still describe a quiet captured window.',
    evidence_publication_id: publicationId,
    authors: ['editor-01'],
    evidence_refs: overrides.evidenceRefs ?? [{
      label: 'window',
      kind: 'trace',
      id: traceId,
      publication_id: publicationId,
    }],
    summary_refs: ['window'],
    body_markdown: body,
  };
  const approval = {
    approved_by: 'publisher-01',
    approved_at: '2026-08-28T00:00:00.000Z',
    content_sha256: overrides.approvalHash ?? editionApprovalContentSha256(content),
  };
  return [
    '---',
    `schema_version: ${JSON.stringify(content.schema_version)}`,
    `slug: ${JSON.stringify(content.slug)}`,
    `title: ${JSON.stringify(content.title)}`,
    `summary: ${JSON.stringify(content.summary)}`,
    `evidence_publication_id: ${JSON.stringify(content.evidence_publication_id)}`,
    `authors: ${JSON.stringify(content.authors)}`,
    `evidence_refs: ${JSON.stringify(content.evidence_refs)}`,
    `summary_refs: ${JSON.stringify(content.summary_refs)}`,
    `approval: ${JSON.stringify(approval)}`,
    '---',
    body,
  ].join('\n');
}

describe('strict Edition Markdown', () => {
  it('parses approved copy whose summary and every prose block cite one Publication', () => {
    const parsed = parseEditionMarkdown(editionSource(), 'editorial/editions/edition-0.md');
    expect(parsed).toMatchObject({
      input_kind: 'edition',
      slug: 'edition-0',
      evidence_publication_id: publicationId,
      approval: { approved_by: 'publisher-01' },
    });
    expect(parsed.source_sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects body copy without a declared evidence marker', () => {
    expect(() => parseEditionMarkdown(editionSource({
      body: '# Heading\n\nThis paragraph has no evidence reference.\n',
    }), 'editorial/editions/edition-0.md')).toThrow(/evidence marker/i);
  });

  it('rejects mixed Publication references and approval for different bytes', () => {
    expect(() => parseEditionMarkdown(editionSource({
      evidenceRefs: [{
        label: 'window',
        kind: 'trace',
        id: traceId,
        publication_id: 'pub_' + 'c'.repeat(64),
      }],
    }), 'editorial/editions/edition-0.md')).toThrow(/one evidence Publication/i);
    expect(() => parseEditionMarkdown(editionSource({
      approvalHash: 'd'.repeat(64),
    }), 'editorial/editions/edition-0.md')).toThrow(/approval.*content/i);
  });

  it('rejects undeclared evidence labels in prose', () => {
    expect(() => parseEditionMarkdown(editionSource({
      body: '# Heading\n\nA statement. [[evidence:missing]]\n',
    }), 'editorial/editions/edition-0.md')).toThrow(/undeclared evidence/i);
  });

  it('rejects evidence-like markers that do not use the strict label grammar', () => {
    expect(() => parseEditionMarkdown(editionSource({
      body: '# Heading\n\nA statement. [[evidence:Trace]]\n',
    }), 'editorial/editions/edition-0.md')).toThrow(/malformed evidence marker/i);
  });
});
