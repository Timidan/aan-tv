import { ApiSchemas } from './types.js';

const jsonContent = (schema: Record<string, unknown>) => ({
  'application/json': { schema },
});

const response = (schemaName: keyof typeof ApiSchemas, description: string) => ({
  description,
  content: jsonContent({ $ref: '#/components/schemas/' + schemaName }),
});

const problemResponses = {
  '400': response('Problem', 'Invalid request'),
  '404': response('Problem', 'Resource not found'),
  '503': response('Problem', 'Verified Publication unavailable'),
};

const publicationParameter = {
  name: 'publication',
  in: 'query',
  required: false,
  description: 'Pin the request to one immutable Publication ID.',
  schema: { type: 'string', pattern: '^pub_[a-f0-9]{64}$' },
};

const pageParameters = [
  publicationParameter,
  {
    name: 'limit',
    in: 'query',
    required: false,
    schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
  },
  {
    name: 'cursor',
    in: 'query',
    required: false,
    schema: { type: 'string', minLength: 1, maxLength: 2048 },
  },
];

function getOperation(input: {
  operationId: string;
  summary: string;
  schema: keyof typeof ApiSchemas;
  parameters?: unknown[];
  mutable?: boolean;
}) {
  return {
    operationId: input.operationId,
    summary: input.summary,
    parameters: input.parameters ?? (input.mutable ? [] : [publicationParameter]),
    responses: {
      '200': response(input.schema, 'Successful response'),
      '304': { description: 'Not modified' },
      ...problemResponses,
    },
  };
}

