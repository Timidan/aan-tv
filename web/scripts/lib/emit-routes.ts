import { compareCodeUnits } from './contract-source.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

type Operation = {
  readonly operationId: string;
  readonly method: string;
  readonly path: string;
  readonly summary: string;
  readonly pathParams: readonly string[];
  readonly queryParams: readonly string[];
};

function asRecord(value: Json | undefined): Record<string, Json> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, Json>)
    : null;
}

export function collectOperations(openapi: Record<string, Json>): readonly Operation[] {
  const paths = asRecord(openapi.paths);
  if (paths === null) throw new Error('OpenAPI document has no paths object');

  const operations: Operation[] = [];
  for (const path of Object.keys(paths).sort(compareCodeUnits)) {
    const item = asRecord(paths[path]);
    if (item === null) continue;
    for (const method of Object.keys(item).sort(compareCodeUnits)) {
      const operation = asRecord(item[method]);
      if (operation === null) continue;
      const operationId = operation.operationId;
      if (typeof operationId !== 'string') continue;

      const pathParams: string[] = [];
      const queryParams: string[] = [];
      const parameters = operation.parameters;
      if (Array.isArray(parameters)) {
        for (const entry of parameters) {
          const parameter = asRecord(entry);
          if (parameter === null) continue;
          const name = parameter.name;
          if (typeof name !== 'string') continue;
          if (parameter.in === 'path') pathParams.push(name);
          if (parameter.in === 'query') queryParams.push(name);
        }
      }

      operations.push({
        operationId,
        method: method.toUpperCase(),
        path,
        summary: typeof operation.summary === 'string' ? operation.summary : '',
        pathParams: [...pathParams].sort(compareCodeUnits),
        queryParams: [...queryParams].sort(compareCodeUnits),
      });
    }
  }
  return operations.sort((left, right) => compareCodeUnits(left.operationId, right.operationId));
}

export type RouteTableNames = {
  /** Exported constant holding the table, such as `ROUTES`. */
  readonly table: string;
  /** Exported union of its keys, such as `OperationId`. */
  readonly operationId: string;
};

export const READ_ROUTE_NAMES: RouteTableNames = {
  table: 'ROUTES',
  operationId: 'OperationId',
};

/**
 * The dispute intake interface is a separate document on a separate base URL,
 * so it gets a separate table. Nothing can reach an intake route by indexing
 * the read table, and nothing can pin an intake request to a Publication.
 */
export const INTAKE_ROUTE_NAMES: RouteTableNames = {
  table: 'INTAKE_ROUTES',
  operationId: 'IntakeOperationId',
};

export function emitRoutes(
  operations: readonly Operation[],
  header: string,
  names: RouteTableNames = READ_ROUTE_NAMES,
): string {
  const entries = operations
    .map((operation) => {
      const path = JSON.stringify(operation.path);
      const pathParams = JSON.stringify(operation.pathParams);
      const queryParams = JSON.stringify(operation.queryParams);
      return [
        '  /** ' + operation.summary + ' */',
        '  ' + operation.operationId + ': {',
        '    method: ' + JSON.stringify(operation.method) + ',',
        '    path: ' + path + ',',
        '    pathParams: ' + pathParams + ',',
        '    queryParams: ' + queryParams + ',',
        '  },',
      ].join('\n');
    })
    .join('\n');

  return [
    header,
    'export const ' + names.table + ' = {',
    entries,
    '} as const;',
    '',
    'export type ' + names.operationId + ' = keyof typeof ' + names.table + ';',
    '',
  ].join('\n');
}
