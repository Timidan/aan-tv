export type ProblemCode =
  | 'invalid-request'
  | 'forbidden'
  | 'not-found'
  | 'evidence-withheld'
  | 'publication-unavailable'
  | 'payload-too-large'
  | 'too-many-requests'
  | 'unsupported-media-type'
  | 'source-unavailable'
  | 'internal-error';

const Titles: Record<ProblemCode, string> = {
  'invalid-request': 'Invalid request',
  forbidden: 'Forbidden request',
  'not-found': 'Resource not found',
  'evidence-withheld': 'Evidence withheld',
  'publication-unavailable': 'Publication unavailable',
  'payload-too-large': 'Payload too large',
  'too-many-requests': 'Too many requests',
  'unsupported-media-type': 'Unsupported media type',
  'source-unavailable': 'Upstream source unavailable',
  'internal-error': 'Internal server error',
};

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: ProblemCode;

  constructor(status: number, code: ProblemCode, detail: string) {
    super(detail);
    this.name = 'ApiProblem';
    this.status = status;
    this.code = code;
  }
}

export function problemDocument(input: {
  status: number;
  code: ProblemCode;
  detail: string;
  instance: string;
}): {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
} {
  return {
    type: 'https://aan.tv/problems/' + input.code,
    title: Titles[input.code],
    status: input.status,
    detail: input.detail,
    instance: input.instance,
  };
}
