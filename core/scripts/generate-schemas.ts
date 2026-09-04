import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CaptureAttemptSchema,
  OperationalStatusSchema,
  SourceCapabilityContractSchema,
} from '../src/contracts/index.js';
import { IdentitySnapshotSchema } from '../src/identity/index.js';
import { ActivityArtifactSchema } from '../src/activity/index.js';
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
import { ApiSchemas } from '../src/api/types.js';
import { renderSchemaJson } from '../src/api/schema-json.js';
import {
  DisputeIntakeSchema,
  DisputePublicCaseSchema,
  DisputeReceiptSchema,
} from '../src/disputes/types.js';
import {
  CorrectionArtifactSchema,
  EditionArtifactSchema,
} from '../src/editorial/types.js';

const schemaDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'schemas');

export function renderPublicSchemas(): Map<string, string> {
  return new Map([
    ['capture-attempt.schema.json', renderSchemaJson(CaptureAttemptSchema)],
    ['operational-status.schema.json', renderSchemaJson(OperationalStatusSchema)],
    ['source-capabilities.schema.json', renderSchemaJson(SourceCapabilityContractSchema)],
    ['identity.schema.json', renderSchemaJson(IdentitySnapshotSchema)],
    ['activity-event.schema.json', renderSchemaJson(ActivityArtifactSchema)],
    ['observation.schema.json', renderSchemaJson(NormalizationArtifactSchema)],
    ['trace.schema.json', renderSchemaJson(TraceSchema)],
    ['trace-artifact.schema.json', renderSchemaJson(TraceArtifactSchema)],
    ['context-cluster.schema.json', renderSchemaJson(ContextClusterSchema)],
    ['signals.schema.json', renderSchemaJson(SignalsArtifactSchema)],
    ['network-snapshot.schema.json', renderSchemaJson(NetworkSnapshotArtifactSchema)],
    ['explanation.schema.json', renderSchemaJson(ExplanationArtifactSchema)],
    ['input-pack.schema.json', renderSchemaJson(InputPackSchema)],
    ['manifest-core.schema.json', renderSchemaJson(ManifestCoreSchema)],
    ['publication-index.schema.json', renderSchemaJson(PublicationIndexSchema)],
    ['release.schema.json', renderSchemaJson(ReleaseSchema)],
    ['signature.schema.json', renderSchemaJson(SignatureSchema)],
    ['dispute-intake.schema.json', renderSchemaJson(DisputeIntakeSchema)],
    ['dispute-receipt.schema.json', renderSchemaJson(DisputeReceiptSchema)],
    ['dispute-public.schema.json', renderSchemaJson(DisputePublicCaseSchema)],
    ['edition.schema.json', renderSchemaJson(EditionArtifactSchema)],
    ['correction.schema.json', renderSchemaJson(CorrectionArtifactSchema)],
    ...Object.entries(ApiSchemas).map(([name, schema]) => [
      'api-' + name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase() + '.schema.json',
      renderSchemaJson(schema),
    ] as [string, string]),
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
