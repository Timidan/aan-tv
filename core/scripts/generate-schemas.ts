import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CaptureAttemptSchema,
  OperationalStatusSchema,
  SourceCapabilityContractSchema,
} from '../src/contracts/index.js';
import { IdentitySnapshotSchema } from '../src/identity/index.js';
import { NormalizationArtifactSchema } from '../src/evidence/normalize.js';
import {
  ContextClusterSchema,
  TraceArtifactSchema,
  TraceSchema,
} from '../src/traces/index.js';
import {
  NetworkSnapshotArtifactSchema,
  SignalsArtifactSchema,
} from '../src/observations/types.js';
import { ExplanationArtifactSchema } from '../src/explanations/types.js';
import {
  InputPackSchema,
  ManifestCoreSchema,
  PublicationIndexSchema,
  ReleaseSchema,
  SignatureSchema,
} from '../src/publications/types.js';

const schemaDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'schemas');

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortJson);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
        .map(([key, entry]) => [key, sortJson(entry)]),
    );
  }
  return value;
}

function render(schema: object): string {
  return `${JSON.stringify(sortJson(schema), null, 2)}\n`;
}

export function renderPublicSchemas(): Map<string, string> {
  return new Map([
    ['capture-attempt.schema.json', render(CaptureAttemptSchema)],
    ['operational-status.schema.json', render(OperationalStatusSchema)],
    ['source-capabilities.schema.json', render(SourceCapabilityContractSchema)],
    ['identity.schema.json', render(IdentitySnapshotSchema)],
    ['observation.schema.json', render(NormalizationArtifactSchema)],
    ['trace.schema.json', render(TraceSchema)],
    ['trace-artifact.schema.json', render(TraceArtifactSchema)],
    ['context-cluster.schema.json', render(ContextClusterSchema)],
    ['signals.schema.json', render(SignalsArtifactSchema)],
    ['network-snapshot.schema.json', render(NetworkSnapshotArtifactSchema)],
    ['explanation.schema.json', render(ExplanationArtifactSchema)],
    ['input-pack.schema.json', render(InputPackSchema)],
    ['manifest-core.schema.json', render(ManifestCoreSchema)],
    ['publication-index.schema.json', render(PublicationIndexSchema)],
    ['release.schema.json', render(ReleaseSchema)],
    ['signature.schema.json', render(SignatureSchema)],
  ]);
}

async function generate(checkOnly: boolean): Promise<number> {
  const rendered = renderPublicSchemas();
  if (!checkOnly) {
    await mkdir(schemaDirectory, { recursive: true });
  }

  const drifted: string[] = [];
  for (const [name, contents] of rendered) {
    const target = resolve(schemaDirectory, name);
    if (checkOnly) {
      try {
        const existing = await readFile(target, 'utf8');
        if (existing !== contents) drifted.push(name);
      } catch {
        drifted.push(name);
      }
    } else {
      await writeFile(target, contents, 'utf8');
    }
  }

  if (drifted.length > 0) {
    process.stderr.write(`Generated schemas are stale: ${drifted.join(', ')}\n`);
    return 1;
  }
  return 0;
}

const invokedPath = process.argv[1];
if (invokedPath && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = await generate(process.argv.includes('--check'));
}
