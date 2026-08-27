import { compareText } from '../evidence/canonical.js';

function sortSchemaJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortSchemaJson);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => compareText(left, right))
        .map(([key, entry]) => [key, sortSchemaJson(entry)]),
    );
  }
  return value;
}

export function renderSchemaJson(schema: object): string {
  return JSON.stringify(sortSchemaJson(schema), null, 2) + '\n';
}
