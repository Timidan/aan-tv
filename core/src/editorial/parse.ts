import { createHash } from 'node:crypto';

import { Value } from '@sinclair/typebox/value';

import { canonicalJson } from '../evidence/canonical.js';
import {
  EditionContentSchema,
  EditionSourceSchema,
  type EditionContent,
  type EditionSource,
  type EditorialApproval,
} from './types.js';

const FRONTMATTER_FIELDS = new Set([
  'schema_version',
  'slug',
  'title',
  'summary',
  'evidence_publication_id',
  'authors',
  'evidence_refs',
  'summary_refs',
  'approval',
]);
const EVIDENCE_MARKER = /\[\[evidence:([a-z][a-z0-9-]{0,31})\]\]/g;
const EVIDENCE_MARKER_LIKE = /\[\[evidence:[^\]]*\]\]/g;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function parseFrontmatter(source: string): { values: Record<string, unknown>; body: string } {
  if (source.includes('\r')) throw new Error('Edition source must use LF line endings');
  if (!source.startsWith('---\n')) throw new Error('Edition source had no strict frontmatter');
  const end = source.indexOf('\n---\n', 4);
  if (end < 0) throw new Error('Edition frontmatter was not terminated');
  const lines = source.slice(4, end).split('\n');
  const values: Record<string, unknown> = {};
  for (const line of lines) {
    const match = /^([a-z_]+): (.+)$/.exec(line);
    if (!match) throw new Error('Edition frontmatter must use one JSON value per line');
    const [, key, encoded] = match;
    if (!key || !encoded || !FRONTMATTER_FIELDS.has(key)) {
      throw new Error('Edition frontmatter contained an unknown field');
    }
    if (Object.hasOwn(values, key)) throw new Error('Edition frontmatter field was duplicated');
    try {
      values[key] = JSON.parse(encoded) as unknown;
    } catch {
      throw new Error('Edition frontmatter value was not valid JSON');
    }
  }
  if (Object.keys(values).length !== FRONTMATTER_FIELDS.size) {
    throw new Error('Edition frontmatter omitted a required field');
  }
  const body = source.slice(end + '\n---\n'.length);
  if (!body.endsWith('\n')) throw new Error('Edition Markdown must end with one newline');
  return { values, body };
}

function validateReferences(content: EditionContent): void {
  const labels = new Set<string>();
  for (const reference of content.evidence_refs) {
    if (reference.publication_id !== content.evidence_publication_id) {
      throw new Error('Edition references must resolve to one evidence Publication');
    }
    if (labels.has(reference.label)) throw new Error('Edition evidence label was duplicated');
    labels.add(reference.label);
  }
  for (const label of content.summary_refs) {
    if (!labels.has(label)) throw new Error('Edition summary used undeclared evidence');
  }
  for (const marker of content.body_markdown.match(EVIDENCE_MARKER_LIKE) ?? []) {
    if (!/^\[\[evidence:[a-z][a-z0-9-]{0,31}\]\]$/.test(marker)) {
      throw new Error('Edition body contained a malformed evidence marker');
    }
  }
  EVIDENCE_MARKER.lastIndex = 0;
  const markers = [...content.body_markdown.matchAll(EVIDENCE_MARKER)];
  for (const marker of markers) {
    if (!labels.has(marker[1]!)) throw new Error('Edition body used undeclared evidence');
  }
  const blocks = content.body_markdown.trim().split(/\n{2,}/);
  for (const block of blocks) {
    if (/^#{1,6} /.test(block) && !block.includes('\n')) continue;
    EVIDENCE_MARKER.lastIndex = 0;
    if (!EVIDENCE_MARKER.test(block)) {
      throw new Error('Every Edition prose block requires an evidence marker');
    }
  }
}

export function editionApprovalContentSha256(content: EditionContent): string {
  if (!Value.Check(EditionContentSchema, content)) {
    throw new Error('Edition content failed its public contract');
  }
  return sha256(canonicalJson(content));
}

export function parseEditionMarkdown(source: string, sourcePath: string): EditionSource {
  const parsed = parseFrontmatter(source);
  const { approval, ...frontmatter } = parsed.values as Record<string, unknown> & {
    approval: EditorialApproval;
  };
  const content = { ...frontmatter, body_markdown: parsed.body } as EditionContent;
  if (!Value.Check(EditionContentSchema, content)) {
    throw new Error('Edition content failed its public contract');
  }
  validateReferences(content);
  if (!Value.Check(EditionSourceSchema.properties.approval, approval)) {
    throw new Error('Edition approval failed its public contract');
  }
  if (approval.content_sha256 !== editionApprovalContentSha256(content)) {
    throw new Error('Edition approval did not match the approved content');
  }
  const edition: EditionSource = {
    ...content,
    input_kind: 'edition',
    source_path: sourcePath,
    source_sha256: sha256(source),
    source_text: source,
    approval,
  };
  if (!Value.Check(EditionSourceSchema, edition)) {
    throw new Error('Edition source failed its public contract');
  }
  return edition;
}
