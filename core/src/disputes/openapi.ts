import { ApiSchemas } from '../api/types.js';
import {
  DisputeIntakeSchema,
  DisputePublicCaseSchema,
  DisputeReceiptSchema,
} from './types.js';

const jsonContent = (schema: object) => ({
  'application/json': { schema },
});

const problemResponse = (description: string) => ({
  description,
  content: {
    'application/problem+json': {
      schema: { $ref: '#/components/schemas/Problem' },
    },
  },
});

export function renderIntakeOpenApiDocument() {
  return {
    openapi: '3.1.0',
    info: {
      title: 'AAN-TV dispute intake interface',
      version: '1.0.0-rc.1',
      description: [
        'Bounded anonymous dispute intake isolated from the canonical read API.',
        'Submitted text, links, contact data, IP hashes, and operator notes are never returned by public status resources.',
      ].join(' '),
    },
    servers: [{ url: '/' }],
    paths: {
      '/intake/v1/disputes': {
        post: {
          operationId: 'submitDispute',
          summary: 'Submit one bounded dispute without remote URL fetching',
          requestBody: {
            required: true,
            content: jsonContent({ $ref: '#/components/schemas/DisputeIntake' }),
          },
          responses: {
            '202': {
              description: 'Private non-enumerable receipt accepted',
              content: jsonContent({ $ref: '#/components/schemas/DisputeReceipt' }),
            },
            '400': problemResponse('Invalid dispute submission'),
            '403': problemResponse('Origin policy rejected the request'),
            '413': problemResponse('Request exceeded 16 KiB'),
            '415': problemResponse('Request was not strict JSON'),
            '429': problemResponse('Rotating IP-hash limit exceeded'),
          },
        },
      },
      '/intake/v1/disputes/{receiptToken}/status': {
        get: {
          operationId: 'getDisputeReceiptStatus',
          summary: 'Read only receipt state, timestamps, and an optional public case ID',
          parameters: [{
            name: 'receiptToken',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^receipt_[A-Za-z0-9_-]{43}$' },
          }],
          responses: {
            '200': {
              description: 'Dispute receipt status',
              content: jsonContent({ $ref: '#/components/schemas/DisputeReceipt' }),
            },
            '404': problemResponse('Receipt was not found'),
          },
        },
      },
      '/intake/v1/cases/{publicCaseId}': {
        get: {
          operationId: 'getPublicDisputeCase',
          summary: 'Read one triaged public case without private submission fields',
          parameters: [{
            name: 'publicCaseId',
            in: 'path',
            required: true,
            schema: { type: 'string', pattern: '^case_[a-f0-9]{32}$' },
          }],
          responses: {
            '200': {
              description: 'Public dispute case',
              content: jsonContent({ $ref: '#/components/schemas/DisputePublicCase' }),
            },
            '404': problemResponse('Public case was not found'),
          },
        },
      },
      '/intake/v1/openapi.json': {
        get: {
          operationId: 'getIntakeOpenApi',
          summary: 'Download this isolated OpenAPI 3.1 contract',
          responses: {
            '200': {
              description: 'OpenAPI 3.1 document',
              content: jsonContent({ type: 'object', required: ['openapi', 'info', 'paths'] }),
            },
          },
        },
      },
    },
    components: {
      schemas: {
        DisputeIntake: DisputeIntakeSchema,
        DisputeReceipt: DisputeReceiptSchema,
        DisputePublicCase: DisputePublicCaseSchema,
        Problem: ApiSchemas.Problem,
      },
    },
  } as const;
}
