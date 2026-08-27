export type ProblemCode =
  | 'invalid-request'
  | 'not-found'
  | 'publication-unavailable'
  | 'payload-too-large'
  | 'internal-error';

const Titles: Record<ProblemCode, string> = {
  'invalid-request': 'Invalid request',
  'not-found': 'Resource not found',
  'publication-unavailable': 'Publication unavailable',
  'payload-too-large': 'Payload too large',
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