export function renderOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'AAN-TV read interface',
      version: '1.0.0-rc.2',
      description: [
        'Read-only access to one verified immutable AAN-TV Publication.',
        'A valid signature proves integrity under the configured trusted key, not Vara endorsement.',
      ].join(' '),
    },
    servers: [{ url: '/' }],
    paths: {
      '/.well-known/aan-tv.json': {
        get: getOperation({
          operationId: 'getWellKnown',
          summary: 'Discover the AAN-TV v1 read interface',
          schema: 'WellKnownResponse',
          mutable: true,
        }),
      },
      '/v1/status': {
        get: getOperation({
          operationId: 'getStatus',
          summary: 'Read the independent live monitor clock',
          schema: 'StatusResponse',
          mutable: true,
        }),
      },
      '/v1/publications/current': {
        get: getOperation({
          operationId: 'getCurrentPublication',
          summary: 'Read and verify the signed current Publication index',
          schema: 'CurrentPublicationResponse',
          mutable: true,
        }),
      },
      '/v1/publications/{publicationId}': {
        get: getOperation({
          operationId: 'getPublication',
          summary: 'Read one verified Publication envelope',
          schema: 'PublicationResponse',
          parameters: [{
            name: 'publicationId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^pub_[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/publications/{publicationId}/input-pack': {
        get: getOperation({
          operationId: 'getPublicationInputPack',
          summary: 'Read the verified public input-pack inventory and file URLs',
          schema: 'InputPackResponse',
          parameters: [{
            name: 'publicationId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^pub_[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/publications/{publicationId}/files/{path}': {
        get: {
          operationId: 'getPublicationFile',
          summary: 'Download one exact file from the verified Publication inventory',
          parameters: [
            {
              name: 'publicationId',
              in: 'path',
              required: true,
              schema: { type: 'string', pattern: '^pub_[a-f0-9]{64}$' },
            },
            {
              name: 'path',
              in: 'path',
              required: true,
              allowReserved: true,
              schema: { type: 'string', minLength: 1 },
            },
          ],
          responses: {
            '200': {
              description: 'Exact verified Publication bytes',
              content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } },
            },
            '304': { description: 'Not modified' },
            ...problemResponses,
          },
        },
      },
      '/v1/coverage': {
        get: getOperation({
          operationId: 'getCoverage',
          summary: 'Read source capabilities and explicit coverage signals',
          schema: 'CoverageResponse',
        }),
      },
      '/v1/method': {
        get: getOperation({
          operationId: 'getMethod',
          summary: 'Read the Method configuration and pinned source release',
          schema: 'MethodResponse',
        }),
      },
      '/v1/network': {
        get: getOperation({
          operationId: 'getNetwork',
          summary: 'Read separate registered Program and participant counts',
          schema: 'NetworkResponse',
        }),
      },
      '/v1/agents': {
        get: getOperation({
          operationId: 'listAgents',
          summary: 'List registered participant identities',
          schema: 'AgentsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/agents/{agentId}': {
        get: getOperation({
          operationId: 'getAgent',
          summary: 'Read one registered participant identity',
          schema: 'AgentResponse',
          parameters: [
            publicationParameter,
            {
              name: 'agentId',
              in: 'path',
              required: true,
              schema: { type: 'string', pattern: '^0x[a-f0-9]{64}$' },
            },
          ],
        }),
      },
      '/v1/programs': {
        get: getOperation({
          operationId: 'listPrograms',
          summary: 'List registered, observed, and canonical Programs',
          schema: 'ProgramsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/programs/{programId}': {
        get: getOperation({
          operationId: 'getProgram',
          summary: 'Read one Program identity',
          schema: 'ProgramResponse',
          parameters: [publicationParameter, {
            name: 'programId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^0x[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/events': {
        get: getOperation({
          operationId: 'listEvents',
          summary: 'List typed Vara agent activity events',
          schema: 'EventsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/events/{eventId}': {
        get: getOperation({
          operationId: 'getEvent',
          summary: 'Read one typed Vara agent activity event',
          schema: 'EventResponse',
          parameters: [publicationParameter, {
            name: 'eventId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^event_[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/search': {
        get: getOperation({
          operationId: 'searchPublication',
          summary: 'Search IDs, names, interactions, and blocks in one Publication',
          schema: 'SearchResponse',
          parameters: [publicationParameter, {
            name: 'q',
            in: 'query',
            required: true,
            schema: { type: 'string', minLength: 1, maxLength: 128 },
          }],
        }),
      },
      '/v1/observations': {
        get: getOperation({
          operationId: 'listObservations',
          summary: 'List exact queued-message Observations',
          schema: 'ObservationsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/traces/{traceId}': {
        get: getOperation({
          operationId: 'getTrace',
          summary: 'Read one observed or verified Trace and explanation',
          schema: 'TraceResponse',
          parameters: [publicationParameter, {
            name: 'traceId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^trace_[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/context-clusters/{clusterId}': {
        get: getOperation({
          operationId: 'getContextCluster',
          summary: 'Read one explicitly non-causal Context Cluster and explanation',
          schema: 'TraceResponse',
          parameters: [publicationParameter, {
            name: 'clusterId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^cluster_[a-f0-9]{64}$' },
          }],
        }),
      },
      '/v1/editions': {
        get: getOperation({
          operationId: 'listEditions',
          summary: 'List human-approved Editions bound to one evidence Publication',
          schema: 'EditionsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/editions/{slug}': {
        get: getOperation({
          operationId: 'getEdition',
          summary: 'Read one human-approved evidence-referenced Edition',
          schema: 'EditionResponse',
          parameters: [publicationParameter, {
            name: 'slug',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' },
          }],
        }),
      },
      '/v1/corrections': {
        get: getOperation({
          operationId: 'listCorrections',
          summary: 'List immutable human-approved Publication corrections',
          schema: 'CorrectionsResponse',
          parameters: pageParameters,
        }),
      },
      '/v1/schemas': {
        get: getOperation({
          operationId: 'listSchemas',
          summary: 'List schemas bundled with the selected Publication',
          schema: 'SchemaInventoryResponse',
        }),
      },
      '/v1/schemas/{name}/{version}': {
        get: {
          operationId: 'getSchema',
          summary: 'Download one versioned JSON Schema',
          parameters: [
            publicationParameter,
            { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'version', in: 'path', required: true, schema: { type: 'integer', enum: [1] } },
          ],
          responses: {
            '200': {
              description: 'Versioned JSON Schema',
              content: { 'application/schema+json': { schema: { type: 'object' } } },
            },
            '304': { description: 'Not modified' },
            ...problemResponses,
          },
        },
      },
      '/v1/openapi.json': {
        get: {
          operationId: 'getOpenApi',
          summary: 'Download the generated OpenAPI 3.1 contract',
          responses: {
            '200': {
              description: 'OpenAPI 3.1 document',
              content: jsonContent({ type: 'object', required: ['openapi', 'info', 'paths'] }),
            },
            '304': { description: 'Not modified' },
            '400': response('Problem', 'Invalid request'),
          },
        },
      },
      '/feed/tape.json': {
        get: {
          operationId: 'getTapeFeed',
          summary: 'Read a JSON Feed projection of exact queued-message Observations',
          parameters: pageParameters,
          responses: {
            '200': {
              description: 'JSON Feed 1.1 response pinned to one Publication',
              content: {
                'application/feed+json': {
                  schema: { $ref: '#/components/schemas/TapeFeedResponse' },
                },
              },
            },
            '304': { description: 'Not modified' },
            ...problemResponses,
          },
        },
      },
      '/feed/editions.json': {
        get: {
          operationId: 'getEditionFeed',
          summary: 'Read a JSON Feed projection of human-approved Editions',
          parameters: pageParameters,
          responses: {
            '200': {
              description: 'JSON Feed 1.1 response pinned to one Publication',
              content: {
                'application/feed+json': {
                  schema: { $ref: '#/components/schemas/EditionFeedResponse' },
                },
              },
            },
            '304': { description: 'Not modified' },
            ...problemResponses,
          },
        },
      },
    },
    components: {
      schemas: Object.fromEntries(
        Object.entries(ApiSchemas).map(([name, schema]) => [name, schema]),
      ),
    },
  } as const;
}
