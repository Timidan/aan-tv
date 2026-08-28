import type { WindowKind } from '@/lib/api/model.ts';
import {
  asArray,
  asEvidenceTimestamp,
  asInteger,
  asLiteral,
  asObject,
  asSha256,
  asString,
  asStringArray,
  field,
  type JsonObject,
} from '@/lib/api/narrow.ts';
import type { EdgeClass, TraceKind } from '@/lib/provenance/edge-class.ts';

import { CLAIM_KINDS } from './model.ts';
import type {
  AudienceKind,
  ContextRule,
  EvidenceCatalogEntry,
  Explanation,
  ExplanationClaim,
  ExplanationLimitation,
  ExplanationSection,
  ExplanationSentence,
  ExplanationSubject,
  ExplanationView,
  IdentityState,
  QuotedSourceSegment,
  TraceEdge,
  TraceGraph,
  TraceNode,
} from './model.ts';

const WINDOW_KINDS: readonly WindowKind[] = ['current', 'previous'];
const TRACE_KINDS: readonly TraceKind[] = [
  'observed_trace',
  'context_cluster',
  'verified_trace',
  'mixed_trace',
];
const EDGE_CLASSES: readonly EdgeClass[] = ['verified', 'observed', 'context'];
const IDENTITY_STATES: readonly IdentityState[] = [
  'registry_application',
  'canonical_network_program',
  'unknown',
];

/**
 * Section headings.
 *
 * The section names come from the contract; the headings are the product's
 * words for them. Both audiences receive the same claims in the same order:
 * only the number of sections differs.
 */
const SECTION_HEADINGS: Readonly<Record<string, string>> = {
  summary: 'What the evidence shows',
  timeline: 'In order',
  graph: 'Relationships',
  technical: 'Technical detail',
  unknowns: 'What this cannot show',
};

/** Order sections deterministically rather than trusting object key order. */
const SECTION_ORDER: readonly string[] = ['summary', 'timeline', 'graph', 'technical', 'unknowns'];

function parseQuotedSource(value: unknown, path: string): readonly QuotedSourceSegment[] {
  return asArray(value, path)
    .map((entry, index) => asObject(entry, path + '[' + String(index) + ']'))
    .filter((segment) => segment.kind === 'quoted_source')
    .map((segment, index) => {
      const segmentPath = path + '[' + String(index) + ']';
      return {
        sourceField: asString(field(segment, 'source_field', segmentPath), segmentPath + '.source_field'),
        value: asString(field(segment, 'value', segmentPath), segmentPath + '.value'),
        evidenceRefId: asString(
          field(segment, 'evidence_ref_id', segmentPath),
          segmentPath + '.evidence_ref_id',
        ),
      };
    });
}

function parseSentence(value: unknown, path: string): ExplanationSentence {
  const source = asObject(value, path);
  return {
    sentenceId: asString(field(source, 'sentence_id', path), path + '.sentence_id'),
    claimId: asString(field(source, 'claim_id', path), path + '.claim_id'),
    templateId: asString(field(source, 'template_id', path), path + '.template_id'),
    text: asString(field(source, 'text', path), path + '.text'),
    quotedSource: parseQuotedSource(field(source, 'segments', path), path + '.segments'),
    evidenceRefIds: asStringArray(
      field(source, 'evidence_ref_ids', path),
      path + '.evidence_ref_ids',
    ),
    limitationIds: asStringArray(
      field(source, 'limitation_ids', path),
      path + '.limitation_ids',
    ),
  };
}

function parseView(value: unknown, audience: AudienceKind, path: string): ExplanationView {
  const source = asObject(value, path);
  const sections = asObject(field(source, 'sections', path), path + '.sections');
  const parsed: ExplanationSection[] = [];
  for (const name of SECTION_ORDER) {
    if (!Object.prototype.hasOwnProperty.call(sections, name)) continue;
    const sectionPath = path + '.sections.' + name;
    parsed.push({
      name,
      heading: SECTION_HEADINGS[name] ?? name,
      sentences: asArray(sections[name], sectionPath).map((entry, index) =>
        parseSentence(entry, sectionPath + '[' + String(index) + ']')),
    });
  }
  return { audience, sections: parsed };
}

