import { asArray, asInteger, asLiteral, asObject, asString, field } from './narrow.ts';

/**
 * Bounded search over the selected Publication.
 *
 * The interface matches exact identifiers and source-record identifiers, whole
 * block numbers, and exact normalized names. It is a lookup, not an ordering by
 * relevance and not a text search: a result is either what a reader typed or it is not, and
 * the interface says on which basis it matched. At most twenty-five results
 * come back and `truncated` says whether there were more.
 */

export type SearchResultType = 'agent' | 'program' | 'event' | 'trace' | 'interaction';

export const SEARCH_RESULT_TYPES: readonly SearchResultType[] = [
  'agent',
  'program',
  'event',
  'trace',
  'interaction',
];

export const SEARCH_RESULT_TEXT: Readonly<Record<SearchResultType, string>> = {
  agent: 'Agent',
  program: 'Program',
  event: 'Event',
  trace: 'Interaction',
  interaction: 'Interaction',
};

export const MATCH_BASIS_TEXT: Readonly<Record<string, string>> = {
  exact_id: 'exact identifier',
  normalized_name: 'exact name',
  source_record_id: 'source record identifier',
  block_number: 'block number',
};

export type SearchResult = {
  readonly resultType: SearchResultType;
  readonly id: string;
  readonly label: string;
  readonly matchBasis: string;
  /** The interface's own address for the record, carrying the Publication pin. */
  readonly resourcePath: string;
  /** Set for an event result. */
  readonly eventKind: string | null;
  /** Set for an event or interaction result. */
  readonly blockNumber: number | null;
  /** Set for an interaction result: the Trace the source record belongs to. */
  readonly traceId: string | null;
};

export type SearchResponse = {
  readonly query: string;
  readonly items: readonly SearchResult[];
  readonly truncated: boolean;
};

function parseResult(value: unknown, path: string): SearchResult {
  const source = asObject(value, path);
  const resultType = asLiteral(
    field(source, 'result_type', path),
    SEARCH_RESULT_TYPES,
    path + '.result_type',
  );
  return {
    resultType,
    id: asString(field(source, 'id', path), path + '.id'),
    label: asString(field(source, 'label', path), path + '.label'),
    matchBasis: asString(field(source, 'match_basis', path), path + '.match_basis'),
    resourcePath: asString(field(source, 'resource_path', path), path + '.resource_path'),
    eventKind: resultType === 'event'
      ? asString(field(source, 'event_kind', path), path + '.event_kind')
      : null,
    blockNumber: resultType === 'event' || resultType === 'interaction'
      ? asInteger(field(source, 'block_number', path), path + '.block_number')
      : null,
    traceId: resultType === 'interaction'
      ? asString(field(source, 'trace_id', path), path + '.trace_id')
      : null,
  };
}

/** `data` of `GET /v1/search`. */
export function parseSearchResponse(value: unknown, path = 'response.data'): SearchResponse {
  const source = asObject(value, path);
  return {
    query: asString(field(source, 'query', path), path + '.query'),
    items: asArray(field(source, 'items', path), path + '.items').map((entry, index) =>
      parseResult(entry, path + '.items[' + String(index) + ']')),
    truncated: field(source, 'truncated', path) === true,
  };
}

/**
 * The surface a result opens on. The interface's `resource_path` addresses the
 * interface; this is the same record on this site. An interaction result is
 * opened as the Trace its source record belongs to.
 */
export function searchResultPath(result: SearchResult): string {
  switch (result.resultType) {
    case 'agent':
      return '/agents/' + encodeURIComponent(result.id);
    case 'program':
      return '/programs/' + encodeURIComponent(result.id);
    case 'event':
      return '/interactions/' + encodeURIComponent(result.id);
    case 'trace':
      return '/interactions/' + encodeURIComponent(result.id);
    case 'interaction':
      return '/interactions/' + encodeURIComponent(result.traceId ?? result.id);
  }
}
