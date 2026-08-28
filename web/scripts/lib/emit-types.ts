/**
 * A deterministic JSON Schema -> TypeScript emitter for the exact subset the
 * T09 contracts use: `type`, `const`, `properties`, `required`, `items`,
 * `anyOf`, `oneOf` and `additionalProperties: false`.
 *
 * It is deliberately narrow. A general converter would accept `$ref`, `allOf`,
 * conditionals and draft variance that these contracts never emit, and each of
 * those would be an untested path between the sealed contract and the rendered
 * page. Anything outside the subset becomes `unknown`, which fails loudly at
 * the first use site rather than inventing a shape.
 *
 * Structurally identical subschemas are emitted once and shared. The T09
 * unions repeat large node, edge, claim and observation shapes across their
 * four Trace variants, so sharing is what keeps the output reviewable.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Schema = { [key: string]: Json };

export type RootType = {
  readonly name: string;
  readonly schema: Schema;
  readonly doc: string;
};

const INDENT = '  ';

/** Canonical JSON with sorted keys, used as the structural identity of a node. */
function canonical(value: Json): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const keys = Object.keys(value).sort((a, b) => (a === b ? 0 : a < b ? -1 : 1));
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k] as Json)).join(',') + '}';
}

function isSchema(value: Json | undefined): value is Schema {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function subschemas(schema: Schema): Schema[] {
  const found: Schema[] = [];
  for (const key of ['anyOf', 'oneOf'] as const) {
    const branches = schema[key];
    if (Array.isArray(branches)) {
      for (const branch of branches) if (isSchema(branch)) found.push(branch);
    }
  }
  const properties = schema.properties;
  if (isSchema(properties)) {
    for (const name of Object.keys(properties).sort(compare)) {
      const property = properties[name];
      if (isSchema(property)) found.push(property);
    }
  }
  if (isSchema(schema.items)) found.push(schema.items);
  return found;
}

function compare(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** A node worth naming: large enough that repeating it hurts readability. */
function isShareable(schema: Schema): boolean {
  if (isSchema(schema.properties)) return Object.keys(schema.properties).length >= 2;
  if (Array.isArray(schema.anyOf)) return schema.anyOf.length >= 2;
  if (Array.isArray(schema.oneOf)) return schema.oneOf.length >= 2;
  return false;
}

function isValidIdentifier(name: string): boolean {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

/**
 * Join an alias head to its body without leaving a space at the end of a line:
 * a union that broke across lines already starts with its own newline.
 */
function spaceBefore(rendered: string): string {
  return rendered.startsWith('\n') ? rendered : ' ' + rendered;
}

/**
 * True for a rendered type that binds tighter than `[]` and than `|`: a bare
 * name, a string literal, a number, or one of the primitive keywords.
 */
function isAtomicType(rendered: string): boolean {
  return /^(?:[A-Za-z_$][A-Za-z0-9_$]*|"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?)$/.test(rendered);
}

/**
 * A rendered union that had to break across lines starts with a newline and a
 * leading `|`. Nesting one of those directly under another `|` produces
 * `| \n | A`, which is not a type. Parenthesise it so a union of unions stays
 * valid TypeScript and still reads as a nested group.
 */
function parenthesizeUnion(rendered: string, indent: string): string {
  return rendered.startsWith('\n') ? '(' + rendered + '\n' + indent + ')' : rendered;
}

function literal(value: Json): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return 'unknown';
}

class Emitter {
  private readonly counts = new Map<string, number>();
  private readonly names = new Map<string, string>();
  private readonly bodies = new Map<string, string>();
  private readonly order: string[] = [];
  private next = 1;

  count(schema: Schema): void {
    const key = canonical(schema);
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    for (const child of subschemas(schema)) this.count(child);
  }

  render(schema: Schema, indent: string): string {
    const key = canonical(schema);
    const existing = this.names.get(key);
    if (existing !== undefined) return existing;

    const shared = (this.counts.get(key) ?? 0) > 1 && isShareable(schema);
    if (!shared) return this.body(schema, indent);

    const name = 'Shared' + String(this.next);
    this.next += 1;
    // Reserve the name before rendering the body so a nested self-reference,
    // if one is ever introduced upstream, resolves to the alias.
    this.names.set(key, name);
    this.bodies.set(name, this.body(schema, ''));
    this.order.push(name);
    return name;
  }

  sharedDeclarations(): string {
    return this.order
      .map((name) => 'type ' + name + ' =' + spaceBefore(this.bodies.get(name) ?? 'unknown') + ';\n')
      .join('\n');
  }

  private body(schema: Schema, indent: string): string {
    const branches = schema.anyOf ?? schema.oneOf;
    if (Array.isArray(branches) && branches.length > 0) {
      const rendered = branches
        .filter(isSchema)
        .map((branch) => this.render(branch, indent + INDENT));
      const unique = [...new Set(rendered)];
      if (unique.length === 1) return unique[0] as string;
      const inline = unique.join(' | ');
      if (inline.length <= 80 && !inline.includes('\n')) return inline;
      const memberIndent = indent + INDENT;
      return '\n'
        + unique
          .map((part) => memberIndent + '| ' + parenthesizeUnion(part, memberIndent))
          .join('\n');
    }

    if ('const' in schema) return literal(schema.const as Json);

    if (schema.type === 'object' || isSchema(schema.properties)) {
      const properties = isSchema(schema.properties) ? schema.properties : {};
      const names = Object.keys(properties).sort(compare);
      if (names.length === 0) return 'Record<string, unknown>';
      const required = new Set(
        Array.isArray(schema.required)
          ? schema.required.filter((item): item is string => typeof item === 'string')
          : [],
      );
      const lines = names.map((name) => {
        const property = properties[name];
        const type = isSchema(property) ? this.render(property, indent + INDENT) : 'unknown';
        const key = isValidIdentifier(name) ? name : JSON.stringify(name);
        const optional = required.has(name) ? '' : '?';
        return indent + INDENT + 'readonly ' + key + optional + ':' + spaceBefore(type) + ';';
      });
      return '{\n' + lines.join('\n') + '\n' + indent + '}';
    }

    if (schema.type === 'array') {
      const items = isSchema(schema.items) ? this.render(schema.items, indent) : null;
      if (items === null) return 'readonly unknown[]';
      // `readonly A | B[]` parses as `readonly (A | (B[]))`, which is both wrong
      // and, for a `readonly` modifier on a non-array, a compile error. Anything
      // that is not a bare name or a single literal is parenthesised.
      return isAtomicType(items) ? 'readonly ' + items + '[]' : 'readonly (' + items + ')[]';
    }

    switch (schema.type) {
      case 'string':
        return 'string';
      case 'integer':
      case 'number':
        return 'number';
      case 'boolean':
        return 'boolean';
      case 'null':
        return 'null';
      default:
        return 'unknown';
    }
  }
}

export function emitTypes(roots: readonly RootType[], header: string): string {
  const emitter = new Emitter();
  for (const root of roots) emitter.count(root.schema);

  // Render roots first so shared aliases are numbered in root order, then in
  // depth-first order within each root. The numbering is therefore a pure
  // function of the input contracts.
  const rendered = roots.map((root) => ({
    root,
    text: emitter.render(root.schema, ''),
  }));

  const shared = emitter.sharedDeclarations();
  const exports = rendered
    .map(({ root, text }) =>
      '/** ' + root.doc + ' */\nexport type ' + root.name + ' =' + spaceBefore(text) + ';\n')
    .join('\n');

  return header + (shared === '' ? '' : shared + '\n') + exports;
}