function parseLimitation(value: unknown, path: string): ExplanationLimitation {
  const source = asObject(value, path);
  return {
    limitationId: asString(field(source, 'limitation_id', path), path + '.limitation_id'),
    code: asString(field(source, 'code', path), path + '.code'),
    text: asString(field(source, 'text', path), path + '.text'),
    evidenceRefIds: asStringArray(
      field(source, 'evidence_ref_ids', path),
      path + '.evidence_ref_ids',
    ),
  };
}

function parseSubject(value: unknown, path: string): ExplanationSubject {
  const source = asObject(value, path);
  const kind = asLiteral(field(source, 'kind', path), ['trace', 'network_window'] as const, path + '.kind');
  if (kind === 'trace') {
    return {
      kind,
      traceId: asString(field(source, 'trace_id', path), path + '.trace_id'),
      traceSha256: asSha256(field(source, 'trace_sha256', path), path + '.trace_sha256'),
      traceKind: asLiteral(field(source, 'trace_kind', path), TRACE_KINDS, path + '.trace_kind'),
      windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    };
  }
  return {
    kind,
    windowId: asString(field(source, 'window_id', path), path + '.window_id'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    start: asEvidenceTimestamp(field(source, 'start', path), path + '.start'),
    end: asEvidenceTimestamp(field(source, 'end', path), path + '.end'),
  };
}

function parseClaim(value: unknown, path: string): ExplanationClaim {
  const source = asObject(value, path);
  return {
    claimId: asString(field(source, 'claim_id', path), path + '.claim_id'),
    claimSha256: asSha256(field(source, 'claim_sha256', path), path + '.claim_sha256'),
    kind: asLiteral(field(source, 'kind', path), CLAIM_KINDS, path + '.kind'),
    evidenceRefIds: asStringArray(
      field(source, 'evidence_ref_ids', path),
      path + '.evidence_ref_ids',
    ),
    limitationIds: asStringArray(field(source, 'limitation_ids', path), path + '.limitation_ids'),
  };
}

/** An optional string field. Absent and null both read as absent. */
function optionalString(source: JsonObject, key: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(source, key)) return null;
  const value = source[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Describe one evidence-catalog entry.
 *
 * The description is built from the fields the entry actually carries, so a
 * reference always says what it points at rather than showing a bare opaque
 * identifier. Where a kind has a route on this site, the entry also carries the
 * identifier that route needs.
 */
function parseCatalogEntry(value: unknown, path: string): EvidenceCatalogEntry {
  const source = asObject(value, path);
  const kind = asString(field(source, 'kind', path), path + '.kind');
  const evidenceRefId = asString(
    field(source, 'evidence_ref_id', path),
    path + '.evidence_ref_id',
  );
  const locatorValue = Object.prototype.hasOwnProperty.call(source, 'raw_locator')
    ? source.raw_locator
    : null;
  const locator = locatorValue === null || typeof locatorValue !== 'object'
    ? null
    : describeLocator(locatorValue as JsonObject);

  const base = { evidenceRefId, kind, locator };

  if (kind === 'observation') {
    const observedAt = optionalString(source, 'observed_at');
    return {
      ...base,
      description: observedAt === null
        ? 'One queued-message observation'
        : 'The queued-message observation recorded at ' + observedAt,
      target: { kind: 'observation', id: optionalString(source, 'observation_id') ?? '' },
      digest: optionalString(source, 'observation_fact_sha256'),
    };
  }
  if (kind === 'trace') {
    const traceId = optionalString(source, 'trace_id') ?? '';
    return {
      ...base,
      description: 'This ' + (optionalString(source, 'trace_kind') ?? 'trace').split('_').join(' '),
      target: traceId === '' ? null : { kind: 'trace', id: traceId },
      digest: optionalString(source, 'trace_sha256'),
    };
  }
  if (kind === 'trace_node') {
    const address = optionalString(source, 'address');
    return {
      ...base,
      description: address === null
        ? 'One participant in this object'
        : 'The participant at ' + address,
      target: address === null ? null : { kind: 'agent', id: address },
      digest: optionalString(source, 'trace_sha256'),
    };
  }
  if (kind === 'trace_edge') {
    const edgeClass = optionalString(source, 'edge_class') ?? 'observed';
    const relationship = (optionalString(source, 'relationship') ?? '').split('_').join(' ');
    return {
      ...base,
      description: 'A ' + edgeClass + ' relationship'
        + (relationship === '' ? '' : ' recorded as ' + relationship),
      target: null,
      digest: optionalString(source, 'trace_sha256'),
    };
  }
  if (kind === 'registry_declaration') {
    const handle = optionalString(source, 'declared_handle');
    const programId = optionalString(source, 'program_id');
    return {
      ...base,
      description: handle === null
        ? 'One captured registry declaration'
        : 'The captured registry declaration of "' + handle + '"',
      target: programId === null ? null : { kind: 'agent', id: programId },
      digest: null,
    };
  }
  if (kind === 'signal') {
    const metric = optionalString(source, 'metric');
    return {
      ...base,
      description: metric === null
        ? 'One measured signal'
        : 'The ' + metric.split('_').join(' ') + ' signal',
      target: null,
      digest: optionalString(source, 'signal_sha256'),
    };
  }
  if (kind === 'capture_window') {
    const start = optionalString(source, 'start');
    const end = optionalString(source, 'end');
    return {
      ...base,
      description: start === null || end === null
        ? 'The captured window'
        : 'The captured window from ' + start + ' to ' + end + ', half-open',
      target: null,
      digest: null,
    };
  }
  if (kind === 'method') {
    return {
      ...base,
      description: 'The Method release '
        + (optionalString(source, 'method_version') ?? 'this Publication was built with'),
      target: null,
      digest: optionalString(source, 'method_config_sha256'),
    };
  }
  if (kind === 'capability') {
    const key = optionalString(source, 'capability_key');
    const state = optionalString(source, 'state');
    return {
      ...base,
      description: key === null
        ? 'One entry in the captured capability contract'
        : 'The capability contract entry for ' + key
          + (state === null ? '' : ', recorded as ' + state),
      target: null,
      digest: optionalString(source, 'capability_contract_sha256'),
    };
  }

  return {
    ...base,
    description: 'A captured record of kind ' + kind,
    target: null,
    digest: null,
  };
}

function describeLocator(locator: JsonObject): string | null {
  const requestId = optionalString(locator, 'request_id');
  const pointer = optionalString(locator, 'json_pointer');
  const digest = optionalString(locator, 'response_body_sha256');
  if (requestId === null && pointer === null) return null;
  return [requestId, pointer, digest === null ? null : 'response ' + digest]
    .filter((part): part is string => part !== null)
    .join(' · ');
}

export function parseExplanation(value: unknown, path = 'explanation'): Explanation {
  const source = asObject(value, path);
  const views = asObject(field(source, 'views', path), path + '.views');
  const catalog = asArray(field(source, 'evidence_catalog', path), path + '.evidence_catalog').map(
    (entry, index) =>
      parseCatalogEntry(entry, path + '.evidence_catalog[' + String(index) + ']'),
  );
  return {
    explanationId: asString(field(source, 'explanation_id', path), path + '.explanation_id'),
    explanationSha256: asSha256(
      field(source, 'explanation_sha256', path),
      path + '.explanation_sha256',
    ),
    subject: parseSubject(field(source, 'subject', path), path + '.subject'),
    limitations: asArray(field(source, 'limitations', path), path + '.limitations').map(
      (entry, index) => parseLimitation(entry, path + '.limitations[' + String(index) + ']'),
    ),
    views: {
      normal_user: parseView(
        field(views, 'normal_user', path + '.views'),
        'normal_user',
        path + '.views.normal_user',
      ),
      developer: parseView(
        field(views, 'developer', path + '.views'),
        'developer',
        path + '.views.developer',
      ),
    },
    claims: asArray(field(source, 'claims', path), path + '.claims').map((entry, index) =>
      parseClaim(entry, path + '.claims[' + String(index) + ']')),
    evidenceRefIds: catalog.map((entry) => entry.evidenceRefId),
    evidenceCatalog: catalog,
  };
}

/* ---------- Traces ---------- */

function parseNode(value: unknown, path: string): TraceNode {
  const source: JsonObject = asObject(value, path);
  const nodeKind = asLiteral(
    field(source, 'node_kind', path),
    ['actor', 'message_observation'] as const,
    path + '.node_kind',
  );
  if (nodeKind === 'actor') {
    const declared = field(source, 'declared_label', path);
    return {
      nodeId: asString(field(source, 'node_id', path), path + '.node_id'),
      nodeKind,
      address: asString(field(source, 'address', path), path + '.address'),
      identityState: asLiteral(
        field(source, 'identity_state', path),
        IDENTITY_STATES,
        path + '.identity_state',
      ),
      declaredLabel: declared === null
        ? null
        : asString(field(asObject(declared, path + '.declared_label'), 'value', path + '.declared_label'), path + '.declared_label.value'),
    };
  }
  return {
    nodeId: asString(field(source, 'node_id', path), path + '.node_id'),
    nodeKind,
    observationId: asString(field(source, 'observation_id', path), path + '.observation_id'),
    observationFactSha256: asSha256(
      field(source, 'observation_fact_sha256', path),
      path + '.observation_fact_sha256',
    ),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
  };
}

function parseEdge(value: unknown, path: string): TraceEdge {
  const source = asObject(value, path);
  return {
    edgeId: asString(field(source, 'edge_id', path), path + '.edge_id'),
    edgeClass: asLiteral(field(source, 'edge_class', path), EDGE_CLASSES, path + '.edge_class'),
    relationship: asString(field(source, 'relationship', path), path + '.relationship'),
    fromNodeId: asString(field(source, 'from_node_id', path), path + '.from_node_id'),
    toNodeId: asString(field(source, 'to_node_id', path), path + '.to_node_id'),
  };
}

function parseContextRule(value: unknown, path: string): ContextRule | null {
  if (value === null) return null;
  const source = asObject(value, path);
  return {
    ruleId: asString(field(source, 'rule_id', path), path + '.rule_id'),
    methodVersion: asString(field(source, 'method_version', path), path + '.method_version'),
    maxAdjacentGapMs: asInteger(
      field(source, 'max_adjacent_gap_ms', path),
      path + '.max_adjacent_gap_ms',
    ),
    maxClusterSpanMs: asInteger(
      field(source, 'max_cluster_span_ms', path),
      path + '.max_cluster_span_ms',
    ),
    maxObservations: asInteger(field(source, 'max_observations', path), path + '.max_observations'),
    orderingRule: asString(field(source, 'ordering_rule', path), path + '.ordering_rule'),
    walletOnlyJoin: field(source, 'wallet_only_join', path) === true,
  };
}

export function parseTraceGraph(value: unknown, path = 'trace'): TraceGraph {
  const source = asObject(value, path);
  return {
    traceId: asString(field(source, 'trace_id', path), path + '.trace_id'),
    kind: asLiteral(field(source, 'kind', path), TRACE_KINDS, path + '.kind'),
    traceSha256: asSha256(field(source, 'trace_sha256', path), path + '.trace_sha256'),
    windowKind: asLiteral(field(source, 'window_kind', path), WINDOW_KINDS, path + '.window_kind'),
    observationCount: asInteger(
      field(source, 'observation_count', path),
      path + '.observation_count',
    ),
    nodes: asArray(field(source, 'nodes', path), path + '.nodes').map((entry, index) =>
      parseNode(entry, path + '.nodes[' + String(index) + ']')),
    edges: asArray(field(source, 'edges', path), path + '.edges').map((entry, index) =>
      parseEdge(entry, path + '.edges[' + String(index) + ']')),
    contextRule: parseContextRule(field(source, 'context_method', path), path + '.context_method'),
  };
}

/** `data` of `GET /v1/traces/{traceId}` and `GET /v1/context-clusters/{clusterId}`. */
export function parseTraceResponseData(
  value: unknown,
  path = 'response.data',
): { readonly trace: TraceGraph; readonly explanation: Explanation | null } {
  const source = asObject(value, path);
  const explanation = field(source, 'explanation', path);
  return {
    trace: parseTraceGraph(field(source, 'trace', path), path + '.trace'),
    explanation: explanation === null
      ? null
      : parseExplanation(explanation, path + '.explanation'),
  };
}
